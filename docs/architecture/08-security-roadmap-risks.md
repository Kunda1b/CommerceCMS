# Security Model, Roadmaps & Risks

## 1. Security Model

### Defense-in-Depth Layers

```
Layer 1: Edge (Cloudflare)
  - DDoS mitigation (L3/L4/L7)
  - WAF (SQL injection, XSS, CSRF, RFI)
  - Bot management
  - Rate limiting
  - IP reputation filtering

Layer 2: API Gateway
  - JWT validation
  - Rate limiting (per-user, per-tenant, per-endpoint)
  - Request validation (JSON schema)
  - Tenant resolution
  - Audit logging

Layer 3: Services
  - RBAC authorization
  - Input validation (Zod)
  - Output sanitization
  - CORS policies
  - Request ID (traceability)

Layer 4: Data
  - PostgreSQL RLS (tenant isolation)
  - Encryption at rest (AES-256)
  - Encryption in transit (TLS 1.3)
  - Secrets management (HashiCorp Vault / AWS Secrets Manager)
  - Database audit logging
```

### Authentication

```
Primary: JWT (RS256, 15min access token, 7-day refresh token)
  - Access token: { sub, tenant_id, roles, exp, jti }
  - Refresh token: opaque, stored in Redis, single-use rotation

Secondary: OAuth2 / OIDC
  - Google, GitHub, Microsoft (consumer)
  - SAML 2.0, OIDC (enterprise SSO)

MFA:
  - TOTP (Time-based One-Time Password)
  - Backup codes (10 codes, single-use)
  - WebAuthn (hardware security keys) — Phase 2

Session Management:
  - Sessions stored in Redis
  - Force logout (invalidate all sessions)
  - Concurrent session limit (configurable per tenant)
  - IP-based anomaly detection
```

### Encryption

```
At Rest:
  - PostgreSQL: Transparent Data Encryption (TDE) or EBS encryption
  - Object storage: Server-side encryption (SSE-S3 or SSE-C)
  - Backups: AES-256-GCM
  - Secrets: Vault transit engine

In Transit:
  - All external: TLS 1.3 (min)
  - Internal (service mesh): Mutual TLS (mTLS) via Linkerd
  - Database connections: TLS 1.3
  - Redis: TLS

Application Level:
  - Password hashing: bcrypt (cost 12)
  - API tokens: SHA-256 hash (store hash, not token)
  - Webhook secrets: HMAC-SHA256 signing
  - Preview tokens: crypto.randomUUID (64 chars)
```

### Tenant Isolation (Defense-in-Depth)

```
1. API Gateway:
   - Validates tenant from hostname/header
   - Injects X-Tenant-ID header
   - Rejects requests with invalid/suspended tenant

2. Application:
   - Every service receives tenant context
   - All queries include WHERE tenant_id = ?
   - Tenant ID never read from user input (only from gateway)

3. Database:
   - PostgreSQL RLS (enforced, not optional)
   - Separate database roles per tenant group (optional)
   - Connection pooling with tenant-aware routing

4. Storage:
   - Separate bucket prefixes per tenant
   - Presigned URLs scoped to tenant prefix
   - Tenant quota enforcement at API level

5. Search:
   - Separate indexes per tenant (logical)
   - Tenant filter injected by proxy (never trust client)
   - Index isolation at cluster level (Phase 2)

6. Cache:
   - Cache keys include tenant_id
   - Redis namespacing per tenant (db index + key prefix)
```

### Security Headers

```
Response headers (enforced at API Gateway):
  Strict-Transport-Security: max-age=63072000; includeSubDomains
  Content-Security-Policy: default-src 'self'; img-src 'self' *.cmccms.com https:; ...
  X-Content-Type-Options: nosniff
  X-Frame-Options: DENY
  X-XSS-Protection: 1; mode=block
  Referrer-Policy: strict-origin-when-cross-origin
  Permissions-Policy: camera=(), microphone=(), geolocation=()
```

### Compliance

| Standard | Relevance | Timeline |
|---|---|---|
| SOC 2 Type II | Enterprise trust, security controls | Month 9-12 |
| GDPR | European users | Month 1 (built-in) |
| CCPA | California users | Month 1 (built-in) |
| HIPAA | Healthcare data (Phase 2) | Month 13+ |
| PCI DSS | Payment processing (if handling cards) | Not applicable (Stripe) |

### Penetration Testing

- Quarterly external penetration tests (third-party)
- Continuous vulnerability scanning (Trivy, Snyk)
- Bug bounty program (HackerOne) — Phase 2
- Responsible disclosure policy

---

## 2. MVP Roadmap (Months 1-6)

### Month 1: Foundation

| Week | Deliverables |
|---|---|
| 1-2 | Repository setup, monorepo structure, development environment |
| 1-2 | Core API service scaffold (Fastify + TypeScript) |
| 2-3 | PostgreSQL schema (tenants, users, roles) |
| 2-4 | Authentication service (JWT, login, signup, password reset) |
| 3-4 | Tenant provisioning (create tenant, setup RLS, initial config) |
| 4 | Basic RBAC (admin, editor, viewer — hardcoded roles) |

### Month 2: Content Management

| Week | Deliverables |
|---|---|
| 1-2 | Content type builder API (CRUD with JSON schema validation) |
| 2-3 | Content entries CRUD API (create, read, update, delete) |
| 3-4 | GraphQL query layer (entries query with filtering/pagination) |
| 4 | Version history (auto-save on update) |

### Month 3: Media CDN (Alpha)

| Week | Deliverables |
|---|---|
| 1-2 | Presigned URL upload flow |
| 2-3 | Cloudflare R2 integration + CDN delivery |
| 3-4 | Image transformations (resize, format, quality) |
| 4 | Tenant quota enforcement (storage, bandwidth) |

### Month 4: Preview Workflows

| Week | Deliverables |
|---|---|
| 1-2 | Draft/Preview API (return draft content with auth token) |
| 2-3 | Shareable preview links (expiring, password-protected) |
| 3-4 | Next.js draft mode SDK + SSR preview rendering |
| 4 | SSG revalidation webhook (on publish, invalidate paths) |

### Month 5: Search (Alpha)

| Week | Deliverables |
|---|---|
| 1-2 | Meilisearch setup, tenant index management |
| 2-3 | Full-text search API + faceted search |
| 3-4 | Autocomplete endpoint + typo tolerance |
| 4 | Basic search analytics (query logging, latency tracking) |

### Month 6: MVP Launch

| Week | Deliverables |
|---|---|
| 1-2 | Admin dashboard (Next.js) — content editor + media library |
| 2-3 | Webhook system (create, deliver, retry, log) |
| 3-4 | Documentation (REST API, GraphQL, SDKs) |
| 4 | Launch: Blog post, Hacker News, Product Hunt |

---

## 3. Production Roadmap (Months 7-18)

### Months 7-9: Platform Hardening

```
- Multi-region deployment (Africa, Europe, NA — 3 regions)
- PostgreSQL read replicas + PgBouncer connection pooling
- Search cluster sharding (50 tenants per shard)
- Advanced RBAC (custom roles via admin UI)
- Comprehensive audit logging
- Rate limiting & abuse protection
- SOC 2 preparation (policies, controls, evidence collection)
```

### Months 10-12: White-Label & Agency

```
- Custom domains (auto-provisioning, SSL, routing)
- White-label admin dashboard (branding injection)
- Custom login pages (per agency)
- Agency reseller accounts (multi-tenant management)
- Tenant billing integration (Stripe)
- Custom email templates (per tenant)
- Usage analytics dashboard (per tenant)
```

### Months 13-15: Advanced Features

```
- Multi-step content approval workflows (state machine)
- Scheduled publishing (cron-based, timezone-aware)
- Content localization (i18n — locales, translations, fallback)
- Video storage & HLS transcoding (FFmpeg worker)
- Advanced image transformations (face detection, smart crop)
- Shopify connector (webhook sync + initial import)
- WooCommerce connector (REST API sync)
- CSV import (batch upload products, mapping UI)
```

### Months 16-18: Scale & Polish

```
- Asia-Pacific region (Tokyo, Singapore, Sydney)
- Middle East & South America regions
- Advanced search analytics (trends, CTR, A/B testing)
- AI-assisted content generation (GPT integration)
- Visual Canvas editor (drag-and-drop, component-based)
- Enterprise SSO (SAML, OIDC, SCIM)
- Custom reporting (exportable dashboards, scheduled reports)
- API rate limit increase for Enterprise
```

---

## 4. Risks and Mitigation Plan

### Technical Risks

| Risk | Probability | Impact | Mitigation |
|---|---|---|---|
| **Search quality insufficient for e-commerce** | Medium | High | Start with Meilisearch; invest early in typo tolerance, ranking tuning, and synonym management. Build query rewriting layer from day 1. Have Typesense as fallback. |
| **Multitenant "noisy neighbor"** | High | Medium | Connection pooling per tenant group, CPU/memory limits in K8s, query timeout enforcement, dedicated shards for large tenants. Monitor and auto-isolate. |
| **PostgreSQL scaling limits at 5K tenants** | Medium | High | Row-level RLS works to 10K+ tenants. Prepare sharding strategy (Citus) from month 6. Use read replicas aggressively. Index tuning quarterly. |
| **Preview rendering slow for complex pages** | Medium | Medium | Edge-rendered previews (Cloudflare Workers), stream SSR responses, cache rendered preview HTML with short TTL. Progressive rendering. |
| **CDN cold starts for new tenants** | Low | Medium | Pre-warm cache for known content on tenant creation. Use Cloudflare Argo Smart Routing. Stale-while-revalidate headers. |
| **Assumed consistency issues with R2** | Low | Medium | R2 is eventually consistent. Use cache headers to mitigate. For critical operations, confirm via HEAD request after upload. |
| **Single point of failure in search cluster** | Medium | High | Multi-node search cluster from day 1. Automatic failover. Read replicas for query traffic. Cross-region replication. |

### Business Risks

| Risk | Probability | Impact | Mitigation |
|---|---|---|---|
| **Competitor drops price** | Medium | High | Differentiate on integration (CMS + search bundled), not price alone. Build switching costs (SDKs, content model migration tools). |
| **Slow initial adoption** | Medium | Medium | Focus on 1-2 verticals (real estate, e-commerce). Build reference implementations. Free tier with generous limits. |
| **Churn from poor search quality** | Medium | High | Continuous search quality monitoring. Zero-result rate alert. Manual ranking review process. Customer success team for top tenants. |
| **Security breach affecting multiple tenants** | Low | Critical | Defense-in-depth. RLS enforced at DB level (not just app). Regular penetration testing. SOC 2. Incident response plan. |
| **Data privacy regulations (GDPR)** | Low | Medium | GDPR built-in from day 1 (data portability, right to deletion, consent management). Appoint DPO. DPA terms in contract. |
| **Hiring delays** | Medium | Medium | Prioritize critical hires: Senior backend (TypeScript/Go), Search engineer, DevOps. Use contractors for frontend work. |

### Architectural Risks

| Risk | Probability | Impact | Mitigation |
|---|---|---|---|
| **Underestimating search complexity** | Medium | High | Dedicated search engineer from month 1. Start with Meilisearch for speed. Invest in search quality testing framework. |
| **Over-engineering before PMF** | High | Medium | Ship MVP with bare minimum (Meilisearch, single region, basic RBAC). Add complexity only when customers demand it. |
| **Technology lock-in** | Low | Medium | Abstract infrastructure layer (object storage, CDN, search engine). Each behind an interface that can be swapped. |
| **Database migration pain** | Medium | Medium | Use expand-migrate-contract pattern. Never do destructive migrations. Test all migrations on staging + DB clone. |

### Operational Risks

| Risk | Probability | Impact | Mitigation |
|---|---|---|---|
| **Production incident without runbook** | High | Low | Write runbooks as part of feature development. GameDay exercises monthly. Postmortem culture. |
| **Secrets leak** | Low | Critical | Secrets never in code. Vault + external-secrets-operator. Pre-commit hooks (trufflehog). Rotation policy. |
| **Backup failure** | Low | Critical | Automated backup verification weekly. Restore drills monthly. Multi-region backup storage. |
| **Dependency vulnerability** | Medium | High | Dependabot + Renovate. Weekly dependency audit. Snyk/Trivy in CI pipeline. SBOM generation. |

---

## 5. Recommended Technology Stack (Summary)

| Category | Technology | Choice Rationale |
|---|---|---|
| **API Framework** | TypeScript + Fastify | Type safety, fast, plugin ecosystem, good DX |
| **GraphQL** | GraphQL Yoga + Pothos | Schema-first, subscription support, code-first |
| **Background Jobs** | Bull + Redis | Simple, durable, built-in retries, dashboard |
| **Auth** | JWT (RS256) + OAuth2 + OIDC | Stateless, standard, SSO support |
| **Primary DB** | PostgreSQL 16 + RLS | MVCC, JSONB, extensions, RLS for multi-tenancy |
| **Cache** | Redis 7 | Sub-ms latency, streams, sorted sets |
| **Object Storage** | Cloudflare R2 | S3-compatible, zero egress fees, global |
| **CDN** | Cloudflare | 330+ PoPs, image optimization, DDoS protection |
| **Search Kernel** | Meilisearch → Tantivy (Rust) | Fast MVP → custom control at scale |
| **Search Query** | Go (custom proxy) | Performance, multi-tenant isolation |
| **Media Processing** | Go + libvips | 10-50x faster than Sharp, memory efficient |
| **Video Processing** | FFmpeg + Go worker | Mature, format-complete |
| **Admin Panel** | Next.js 14 (App Router) | SSR, RSC, draft mode, edge rendering |
| **Orchestration** | Kubernetes (EKS/GKE) | Industry standard, auto-scaling, service mesh |
| **Service Mesh** | Linkerd | Lightweight, mTLS, observability |
| **Infra as Code** | Terraform + Pulumi | State management, multi-cloud |
| **CI/CD** | GitHub Actions + ArgoCD | GitOps, automated, audit trail |
| **Observability** | OpenTelemetry + Grafana + Loki + Tempo + Prometheus | Open standard, unified, scalable |
| **Secrets** | HashiCorp Vault | Dynamic secrets, rotation, audit |
| **Email** | Resend / SendGrid | Transactional + marketing emails |
| **Billing** | Stripe | Mature, global, subscriptions |
| **Search Analytics** | ClickHouse (Phase 2) | Columnar, fast aggregations |
| **Feature Flags** | LaunchDarkly / Flagsmith | Gradual rollouts, A/B testing |
