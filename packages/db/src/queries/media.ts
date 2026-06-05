import { query } from '../client.js';
import type { MediaAsset, MediaTransform } from '@commercecms/shared';

export async function createMediaAsset(asset: {
  tenant_id: string;
  filename: string;
  original_name: string;
  mime_type: string;
  size_bytes: number;
  storage_key: string;
  uploaded_by: string;
  width?: number;
  height?: number;
  folder?: string;
  checksum?: string;
}): Promise<MediaAsset> {
  const result = await query<MediaAsset>(
    `INSERT INTO media_assets (tenant_id, filename, original_name, mime_type, size_bytes, storage_key, width, height, folder, checksum, uploaded_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
     RETURNING *`,
    [
      asset.tenant_id, asset.filename, asset.original_name, asset.mime_type,
      asset.size_bytes, asset.storage_key, asset.width || null, asset.height || null,
      asset.folder || '/', asset.checksum || null, asset.uploaded_by,
    ],
  );
  return result.rows[0]!;
}

export async function getMediaAssetById(id: string): Promise<MediaAsset | undefined> {
  const result = await query<MediaAsset>(
    'SELECT * FROM media_assets WHERE id = $1 AND is_archived = FALSE',
    [id],
  );
  return result.rows[0];
}

export async function listMediaAssets(
  tenantId: string,
  options: { folder?: string; mime_type?: string; tags?: string[]; limit?: number; offset?: number } = {},
): Promise<{ rows: MediaAsset[]; total: number }> {
  const conditions: string[] = ['tenant_id = $1', 'is_archived = FALSE'];
  const values: unknown[] = [tenantId];
  let idx = 2;

  if (options.folder) {
    conditions.push(`folder = $${idx++}`);
    values.push(options.folder);
  }
  if (options.mime_type) {
    conditions.push(`mime_type LIKE $${idx++}`);
    values.push(`${options.mime_type}%`);
  }
  if (options.tags && options.tags.length > 0) {
    conditions.push(`tags && $${idx++}`);
    values.push(options.tags);
  }

  const where = conditions.join(' AND ');
  const limit = options.limit || 100;
  const offset = options.offset || 0;

  const countResult = await query<{ total: number }>(
    `SELECT COUNT(*) as total FROM media_assets WHERE ${where}`,
    values,
  );
  const total = parseInt(countResult.rows[0]?.total as string, 10) || 0;

  values.push(limit, offset);
  const dataResult = await query<MediaAsset>(
    `SELECT * FROM media_assets WHERE ${where} ORDER BY created_at DESC LIMIT $${idx} OFFSET $${idx + 1}`,
    values,
  );

  return { rows: dataResult.rows, total };
}

export async function getTenantMediaUsage(tenantId: string): Promise<number> {
  const result = await query<{ total: number }>(
    'SELECT COALESCE(SUM(size_bytes), 0) as total FROM media_assets WHERE tenant_id = $1 AND is_archived = FALSE',
    [tenantId],
  );
  return parseInt(result.rows[0]?.total as string, 10) || 0;
}

export async function softDeleteMedia(id: string): Promise<void> {
  await query('UPDATE media_assets SET is_archived = TRUE WHERE id = $1', [id]);
}

export async function updateMediaMetadata(
  id: string,
  data: { alt_text?: string; tags?: string[] },
): Promise<MediaAsset | undefined> {
  const sets: string[] = [];
  const values: unknown[] = [];
  let idx = 1;

  if (data.alt_text !== undefined) { sets.push(`alt_text = $${idx++}`); values.push(data.alt_text); }
  if (data.tags !== undefined) { sets.push(`tags = $${idx++}`); values.push(data.tags); }

  if (sets.length === 0) return getMediaAssetById(id);

  values.push(id);
  const result = await query<MediaAsset>(
    `UPDATE media_assets SET ${sets.join(', ')} WHERE id = $${idx} RETURNING *`,
    values,
  );
  return result.rows[0];
}
