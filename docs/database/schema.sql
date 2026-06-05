-- CommerceCMS Database Schema
-- PostgreSQL 16+ | Multi-tenant with Row-Level Security
-- ============================================================

-- ========================================
-- EXTENSIONS
-- ========================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- ========================================
-- ENUMS
-- ========================================

CREATE TYPE content_status AS ENUM (
    'draft', 'in_review', 'changes_requested', 'approved', 'published', 'archived', 'scheduled'
);

CREATE TYPE tenant_status AS ENUM (
    'active', 'suspended', 'trial', 'cancelled'
);

CREATE TYPE user_status AS ENUM (
    'active', 'invited', 'disabled'
);

CREATE TYPE approval_status AS ENUM (
    'pending', 'approved', 'rejected', 'cancelled'
);

CREATE TYPE webhook_delivery_status AS ENUM (
    'success', 'failed', 'retrying'
);

-- ========================================
-- TENANT DOMAIN
-- ========================================

CREATE TABLE tenants (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    slug            VARCHAR(64) UNIQUE NOT NULL,
    name            VARCHAR(255) NOT NULL,
    plan            VARCHAR(32) NOT NULL DEFAULT 'starter'
                    CHECK (plan IN ('starter', 'growth', 'business', 'enterprise')),
    status          tenant_status NOT NULL DEFAULT 'active',
    settings        JSONB NOT NULL DEFAULT '{}',
    domains         JSONB NOT NULL DEFAULT '[]',
    branding        JSONB NOT NULL DEFAULT '{}',
    quota_media     BIGINT NOT NULL DEFAULT 1073741824,
    quota_bandwidth BIGINT NOT NULL DEFAULT 10737418240,
    quota_search    INTEGER NOT NULL DEFAULT 1000,
    quota_users     INTEGER NOT NULL DEFAULT 3,
    quota_transforms INTEGER NOT NULL DEFAULT 1000,
    features        TEXT[] NOT NULL DEFAULT '{}',
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE tenant_regions (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id       UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    region          VARCHAR(32) NOT NULL,
    active          BOOLEAN NOT NULL DEFAULT TRUE,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (tenant_id, region)
);

CREATE TABLE tenant_billing (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id           UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE UNIQUE,
    stripe_customer_id  VARCHAR(128),
    stripe_subscription_id VARCHAR(128),
    plan                VARCHAR(32) NOT NULL,
    status              VARCHAR(16) NOT NULL DEFAULT 'active',
    current_period_start TIMESTAMPTZ,
    current_period_end  TIMESTAMPTZ,
    trial_end           TIMESTAMPTZ,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE tenant_usage (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id       UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    date            DATE NOT NULL,
    media_storage   BIGINT NOT NULL DEFAULT 0,
    bandwidth_bytes BIGINT NOT NULL DEFAULT 0,
    search_queries  INTEGER NOT NULL DEFAULT 0,
    api_requests    INTEGER NOT NULL DEFAULT 0,
    transforms      INTEGER NOT NULL DEFAULT 0,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (tenant_id, date)
);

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
    mfa_backup_codes TEXT[],
    is_superadmin   BOOLEAN NOT NULL DEFAULT FALSE,
    last_login_at   TIMESTAMPTZ,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE tenant_users (
    tenant_id       UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role_id         UUID NOT NULL,
    status          user_status NOT NULL DEFAULT 'active',
    invited_at      TIMESTAMPTZ,
    joined_at       TIMESTAMPTZ,
    PRIMARY KEY (tenant_id, user_id)
);

CREATE TABLE refresh_tokens (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash      VARCHAR(64) NOT NULL UNIQUE,
    expires_at      TIMESTAMPTZ NOT NULL,
    revoked         BOOLEAN NOT NULL DEFAULT FALSE,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_refresh_tokens_user ON refresh_tokens(user_id);
CREATE INDEX idx_refresh_tokens_expires ON refresh_tokens(expires_at) WHERE revoked = FALSE;

-- ========================================
-- RBAC
-- ========================================

CREATE TABLE permissions (
    resource        VARCHAR(64) NOT NULL,
    action          VARCHAR(32) NOT NULL,
    description     VARCHAR(255),
    PRIMARY KEY (resource, action)
);

-- Seed permissions
INSERT INTO permissions VALUES
    ('content:types', 'create', 'Create content types'),
    ('content:types', 'read', 'View content types'),
    ('content:types', 'update', 'Update content types'),
    ('content:types', 'delete', 'Delete content types'),
    ('content:entries', 'create', 'Create content entries'),
    ('content:entries', 'read', 'View content entries'),
    ('content:entries', 'update', 'Update content entries'),
    ('content:entries', 'delete', 'Delete content entries'),
    ('content:entries', 'publish', 'Publish content entries'),
    ('media:assets', 'create', 'Upload media'),
    ('media:assets', 'read', 'View media'),
    ('media:assets', 'update', 'Update media metadata'),
    ('media:assets', 'delete', 'Delete media'),
    ('search:indexes', 'create', 'Create search indexes'),
    ('search:indexes', 'read', 'View search indexes'),
    ('search:indexes', 'update', 'Update search settings'),
    ('search:indexes', 'delete', 'Delete search indexes'),
    ('search:settings', 'manage', 'Manage search settings (synonyms, ranking)'),
    ('workflow:defs', 'create', 'Create approval workflows'),
    ('workflow:defs', 'read', 'View approval workflows'),
    ('workflow:defs', 'update', 'Update approval workflows'),
    ('workflow:requests', 'create', 'Submit for approval'),
    ('workflow:requests', 'read', 'View approval requests'),
    ('workflow:requests', 'approve', 'Approve/reject content'),
    ('tenant:settings', 'read', 'View tenant settings'),
    ('tenant:settings', 'update', 'Update tenant settings'),
    ('tenant:billing', 'read', 'View billing info'),
    ('users:manage', 'invite', 'Invite users'),
    ('users:manage', 'remove', 'Remove users'),
    ('roles:manage', 'create', 'Create roles'),
    ('roles:manage', 'update', 'Update roles'),
    ('roles:manage', 'delete', 'Delete roles'),
    ('analytics:view', 'read', 'View analytics'),
    ('webhooks:manage', 'create', 'Create webhooks'),
    ('webhooks:manage', 'update', 'Update webhooks'),
    ('webhooks:manage', 'delete', 'Delete webhooks');

CREATE TABLE roles (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id       UUID REFERENCES tenants(id) ON DELETE CASCADE,
    name            VARCHAR(64) NOT NULL,
    description     VARCHAR(512),
    is_system       BOOLEAN NOT NULL DEFAULT FALSE,
    permissions     JSONB NOT NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (tenant_id, name)
);

-- Seed system roles (tenant_id = NULL)
INSERT INTO roles (id, tenant_id, name, description, is_system, permissions) VALUES
    ('00000000-0000-0000-0000-000000000001', NULL, 'admin',
     'Full access to all resources', TRUE,
     '["*:*"]'),
    ('00000000-0000-0000-0000-000000000002', NULL, 'editor',
     'Create and edit content', TRUE,
     '["content:types:read", "content:entries:create", "content:entries:read", "content:entries:update", "content:entries:delete", "media:assets:create", "media:assets:read", "media:assets:update", "media:assets:delete", "search:indexes:read", "workflow:requests:create", "analytics:view:read"]'),
    ('00000000-0000-0000-0000-000000000003', NULL, 'reviewer',
     'Review and approve content', TRUE,
     '["content:entries:read", "workflow:requests:read", "workflow:requests:approve"]'),
    ('00000000-0000-0000-0000-000000000004', NULL, 'publisher',
     'Publish approved content', TRUE,
     '["content:entries:read", "content:entries:publish", "workflow:requests:read", "workflow:requests:approve"]'),
    ('00000000-0000-0000-0000-000000000005', NULL, 'viewer',
     'Read-only access', TRUE,
     '["content:entries:read", "media:assets:read"]');

-- ========================================
-- CONTENT TYPES
-- ========================================

CREATE TABLE content_types (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id       UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    slug            VARCHAR(64) NOT NULL,
    name            VARCHAR(128) NOT NULL,
    description     TEXT,
    schema          JSONB NOT NULL,
    settings        JSONB NOT NULL DEFAULT '{}',
    is_archived     BOOLEAN NOT NULL DEFAULT FALSE,
    version         INTEGER NOT NULL DEFAULT 1,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (tenant_id, slug)
);

CREATE TABLE content_type_fields (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    content_type_id UUID NOT NULL REFERENCES content_types(id) ON DELETE CASCADE,
    name            VARCHAR(64) NOT NULL,
    type            VARCHAR(32) NOT NULL,
    required        BOOLEAN NOT NULL DEFAULT FALSE,
    localized       BOOLEAN NOT NULL DEFAULT FALSE,
    searchable      BOOLEAN NOT NULL DEFAULT TRUE,
    validations     JSONB NOT NULL DEFAULT '[]',
    default_value   JSONB,
    field_order     INTEGER NOT NULL DEFAULT 0,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (content_type_id, name)
);

-- ========================================
-- CONTENT ENTRIES
-- ========================================

CREATE TABLE content_entries (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id       UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    content_type_id UUID NOT NULL REFERENCES content_types(id),
    locale          VARCHAR(10) NOT NULL DEFAULT 'en',
    slug            VARCHAR(255),
    title           VARCHAR(512),
    status          content_status NOT NULL DEFAULT 'draft',
    fields          JSONB NOT NULL DEFAULT '{}',
    search_skip     BOOLEAN NOT NULL DEFAULT FALSE,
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
CREATE INDEX idx_content_entries_tenant_type_status
    ON content_entries(tenant_id, content_type_id, status)
    WHERE status IN ('published', 'draft');
CREATE INDEX idx_content_entries_slug ON content_entries(tenant_id, slug)
    WHERE slug IS NOT NULL;
CREATE INDEX idx_content_entries_fields ON content_entries USING GIN (fields jsonb_path_ops);
CREATE INDEX idx_content_entries_published_at ON content_entries(published_at DESC)
    WHERE status = 'published';

-- Full-text search index (for PostgreSQL FTS fallback)
CREATE INDEX idx_content_entries_fts ON content_entries
    USING GIN (to_tsvector('english', coalesce(title, '') || ' ' || coalesce(fields::text, '')));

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

CREATE INDEX idx_content_versions_entry ON content_versions(entry_id, version_number DESC);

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
    duration_secs   DOUBLE PRECISION,
    storage_key     VARCHAR(1024) NOT NULL,
    cdn_url         VARCHAR(1024),
    alt_text        VARCHAR(512),
    tags            TEXT[],
    folder          VARCHAR(512) NOT NULL DEFAULT '/',
    checksum        VARCHAR(64),
    is_archived     BOOLEAN NOT NULL DEFAULT FALSE,
    metadata        JSONB NOT NULL DEFAULT '{}',
    uploaded_by     UUID NOT NULL REFERENCES users(id),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_media_assets_tenant ON media_assets(tenant_id);
CREATE INDEX idx_media_assets_mime ON media_assets(tenant_id, mime_type);
CREATE INDEX idx_media_assets_folder ON media_assets(tenant_id, folder);
CREATE INDEX idx_media_assets_tags ON media_assets USING GIN (tags);
CREATE INDEX idx_media_assets_created ON media_assets(tenant_id, created_at DESC);

-- ========================================
-- MEDIA TRANSFORMATIONS (Cache)
-- ========================================

CREATE TABLE media_transforms (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    asset_id        UUID NOT NULL REFERENCES media_assets(id) ON DELETE CASCADE,
    tenant_id       UUID NOT NULL REFERENCES tenants(id),
    params          JSONB NOT NULL,
    storage_key     VARCHAR(1024) NOT NULL,
    cdn_url         VARCHAR(1024),
    size_bytes      BIGINT,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (asset_id, params)
);

-- ========================================
-- WORKFLOWS & APPROVALS
-- ========================================

CREATE TABLE approval_workflows (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id       UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    content_type_id UUID NOT NULL REFERENCES content_types(id),
    name            VARCHAR(128) NOT NULL,
    steps           JSONB NOT NULL,
    is_active       BOOLEAN NOT NULL DEFAULT TRUE,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (tenant_id, content_type_id, name)
);

CREATE TABLE approval_requests (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id       UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    entry_id        UUID NOT NULL REFERENCES content_entries(id),
    workflow_id     UUID NOT NULL REFERENCES approval_workflows(id),
    current_step    INTEGER NOT NULL DEFAULT 1,
    status          approval_status NOT NULL DEFAULT 'pending',
    requested_by    UUID NOT NULL REFERENCES users(id),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_approval_requests_entry ON approval_requests(entry_id);
CREATE INDEX idx_approval_requests_tenant_status ON approval_requests(tenant_id, status);

CREATE TABLE approval_step_results (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    request_id      UUID NOT NULL REFERENCES approval_requests(id) ON DELETE CASCADE,
    step_order      INTEGER NOT NULL,
    assignee_id     UUID REFERENCES users(id),
    status          VARCHAR(16) NOT NULL,
    comment         TEXT,
    decided_at      TIMESTAMPTZ,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (request_id, step_order)
);

-- ========================================
-- SCHEDULED PUBLISHING
-- ========================================

CREATE TABLE publish_schedule (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id       UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    entry_id        UUID NOT NULL REFERENCES content_entries(id),
    action          VARCHAR(16) NOT NULL
                    CHECK (action IN ('publish', 'archive', 'unpublish')),
    scheduled_at    TIMESTAMPTZ NOT NULL,
    executed_at     TIMESTAMPTZ,
    status          VARCHAR(16) NOT NULL DEFAULT 'pending'
                    CHECK (status IN ('pending', 'executed', 'failed', 'cancelled')),
    error_message   TEXT,
    created_by      UUID NOT NULL REFERENCES users(id),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_publish_schedule_pending ON publish_schedule(scheduled_at, status)
    WHERE status = 'pending';

-- ========================================
-- PREVIEW SESSIONS
-- ========================================

CREATE TABLE preview_sessions (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id       UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    entry_id        UUID REFERENCES content_entries(id),
    token           VARCHAR(128) UNIQUE NOT NULL,
    password_hash   VARCHAR(255),
    expires_at      TIMESTAMPTZ,
    max_views       INTEGER,
    view_count      INTEGER NOT NULL DEFAULT 0,
    created_by      UUID NOT NULL REFERENCES users(id),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_preview_sessions_token ON preview_sessions(token);
CREATE INDEX idx_preview_sessions_expires ON preview_sessions(expires_at)
    WHERE expires_at IS NOT NULL;

-- ========================================
-- WEBHOOKS
-- ========================================

CREATE TABLE webhooks (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id       UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    name            VARCHAR(128) NOT NULL,
    url             VARCHAR(1024) NOT NULL,
    secret          VARCHAR(255),
    events          TEXT[] NOT NULL,
    headers         JSONB NOT NULL DEFAULT '{}',
    is_active       BOOLEAN NOT NULL DEFAULT TRUE,
    retry_count     INTEGER NOT NULL DEFAULT 3,
    timeout_ms      INTEGER NOT NULL DEFAULT 5000,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_webhooks_tenant ON webhooks(tenant_id);

CREATE TABLE webhook_deliveries (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    webhook_id      UUID NOT NULL REFERENCES webhooks(id) ON DELETE CASCADE,
    tenant_id       UUID NOT NULL REFERENCES tenants(id),
    event           VARCHAR(64) NOT NULL,
    payload         JSONB NOT NULL,
    status          webhook_delivery_status NOT NULL DEFAULT 'retrying',
    response_code   INTEGER,
    response_body   TEXT,
    attempts        INTEGER NOT NULL DEFAULT 1,
    next_retry_at   TIMESTAMPTZ,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_webhook_deliveries_webhook ON webhook_deliveries(webhook_id, created_at DESC);
CREATE INDEX idx_webhook_deliveries_retry ON webhook_deliveries(next_retry_at, status)
    WHERE status = 'retrying';

-- ========================================
-- SEARCH
-- ========================================

CREATE TABLE search_indexes (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id       UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    name            VARCHAR(128) NOT NULL,
    source_type     VARCHAR(32) NOT NULL
                    CHECK (source_type IN ('content_type', 'shopify', 'woocommerce', 'csv', 'custom')),
    source_config   JSONB NOT NULL DEFAULT '{}',
    settings        JSONB NOT NULL DEFAULT '{}',
    document_count  INTEGER NOT NULL DEFAULT 0,
    last_synced_at  TIMESTAMPTZ,
    is_active       BOOLEAN NOT NULL DEFAULT TRUE,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (tenant_id, name)
);

CREATE TABLE search_synonyms (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id       UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    index_id        UUID NOT NULL REFERENCES search_indexes(id) ON DELETE CASCADE,
    synonyms        TEXT[] NOT NULL,
    type            VARCHAR(16) NOT NULL DEFAULT 'one_way'
                    CHECK (type IN ('one_way', 'multi_way')),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_search_synonyms_index ON search_synonyms(index_id);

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
    clicked_id      UUID,
    position        INTEGER,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
) PARTITION BY RANGE (created_at);

CREATE INDEX idx_search_queries_tenant ON search_queries(tenant_id, created_at);

-- Create initial monthly partitions
CREATE TABLE search_queries_2026_06 PARTITION OF search_queries
    FOR VALUES FROM ('2026-06-01') TO ('2026-07-01');
CREATE TABLE search_queries_2026_07 PARTITION OF search_queries
    FOR VALUES FROM ('2026-07-01') TO ('2026-08-01');
CREATE TABLE search_queries_2026_08 PARTITION OF search_queries
    FOR VALUES FROM ('2026-08-01') TO ('2026-09-01');

-- ========================================
-- AUDIT LOG
-- ========================================

CREATE TABLE audit_logs (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id       UUID NOT NULL REFERENCES tenants(id),
    user_id         UUID REFERENCES users(id),
    action          VARCHAR(64) NOT NULL,
    resource_type   VARCHAR(32) NOT NULL,
    resource_id     UUID,
    metadata        JSONB NOT NULL DEFAULT '{}',
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
) PARTITION BY RANGE (created_at);

CREATE INDEX idx_audit_logs_tenant ON audit_logs(tenant_id, created_at DESC);

CREATE TABLE audit_logs_2026_06 PARTITION OF audit_logs
    FOR VALUES FROM ('2026-06-01') TO ('2026-07-01');
CREATE TABLE audit_logs_2026_07 PARTITION OF audit_logs
    FOR VALUES FROM ('2026-07-01') TO ('2026-08-01');
CREATE TABLE audit_logs_2026_08 PARTITION OF audit_logs
    FOR VALUES FROM ('2026-08-01') TO ('2026-09-01');

-- ========================================
-- CUSTOM DOMAINS (White-Label)
-- ========================================

CREATE TABLE custom_domains (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id       UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    domain          VARCHAR(255) NOT NULL UNIQUE,
    ssl_status      VARCHAR(16) NOT NULL DEFAULT 'pending'
                    CHECK (ssl_status IN ('pending', 'active', 'failed')),
    dns_verified    BOOLEAN NOT NULL DEFAULT FALSE,
    verified_at     TIMESTAMPTZ,
    is_active       BOOLEAN NOT NULL DEFAULT FALSE,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_custom_domains_tenant ON custom_domains(tenant_id);

-- ========================================
-- ROW-LEVEL SECURITY (Multi-Tenant Isolation)
-- ========================================

-- Enable RLS on all tenant-scoped tables
ALTER TABLE content_types ENABLE ROW LEVEL SECURITY;
ALTER TABLE content_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE content_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE content_localizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE media_assets ENABLE ROW LEVEL SECURITY;
ALTER TABLE media_transforms ENABLE ROW LEVEL SECURITY;
ALTER TABLE approval_workflows ENABLE ROW LEVEL SECURITY;
ALTER TABLE approval_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE publish_schedule ENABLE ROW LEVEL SECURITY;
ALTER TABLE preview_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE webhooks ENABLE ROW LEVEL SECURITY;
ALTER TABLE webhook_deliveries ENABLE ROW LEVEL SECURITY;
ALTER TABLE search_indexes ENABLE ROW LEVEL SECURITY;
ALTER TABLE search_synonyms ENABLE ROW LEVEL SECURITY;
ALTER TABLE search_queries ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE custom_domains ENABLE ROW LEVEL SECURITY;
ALTER TABLE tenant_usage ENABLE ROW LEVEL SECURITY;

-- Create RLS policies (same pattern for all tables)
CREATE POLICY tenant_isolation_content_types ON content_types
    FOR ALL USING (tenant_id = current_setting('app.tenant_id')::UUID);

CREATE POLICY tenant_isolation_content_entries ON content_entries
    FOR ALL USING (tenant_id = current_setting('app.tenant_id')::UUID);

CREATE POLICY tenant_isolation_content_versions ON content_versions
    FOR ALL USING (tenant_id = current_setting('app.tenant_id')::UUID);

CREATE POLICY tenant_isolation_content_localizations ON content_localizations
    FOR ALL USING (tenant_id = current_setting('app.tenant_id')::UUID);

CREATE POLICY tenant_isolation_media_assets ON media_assets
    FOR ALL USING (tenant_id = current_setting('app.tenant_id')::UUID);

CREATE POLICY tenant_isolation_media_transforms ON media_transforms
    FOR ALL USING (tenant_id = current_setting('app.tenant_id')::UUID);

CREATE POLICY tenant_isolation_approval_workflows ON approval_workflows
    FOR ALL USING (tenant_id = current_setting('app.tenant_id')::UUID);

CREATE POLICY tenant_isolation_approval_requests ON approval_requests
    FOR ALL USING (tenant_id = current_setting('app.tenant_id')::UUID);

CREATE POLICY tenant_isolation_publish_schedule ON publish_schedule
    FOR ALL USING (tenant_id = current_setting('app.tenant_id')::UUID);

CREATE POLICY tenant_isolation_preview_sessions ON preview_sessions
    FOR ALL USING (tenant_id = current_setting('app.tenant_id')::UUID);

CREATE POLICY tenant_isolation_webhooks ON webhooks
    FOR ALL USING (tenant_id = current_setting('app.tenant_id')::UUID);

CREATE POLICY tenant_isolation_webhook_deliveries ON webhook_deliveries
    FOR ALL USING (tenant_id = current_setting('app.tenant_id')::UUID);

CREATE POLICY tenant_isolation_search_indexes ON search_indexes
    FOR ALL USING (tenant_id = current_setting('app.tenant_id')::UUID);

CREATE POLICY tenant_isolation_search_synonyms ON search_synonyms
    FOR ALL USING (tenant_id = current_setting('app.tenant_id')::UUID);

CREATE POLICY tenant_isolation_search_queries ON search_queries
    FOR ALL USING (tenant_id = current_setting('app.tenant_id')::UUID);

CREATE POLICY tenant_isolation_audit_logs ON audit_logs
    FOR ALL USING (tenant_id = current_setting('app.tenant_id')::UUID);

CREATE POLICY tenant_isolation_custom_domains ON custom_domains
    FOR ALL USING (tenant_id = current_setting('app.tenant_id')::UUID);

CREATE POLICY tenant_isolation_tenant_usage ON tenant_usage
    FOR ALL USING (tenant_id = current_setting('app.tenant_id')::UUID);

-- ========================================
-- HELPER FUNCTIONS
-- ========================================

-- Set tenant context for session (called by API Gateway)
CREATE OR REPLACE FUNCTION set_tenant_context(p_tenant_id UUID)
RETURNS VOID AS $$
BEGIN
    PERFORM set_config('app.tenant_id', p_tenant_id::text, TRUE);
    PERFORM set_config('app.user_id', current_setting('app.user_id', TRUE), TRUE);
END;
$$ LANGUAGE plpgsql;

-- Check if current user has a specific permission
CREATE OR REPLACE FUNCTION has_permission(p_permission VARCHAR(64))
RETURNS BOOLEAN AS $$
DECLARE
    v_tenant_id UUID;
    v_user_id UUID;
    v_permissions JSONB;
BEGIN
    v_tenant_id := current_setting('app.tenant_id')::UUID;
    v_user_id := current_setting('app.user_id')::UUID;

    SELECT r.permissions INTO v_permissions
    FROM tenant_users tu
    JOIN roles r ON r.id = tu.role_id
    WHERE tu.tenant_id = v_tenant_id
      AND tu.user_id = v_user_id
      AND tu.status = 'active';

    IF v_permissions IS NULL THEN
        RETURN FALSE;
    END IF;

    -- Check exact match or wildcard
    IF v_permissions ? p_permission OR v_permissions ? '*:*' THEN
        RETURN TRUE;
    END IF;

    -- Check resource-level wildcard: content:entries:* → any action on entries
    DECLARE
        v_resource VARCHAR(64) := SPLIT_PART(p_permission, ':', 1) || ':*';
    BEGIN
        IF v_permissions ? v_resource THEN
            RETURN TRUE;
        END IF;
    END;

    RETURN FALSE;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- ========================================
-- TRIGGER FUNCTIONS
-- ========================================

-- Auto-update updated_at timestamp
CREATE OR REPLACE FUNCTION update_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trigger_content_types_updated
    BEFORE UPDATE ON content_types
    FOR EACH ROW EXECUTE FUNCTION update_updated_at();

CREATE TRIGGER trigger_content_entries_updated
    BEFORE UPDATE ON content_entries
    FOR EACH ROW EXECUTE FUNCTION update_updated_at();

CREATE TRIGGER trigger_tenants_updated
    BEFORE UPDATE ON tenants
    FOR EACH ROW EXECUTE FUNCTION update_updated_at();

CREATE TRIGGER trigger_tenant_billing_updated
    BEFORE UPDATE ON tenant_billing
    FOR EACH ROW EXECUTE FUNCTION update_updated_at();

-- Auto-create version on content update
CREATE OR REPLACE FUNCTION create_content_version()
RETURNS TRIGGER AS $$
BEGIN
    IF OLD.status IS DISTINCT FROM NEW.status
       OR OLD.fields IS DISTINCT FROM NEW.fields THEN
        INSERT INTO content_versions (entry_id, tenant_id, version_number, fields, status, created_by)
        VALUES (
            NEW.id,
            NEW.tenant_id,
            (SELECT COALESCE(MAX(version_number), 0) + 1 FROM content_versions WHERE entry_id = NEW.id),
            OLD.fields,
            OLD.status,
            COALESCE(current_setting('app.user_id', TRUE)::UUID, NEW.updated_by)
        );
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trigger_content_entries_version
    AFTER UPDATE ON content_entries
    FOR EACH ROW
    WHEN (OLD.status IS DISTINCT FROM NEW.status OR OLD.fields IS DISTINCT FROM NEW.fields)
    EXECUTE FUNCTION create_content_version();
