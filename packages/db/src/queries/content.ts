import { query } from '../client.js';
import type {
  ContentType, ContentEntry, ContentVersion, ContentLocalization,
  CreateContentTypeInput, CreateContentEntryInput, UpdateContentEntryInput,
} from '@commercecms/shared';

// ── Content Types ──

export async function createContentType(
  tenantId: string,
  input: CreateContentTypeInput,
): Promise<ContentType> {
  const result = await query<ContentType>(
    `INSERT INTO content_types (tenant_id, slug, name, description, schema, settings)
     VALUES ($1, $2, $3, $4, $5, $6)
     RETURNING *`,
    [tenantId, input.slug, input.name, input.description || null, JSON.stringify(input.schema), JSON.stringify(input.settings || {})],
  );
  return result.rows[0]!;
}

export async function getContentTypeById(id: string): Promise<ContentType | undefined> {
  const result = await query<ContentType>(
    'SELECT * FROM content_types WHERE id = $1 AND is_archived = FALSE',
    [id],
  );
  return result.rows[0];
}

export async function listContentTypes(tenantId: string): Promise<ContentType[]> {
  const result = await query<ContentType>(
    'SELECT * FROM content_types WHERE tenant_id = $1 AND is_archived = FALSE ORDER BY created_at DESC',
    [tenantId],
  );
  return result.rows;
}

export async function updateContentType(
  id: string,
  input: Partial<CreateContentTypeInput>,
): Promise<ContentType | undefined> {
  const fields: string[] = [];
  const values: unknown[] = [];
  let idx = 1;

  if (input.name) { fields.push(`name = $${idx++}`); values.push(input.name); }
  if (input.slug) { fields.push(`slug = $${idx++}`); values.push(input.slug); }
  if (input.description !== undefined) { fields.push(`description = $${idx++}`); values.push(input.description); }
  if (input.schema) { fields.push(`schema = $${idx++}::jsonb`); values.push(JSON.stringify(input.schema)); }
  if (input.settings) { fields.push(`settings = $${idx++}::jsonb`); values.push(JSON.stringify(input.settings)); }
  fields.push('version = version + 1');

  if (fields.length === 0) return getContentTypeById(id);

  values.push(id);
  const result = await query<ContentType>(
    `UPDATE content_types SET ${fields.join(', ')} WHERE id = $${idx} RETURNING *`,
    values,
  );
  return result.rows[0];
}

export async function archiveContentType(id: string): Promise<void> {
  await query('UPDATE content_types SET is_archived = TRUE WHERE id = $1', [id]);
}

// ── Content Entries ──

export async function createContentEntry(
  tenantId: string,
  contentTypeId: string,
  userId: string,
  input: CreateContentEntryInput,
): Promise<ContentEntry> {
  const result = await query<ContentEntry>(
    `INSERT INTO content_entries (tenant_id, content_type_id, locale, slug, title, fields, status, scheduled_at, created_by, updated_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
     RETURNING *`,
    [
      tenantId, contentTypeId, input.locale || 'en', input.slug || null,
      input.title || null, JSON.stringify(input.fields), input.status || 'draft',
      input.scheduled_at || null, userId, userId,
    ],
  );
  return result.rows[0]!;
}

export async function getContentEntryById(id: string): Promise<ContentEntry | undefined> {
  const result = await query<ContentEntry>(
    'SELECT * FROM content_entries WHERE id = $1',
    [id],
  );
  return result.rows[0];
}

export async function listContentEntries(
  tenantId: string,
  contentTypeId: string,
  options: {
    status?: string;
    locale?: string;
    search?: string;
    limit?: number;
    offset?: number;
    sort?: string;
  } = {},
): Promise<{ rows: ContentEntry[]; total: number }> {
  const conditions: string[] = ['ce.tenant_id = $1', 'ce.content_type_id = $2'];
  const values: unknown[] = [tenantId, contentTypeId];
  let idx = 3;

  if (options.status) {
    conditions.push(`ce.status = $${idx++}`);
    values.push(options.status);
  }
  if (options.locale) {
    conditions.push(`ce.locale = $${idx++}`);
    values.push(options.locale);
  }
  if (options.search) {
    conditions.push(`(ce.title ILIKE $${idx} OR ce.fields::text ILIKE $${idx})`);
    values.push(`%${options.search}%`);
    idx++;
  }

  const where = conditions.join(' AND ');
  const sortClause = options.sort
    ? `ORDER BY ${options.sort.startsWith('-') ? options.sort.slice(1) + ' DESC' : options.sort}`
    : 'ORDER BY ce.created_at DESC';
  const limit = options.limit || 100;
  const offset = options.offset || 0;

  const countResult = await query<{ total: number }>(
    `SELECT COUNT(*) as total FROM content_entries ce WHERE ${where}`,
    values,
  );
  const total = parseInt(countResult.rows[0]?.total as string, 10) || 0;

  values.push(limit, offset);
  const dataResult = await query<ContentEntry>(
    `SELECT ce.* FROM content_entries ce WHERE ${where} ${sortClause} LIMIT $${idx} OFFSET $${idx + 1}`,
    values,
  );

  return { rows: dataResult.rows, total };
}

export async function updateContentEntry(
  id: string,
  input: UpdateContentEntryInput,
): Promise<ContentEntry | undefined> {
  const fields: string[] = [];
  const values: unknown[] = [];
  let idx = 1;

  if (input.locale !== undefined) { fields.push(`locale = $${idx++}`); values.push(input.locale); }
  if (input.slug !== undefined) { fields.push(`slug = $${idx++}`); values.push(input.slug); }
  if (input.title !== undefined) { fields.push(`title = $${idx++}`); values.push(input.title); }
  if (input.fields !== undefined) { fields.push(`fields = $${idx++}::jsonb`); values.push(JSON.stringify(input.fields)); }
  if (input.status !== undefined) { fields.push(`status = $${idx++}`); values.push(input.status); }
  if (input.search_skip !== undefined) { fields.push(`search_skip = $${idx++}`); values.push(input.search_skip); }
  if (input.scheduled_at !== undefined) { fields.push(`scheduled_at = $${idx++}`); values.push(input.scheduled_at); }

  if (fields.length === 0) return getContentEntryById(id);

  values.push(id);
  const result = await query<ContentEntry>(
    `UPDATE content_entries SET ${fields.join(', ')}, updated_at = NOW() WHERE id = $${idx} RETURNING *`,
    values,
  );
  return result.rows[0];
}

export async function deleteContentEntry(id: string): Promise<void> {
  await query('DELETE FROM content_entries WHERE id = $1', [id]);
}

export async function setContentEntryStatus(
  id: string,
  status: string,
): Promise<ContentEntry | undefined> {
  const result = await query<ContentEntry>(
    `UPDATE content_entries SET status = $1, updated_at = NOW()
     WHERE id = $2 RETURNING *`,
    [status, id],
  );
  return result.rows[0];
}

export async function publishContentEntry(id: string): Promise<ContentEntry | undefined> {
  const result = await query<ContentEntry>(
    `UPDATE content_entries SET status = 'published', published_at = NOW(), updated_at = NOW()
     WHERE id = $1 RETURNING *`,
    [id],
  );
  return result.rows[0];
}

// ── Versions ──

export async function getContentVersions(entryId: string): Promise<ContentVersion[]> {
  const result = await query<ContentVersion>(
    'SELECT * FROM content_versions WHERE entry_id = $1 ORDER BY version_number DESC',
    [entryId],
  );
  return result.rows;
}

// ── Localization ──

export async function upsertLocalization(
  entryId: string,
  tenantId: string,
  locale: string,
  fields: Record<string, unknown>,
): Promise<ContentLocalization> {
  const result = await query<ContentLocalization>(
    `INSERT INTO content_localizations (entry_id, tenant_id, locale, fields)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (entry_id, locale)
     DO UPDATE SET fields = $4, updated_at = NOW()
     RETURNING *`,
    [entryId, tenantId, locale, JSON.stringify(fields)],
  );
  return result.rows[0]!;
}
