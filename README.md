# CommerceCMS

Headless CMS + Media CDN + Hosted Search — for multi-tenant e-commerce, real estate, and content platforms.

## Architecture Documentation

```
docs/
├── README.md
├── architecture/
│   ├── 01-overview-and-prd.md          # Product vision, PRD, competitor analysis
│   ├── 02-system-architecture.md        # High-level architecture, service decomposition
│   ├── 03-database-and-multi-tenant.md   # Database design, RLS, multi-tenant model
│   ├── 04-search-architecture.md        # Search engine, indexing, query processing
│   ├── 05-media-cdn.md                  # Media CDN, transformations, video pipeline
│   ├── 06-api-preview-rbac.md           # API spec, preview workflows, RBAC model
│   ├── 07-white-label-infrastructure-ci-cd.md  # White-label, K8s, monitoring, costs
│   └── 08-security-roadmap-risks.md     # Security, roadmaps, risk mitigation
├── database/
│   └── schema.sql                       # Full PostgreSQL schema with RLS
├── api/
│   └── openapi.yaml                     # OpenAPI 3.1 specification
└── infrastructure/
    └── terraform/
        ├── main.tf                      # Terraform sketch (EKS, RDS, Redis, Cloudflare)
        └── variables.tf                 # Terraform variables
```

## Key Decisions

| Decision | Choice | Rationale |
|---|---|---|
| Multi-tenancy | Row-level isolation + RLS | Simple migrations, no schema-per-tenant overhead |
| Search engine | Meilisearch → custom Tantivy | Fast MVP, swap when custom ranking needed |
| Media CDN | Cloudflare R2 + Image Resizing | Zero egress fees, edge transforms |
| Backend | TypeScript (Fastify) + Go | TS for API/GraphQL, Go for perf-critical paths |
| Admin panel | Next.js 14 (App Router) | SSR, draft mode, edge rendering |
| Infrastructure | Kubernetes + Cloudflare | Multi-region, service mesh, mTLS |
| Preview workflows | Token-based SSR + edge rendering | Works with Next.js/Nuxt/Astro draft modes |

## Status

Pre-product — architecture design phase.
