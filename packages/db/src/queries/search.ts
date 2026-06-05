import { query } from '../client.js';
import type { SearchIndex, SynonymGroup } from '@commercecms/shared';

export async function createSearchIndex(data: {
  tenant_id: string;
  name: string;
  source_type: string;
  source_config: Record<string, unknown>;
  settings: Record<string, unknown>;
}): Promise<SearchIndex> {
  const result = await query<SearchIndex>(
    `INSERT INTO search_indexes (tenant_id, name, source_type, source_config, settings)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING *`,
    [data.tenant_id, data.name, data.source_type, JSON.stringify(data.source_config), JSON.stringify(data.settings)],
  );
  return result.rows[0]!;
}

export async function listSearchIndexes(tenantId: string): Promise<SearchIndex[]> {
  const result = await query<SearchIndex>(
    'SELECT * FROM search_indexes WHERE tenant_id = $1 AND is_active = TRUE ORDER BY created_at DESC',
    [tenantId],
  );
  return result.rows;
}

export async function getSearchIndex(id: string): Promise<SearchIndex | undefined> {
  const result = await query<SearchIndex>(
    'SELECT * FROM search_indexes WHERE id = $1',
    [id],
  );
  return result.rows[0];
}

export async function updateSearchIndex(
  id: string,
  data: { settings?: Record<string, unknown>; document_count?: number; last_synced_at?: string },
): Promise<void> {
  const sets: string[] = [];
  const values: unknown[] = [];
  let idx = 1;

  if (data.settings) { sets.push(`settings = $${idx++}::jsonb`); values.push(JSON.stringify(data.settings)); }
  if (data.document_count !== undefined) { sets.push(`document_count = $${idx++}`); values.push(data.document_count); }
  if (data.last_synced_at) { sets.push(`last_synced_at = $${idx++}`); values.push(data.last_synced_at); }

  if (sets.length === 0) return;

  values.push(id);
  await query(
    `UPDATE search_indexes SET ${sets.join(', ')} WHERE id = $${idx}`,
    values,
  );
}

// ── Synonyms ──

export async function createSynonymGroup(data: {
  tenant_id: string;
  index_id: string;
  synonyms: string[];
  type: string;
}): Promise<SynonymGroup> {
  const result = await query<SynonymGroup>(
    `INSERT INTO search_synonyms (tenant_id, index_id, synonyms, type)
     VALUES ($1, $2, $3, $4)
     RETURNING *`,
    [data.tenant_id, data.index_id, data.synonyms, data.type],
  );
  return result.rows[0]!;
}

export async function listSynonymGroups(indexId: string): Promise<SynonymGroup[]> {
  const result = await query<SynonymGroup>(
    'SELECT * FROM search_synonyms WHERE index_id = $1 ORDER BY created_at DESC',
    [indexId],
  );
  return result.rows;
}

export async function deleteSynonymGroup(id: string): Promise<void> {
  await query('DELETE FROM search_synonyms WHERE id = $1', [id]);
}

// ── Analytics ──

export async function logSearchQuery(data: {
  tenant_id: string;
  index_id?: string;
  query_text: string;
  filters?: Record<string, unknown>;
  results_count: number;
  latency_ms: number;
  user_agent?: string;
  session_id?: string;
}): Promise<void> {
  await query(
    `INSERT INTO search_queries (tenant_id, index_id, query, filters, results_count, latency_ms, user_agent, session_id)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [
      data.tenant_id, data.index_id || null, data.query_text,
      data.filters ? JSON.stringify(data.filters) : null,
      data.results_count, data.latency_ms, data.user_agent || null, data.session_id || null,
    ],
  );
}

export async function getSearchAnalytics(
  tenantId: string,
  from: string,
  to: string,
): Promise<{
  total_queries: number;
  avg_latency_ms: number;
  zero_result_rate: number;
  popular_queries: Array<{ query: string; count: number }>;
  zero_result_queries: Array<{ query: string; count: number }>;
}> {
  const totalResult = await query<{ total: number; avg: number; zero: number }>(
    `SELECT
       COUNT(*) as total,
       AVG(latency_ms) as avg,
       COUNT(*) FILTER (WHERE results_count = 0)::float / NULLIF(COUNT(*), 0) as zero
     FROM search_queries
     WHERE tenant_id = $1 AND created_at >= $2 AND created_at <= $3`,
    [tenantId, from, to],
  );

  const popularResult = await query<{ query: string; count: number }>(
    `SELECT query, COUNT(*) as count
     FROM search_queries
     WHERE tenant_id = $1 AND created_at >= $2 AND created_at <= $3
     GROUP BY query ORDER BY count DESC LIMIT 20`,
    [tenantId, from, to],
  );

  const zeroResult = await query<{ query: string; count: number }>(
    `SELECT query, COUNT(*) as count
     FROM search_queries
     WHERE tenant_id = $1 AND created_at >= $2 AND created_at <= $3 AND results_count = 0
     GROUP BY query ORDER BY count DESC LIMIT 20`,
    [tenantId, from, to],
  );

  return {
    total_queries: parseInt(totalResult.rows[0]?.total as string, 10) || 0,
    avg_latency_ms: Math.round(parseFloat(totalResult.rows[0]?.avg as string) || 0),
    zero_result_rate: parseFloat(totalResult.rows[0]?.zero as string) || 0,
    popular_queries: popularResult.rows,
    zero_result_queries: zeroResult.rows,
  };
}
