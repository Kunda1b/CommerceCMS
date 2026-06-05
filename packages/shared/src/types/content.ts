export type ContentStatus = 'draft' | 'in_review' | 'changes_requested' | 'approved' | 'published' | 'archived' | 'scheduled';
export type FieldType = 'text' | 'rich_text' | 'number' | 'boolean' | 'date' | 'media' | 'reference' | 'json' | 'slug' | 'color';

export interface FieldDefinition {
  id?: string;
  name: string;
  type: FieldType;
  required?: boolean;
  localized?: boolean;
  searchable?: boolean;
  validations?: Record<string, unknown>[];
  default_value?: unknown;
  field_order?: number;
}

export interface ContentType {
  id: string;
  tenant_id: string;
  slug: string;
  name: string;
  description?: string;
  schema: FieldDefinition[];
  settings: Record<string, unknown>;
  is_archived: boolean;
  version: number;
  created_at: string;
  updated_at: string;
}

export interface ContentEntry {
  id: string;
  tenant_id: string;
  content_type_id: string;
  locale: string;
  slug?: string;
  title?: string;
  status: ContentStatus;
  fields: Record<string, unknown>;
  search_skip: boolean;
  published_at?: string;
  scheduled_at?: string;
  created_by: string;
  updated_by?: string;
  created_at: string;
  updated_at: string;
}

export interface ContentVersion {
  id: string;
  entry_id: string;
  tenant_id: string;
  version_number: number;
  fields: Record<string, unknown>;
  status: ContentStatus;
  created_by: string;
  created_at: string;
}

export interface ContentLocalization {
  id: string;
  entry_id: string;
  tenant_id: string;
  locale: string;
  fields: Record<string, unknown>;
  status: ContentStatus;
  published_at?: string;
  created_at: string;
  updated_at: string;
}

export interface CreateContentTypeInput {
  slug: string;
  name: string;
  description?: string;
  schema: FieldDefinition[];
  settings?: Record<string, unknown>;
}

export interface CreateContentEntryInput {
  locale?: string;
  slug?: string;
  title?: string;
  fields: Record<string, unknown>;
  status?: ContentStatus;
  search_skip?: boolean;
  scheduled_at?: string;
}

export interface UpdateContentEntryInput {
  locale?: string;
  slug?: string;
  title?: string;
  fields?: Record<string, unknown>;
  status?: ContentStatus;
  search_skip?: boolean;
  scheduled_at?: string | null;
}
