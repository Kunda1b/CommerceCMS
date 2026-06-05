# White-Label Architecture, Scalability, Infrastructure & CI/CD

## 1. White-Label Architecture

### Overview

White-label enables agencies to rebrand the entire platform as their own — custom domains, custom branding, custom login, custom email templates, and reseller accounts.

### Architecture

```
┌──────────────┐     ┌──────────────┐     ┌──────────────┐
│ Agency       │────▶│ White-Label  │────▶│ CommerceCMS  │
│ Client A     │     │ Proxy        │     │ API + Admin  │
│ (custom.com) │     │ (Cloudflare  │     │ (multi-      │
└──────────────┘     │  Worker)     │     │  tenant)     │
                     │              │     └──────────────┘
┌──────────────┐     │ - Domain     │
│ Agency       │     │   resolution │
│ Client B     │     │ - Branding   │
│ (client.co)  │     │   injection  │
└──────────────┘     │ - URL rewrite│
                     └──────────────┘
```

### Custom Domain Flow

```
1. Agency configures custom domain in admin panel
   → DNS: CNAME custom.com → proxy.commercecms.com
   → SSL: Auto-provisioned via Let's Encrypt / Cloudflare

2. Request arrives at Cloudflare
   → SNI hostname: custom.com
   → Cloudflare route matches domain to tenant
   → Tenant branding applied at edge (Worker)

3. Response includes brand-specific:
   - Logo
   - Color scheme
   - Custom login page
   - Custom admin panel header/footer
```

### Custom Domain Management

```sql
CREATE TABLE custom_domains (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id       UUID NOT NULL REFERENCES tenants(id),
    domain          VARCHAR(255) NOT NULL UNIQUE,
    ssl_status      VARCHAR(16) DEFAULT 'pending',  -- pending|active|failed
    verified_at     TIMESTAMPTZ,
    is_active       BOOLEAN NOT NULL DEFAULT FALSE,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
```

### Branding Configuration

```json
// Stored in tenants.branding JSONB column
{
  "colors": {
    "primary": "#2563EB",
    "secondary": "#7C3AED",
    "accent": "#F59E0B",
    "background": "#FFFFFF",
    "text": "#1F2937"
  },
  "logo": {
    "url": "https://cdn.agency.com/logo.svg",
    "favicon": "https://cdn.agency.com/favicon.ico",
    "og_image": "https://cdn.agency.com/og.png"
  },
  "login": {
    "title": "AgencyName CMS",
    "subtitle": "Sign in to your dashboard",
    "background_image": "https://cdn.agency.com/login-bg.jpg"
  },
  "emails": {
    "from_name": "AgencyName CMS",
    "from_email": "noreply@agency.com",
    "logo_url": "https://cdn.agency.com/email-logo.png",
    "footer_text": "Powered by AgencyName"
  },
  "admin": {
    "panel_title": "AgencyName Dashboard",
    "sidebar_logo": "https://cdn.agency.com/sidebar-logo.svg",
    "custom_css": "/* override styles */"
  }
}
```

### Agency Reseller Model

```
Agency → Parent Tenant
  ├── Client A → Child Tenant (managed by agency)
  ├── Client B → Child Tenant (managed by agency)
  ├── Client C → Child Tenant (managed by agency)
  │
  ├── Agency users have "super-admin" across child tenants
  ├── Agency handles billing (or we bill agency)
  ├── Agency sets custom pricing
  └── Agency gets usage analytics across clients

Database:
  agencies: { id, tenant_id, reseller_level, commission_rate }
  agency_clients: { agency_tenant_id, client_tenant_id }
```

---

## 2. Scalability Strategy

### Horizontal Scaling

```
Services scale independently:

  Content API:
    - Stateless → scale horizontally with load
    - Connection pool per replica
    - Read replicas for read-heavy workloads
    - Autoscaling: HPA based on CPU/memory + request latency

  Search Query:
    - Stateless query processor → scale horizontally
    - Search cluster scales by shard group
    - Hot shards (large tenants) → dedicated shard

  Media Service:
    - Upload: presigned URLs, no server processing
    - Transform: Cloudflare edge (auto-scaling)
    - Async processing: queue-based worker pool

  PostgreSQL:
    - Vertical: Larger instances first
    - Read replicas: 2-5 per region
    - Connection pooling: PgBouncer
    - Future: Sharding (Citus) for 5K+ tenants
```

### Read Replica Strategy

```
┌──────────────────────┐
│  Primary (writer)    │── Writes go here
│  - All tenants       │
└──────────┬───────────┘
           │ Streaming replication
           │
    ┌──────┴──────┐
    │  Replica 1  │── Reads: Content API (preview queries)
    ├─────────────┤
    │  Replica 2  │── Reads: Content API (public queries)
    ├─────────────┤
    │  Replica 3  │── Reads: Search indexer (rebuilds)
    ├─────────────┤
    │  Replica 4  │── Reads: Analytics dashboard
    └─────────────┘
```

### Caching Layers

```
Layer 1: Application Cache (Redis)
  - Content type schemas (TTL: 1 hour)
  - Tenant configuration (TTL: 5 minutes)
  - User sessions (TTL: session duration)
  - Frequent query results (TTL: 30s, stale-while-revalidate: 5min)

Layer 2: CDN Edge Cache (Cloudflare)
  - Published content API responses (TTL: 60s)
  - Media assets (TTL: 7-30 days)
  - Search autocomplete (TTL: 30s)
  - Admin panel static assets (TTL: 1 year, immutable)

Layer 3: Client Cache
  - Content responses (Cache-Control: public, s-maxage=60, stale-while-revalidate=600)
  - Media (Cache-Control: public, max-age=31536000, immutable)
```

### Tenant Scaling Model

| Tenant Tier | Resources | Scaling Approach |
|---|---|---|
| Small (<1K records) | Shared instance | Standard pool |
| Medium (1K-10K) | Shared + priority queue | Standard pool + QoS |
| Large (10K-50K) | Dedicated shard group | Isolated resources |
| Enterprise (50K+) | Dedicated infrastructure | Per-tenant deployment |

### Database Sharding (Future)

```
Citus or custom sharding:
  - Shard by tenant_id hash
  - 5,000 tenants → 20 shards (250 tenants/shard)
  - Each shard = independent PostgreSQL instance
  - Cross-shard queries avoided (all queries scoped to tenant)
```

---

## 3. Infrastructure Design

### Kubernetes Cluster Topology

```yaml
# Per region
clusters:
  - name: commercecms-{region}
    provider: EKS (AWS) or GKE (GCP)
    node_groups:
      - name: system
        instance: t3.medium
        count: 3
        taints: [CriticalAddonsOnly=true:NoSchedule]
        services:
          - ingress-controller (Traefik)
          - service-mesh (Linkerd)
          - monitoring (Prometheus + Grafana)
          - cert-manager
          - external-dns
          - cluster-autoscaler

      - name: services
        instance: t3.large
        min_count: 5
        max_count: 30
        spot: true (90% on-demand, 10% spot)
        services:
          - content-api (Fastify)
          - auth-service (Hono)
          - graphql-gateway
          - webhook-dispatcher
          - workflow-service
          - admin-panel (Next.js)
        hpa:
          - content-api: cpu > 70% OR req/sec > 1000
          - webhook-dispatcher: queue depth > 100

      - name: search
        instance: c5.2xlarge (compute-optimized)
        count: 3
        services:
          - search-query (Go)
          - search-indexer (Go)
          - meilisearch/tantivy node

      - name: media
        instance: c5.xlarge
        min_count: 2
        max_count: 10
        services:
          - media-api
          - image-optimizer
          - video-processor
        gpu_nodes: false (libvips CPU-optimized)
```

### Networking

```
VPC:
  - CIDR: 10.0.0.0/16
  - Public subnets: Load balancers, NAT gateways
  - Private subnets: K8s nodes, databases
  - Database subnets: PostgreSQL, Redis, no direct internet access

  Network policies:
    - Services only accept traffic from service mesh
    - Databases only accept traffic from K8s node CIDR
    - Admin panel → API via private DNS
    - Search → Database via private subnet
```

### Cloudflare + K8s Integration

```
Cloudflare Tunnel (cloudflared):
  - No public load balancer IPs
  - Tunnel runs as DaemonSet on K8s nodes
  - DDoS protection at Cloudflare edge
  - WAF rules: block SQL injection, XSS, CSRF

DNS:
  - *.cmccms.com → Cloudflare (proxied)
  - Custom domains → Cloudflare (proxied)
  - Internal services → private DNS (Route53 / Cloud DNS)
```

---

## 4. CI/CD Pipeline

### Pipeline Architecture

```
┌──────────┐   ┌──────────┐   ┌──────────┐   ┌──────────┐
│ Developer│──▶│ GitHub   │──▶│ CI Build │──▶│ Artifact │
│ (commit)  │   │          │   │ (Actions)│   │ Registry │
└──────────┘   └──────────┘   └──────────┘   └────┬─────┘
                                                   │
┌──────────┐   ┌──────────┐   ┌──────────┐        │
│ Monitor  │◀──│ Prod     │◀──│ Staging  │◀────────┘
│          │   │ (ArgoCD) │   │ (ArgoCD) │
└──────────┘   └──────────┘   └──────────┘
```

### CI Pipeline (GitHub Actions)

```yaml
# .github/workflows/ci.yml
name: CI
on: [push, pull_request]

jobs:
  lint:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - run: npm ci
      - run: npm run lint
      - run: npm run typecheck

  test:
    runs-on: ubuntu-latest
    services:
      postgres:
        image: postgres:16
        env: { POSTGRES_PASSWORD: test }
      redis:
        image: redis:7
    steps:
      - uses: actions/checkout@v4
      - run: npm ci
      - run: npm run test:unit
      - run: npm run test:integration
      - run: npm run test:e2e

  build:
    needs: [lint, test]
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - run: docker build -t ${{ env.IMAGE_NAME }}:${{ github.sha }} .
      - run: docker push ${{ env.IMAGE_NAME }}:${{ github.sha }}
      - run: docker tag ${{ env.IMAGE_NAME }}:${{ github.sha }} ${{ env.IMAGE_NAME }}:latest
      - run: docker push ${{ env.IMAGE_NAME }}:latest

  security-scan:
    needs: build
    runs-on: ubuntu-latest
    steps:
      - run: trivy image ${{ env.IMAGE_NAME }}:${{ github.sha }}
      - run: semgrep --config=auto .
      - run: npm audit
```

### CD Pipeline (ArgoCD)

```yaml
# argo-apps/content-api.yaml
apiVersion: argoproj.io/v1alpha1
kind: Application
metadata:
  name: content-api
spec:
  destination:
    namespace: commercecms
    server: https://kubernetes.default.svc
  source:
    repoURL: https://github.com/org/commercecms
    path: k8s/overlays/staging
    targetRevision: HEAD
  syncPolicy:
    automated:
      prune: true
      selfHeal: true
  sync:
    - staging:
        source:
          path: k8s/overlays/staging
        destination:
          namespace: commercecms-staging
    - production:
        source:
          path: k8s/overlays/production
        destination:
          namespace: commercecms-prod
        manualSync: true
```

### Deployment Strategy

| Service | Strategy | Rollback Time |
|---|---|---|
| Content API | Rolling update (maxSurge: 25%, maxUnavailable: 0) | <2min |
| Search Indexer | Blue-green | <1min |
| Media Service | Rolling update | <2min |
| Admin Panel | Canary (10% → 50% → 100%) | <1min |
| Database migrations | Manual, expand-migrate-contract | <5min |

### Environment Strategy

| Environment | Purpose | Deploy Trigger | DB |
|---|---|---|---|
| `dev` | Developer testing | Branch push | Ephemeral (per PR) |
| `staging` | Integration testing | Merge to main | Staging clone |
| `prod` | Production | Manual approval | Production |

### Git Branch Strategy

```
main ────────────────────────────────────────────
  │                                                        
  ├── feat/content-api-v2 ────────┐                        
  │                               │ merge via PR          
  ├── fix/preview-token-expiry ───┘                        
  │                                                        
  └── release/v1.2.0 ─────→ cherry-pick → stable/v1.x     
```

---

## 5. Monitoring & Observability Strategy

### Stack

| Component | Tool |
|---|---|
| **Metrics** | Prometheus + Thanos (long-term, cross-region) |
| **Visualization** | Grafana (per-tenant + platform-wide dashboards) |
| **Logging** | Loki + Promtail (structured JSON logs) |
| **Tracing** | OpenTelemetry + Tempo (distributed tracing) |
| **Alerting** | Alertmanager + PagerDuty/Opsgenie |
| **Synthetics** | Checkly or Grafana Synthetics |
| **APM** | OpenTelemetry auto-instrumentation |
| **Profiling** | Pyroscope (continuous profiling) |

### Key Metrics

#### Platform-Wide Dashboards

| Dashboard | Metrics |
|---|---|
| API Performance | Request rate, latency (P50/P95/P99), error rate, saturation |
| Search Performance | Query latency (P50/P95/P99), index freshness, query rate |
| Media CDN | Cache hit ratio, bandwidth, transformation latency, upload rate |
| Database | Connection count, query latency, replication lag, cache hit ratio |
| Infrastructure | CPU/memory/disk per node, pod count, OOM kills, network I/O |
| Queue | Queue depth, processing rate, failure rate, age of oldest |

#### Business Dashboards

| Dashboard | Metrics |
|---|---|
| Tenant Health | Active tenants, usage by plan, churn rate |
| Search Analytics | Total queries, zero-result rate, CTR, popular queries |
| Content Activity | Entries created/published/archived, active editors |
| Billing | MRR, ARPU, upgrade/downgrade rate, failed payments |

### Logging Structure

```json
{
  "timestamp": "2026-06-05T12:00:00.000Z",
  "level": "info",
  "service": "content-api",
  "trace_id": "abc123def456",
  "span_id": "ghi789",
  "tenant_id": "tenant-uuid",
  "user_id": "user-uuid",
  "request": {
    "method": "GET",
    "path": "/api/v1/content-types",
    "status": 200,
    "duration_ms": 45,
    "user_agent": "...",
    "ip": "203.0.113.42"
  },
  "error": null,
  "message": "Content types listed successfully"
}
```

### Distributed Tracing

```
Every request gets a trace_id (W3C Trace Context):
  API Gateway → Content API → PostgreSQL → Redis → Response
       ↑                                          ↑
       └─────────── Trace: abc123 ────────────────┘

Spans:
  - gateway.auth (5ms)
  - gateway.rate_limit (1ms)
  - content-api.list_entries (30ms)
  - content-api.db_query (25ms)
  - content-api.cache_lookup (3ms)
  - content-api.serialize (2ms)
```

### Alerting Rules

```yaml
rules:
  - alert: HighErrorRate
    expr: rate(http_requests_total{status=~"5.."}[5m]) > 0.01
    for: 5m
    severity: critical
    annotations:
      summary: "Error rate >1% for 5 minutes"

  - alert: SearchLatencyHigh
    expr: histogram_quantile(0.95, rate(search_query_duration_seconds[5m])) > 0.1
    for: 5m
    severity: critical

  - alert: DatabaseReplicaLag
    expr: pg_replication_lag > 30
    for: 2m
    severity: critical

  - alert: CertificateExpiring
    expr: certificate_expiry_days < 14
    severity: warning

  - alert: QueueDepthHigh
    expr: queue_depth > 10000
    for: 5m
    severity: warning
```

### SLO Targets

| Indicator | Target | Measurement Window |
|---|---|---|
| API Availability | 99.95% | 30 days |
| API Latency (P95) | <200ms | 30 days |
| Search Availability | 99.95% | 30 days |
| Search Latency (P95) | <100ms | 30 days |
| Media CDN Uptime | 99.95% | 30 days |
| Media Delivery (P95) | <150ms | 30 days |
| Search Index Freshness | <5s (P95) | 30 days |
| Webhook Delivery (P95) | <10s | 30 days |

### Runbooks

- **High error rate**: Check recent deployments, rollback if needed
- **Database replication lag**: Check replica health, network, wal_growth
- **Search cluster unresponsive**: Restart search service, verify index health
- **CDN cache miss spike**: Check cache configuration, verify origin health
- **Queue backlog**: Increase worker count, check for failing jobs
- **Tenant quota exceeded**: Check tenant usage, contact for upgrade

---

## 6. Cost Estimation

### Monthly Infrastructure Costs (Estimated)

#### Phase 1: MVP (100 tenants, 3 regions)

| Service | Configuration | Monthly Cost |
|---|---|---|
| K8s Cluster (3 regions) | 3 × 3 × t3.large ($70/each) | $630 |
| PostgreSQL | 1 × db.r6g.large ($175) + 2 replicas ($120) | $295 |
| Redis | 1 × cache.r6g.large ($130) + 2 replicas ($90) | $220 |
| Cloudflare | Business ($200) + R2 storage ($10/GB) | $210 |
| Meilisearch | 3 × c5.xlarge ($420) | $420 |
| Object Storage (R2) | 500GB storage + 5TB egress | $50 |
| Load Balancers | 3 × $20 | $60 |
| NAT Gateways | 3 × $35 | $105 |
| Monitoring (Grafana Cloud) | Pro plan | $150 |
| CI/CD (GitHub Actions) | 5,000 min/mo | $50 |
| **Total** | | **~$2,190/mo** |

#### Phase 2: Growth (1,000 tenants, 5 regions)

| Service | Configuration | Monthly Cost |
|---|---|---|
| K8s Cluster (5 regions) | 5 × 5 × t3.large | $1,750 |
| PostgreSQL | 2 × db.r6g.xlarge ($700) + 4 replicas ($500) | $1,200 |
| Redis | 2 × cache.r6g.xlarge ($450) + 4 replicas | $680 |
| Cloudflare | Enterprise ($3,000) + R2 | $3,050 |
| Search Cluster | 9 × c5.2xlarge ($2,520) | $2,520 |
| Object Storage | 5TB storage + 50TB egress | $500 |
| Load Balancers | 5 × $20 | $100 |
| NAT Gateways | 5 × $35 | $175 |
| Monitoring | Grafana Cloud Advanced | $500 |
| CI/CD | 20,000 min/mo | $200 |
| **Total** | | **~$10,675/mo** |

#### Phase 3: Scale (5,000 tenants, 7 regions)

| Service | Configuration | Monthly Cost |
|---|---|---|
| K8s | 7 × 10 × t3.large | $4,900 |
| PostgreSQL | 5 × db.r6g.2xlarge ($2,800) + 10 replicas ($2,000) | $4,800 |
| Redis | 5 × cache.r6g.2xlarge ($1,800) | $1,800 |
| Cloudflare | Enterprise ($3,000) + R2 | $3,500 |
| Search Cluster | 20 × c5.4xlarge ($12,000) | $12,000 |
| Object Storage | 25TB + 500TB egress | $5,000 |
| Load Balancers + NAT | 7 × $55 | $385 |
| Monitoring | Grafana Cloud Enterprise | $2,000 |
| CI/CD | Enterprise | $1,000 |
| **Total** | | **~$35,385/mo** |

### Revenue Model at Scale

| Phase | Tenants | Avg Revenue/Tenant | MRR |
|---|---|---|---|
| MVP | 100 | $89 (mix of Starter+Growth) | $8,900 |
| Growth | 1,000 | $150 (mix incl. Business) | $150,000 |
| Scale | 5,000 | $180 (more Enterprise) | $900,000 |

### Gross Margin

| Phase | Revenue | Infra Cost | Gross Margin |
|---|---|---|---|
| MVP | $8,900 | $2,190 | 75% |
| Growth | $150,000 | $10,675 | 93% |
| Scale | $900,000 | $35,385 | 96% |

### Team Costs

| Phase | Team Size | Monthly Burn (incl. overhead) |
|---|---|---|
| MVP (months 1-6) | 5-8 people | $80K-$130K |
| Growth (months 7-12) | 15-20 people | $200K-$300K |
| Scale (months 13-18) | 30-50 people | $400K-$600K |
