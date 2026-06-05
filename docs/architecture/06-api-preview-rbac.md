# API Specification, Preview Workflows & RBAC Model

## 1. API Specification

### API Design Principles

1. **REST-first, GraphQL-second**: REST for simple CRUD, GraphQL for complex content queries
2. **Versioned**: `/api/v1/` — every breaking change requires a new version
3. **Consistent errors**: `{ error: { code, message, details } }` format
4. **Idempotency**: POST / PUT with idempotency keys for safe retries
5. **Pagination**: Cursor-based for lists, 100 items default

### Base URL Pattern

```
https://{tenant}.cmccms.com/api/v1/
https://api.cmccms.com/v1/  (with X-Tenant-ID header)
```

### Authentication

```
Headers:
  Authorization: Bearer <jwt_token>
  X-Tenant-ID: <tenant_uuid>  (if using shared-domain API)
  X-Idempotency-Key: <uuid>   (for mutating requests)
```

### REST API Endpoints

#### Content Types

```
GET    /api/v1/content-types          → List content types
POST   /api/v1/content-types          → Create content type
GET    /api/v1/content-types/:id       → Get content type
PUT    /api/v1/content-types/:id       → Update content type
DELETE /api/v1/content-types/:id       → Archive content type
```

#### Content Entries

```
GET    /api/v1/content-types/:typeId/entries      → List entries (filterable, searchable)
POST   /api/v1/content-types/:typeId/entries      → Create entry
GET    /api/v1/content-types/:typeId/entries/:id   → Get entry
PUT    /api/v1/content-types/:typeId/entries/:id   → Update entry
DELETE /api/v1/content-types/:typeId/entries/:id   → Delete entry
PATCH  /api/v1/content-types/:typeId/entries/:id/status → Change status (draft→review→publish)

Query parameters for list endpoint:
  ?status=published
  &locale=en
  &search=keyword
  &filter[field_name]=value
  &sort=-created_at
  &cursor=next_cursor_value
  &limit=50
```

#### Media Assets

```
GET    /api/v1/media                          → List assets (filterable)
POST   /api/v1/media/upload-url               → Get presigned upload URL
POST   /api/v1/media/confirm                  → Confirm upload complete
GET    /api/v1/media/:id                      → Get asset details
DELETE /api/v1/media/:id                      → Soft delete asset
PATCH  /api/v1/media/:id                      → Update metadata (alt text, tags)
GET    /api/v1/media/:id/transform?w=800&h=600 → Get transformed URL
```

#### Search

```
GET    /api/v1/search                         → Full-text search
  ?q=wireless+headphones
  &index=products
  &filters[category]=Electronics
  &filters[price][gte]=50
  &filters[price][lte]=200
  &filters[in_stock]=true
  &page=1
  &hits_per_page=20

GET    /api/v1/search/autocomplete            → Autocomplete
  ?q=wire
  &index=products
  &limit=10

GET    /api/v1/search/synonyms                → List synonyms
POST   /api/v1/search/synonyms                → Create synonym group
DELETE /api/v1/search/synonyms/:id            → Delete synonym group

PUT    /api/v1/search/indexes/:id/settings    → Update index settings
GET    /api/v1/search/indexes/:id/analytics   → Query analytics
  ?from=2026-01-01&to=2026-06-01&group_by=day
```

#### Webhooks

```
GET    /api/v1/webhooks                       → List webhooks
POST   /api/v1/webhooks                       → Create webhook
PUT    /api/v1/webhooks/:id                   → Update webhook
DELETE /api/v1/webhooks/:id                   → Delete webhook
GET    /api/v1/webhooks/:id/deliveries        → View delivery history
POST   /api/v1/webhooks/:id/test              → Send test event
```

#### Preview

```
POST   /api/v1/preview/links                  → Create shareable preview link
  Body: { entryId, password?, expiresInHours?, maxViews? }
GET    /preview/:token                        → Render preview (public, no auth required)
```

#### Workflows

```
GET    /api/v1/approval-workflows             → List workflows
POST   /api/v1/approval-workflows             → Create workflow
PUT    /api/v1/approval-workflows/:id         → Update workflow
POST   /api/v1/approval-requests              → Submit for approval
GET    /api/v1/approval-requests/:id          → Get approval status
POST   /api/v1/approval-requests/:id/approve  → Approve step
POST   /api/v1/approval-requests/:id/reject   → Reject step
```

#### Tenant

```
GET    /api/v1/tenant                         → Get tenant settings
PUT    /api/v1/tenant                         → Update tenant settings
GET    /api/v1/tenant/billing                 → Get billing info
GET    /api/v1/tenant/usage                   → Get usage stats
```

#### Users & Roles

```
GET    /api/v1/users                          → List users
POST   /api/v1/users                          → Invite user
DELETE /api/v1/users/:id                      → Remove user
GET    /api/v1/roles                          → List roles
POST   /api/v1/roles                          → Create custom role
PUT    /api/v1/roles/:id                      → Update role
DELETE /api/v1/roles/:id                      → Delete role
```

### GraphQL API

```graphql
type Query {
  entries(contentType: String!, locale: String, status: EntryStatus): [Entry!]!
  entry(id: ID!): Entry
  search(query: String!, index: String!, filters: JSON, page: Int, limit: Int): SearchResult!
  assets(folder: String, mimeType: String): [Asset!]!
}

type Entry {
  id: ID!
  contentType: ContentType!
  status: EntryStatus!
  fields: JSON!
  locale: String!
  publishedAt: DateTime
  createdAt: DateTime!
  updatedAt: DateTime!
}

enum EntryStatus {
  draft
  in_review
  approved
  published
  archived
}
```

---

## 2. Preview Workflow Design

### Overview

Preview workflows are a key differentiator. They allow content editors to see exactly how content will look before publishing, with different modes for different use cases.

### Preview Modes

#### 1. Draft Mode (API-based)

```
Editor hits "Preview" in Admin Panel
  → API Gateway authenticates editor (JWT)
  → Content API returns draft content
  → Preview Service renders the page (SSR)
  → Returns HTML to editor's browser

Next.js Integration:
  await fetch('/api/preview', {
    headers: { 'X-Preview-Token': token }
  })
  // Enables Next.js Draft Mode
  // getStaticProps receives preview: true
  // Returns draft content instead of published
```

#### 2. Shareable Preview Links

```
Editor creates preview link
  → Preview Service generates token (crypto.randomUUID)
  → Stores: { token, entryId, tenantId, password?, expiresAt, maxViews }
  → Returns URL: https://preview.cmccms.com/{token}

Consumer opens link
  → Preview Service validates token
  → If password protected: show password prompt
  → If expired: show "Link expired" message
  → If max views exceeded: show "Link exhausted"
  → Otherwise: render draft content, increment view count
```

#### 3. Password-Protected Previews

```
POST /api/v1/preview/links
{
  "entryId": "uuid",
  "password": "secret123",       // bcrypt hashed
  "expiresInHours": 48,
  "maxViews": 10
}

Response: {
  "url": "https://preview.cmccms.com/abc123",
  "token": "abc123",
  "expiresAt": "2026-06-07T21:00:00Z"
}
```

#### 4. Expiring Preview Sessions

```typescript
interface PreviewSession {
  token: string;
  entryId: string;
  tenantId: string;
  passwordHash?: string;
  expiresAt: Date;           // Based on TTL
  maxViews?: number;
  viewCount: number;
  createdAt: Date;
}

// Cleanup: TTL index on expiresAt → MongoDB/PostgreSQL
// Or: Redis with EXPIRE for auto-cleanup
```

### Multi-Step Approval Workflows

```
Editor submits for review
  → Status: draft → in_review
  → Approval request created
  → Notify reviewer (email, webhook)

Reviewer reviews
  → Status: in_review → changes_requested (back to editor)
  → Status: in_review → approved (moves to next step)

After all steps approved
  → Status: approved → published
  → Webhook: content.published
  → Search index updated
  → CDN purged
```

### Framework-Specific Preview Integration

#### Next.js

```typescript
// app/api/draft/route.ts — Next.js Preview API route
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url)
  const token = searchParams.get('token')

  const preview = await commercecms.getPreview(token)
  if (!preview) return new Response('Invalid token', { status: 401 })

  draftMode().enable()
  // Set preview cookies
  return new Response(null, {
    headers: {
      'Set-Cookie': `__ CommerceCMS_preview_token=${token}; Path=/; HttpOnly; Secure`
    }
  })
}

// app/page.tsx — Using preview data
export default async function Page() {
  const { isDraftMode } = draftMode()

  const content = isDraftMode
    ? await commercecms.getEntry({ id: '...', preview: true })
    : await commercecms.getEntry({ id: '...' })

  return <ContentRenderer data={content} />
}
```

#### Nuxt

```typescript
// server/api/preview.ts
export default defineEventHandler(async (event) => {
  const { token } = getQuery(event)
  const preview = await commercecms.getPreview(token)
  if (!preview) throw createError({ statusCode: 401 })

  setPreviewToken(event, token)
  return { preview: true }
})
```

#### Astro

```typescript
// src/pages/preview.astro
---
const token = Astro.url.searchParams.get('token')
const preview = await commercecms.getPreview(token)
if (!preview) return Astro.redirect('/404')
---

<ContentRenderer data={preview.content} />
```

### Webhook-Driven Revalidation

```typescript
// Content published → webhook sent to frontend
POST /api/revalidate
Body: { event: 'content.published', entryId: '...', tenant: '...' }

// Frontend revalidates:
// Next.js: revalidateTag('content') or revalidatePath('/products/...')
// Nuxt: refreshNuxtData()
// Astro: astro:content:refresh
```

### Preview-Specific Caching

| Aspect | Strategy |
|---|---|
| Draft content | No cache (private, session-scoped) |
| Preview links | Edge cache with token-based invalidation |
| Preview page SSR | Cache for 30s (stale-while-revalidate) |
| Share links | Cache at edge with TTL = link expiry |

---

## 3. RBAC Model

### Permission Model

```
Resources:
  content:types      - Content type definitions
  content:entries    - Content entries
  media:assets       - Media library
  search:indexes     - Search index management
  search:settings    - Search settings (synonyms, ranking)
  workflow:defs      - Approval workflow definitions
  workflow:requests  - Approval requests
  tenant:settings    - Tenant configuration
  tenant:billing     - Billing information
  users:manage       - User invitations and management
  roles:manage       - Role definitions
  analytics:view     - Search and content analytics

Actions:
  create    - Create new resources
  read      - View resources
  update    - Modify existing resources
  delete    - Remove/archive resources
  publish   - Publish content (change to published status)
  approve   - Approve content in workflow
  manage    - Full administrative control

Permission format: {resource}:{action}
Example: "content:entries:create", "content:entries:publish"
```

### System Roles (Built-in, per tenant)

| Role | Permissions | Description |
|---|---|---|
| **Admin** | `{resource}:{action}:manage` | Full access to all tenant resources |
| **Editor** | `content:types:read`, `content:entries:*`, `media:assets:*`, `search:indexes:read`, `workflow:requests:create` | Create and edit content, manage media, submit for approval |
| **Reviewer** | `content:entries:read`, `workflow:requests:read`, `workflow:requests:approve` | Review and approve content |
| **Publisher** | `content:entries:read`, `content:entries:publish`, `workflow:*` | Publish approved content |
| **Viewer** | `content:entries:read`, `media:assets:read` | Read-only access to published content |

### Custom Roles

```json
{
  "name": "SEO Manager",
  "permissions": [
    "content:entries:read",
    "content:entries:update",
    "search:settings:manage",
    "analytics:view"
  ]
}
```

### Permission Evaluation

```
Request: Editor attempts to publish content (content:entries:publish)

1. Get all roles for user in tenant
2. Collect all permissions from those roles
3. Check if "content:entries:publish" is in the set
4. If no, check if "content:entries:manage" (wildcard) is in the set
5. If no, return 403 Forbidden
```

### Wildcard Resolution

```typescript
function hasPermission(userPermissions: string[], required: string): boolean {
  const [resource, action] = required.split(':')

  // Exact match
  if (userPermissions.includes(required)) return true

  // Wildcard action: content:entries:* → any action on content entries
  if (userPermissions.includes(`${resource}:${action}:manage`)) return true
  if (userPermissions.includes(`${resource}:*`)) return true

  // Super admin
  if (userPermissions.includes('*:*')) return true

  return false
}
```

### Audit Trail

Every permission-sensitive action is logged:

```json
{
  "timestamp": "2026-06-05T12:00:00Z",
  "tenant_id": "tenant-uuid",
  "user_id": "user-uuid",
  "action": "content:entries:publish",
  "resource_type": "content_entry",
  "resource_id": "entry-uuid",
  "allowed": true,
  "context": {
    "ip": "203.0.113.42",
    "user_agent": "Mozilla/5.0...",
    "session_id": "session-uuid"
  }
}
```

### Rate Limiting by Permission

| Permission Tier | Rate Limit |
|---|---|
| Public API (unauthenticated) | 10 req/s per IP |
| Viewer | 100 req/s per user |
| Editor | 200 req/s per user |
| Admin | 500 req/s per user |
| Webhook delivery | 100 req/s per tenant |
| Search query | 50 req/s per tenant (soft), 200 req/s (hard) |
