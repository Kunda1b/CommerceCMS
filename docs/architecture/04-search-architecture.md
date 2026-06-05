# Search Architecture

## 1. Overview

The Hosted Search service provides full-text search, faceted navigation, autocomplete, typo tolerance, synonyms, ranking rules, and analytics — designed for small-to-medium e-commerce catalogs and content libraries.

### Design Tenets

1. **Simplicity** — Simple API, minimal configuration, sensible defaults
2. **Performance** — P95 <100ms for search, <50ms for autocomplete
3. **Multi-tenant** — Complete isolation between tenants within a shared cluster
4. **Observable** — Every query logged, analyzed, and available for insights

---

## 2. Architecture

```
┌──────────────┐     ┌────────────────┐     ┌─────────────────┐
│  Admin Panel │────▶│  Search API    │────▶│ Query Processor │
│  (index mgmt)│     │  (Go/Hono)     │     │ (Go/Tantivy)    │
└──────────────┘     └───────┬────────┘     └────────┬────────┘
                             │                       │
                             │              ┌────────▼────────┐
                             │              │  Search Cluster │
                             │              │  (N shards)     │
                             │              └────────┬────────┘
                             │                       │
                      ┌──────▼────────┐     ┌────────▼────────┐
                      │ Index Queue   │     │  Analytics DB   │
                      │ (Redis/Bull)  │     │  (ClickHouse)   │
                      └──────┬────────┘     └─────────────────┘
                             │
                      ┌──────▼────────┐
                      │ Indexer       │
                      │ (Go worker)   │
                      └───────────────┘
```

---

## 3. Search Engine Choice

### Decision: Custom Wrapper Around Tantivy (Rust via CGO) or Meilisearch

| Option | Pros | Cons |
|---|---|---|
| **Elasticsearch** | Mature, feature-rich, widely understood | Heavy (JVM), high memory, complex ops, expensive at scale |
| **Meilisearch** | Easy to use, fast, good DX | Limited faceting, no multi-tenant by default, Rust-based (harder to customize) |
| **Typesense** | Fast, simple API, good filtering | Smaller ecosystem, limited analytics, C++ (harder to customize) |
| **Tantivy (Rust)** | Blazing fast, full control, embeddable | Need to build query layer, ranking, faceting |
| **Custom Go service + Bleve** | Go-native, easy to customize, fast | Bleve less mature, limited query capabilities |

### Chosen Approach: Hybrid — Meilisearch Kernel + Custom Layer

**Phase 1 (MVP)**: Use **Meilisearch** as the search kernel with a custom Go proxy layer that adds:
- Multi-tenant isolation (tenant_id filtering at proxy level)
- Query rewriting and ranking rules
- Search analytics capture
- Rate limiting and query budgeting

**Phase 2 (Scale)**: If Meilisearch hits limitations on faceting or custom ranking, replace with a **custom Rust service** built on Tantivy with:
- Custom ranking function support
- Advanced faceting (range-based, hierarchical)
- Multi-tenant-aware index partitioning

### Why This Approach

- **MVP speed**: Meilisearch gives us a production-quality search engine in days, not months
- **Escape hatch**: The proxy layer means the query API is abstracted — we can swap the engine without changing public API
- **Customization where it counts**: Multi-tenant isolation, analytics, and ranking rules are in our custom layer

---

## 4. Index Architecture

### Index Per Tenant (Logical)

Each tenant gets a logical index within the search cluster. Physically:

```yaml
# Phase 1: Single Meilisearch instance, multiple indexes
meilisearch:
  indexes:
    tenant_{tenant_id}_content:  # content entries
      primary_key: id
      searchableAttributes: [title, description, body, tags]
      filterableAttributes: [content_type, status, locale, price, category]
      sortableAttributes: [created_at, updated_at, price]
      rankingRules: [words, typo, proximity, attribute, sort, custom]

    tenant_{tenant_id}_products:  # e-commerce products
      primary_key: id
      searchableAttributes: [title, description, brand, category, sku]
      filterableAttributes: [price, category, brand, rating, in_stock]
      sortableAttributes: [price, rating, created_at, sales_count]
```

### Phase 2: Dedicated Shard Groups

```
┌─────────────────────────────────────────────┐
│              Search Cluster                  │
│                                             │
│  ┌──────────────┐  ┌──────────────┐        │
│  │ Shard Group A │  │ Shard Group B │        │
│  │ (tenants 1-100)│  │ (tenants 101-200)│    │
│  │ ┌────┬────┬──┘  │ ┌────┬────┬──┘        │
│  │ │ S1 │ S2 │ S3  │ │ S4 │ S5 │ S6        │
│  │ └────┴────┴───  │ └────┴────┴───         │
│  └────────────────┘ └───────────────────────┘
│                                             │
│  ┌──────────────────────────────┐           │
│  │ Autocomplete Index (shared)  │           │
│  └──────────────────────────────┘           │
└─────────────────────────────────────────────┘
```

---

## 5. Indexing Pipeline

```
Content Entry Published → Event Bus → Index Queue → Indexer → Meilisearch
                                                 ↓
                                           Analytics: track indexing latency
```

### Index Flow (Detailed)

```
1. Content API publishes content.updated event
2. Webhook Dispatcher receives event
3. Search Indexer picks up event from queue
4. Indexer transforms content entry → search document:
   {
     "id": "entry-uuid",
     "tenant_id": "tenant-uuid",
     "content_type": "product",
     "title": "Wireless Headphones",
     "description": "Noise-cancelling Bluetooth 5.0...",
     "price": 79.99,
     "category": "Electronics",
     "brand": "SoundPro",
     "in_stock": true,
     "tags": ["audio", "wireless", "bluetooth"],
     "created_at": "2026-06-05T00:00:00Z",
     "updated_at": "2026-06-05T00:00:00Z"
   }
5. Indexer sends to Meilisearch (add or update document)
6. Indexer logs result, emits indexing.completed event
```

### Incremental vs Full Reindex

| Strategy | Trigger | Behavior |
|---|---|---|
| **Incremental** | Content CRUD events | Real-time single document update |
| **Batch** | Tenant requests reindex | Rebuild entire index from DB |
| **Scheduled** | Daily/weekly cron | Full reindex for consistency, handles missed events |

---

## 6. Query Processing

```
User Query → Search API → Proxy Layer → Query Rewriter → Meilisearch → Result Transformer
```

### Query Rewriter Rules

1. **Synonym expansion**: `laptop` → `laptop OR notebook OR ultrabook`
2. **Stop word removal**: Remove common words (the, a, an, etc.)
3. **Stemming**: Apply language-specific stemming
4. **Ranking rules**: Boost specific fields (title > description > tags)
5. **Tenant filter**: Always inject `tenant_id` filter

### Ranking Algorithm

```
Final Score = sum of:
  - Words score: how many query terms match
  - Typo score: penalty for typos (-5% per typo)
  - Proximity score: how close matched terms are
  - Attribute score: title match gets 10x boost over body match
  - Custom ranking:
    - Popularity (more views = higher rank)
    - Recency (newer = higher)
    - Manual boost (admin can pin products)
```

### Faceted Search

```
GET /api/v1/search?q=shoes&filters[category]=sneakers&filters[price][gte]=50&filters[price][lte]=200

Response:
{
  "hits": [...],
  "total": 342,
  "facets": {
    "category": { "sneakers": 120, "boots": 80, "sandals": 60, ... },
    "brand": { "Nike": 90, "Adidas": 70, "Puma": 40, ... },
    "price": {
      "min": 19.99,
      "max": 599.99,
      "ranges": [
        { "from": 0, "to": 50, "count": 80 },
        { "from": 50, "to": 100, "count": 120 },
        { "from": 100, "to": 200, "count": 90 },
        { "from": 200, "to": null, "count": 52 }
      ]
    },
    "rating": { "4+": 150, "3+": 200, "2+": 250 },
    "in_stock": { "true": 280, "false": 62 }
  }
}
```

---

## 7. Autocomplete

### Dedicated Autocomplete Index

A separate, lighter index optimized for speed:

```
- Fields indexed: title (boosted), brand, category
- Max results: 10
- Max query length: 100 chars
- Debounce: 150ms on client side
- Cache: Edge cache for top 1000 queries (TTL: 60s)
```

---

## 8. Synonyms

### Types

| Type | Example | Behavior |
|---|---|---|
| **One-way** | `sneaker` → `shoe` | Searches for "sneaker" also return "shoe" results |
| **Multi-way** | `laptop ↔ notebook ↔ ultrabook` | All terms treated as equivalent |

### Configuration

```json
{
  "synonyms": [
    { "type": "multi_way", "words": ["laptop", "notebook", "ultrabook"] },
    { "type": "one_way", "root": "sneaker", "synonyms": ["shoe", "trainer"] },
    { "type": "one_way", "root": "cellphone", "synonyms": ["smartphone", "mobile"] }
  ]
}
```

Stored in PostgreSQL, compiled into Meilisearch synonym index on change.

---

## 9. Search Analytics

### Captured Data Per Query

| Field | Source | Purpose |
|---|---|---|
| query | Request | Search term analysis |
| filters | Request | Popular filter combinations |
| results_count | Response | Zero-result detection |
| latency_ms | Measured | Performance monitoring |
| clicked_id | Client event | Click-through tracking |
| position | Client event | Rank effectiveness |
| session_id | Client | Session-level analysis |

### Dimensions

1. **Popular searches**: Most frequent queries (daily, weekly, monthly)
2. **Zero-result searches**: Queries with no results → content gap
3. **Click-through rate (CTR)**: Which results get clicked
4. **Query trends**: Rising/falling search terms
5. **Filter usage**: Most used facets and filters
6. **No-click queries**: Users searched but didn't click → relevance issue

### Reporting

```
GET /api/v1/analytics/search?tenant_id=X&from=2026-06-01&to=2026-06-05

Response:
{
  "total_queries": 45230,
  "avg_latency_ms": 23,
  "p95_latency_ms": 67,
  "zero_result_rate": 0.023,
  "ctr": 0.34,
  "popular_queries": [
    { "query": "wireless headphones", "count": 1230, "ctr": 0.45 },
    ...
  ],
  "zero_result_queries": [
    { "query": "quantum computer", "count": 45 },
    ...
  ]
}
```

---

## 10. Performance Targets

| Metric | Target | Measurement |
|---|---|---|
| Search P95 latency | <100ms | From API gateway response |
| Autocomplete P95 latency | <50ms | From API gateway response |
| Indexing latency (P95) | <2s | From event publish to index update |
| Concurrent queries | 5000/s | Per cluster |
| Uptime | 99.95% | Quarterly measurement |
| Cache hit ratio (edge) | >70% | For autocomplete + top queries |

---

## 11. Scaling Strategy

### Phase 1 (MVP — Months 1-6)
- Single Meilisearch instance
- Tenants share the same process, separated by indexes
- Max: 50 tenants, 10K records each

### Phase 2 (Growth — Months 7-12)
- Meilisearch cluster with 3 nodes
- Shard groups of 50 tenants each
- Dedicated autocomplete instance
- Read replicas for query traffic

### Phase 3 (Scale — Months 13+)
- Custom Tantivy-based search service
- Per-region search clusters
- Cross-region index replication
- Hundreds of shard groups
- Max: 5,000 tenants, 50K records each (250M total documents)

---

## 12. External Integrations

### Shopify

```
Shopify Store → CommerceCMS Connector → Webhook Receiver
                                       → Transform product data
                                       → Index to tenant search index
                                       → Keep in sync via Shopify webhooks
```

### WooCommerce

```
WooCommerce Site → CommerceCMS Plugin → REST API
                                      → Transform product data
                                      → Index to tenant search index
                                      → Keep in sync via WP cron/webhooks
```

### CSV Import

```
Admin Upload CSV → Media Service → CSV Parser → Validation → Queue
                                                        → Indexer → Search Index
```

### Custom REST API

```
Third-party System → CommerceCMS Import API → Auth → Validate
                                                  → Transform → Queue → Index
```
