import { z } from 'zod';
import {
  CONTENT_STATUSES, FIELD_TYPES, PLANS, WEBHOOK_EVENTS,
  MAX_SLUG_LENGTH, MAX_NAME_LENGTH, MAX_EMAIL_LENGTH,
  PREVIEW_LINK_DEFAULT_EXPIRY_HOURS, PREVIEW_LINK_MAX_EXPIRY_HOURS,
  MEDIA_MAX_UPLOAD_SIZE, MEDIA_ALLOWED_MIME_TYPES,
  AUTOCOMPLETE_MAX_LENGTH, AUTOCOMPLETE_MAX_RESULTS,
  DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE,
} from '../constants.js';

// --- Auth ---
export const loginSchema = z.object({
  email: z.string().email().max(MAX_EMAIL_LENGTH),
  password: z.string().min(8).max(128),
});

export const registerSchema = z.object({
  email: z.string().email().max(MAX_EMAIL_LENGTH),
  password: z.string().min(8).max(128),
  name: z.string().min(1).max(MAX_NAME_LENGTH),
});

export const refreshTokenSchema = z.object({
  refresh_token: z.string().min(1),
});

// --- Tenant ---
export const createTenantSchema = z.object({
  slug: z.string().min(2).max(MAX_SLUG_LENGTH)
    .regex(/^[a-z0-9-]+$/, 'Slug must be lowercase alphanumeric with dashes'),
  name: z.string().min(1).max(MAX_NAME_LENGTH),
  plan: z.enum(PLANS).optional().default('starter'),
});

export const updateTenantSchema = z.object({
  name: z.string().min(1).max(MAX_NAME_LENGTH).optional(),
  settings: z.record(z.unknown()).optional(),
  branding: z.record(z.unknown()).optional(),
  features: z.array(z.string()).optional(),
}).partial();

// --- Content Types ---
const fieldTypeSchema = z.enum([
  'text', 'rich_text', 'number', 'boolean', 'date',
  'media', 'reference', 'json', 'slug', 'color',
]);

const fieldDefinitionSchema = z.object({
  name: z.string().min(1).max(64),
  type: fieldTypeSchema,
  required: z.boolean().optional().default(false),
  localized: z.boolean().optional().default(false),
  searchable: z.boolean().optional().default(true),
  validations: z.array(z.record(z.unknown())).optional().default([]),
  default_value: z.unknown().optional(),
});

export const createContentTypeSchema = z.object({
  slug: z.string().min(1).max(MAX_SLUG_LENGTH)
    .regex(/^[a-z0-9_-]+$/, 'Must be lowercase alphanumeric with underscores/dashes'),
  name: z.string().min(1).max(128),
  description: z.string().optional(),
  schema: z.array(fieldDefinitionSchema).min(1, 'At least one field required'),
  settings: z.record(z.unknown()).optional().default({}),
});

// --- Content Entries ---
export const createContentEntrySchema = z.object({
  locale: z.string().length(2).optional().default('en'),
  slug: z.string().optional(),
  title: z.string().optional(),
  fields: z.record(z.unknown()),
  status: z.enum(CONTENT_STATUSES).optional().default('draft'),
  search_skip: z.boolean().optional().default(false),
  scheduled_at: z.string().datetime().optional(),
});

export const updateContentEntrySchema = z.object({
  locale: z.string().length(2).optional(),
  slug: z.string().optional(),
  title: z.string().optional(),
  fields: z.record(z.unknown()).optional(),
  status: z.enum(CONTENT_STATUSES).optional(),
  search_skip: z.boolean().optional(),
  scheduled_at: z.string().datetime().nullable().optional(),
});

// --- Media ---
export const getUploadUrlSchema = z.object({
  filename: z.string().min(1).max(512),
  mime_type: z.enum(MEDIA_ALLOWED_MIME_TYPES as [string, ...string[]]),
  size_bytes: z.number().int().positive().max(MEDIA_MAX_UPLOAD_SIZE),
  folder: z.string().optional().default('/'),
});

export const confirmUploadSchema = z.object({
  asset_id: z.string().uuid(),
  storage_key: z.string().min(1),
  size_bytes: z.number().int().positive(),
  checksum: z.string().optional(),
});

// --- Search ---
export const searchQuerySchema = z.object({
  q: z.string().max(500),
  index: z.string().optional(),
  filters: z.record(z.unknown()).optional(),
  page: z.coerce.number().int().min(1).optional().default(1),
  hits_per_page: z.coerce.number().int().min(1).max(MAX_PAGE_SIZE)
    .optional().default(20),
});

export const autocompleteQuerySchema = z.object({
  q: z.string().min(1).max(AUTOCOMPLETE_MAX_LENGTH),
  index: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(AUTOCOMPLETE_MAX_RESULTS)
    .optional().default(10),
});

export const synonymSchema = z.object({
  synonyms: z.array(z.string().min(1)).min(1),
  type: z.enum(['one_way', 'multi_way']).optional().default('multi_way'),
});

// --- Preview ---
export const createPreviewLinkSchema = z.object({
  entry_id: z.string().uuid(),
  password: z.string().min(1).max(128).optional(),
  expires_in_hours: z.number().int().min(1).max(PREVIEW_LINK_MAX_EXPIRY_HOURS)
    .optional().default(PREVIEW_LINK_DEFAULT_EXPIRY_HOURS),
  max_views: z.number().int().min(1).max(10000).optional(),
});

export const previewRenderSchema = z.object({
  token: z.string().min(1),
  password: z.string().optional(),
});

// --- Webhook ---
export const createWebhookSchema = z.object({
  name: z.string().min(1).max(128),
  url: z.string().url().max(1024),
  events: z.array(z.string()).min(1),
  secret: z.string().min(16).optional(),
  headers: z.record(z.string()).optional(),
  retry_count: z.number().int().min(0).max(10).optional().default(3),
  timeout_ms: z.number().int().min(100).max(30000).optional().default(5000),
});

// --- Roles ---
export const createRoleSchema = z.object({
  name: z.string().min(1).max(64),
  description: z.string().max(512).optional(),
  permissions: z.array(z.string()).min(1),
});

// --- Pagination ---
export const listParamsSchema = z.object({
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(MAX_PAGE_SIZE).optional().default(DEFAULT_PAGE_SIZE),
  search: z.string().optional(),
  sort: z.string().optional(),
  filter: z.record(z.unknown()).optional(),
});

// --- Status Change ---
export const statusChangeSchema = z.object({
  status: z.enum(CONTENT_STATUSES),
  comment: z.string().max(1000).optional(),
});
