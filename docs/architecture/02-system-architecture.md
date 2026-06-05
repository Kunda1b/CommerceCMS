# System Architecture

## 1. High-Level Architecture

```
┌─────────────────────────────────────────────────────────────────────┐
│                         CDN / Edge (Cloudflare)                      │
│  ┌──────────┐  ┌──────────┐  ┌──────────┐  ┌───────────────────┐   │
│  │ Media CDN │  │ API Edge │  │ Preview  │  │ Search Edge Cache │   │
│  └──────────┘  └──────────┘  │  Render  │  └───────────────────┘   │
│                              └──────────┘                           │
└─────────────────────────────────────────────────────────────────────┘
                                    │
┌───────────────────────────────────┼───────────────────────────────────┐
│                          Global Load Balancer                         │
└───────────────────────────────────┼───────────────────────────────────┘
                                    │
┌───────────────────────────────────┼───────────────────────────────────┐
│                        Regional Cluster (per region)                   │
│                                                                       │
│  ┌──────────────────────────────────────────────────────────┐        │
│  │                   API Gateway (Kong/Traefik)              │        │
│  │  - Rate Limiting │ Auth │ Tenant Routing │ Request Log   │        │
│  └──────┬──────────────────────────────┬───────────────────┘        │
│         │                              │                              │
│  ┌──────▼──────┐  ┌──────────────────┐ │ ┌──────────────────────┐   │
│  │ Auth Service │  │  Content API    │ │ │   Search Service     │   │
│  │ (JWT/OAuth)  │  │  (REST+GraphQL) │ │ │  (query + indexing)  │   │
│  └──────┬──────┘  └──────┬───────────┘ │ └──────────┬───────────┘   │
│         │                │              │            │               │
│  ┌──────▼──────┐  ┌──────▼───────────┐ │ ┌──────────▼───────────┐   │
│  │ User        │  │ Media Service    │ │ │ Preview Service      │   │
│  │ Management  │  │ (Upload+Transform)│ │ │ (Render + Auth)     │   │
│  └──────┬──────┘  └──────┬───────────┘ │ └──────────┬───────────┘   │
│         │                │              │            │               │
│  ┌──────▼──────┐  ┌──────▼───────────┐ │ ┌──────────▼───────────┐   │
│  │ Webhook     │  │ Workflow Engine  │ │ │ Admin Dashboard      │   │
│  │ Dispatcher  │  │ (Approval Steps) │ │ │ (Next.js SSR)        │   │
│  └─────────────┘  └──────────────────┘ │ └──────────────────────┘   │
│                                         │                             │
└─────────────────────────────────────────┼─────────────────────────────┘
                                          │
┌─────────────────────────────────────────┼─────────────────────────────┐
│                              Data Layer                                │
│                                                                       │
│  ┌──────────┐  ┌──────────┐  ┌──────────┐  ┌──────────────────────┐  │
│  │PostgreSQL│  │  Redis   │  │ Object   │  │ Search Engine        │  │
│  │(Primary) │  │ (Cache,  │  │ Storage  │  │ Cluster              │  │
│  │+Replicas)│  │  Queues) │  │ (R2/S3)  │  │ (Meilisearch fork)   │  │
│  └──────────┘  └──────────┘  └──────────┘  └──────────────────────┘  │
│                                                                       │
└───────────────────────────────────────────────────────────────────────┘
```

## 2. Service Decomposition

### Core Services

| Service | Language | Responsibility | Scaling |
|---|---|---|---|
| **api-gateway** | Go (Kong/Traefik) | Routing, auth, rate limiting, tenant resolution | Horizontal |
| **auth-service** | TypeScript (Hono) | JWT, OAuth2, SSO, MFA, session management | Horizontal |
| **content-api** | TypeScript (Fastify) | CRUD content entries, GraphQL, validation | Horizontal |
| **content-type-service** | TypeScript | Content type schema management, field validation | Horizontal |
| **media-service** | Go | Upload, transform, optimize, deliver media | Horizontal + GPU |
| **preview-service** | TypeScript (Next.js) | Preview rendering, draft mode, share links | Horizontal + Edge |
| **search-indexer** | Go | Index documents, manage synonyms, ranking rules | Horizontal |
| **search-query** | Go | Query processing, faceting, autocomplete, analytics | Horizontal |
| **workflow-service** | TypeScript | Approval workflows, scheduling, state machine | Horizontal |
| **webhook-dispatcher** | TypeScript | Event queue, delivery, retry, logging | Horizontal |
| **tenant-service** | TypeScript | Provisioning, config, quotas, billing | Horizontal |
| **admin-panel** | Next.js (SSR) | Admin dashboard, content editor, media library | Edge + SSR |

### Supporting Services

| Service | Purpose |
|---|---|
| **event-bus** (Redis Streams / RabbitMQ) | Async communication between services |
| **scheduler** (Bull/Redis) | Cron jobs, scheduled publishing, retries |
| **analytics-collector** | Search analytics, usage metrics, tenant stats |
| **audit-logger** | Immutable audit trail for all tenant operations |

## 3. Data Flow Diagrams

### Content Creation Flow

```
Editor → Admin Panel → Content API → Validate → Store in PostgreSQL
                                              → Emit "content.created" event
                                                    → Webhook Dispatcher
                                                    → Search Indexer (if published)
                                                    → Preview Cache Invalidator
                                                    → CDN Purge (if published)
```

### Search Query Flow

```
User → Frontend → Search API → Tenant Resolution → Query Processor
     → Faceted Filter → Rank → Return Results
     → Analytics Collector (async)
     → CDN Edge Cache (for common queries)
```

### Media Upload Flow

```
Editor → Admin Panel → Media Service → Validate → Upload to R2/S3
                                      → Generate thumbnails (async)
                                      → Auto WebP conversion
                                      → CDN invalidation
                                      → Return URLs
```

### Preview Flow

```
Editor → Admin Panel → Create Preview → Preview Service
                                       → Generate auth token
                                       → Return preview URL
                                       → (Optional) Password protect
                                       → (Optional) Set expiry

Preview Consumer → Preview URL → API Gateway → Validate token
                                             → Preview Service → Fetch draft content
                                             → Render page (SSR/Edge)
                                             → Return preview HTML
```

## 4. Technology Stack

### Application Layer

| Component | Technology | Rationale |
|---|---|---|
| API Framework | TypeScript + Fastify | Type safety, fast, plugin ecosystem |
| GraphQL | GraphQL Yoga + Pothos | Schema-first, code-gen, subscription support |
| Media Processing | Go + libvips | 10-50x faster than Sharp for transformations |
| Search Engine | Go + Tantivy (custom wrapper) | Performance, custom ranking, multi-tenant control |
| Admin Panel | Next.js 14 (App Router) | SSR, edge rendering, RSC, preview mode |
| Preview Rendering | Next.js + React 18 | Stream rendering, draft mode, ISR |

### Data Layer

| Component | Technology | Rationale |
|---|---|---|
| Primary Database | PostgreSQL 16 | MVCC, RLS for multi-tenancy, JSONB, extensions |
| Connection Pooling | PgBouncer | Connection pooling per tenant group |
| Cache | Redis 7 | Sub-millisecond, streams, sorted sets for ranking |
| Object Storage | Cloudflare R2 | S3-compatible, no egress fees, global |
| CDN | Cloudflare | 330+ edge locations, workers, DDoS protection |
| Message Queue | Redis Streams / Bull | Simple, durable, compatible with existing Redis |

### Infrastructure

| Component | Technology |
|---|---|
| Orchestration | Kubernetes (K8s) — k3s for edge, EKS/GKE for core |
| Service Mesh | Linkerd (lightweight) or Istio (enterprise) |
| Ingress | Traefik + Cloudflare Tunnel |
| Observability | OpenTelemetry + Grafana + Loki + Tempo + Prometheus |
| CI/CD | GitHub Actions + ArgoCD |
| Infrastructure as Code | Terraform + Pulumi |

## 5. Networking Architecture

```
Internet → Cloudflare (DDoS, WAF, CDN) → Cloudflare Tunnel → K8s Cluster
                                                                   │
                     ┌─────────────────────────────────────────────┼─────┐
                     │           Service Mesh (Linkerd)             │     │
                     │                                             │     │
                     │  Public Services:   Internal Services:       │     │
                     │  - API Gateway      - Content API            │     │
                     │  - Media CDN        - Search Indexer         │     │
                     │  - Preview          - Workflow Engine        │     │
                     │  - Admin Panel      - Webhook Dispatcher     │     │
                     └─────────────────────────────────────────────┘     │
                                                                         │
┌────────────────────────────────────────────────────────────────────────┘
│
▼
PostgreSQL (RDS/Cloud SQL) + Redis (ElastiCache/Upstash) + R2/S3
```

## 6. Region Architecture (per region)

Each region runs an independent K8s cluster with:

- **Control plane services** (auth, tenant, content API) — active in all regions
- **Data plane**: PostgreSQL read replicas (write to primary region), Redis replicas
- **Media**: R2/S3 bucket with regional endpoint
- **Search**: Local search cluster replica

Cross-region communication:
- Writes go to primary region (active-passive for DB)
- Reads served from local replicas
- Search indexes replicated asynchronously
- Media uploaded to nearest edge, replicated globally
