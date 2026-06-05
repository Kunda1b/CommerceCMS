# Database Design & Multi-Tenant Data Model

## 1. Multi-Tenancy Strategy

### Approach: Row-Level Isolation with PostgreSQL RLS

We use a **shared database, shared schema** model with tenant isolation enforced at two layers:

1. **Application layer**: Every query includes `WHERE tenant_id = ?`
2. **Database layer**: PostgreSQL Row-Level Security (RLS) as a defense-in-depth guarantee

### Why Not Database-Per-Tenant or Schema-Per-Tenant?

| Approach | Pros | Cons |
|---|---|---|
| Database-per-tenant | Strongest isolation, easy backup/restore | Expensive at 5K tenants, complex migrations, no cross-tenant analytics |
| Schema-per-tenant | Good isolation, shared connection pool | Migration complexity at scale, schema cache pressure, PostgreSQL limit (~32K schemas) |
| **Row-level (chosen)** | Simple migrations, single schema, efficient at scale, cross-tenant ops possible | Must be vigilant about RLS, requires indexed tenant_id everywhere |

### RLS Implementation

```sql
-- Enable RLS on all tenant-scoped tables
ALTER TABLE content_types ENABLE ROW LEVEL SECURITY;
ALTER TABLE content_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE media_assets ENABLE ROW LEVEL SECURITY;
-- ... etc

-- Create a single policy per table
CREATE POLICY tenant_isolation ON content_entries
  FOR ALL
  USING (tenant_id = current_setting('app.tenant_id')::UUID);

-- Set tenant context per session
-- SET app.tenant_id = 'tenant-uuid-here';
```

### Tenant Resolution Flow

1. Request comes to API Gateway → extract tenant from hostname (tenant.cmccms.com) or header
2. Gateway validates tenant is active and not suspended
3. Gateway sets `X-Tenant-ID` header for downstream services
4. Each service sets `app.tenant_id` on the PostgreSQL session
5. RLS policies automatically filter all queries

---

## 2. Database Schema

### Core Tables

```sql
-- ========================================
-- TENANT DOMAIN
-- ========================================

CREATE TABLE tenants (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    slug            VARCHAR(64) UNIQUE NOT NULL,        -- URL-safe identifier
    name            VARCHAR(255) NOT NULL,
    plan            VARCHAR(32) NOT NULL DEFAULT 'starter', -- starter|growth|business|enterprise
    status          VARCHAR(16) NOT NULL DEFAULT 'active',  -- active|suspended|trial|cancelled
    settings        JSONB NOT NULL DEFAULT '{}',             -- tenant-wide settings
    domains         JSONB NOT NULL DEFAULT '[]',             -- custom domains array
    branding        JSONB NOT NULL DEFAULT '{}',             -- white-label branding config
    quota_media     BIGINT NOT NULL DEFAULT 1073741824,      -- 1GB default
    quota_search    INTEGER NOT NULL DEFAULT 1000,           -- 1K records default
    quota_users     INTEGER NOT NULL DEFAULT 3,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE tenant_regions (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id       UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    region          VARCHAR(32) NOT NULL,              -- 'africa' | 'europe' | 'na' | 'apac' ...
    active          BOOLEAN NOT NULL DEFAULT TRUE,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_tenant_regions_tenant ON tenant_regions(tenant_id);

-- ========================================
-- AUTH & USERS
-- ========================================

CREATE TABLE users (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email           VARCHAR(255) UNIQUE NOT NULL,
    password_hash   VARCHAR(255) NOT NULL,
    name            VARCHAR(255) NOT NULL,
    avatar_url      VARCHAR(512),
    mfa_enabled     BOOLEAN NOT NULL DEFAULT FALSE,
    mfa_secret      VARCHAR(255),
    is_superadmin   BOOLEAN NOT NULL DEFAULT FALSE,    -- platform-level admin
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE tenant_users (
    tenant_id       UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role_id         UUID NOT NULL REFERENCES roles(id),
    status          VARCHAR(16) NOT NULL DEFAULT 'active', -- active|invited|disabled
    invited_at      TIMESTAMPTZ,
    joined_at       TIMESTAMPTZ,
    PRIMARY KEY (tenant_id, user_id)
);

-- ========================================
-- RBAC
-- ========================================

CREATE TABLE roles (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id       UUID REFERENCES tenants(id) ON DELETE CASCADE, -- NULL = system role
    name            VARCHAR(64) NOT NULL,
    description     VARCHAR(512),
    is_system       BOOLEAN NOT NULL DEFAULT FALSE,    -- system roles cannot be deleted
    permissions     JSONB NOT NULL,                     -- array of permission strings
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
-- System roles: admin, editor, reviewer, viewer (tenant_id = NULL)

CREATE TABLE permissions (
    resource        VARCHAR(64) NOT NULL,  -- content:entry, media:asset, search:index, tenant:settings
    action          VARCHAR(32) NOT NULL,  -- create, read, update, delete, publish, approve, manage
    description     VARCHAR(255),
    PRIMARY KEY (resource, action)
);

-- ========================================
-- CONTENT TYPES (Content Modeling)
-- ========================================

CREATE TABLE content_types (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id       UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    slug            VARCHAR(64) NOT NULL,               -- e.g. 'blog_post', 'product'
    name            VARCHAR(128) NOT NULL,              -- e.g. 'Blog Post', 'Product'
    description     TEXT,
    schema          JSONB NOT NULL,                     -- field definitions array
    settings        JSONB NOT NULL DEFAULT '{}',         -- workflow, preview settings
    is_archived     BOOLEAN NOT NULL DEFAULT FALSE,
    version         INTEGER NOT NULL DEFAULT 1,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (tenant_id, slug)
);
CREATE INDEX idx_content_types_tenant ON content_types(tenant_id);

-- schema JSONB structure:
-- [
--   {
--     "id": "field-uuid",
--     "name": "title",
--     "type": "text",
--     "required": true,
--     "localized": true,
--     "validations": [{ "maxLength": 120 }]
--   },
--   {
--     "id": "field-uuid",
--     "name": "body",
--     "type": "rich-text",
--     "required": true
--   },
--   {
--     "id": "field-uuid",
--     "name": "featured_image",
--     "type": "media",
--     "required": false
--   },
--   {
--     "id": "field-uuid",
--     "name": "categories",
--     "type": "reference",
--     "references": "category",
--     "multiple": true
--   }
-- ]

-- ========================================
-- CONTENT ENTRIES
-- ========================================

CREATE TYPE content_status AS ENUM (
    'draft', 'in_review', 'changes_requested', 'approved', 'published', 'archived', 'scheduled'
);

CREATE TABLE content_entries (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id       UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    content_type_id UUID NOT NULL REFERENCES content_types(id),
    locale          VARCHAR(10) NOT NULL DEFAULT 'en',
    slug            VARCHAR(255),
    title           VARCHAR(512),
    status          content_status NOT NULL DEFAULT 'draft',
    fields          JSONB NOT NULL DEFAULT '{}',          -- actual content values
    search_skip     BOOLEAN NOT NULL DEFAULT FALSE,       -- exclude from search index
    published_at    TIMESTAMPTZ,
    scheduled_at    TIMESTAMPTZ,
    created_by      UUID NOT NULL REFERENCES users(id),
    updated_by      UUID REFERENCES users(id),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_content_entries_tenant ON content_entries(tenant_id);
CREATE INDEX idx_content_entries_type ON content_entries(content_type_id);
CREATE INDEX idx_content_entries_status ON content_entries(status);
CREATE INDEX idx_content_entries_published ON content_entries(tenant_id, content_type_id)
    WHERE status = 'published';
-- GIN index for full-text search on fields
CREATE INDEX idx_content_entries_fields ON content_entries USING GIN (fields jsonb_path_ops);

-- ========================================
-- VERSION HISTORY
-- ========================================

CREATE TABLE content_versions (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    entry_id        UUID NOT NULL REFERENCES content_entries(id) ON DELETE CASCADE,
    tenant_id       UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    version_number  INTEGER NOT NULL,
    fields          JSONB NOT NULL,
    status          content_status NOT NULL,
    created_by      UUID NOT NULL REFERENCES users(id),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (entry_id, version_number)
);
CREATE INDEX idx_content_versions_entry ON content_versions(entry_id);

-- ========================================
-- LOCALIZATION
-- ========================================

CREATE TABLE content_localizations (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    entry_id        UUID NOT NULL REFERENCES content_entries(id) ON DELETE CASCADE,
    tenant_id       UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    locale          VARCHAR(10) NOT NULL,
    fields          JSONB NOT NULL,
    status          content_status NOT NULL DEFAULT 'draft',
    published_at    TIMESTAMPTZ,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (entry_id, locale)
);

-- ========================================
-- MEDIA ASSETS
-- ========================================

CREATE TABLE media_assets (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id       UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    filename        VARCHAR(512) NOT NULL,
    original_name   VARCHAR(512) NOT NULL,
    mime_type       VARCHAR(127) NOT NULL,
    size_bytes      BIGINT NOT NULL,
    width           INTEGER,
    height          INTEGER,
    duration_secs   DOUBLE PRECISION,                   -- for video
    storage_key     VARCHAR(1024) NOT NULL,              -- path in R2/S3
    cdn_url         VARCHAR(1024),
    alt_text        VARCHAR(512),
    tags            TEXT[],
    folder          VARCHAR(512) DEFAULT '/',
    is_archived     BOOLEAN NOT NULL DEFAULT FALSE,
    metadata        JSONB NOT NULL DEFAULT '{}',          -- EXIF, auto-tags, etc.
    uploaded_by     UUID NOT NULL REFERENCES users(id),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_media_assets_tenant ON media_assets(tenant_id);
CREATE INDEX idx_media_assets_mime ON media_assets(mime_type);
CREATE INDEX idx_media_assets_tags ON media_assets USING GIN (tags);

-- ========================================
-- WORKFLOWS & APPROVALS
-- ========================================

CREATE TABLE approval_workflows (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id       UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    content_type_id UUID NOT NULL REFERENCES content_types(id),
    name            VARCHAR(128) NOT NULL,
    steps           JSONB NOT NULL,                      -- ordered array of step definitions
    is_active       BOOLEAN NOT NULL DEFAULT TRUE,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
-- steps JSONB:
-- [
--   { "name": "Editor Review", "assignee_role": "editor", "order": 1 },
--   { "name": "Manager Approval", "assignee_role": "manager", "order": 2 },
--   { "name": "Publish", "assignee_role": "publisher", "order": 3 }
-- ]

CREATE TABLE approval_requests (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id       UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    entry_id        UUID NOT NULL REFERENCES content_entries(id),
    workflow_id     UUID NOT NULL REFERENCES approval_workflows(id),
    current_step    INTEGER NOT NULL DEFAULT 1,
    status          VARCHAR(16) NOT NULL DEFAULT 'pending', -- pending|approved|rejected|cancelled
    requested_by    UUID NOT NULL REFERENCES users(id),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE approval_step_results (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    request_id      UUID NOT NULL REFERENCES approval_requests(id),
    step_order      INTEGER NOT NULL,
    assignee_id     UUID REFERENCES users(id),
    status          VARCHAR(16) NOT NULL,                  -- pending|approved|rejected|skipped
    comment         TEXT,
    decided_at      TIMESTAMPTZ,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ========================================
-- SCHEDULED PUBLISHING
-- ========================================

CREATE TABLE publish_schedule (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id       UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    entry_id        UUID NOT NULL REFERENCES content_entries(id),
    action          VARCHAR(16) NOT NULL,                  -- publish|archive|unpublish
    scheduled_at    TIMESTAMPTZ NOT NULL,
    executed_at     TIMESTAMPTZ,
    status          VARCHAR(16) NOT NULL DEFAULT 'pending', -- pending|executed|failed|cancelled
    created_by      UUID NOT NULL REFERENCES users(id),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_publish_schedule_pending ON publish_schedule(scheduled_at, status)
    WHERE status = 'pending';

-- ========================================
-- WEBHOOKS
-- ========================================

CREATE TABLE webhooks (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id       UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    name            VARCHAR(128) NOT NULL,
    url             VARCHAR(1024) NOT NULL,
    secret          VARCHAR(255),                         -- for HMAC signature
    events          TEXT[] NOT NULL,                       -- ['content.published', 'content.created']
    headers         JSONB NOT NULL DEFAULT '{}',
    is_active       BOOLEAN NOT NULL DEFAULT TRUE,
    retry_count     INTEGER NOT NULL DEFAULT 3,
    timeout_ms      INTEGER NOT NULL DEFAULT 5000,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_webhooks_tenant ON webhooks(tenant_id);

CREATE TABLE webhook_deliveries (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    webhook_id      UUID NOT NULL REFERENCES webhooks(id),
    tenant_id       UUID NOT NULL REFERENCES tenants(id),
    event           VARCHAR(64) NOT NULL,
    payload         JSONB NOT NULL,
    status          VARCHAR(16) NOT NULL,                  -- success|failed|retrying
    response_code   INTEGER,
    response_body   TEXT,
    attempts        INTEGER NOT NULL DEFAULT 1,
    next_retry_at   TIMESTAMPTZ,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ========================================
-- PREVIEW SESSIONS
-- ========================================

CREATE TABLE preview_sessions (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id       UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    entry_id        UUID REFERENCES content_entries(id),
    token           VARCHAR(128) UNIQUE NOT NULL,
    password_hash   VARCHAR(255),                         -- optional password protection
    expires_at      TIMESTAMPTZ,
    max_views       INTEGER,
    view_count      INTEGER NOT NULL DEFAULT 0,
    created_by      UUID NOT NULL REFERENCES users(id),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_preview_sessions_token ON preview_sessions(token);

-- ========================================
-- SEARCH INDEX MANAGEMENT
-- ========================================

CREATE TABLE search_indexes (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id       UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    name            VARCHAR(128) NOT NULL,
    source_type     VARCHAR(32) NOT NULL,                  -- content_type|shopify|woocommerce|csv|custom
    source_config   JSONB NOT NULL DEFAULT '{}',            -- connector configuration
    settings        JSONB NOT NULL DEFAULT '{}',            -- searchable attrs, filterable attrs, ranking rules
    document_count  INTEGER NOT NULL DEFAULT 0,
    last_synced_at  TIMESTAMPTZ,
    is_active       BOOLEAN NOT NULL DEFAULT TRUE,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_search_indexes_tenant ON search_indexes(tenant_id);

-- ========================================
-- SEARCH SYNONYMS
-- ========================================

CREATE TABLE search_synonyms (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id       UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    index_id        UUID NOT NULL REFERENCES search_indexes(id),
    synonyms        TEXT[] NOT NULL,                       -- ['laptop', 'notebook', 'ultrabook']
    type            VARCHAR(16) NOT NULL DEFAULT 'one_way', -- one_way|multi_way
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ========================================
-- SEARCH ANALYTICS
-- ========================================

CREATE TABLE search_queries (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id       UUID NOT NULL REFERENCES tenants(id),
    index_id        UUID REFERENCES search_indexes(id),
    query           TEXT NOT NULL,
    filters         JSONB,
    results_count   INTEGER NOT NULL DEFAULT 0,
    latency_ms      INTEGER NOT NULL,
    user_agent      VARCHAR(512),
    session_id      VARCHAR(128),
    clicked_result  UUID,                                  -- document ID if clicked
    position        INTEGER,                               -- click position
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_search_queries_tenant_date ON search_queries(tenant_id, created_at);
-- Partition by month for performance at scale
-- CREATE TABLE search_queries (...) PARTITION BY RANGE (created_at);

-- ========================================
-- AUDIT LOG
-- ========================================

CREATE TABLE audit_logs (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id       UUID NOT NULL REFERENCES tenants(id),
    user_id         UUID REFERENCES users(id),
    action          VARCHAR(64) NOT NULL,                  -- 'content.create', 'content.publish', etc.
    resource_type   VARCHAR(32) NOT NULL,                  -- 'content_entry', 'media_asset', etc.
    resource_id     UUID,
    metadata        JSONB NOT NULL DEFAULT '{}',            -- diff, previous values, IP, etc.
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_audit_logs_tenant ON audit_logs(tenant_id);
CREATE INDEX idx_audit_logs_created ON audit_logs(created_at);
-- Partition by month

-- ========================================
-- BILLING
-- ========================================

CREATE TABLE tenant_billing (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id       UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    stripe_customer_id VARCHAR(128),
    stripe_subscription_id VARCHAR(128),
    plan            VARCHAR(32) NOT NULL,
    status          VARCHAR(16) NOT NULL DEFAULT 'active', -- active|past_due|canceled|trialing
    current_period_start TIMESTAMPTZ,
    current_period_end   TIMESTAMPTZ,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (tenant_id)
);
```

---

## 3. Indexing Strategy

### Critical Indexes

| Table | Index | Type | Rationale |
|---|---|---|---|
| content_entries | `(tenant_id, content_type_id, status)` | B-tree | Primary access pattern: "show me all published products for tenant X" |
| content_entries | `fields` | GIN (jsonb_path_ops) | Full-text search across content fields |
| content_entries | `(tenant_id, slug)` | B-tree | Slug-based lookups: "find this page by slug" |
| media_assets | `(tenant_id, mime_type)` | B-tree | Filter media by type |
| search_queries | `(tenant_id, created_at)` | B-tree | Tenant analytics queries |
| audit_logs | `(tenant_id, created_at)` | B-tree | Tenant audit trail |
| publish_schedule | `(scheduled_at, status)` | B-tree (partial) | Find pending schedules (partial index on `WHERE status = 'pending'`) |

### Partitioning Strategy

| Table | Strategy | Rationale |
|---|---|---|
| search_queries | Monthly RANGE | Append-heavy, time-range queries, easy archival |
| audit_logs | Monthly RANGE | Append-heavy, retention policies, easy archival |
| content_versions | By entry_id (referential) | Attached to parent entry, loaded together |

---

## 4. Connection Pooling

```
┌───────────────┐     ┌───────────────┐     ┌───────────────┐
│  API Service  │────▶│  PgBouncer    │────▶│  PostgreSQL   │
│  (pool: 20)   │     │  (pool: 200)  │     │  (max_conns)  │
└───────────────┘     └───────────────┘     └───────────────┘
```

- **PgBouncer mode**: Transaction pooling (not session) — SET statements for RLS wrapped in transactions
- **Tenant routing**: Optionally route specific tenants to specific PgBouncer pools to prevent noisy-neighbor

### Connection Scaling

```
Tenants  │  API Replicas  │  PgBouncer Pool  │  PostgreSQL max_conns
─────────┼────────────────┼──────────────────┼─────────────────────
1-100    │       2        │       50         │         50
100-1000 │       5        │      150         │        150
1000-5000│      15        │      500         │        400 (with replica reads)
```

---

## 5. Migration Strategy

- **Tool**: Flyway (Java) or Atlas (Go) — versioned, repeatable migrations
- **Process**:
  1. Migration files: `V001__create_tenants.sql`, `V002__add_content_types.sql`, etc.
  2. Applied automatically in CI/CD pipeline
  3. Backward-compatible changes only (no destructive migrations in production)
  4. Zero-downtime deploys with expand-migrate-contract pattern

### Zero-Downtime Migration Pattern

```
Step 1: EXPAND — Add new columns/tables (old code ignores them)
Step 2: MIGRATE — Backfill data (async, offline)
Step 3: DEPLOY — New code uses new schema
Step 4: CONTRACT — Drop old columns (separate migration)
```

---

## 6. Backup & Recovery

### Strategy

- **Full backup**: Daily (pg_dump to R2/S3, encrypted)
- **WAL archiving**: Continuous (PITR — point-in-time recovery)
- **Retention**: 30 days daily, 12 monthly, 3 yearly
- **RPO**: <5 minutes (WAL shipping)
- **RTO**: <1 hour (restore from latest backup + WAL replay)

### Multi-Region

- Primary region: Daily backup stored locally + replicated to secondary region
- Cross-region WAL shipping for hot standby
- Regular restore drills (monthly)
