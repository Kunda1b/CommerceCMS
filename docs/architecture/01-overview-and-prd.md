# CommerceCMS — Product Overview & PRD

## 1. Product Vision

CommerceCMS is a SaaS platform that unifies **Headless Content Management**, **Media CDN**, and **Hosted Search** into a single, multi-tenant platform. It targets small to mid-market e-commerce merchants, real estate companies, marketing agencies, universities, and government organizations who need a simple, predictable platform without the complexity of stitching together multiple vendors.

### Core Value Propositions

| Capability | Problem Solved | CommerceCMS Approach |
|---|---|---|
| Unified CMS + Search | Stitching Contentful + Algolia is expensive and complex | Single platform, single API, single contract |
| Simple pricing | Contentful and Algolia bill per API call/record | Flat per-tenant pricing with predictable overages |
| Preview workflows | Sanity has good previews but no search; Contentful has neither | Built-in preview + draft search indexing |
| Multi-tenant by design | Agencies manage dozens of clients | One dashboard, isolated tenants, white-label ready |
| African/European hosting | Latency from US-only CDNs | Phase 1: Africa + Europe + NA regions |

### Target Customers

1. **Real Estate Companies** — Property listings, virtual tours, agent portals, neighborhood content
2. **Marketing Agencies** — Multi-client management, white-label dashboards, campaign content
3. **E-commerce Merchants** — Product catalogs, search, category pages, promotions
4. **Universities** — Course catalogs, faculty profiles, news, event management
5. **Government Organizations** — Public information portals, document management, multilingual content

### User Personas

| Persona | Role | Primary Needs |
|---|---|---|
| **Content Editor** | Non-technical | Rich text editor, drag-and-drop, preview, scheduling |
| **Developer** | Integrator | REST/GraphQL APIs, SDKs, webhooks, CI/CD integration |
| **Admin** | Platform manager | User management, billing, tenant config, analytics |
| **Agency Owner** | Reseller | White-label, multi-tenant dashboard, custom domains, billing |

---

## 2. Competitor Analysis

### Contentful

| Aspect | Assessment |
|---|---|
| **Strengths** | Mature API, rich ecosystem, enterprise trust, strong content modeling |
| **Weaknesses** | Expensive at scale ($879/mo for Team plan), preview requires Enterprise ($4,590/mo), no built-in search, complex pricing |
| **Lessons** | Content modeling API design, graphQL layer, webhook system |
| **Exploit** | Price-sensitive agencies and mid-market merchants who outgrow Starter but can't afford Team |

### Sanity

| Aspect | Assessment |
|---|---|
| **Strengths** | Real-time collaboration, GROQ queries, excellent preview, generous free tier |
| **Weaknesses** | No built-in search, data egress costs, complex pricing (per-project), weak CDN |
| **Lessons** | Preview workflow design, real-time editing, custom asset pipeline |
| **Exploit** | Users frustrated by unpredictable data egress bills, need for separate search provider |

### Storyblok

| Aspect | Assessment |
|---|---|
| **Strengths** | Visual editor, component-based content, excellent DX, live preview |
| **Weaknesses** | Expensive preview on lower tiers, limited API flexibility, no search |
| **Lessons** | Visual editor paradigms (Visual Canvas), component library concept |
| **Exploit** | Markets where visual editing is critical but budget is constrained |

### Algolia

| Aspect | Assessment |
|---|---|
| **Strengths** | Blazing fast search, typo tolerance, faceting, analytics, instantsearch UI |
| **Weaknesses** | Very expensive at scale ($1.50/1K records, $2.25/10K searches), record size limits (10KB), complex pricing |
| **Lessons** | Search API design, ranking rules, synonym management, instantsearch widget system |
| **Exploit** | E-commerce merchants paying $200+/mo for basic search that could be bundled with CMS |

### Typesense

| Aspect | Assessment |
|---|---|
| **Strengths** | Self-hosted, fast, typo-tolerant, simple API, no record size limits |
| **Weaknesses** | No managed cloud (Cloud is new/small), no analytics, no instantsearch widgets |
| **Lessons** | Simplicity of API, typo-tolerance algorithm, filtering approach |
| **Exploit** | Users who want Typesense's performance but with managed infrastructure + analytics |

### Meilisearch

| Aspect | Assessment |
|---|---|
| **Strengths** | Fast, easy setup, great DX, instantsearch, auto-complete |
| **Weaknesses** | Limited faceting, no multi-tenant by default, weaker analytics |
| **Lessons** | Developer experience, search-as-you-type, index management API |
| **Exploit** | Users needing more sophisticated faceting, multi-tenant isolation, and analytics |

### Differentiation Summary

| Differentiator | CommerceCMS | Competitors |
|---|---|---|
| CMS + Search bundled | Yes | No (separate vendors) |
| Multi-tenant by design | Yes | Contentful (spaces), others (per-project) |
| Flat, predictable pricing | Yes | Per-record, per-API-call, per-project |
| Preview + Draft Search | Yes | Partial (Sanity has preview, no draft search) |
| Africa hosting (Phase 1) | Yes | Mostly US/Europe |
| White-label agency model | Built-in | Add-on or absent |

---

## 3. MVP Roadmap (Phase 1 — Months 1–6)

### Month 1: Foundation
- Core API service (Go/TypeScript)
- Authentication (JWT + OAuth2)
- PostgreSQL with RLS-based multi-tenancy
- Tenant provisioning API
- Basic RBAC (admin, editor, viewer)

### Month 2: Content Management
- Content type builder (JSON schema)
- CRUD content entries API
- Rich text editor integration
- GraphQL query layer
- Version history (basic)

### Month 3: Media CDN (Alpha)
- Image upload API
- S3/R2 storage backend
- On-the-fly image transformations
- CDN delivery (Cloudflare)
- Basic tenant quotas

### Month 4: Preview Workflows
- Draft/preview API with auth tokens
- Expiring shareable preview links
- Password-protected previews
- Next.js draft mode SDK
- SSG revalidation webhook

### Month 5: Search (Alpha)
- Custom search service (based on Tantivy/Bleve/Meilisearch)
- Full-text search API
- Typo tolerance
- Faceted search
- Autocomplete
- Index management per tenant

### Month 6: MVP Launch
- Admin dashboard (Next.js)
- Content editor UI
- Media library UI
- Search analytics (basic)
- Webhook system
- Documentation & SDKs

### MVP Exclusions (Phase 1)
- White-label (Phase 2)
- Multi-step approval workflows (Phase 2)
- Video transcoding (Phase 2)
- Advanced analytics (Phase 2)
- Shopify/WooCommerce integrations (Phase 2)

---

## 4. Production Roadmap (Phase 2 — Months 7–18)

### Months 7–9: Platform Hardening
- Multi-region deployment (Africa, Europe, North America)
- Read replicas for content API
- Search cluster sharding
- Advanced RBAC (custom roles)
- Audit logging
- Rate limiting & abuse protection

### Months 10–12: White-Label & Agency
- Custom domains per tenant
- White-label admin dashboard
- Custom login screens
- Agency reseller accounts
- Tenant billing integration
- Custom email templates

### Months 13–15: Advanced Features
- Multi-step content approval workflows
- Scheduled publishing
- Content localization (i18n)
- Video storage & transcoding
- Advanced image transformations
- Shopify/WooCommerce connectors

### Months 16–18: Scale & Polish
- Asia-Pacific region (Phase 2 geography)
- Middle East & South America
- Advanced search analytics
- A/B testing for content
- AI-assisted content generation
- Enterprise SSO (SAML, OIDC)

---

## 5. Pricing Strategy

### Tier Model (per tenant/month)

| Tier | Price | CMS | Media | Search | Users |
|---|---|---|---|---|---|
| **Starter** | $29 | 5 content types | 1GB | 1K records | 3 users |
| **Growth** | $99 | 20 content types | 10GB | 10K records | 10 users |
| **Business** | $299 | Unlimited | 50GB | 50K records | 50 users |
| **Enterprise** | Custom | Unlimited | Custom | Custom | Unlimited |

### Competitive Positioning

- **vs Contentful Starter ($300/mo)**: CommerceCMS Starter at $29/mo + bundled search
- **vs Algolia Growth ($450/mo)**: CommerceCMS Business at $299/mo includes CMS + search
- **vs Sanity + Algolia**: Single vendor, predictable pricing, no data egress
- **Agency tier**: 20% discount on volume, white-label at Enterprise tier

---

## 6. Risks and Mitigation

| Risk | Impact | Probability | Mitigation |
|---|---|---|---|
| Search quality insufficient | High | Medium | Start with Meilisearch kernel, invest early in typo-tolerance and ranking tuning |
| Multi-tenant noise | Medium | High | RLS + connection pooling per tenant group, strict query timeout, rate limiting |
| CDN cold starts | Medium | Medium | Warm cache strategy, pre-warm for known content, multi-region edge |
| Database contention | High | Medium | Read replicas, connection pooling (PgBouncer), sharding preparation |
| Preview latency | Medium | Low | Edge-rendered previews, cached draft versions, streaming responses |
| Competitor price war | High | Low | Differentiation through integration (not competing on price alone) |
| Single-region outage | High | Medium | Multi-region from Phase 1 (3 regions), DNS failover, global load balancer |
| Tenant data leakage | Critical | Low | RLS enforced at DB + API layer, penetration testing, SOC 2 preparation |
