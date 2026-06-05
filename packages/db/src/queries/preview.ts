import { query } from '../client.js';
import type { PreviewSession } from '@commercecms/shared';

export async function createPreviewSession(data: {
  tenant_id: string;
  entry_id: string;
  token: string;
  password_hash?: string;
  expires_at?: Date;
  max_views?: number;
  created_by: string;
}): Promise<PreviewSession> {
  const result = await query<PreviewSession>(
    `INSERT INTO preview_sessions (tenant_id, entry_id, token, password_hash, expires_at, max_views, created_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     RETURNING *`,
    [data.tenant_id, data.entry_id, data.token, data.password_hash || null, data.expires_at || null, data.max_views || null, data.created_by],
  );
  return result.rows[0]!;
}

export async function getPreviewSessionByToken(token: string): Promise<PreviewSession | undefined> {
  const result = await query<PreviewSession>(
    'SELECT * FROM preview_sessions WHERE token = $1',
    [token],
  );
  return result.rows[0];
}

export async function incrementPreviewViewCount(id: string): Promise<void> {
  await query(
    'UPDATE preview_sessions SET view_count = view_count + 1 WHERE id = $1',
    [id],
  );
}

export async function expirePreviewSession(id: string): Promise<void> {
  await query(
    "UPDATE preview_sessions SET expires_at = NOW() WHERE id = $1",
    [id],
  );
}
