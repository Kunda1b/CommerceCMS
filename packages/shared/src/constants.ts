export const PLANS = ['starter', 'growth', 'business', 'enterprise'] as const;
export const TENANT_STATUSES = ['active', 'suspended', 'trial', 'cancelled'] as const;
export const CONTENT_STATUSES = [
  'draft', 'in_review', 'changes_requested', 'approved', 'published', 'archived', 'scheduled',
] as const;
export const FIELD_TYPES = [
  'text', 'rich_text', 'number', 'boolean', 'date',
  'media', 'reference', 'json', 'slug', 'color',
] as const;
export const USER_STATUSES = ['active', 'invited', 'disabled'] as const;
export const APPROVAL_STATUSES = ['pending', 'approved', 'rejected', 'cancelled'] as const;

export const MAX_SLUG_LENGTH = 64;
export const MAX_NAME_LENGTH = 255;
export const MAX_EMAIL_LENGTH = 255;
export const MAX_URL_LENGTH = 1024;
export const MAX_FIELD_NAME_LENGTH = 64;

export const JWT_ACCESS_TTL_DEFAULT = '15m';
export const JWT_REFRESH_TTL_DEFAULT = '7d';
export const BCRYPT_ROUNDS_DEFAULT = 12;

export const DEFAULT_PAGE_SIZE = 100;
export const MAX_PAGE_SIZE = 1000;
export const DEFAULT_SEARCH_HITS_PER_PAGE = 20;
export const MAX_SEARCH_HITS_PER_PAGE = 100;
export const AUTOCOMPLETE_MAX_LENGTH = 100;
export const AUTOCOMPLETE_MAX_RESULTS = 20;

export const PREVIEW_LINK_DEFAULT_EXPIRY_HOURS = 48;
export const PREVIEW_LINK_MAX_EXPIRY_HOURS = 720;
export const PREVIEW_TOKEN_BYTES = 64;

export const WEBHOOK_DEFAULT_RETRIES = 3;
export const WEBHOOK_DEFAULT_TIMEOUT_MS = 5000;
export const WEBHOOK_MAX_RETRIES = 10;

export const MEDIA_MAX_UPLOAD_SIZE = 100 * 1024 * 1024;
export const MEDIA_ALLOWED_MIME_TYPES = [
  'image/jpeg', 'image/png', 'image/webp', 'image/avif', 'image/gif', 'image/svg+xml',
  'video/mp4', 'video/webm', 'video/ogg',
  'application/pdf', 'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
];
