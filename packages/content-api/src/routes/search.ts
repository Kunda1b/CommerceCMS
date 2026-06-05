import type { FastifyInstance } from 'fastify';
import { AppError, searchQuerySchema, autocompleteQuerySchema, synonymSchema, createContentEntrySchema } from '@commercecms/shared';
import * as searchQueries from '@commercecms/db';
import { requirePermission, getContext } from '@commercecms/auth';

export async function searchRoutes(app: FastifyInstance) {
  app.get('/search', async (request) => {
    const { tenant_id } = getContext(request);
    const parsed = searchQuerySchema.safeParse(request.query);
    if (!parsed.success) {
      throw AppError.validation({ issues: parsed.error.issues });
    }

    const start = Date.now();
    const { q, index, filters, page = 1, hits_per_page = 20 } = parsed.data;

    // Proxy to Meilisearch
    const meilisearchUrl = process.env['MEILISEARCH_URL'] || 'http://localhost:7700';
    const apiKey = process.env['MEILISEARCH_API_KEY'] || '';
    const indexName = index || `${tenant_id}_content`;

    try {
      const searchParams = new URLSearchParams({
        q,
        page: String(page),
        hitsPerPage: String(hits_per_page),
        ...(filters ? { filters: JSON.stringify(filters) } : {}),
      });

      const response = await fetch(
        `${meilisearchUrl}/indexes/${indexName}/search?${searchParams}`,
        {
          headers: {
            'Authorization': `Bearer ${apiKey}`,
            'Content-Type': 'application/json',
          },
        },
      );

      if (!response.ok) {
        throw new Error(`Meilisearch error: ${response.statusText}`);
      }

      const result = await response.json() as {
        hits: unknown[];
        total: number;
        facetsDistribution?: Record<string, Record<string, number>>;
      };

      const latency = Date.now() - start;

      // Log analytics asynchronously
      searchQueries.logSearchQuery({
        tenant_id,
        query_text: q,
        filters,
        results_count: result.hits.length,
        latency_ms: latency,
        user_agent: request.headers['user-agent'],
      }).catch(() => {});

      return {
        hits: result.hits,
        total: result.total,
        page,
        hits_per_page,
        facets: result.facetsDistribution,
        query_time_ms: latency,
      };
    } catch (error) {
      app.log.error(error, 'Search query failed');
      throw AppError.internal('Search service unavailable');
    }
  });

  app.get('/search/autocomplete', async (request) => {
    const { tenant_id } = getContext(request);
    const parsed = autocompleteQuerySchema.safeParse(request.query);
    if (!parsed.success) {
      throw AppError.validation({ issues: parsed.error.issues });
    }

    const meilisearchUrl = process.env['MEILISEARCH_URL'] || 'http://localhost:7700';
    const apiKey = process.env['MEILISEARCH_API_KEY'] || '';
    const indexName = parsed.data.index || `${tenant_id}_content`;

    try {
      const response = await fetch(
        `${meilisearchUrl}/indexes/${indexName}/search`,
        {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${apiKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            q: parsed.data.q,
            limit: parsed.data.limit,
            attributesToRetrieve: [],
            attributesToHighlight: [],
          }),
        },
      );

      if (!response.ok) {
        throw new Error(`Meilisearch error: ${response.statusText}`);
      }

      const result = await response.json() as { hits: Array<{ [key: string]: unknown }> };

      return {
        suggestions: result.hits.map((hit) => ({
          text: (hit['title'] as string) || (hit['name'] as string) || '',
          score: (hit['_rankingScore'] as number) || 0,
        })),
      };
    } catch (error) {
      app.log.error(error, 'Autocomplete failed');
      throw AppError.internal('Autocomplete service unavailable');
    }
  });

  // ── Synonyms ──

  app.get('/search/synonyms', {
    preHandler: [requirePermission('search:settings:manage')],
  }, async (request) => {
    const { tenant_id } = getContext(request);
    const indexId = (request.query as Record<string, string>)['index_id'];
    if (!indexId) throw AppError.badRequest('index_id is required');

    const synonyms = await searchQueries.listSynonymGroups(indexId);
    return { items: synonyms, total: synonyms.length };
  });

  app.post('/search/synonyms', {
    preHandler: [requirePermission('search:settings:manage')],
  }, async (request, reply) => {
    const { tenant_id } = getContext(request);
    const { index_id, ...data } = request.body as { index_id: string; synonyms: string[]; type: string };
    const parsed = synonymSchema.safeParse(data);
    if (!parsed.success) {
      throw AppError.validation({ issues: parsed.error.issues });
    }

    const synonym = await searchQueries.createSynonymGroup({
      tenant_id,
      index_id,
      synonyms: parsed.data.synonyms,
      type: parsed.data.type,
    });
    return reply.code(201).send(synonym);
  });

  app.delete('/search/synonyms/:id', {
    preHandler: [requirePermission('search:settings:manage')],
  }, async (request, reply) => {
    const { id } = request.params as { id: string };
    await searchQueries.deleteSynonymGroup(id);
    return reply.code(204).send();
  });

  // ── Analytics ──

  app.get('/search/analytics', {
    preHandler: [requirePermission('analytics:view:read')],
  }, async (request) => {
    const { tenant_id } = getContext(request);
    const query = request.query as { from: string; to: string };
    if (!query.from || !query.to) {
      throw AppError.badRequest('from and to query parameters are required');
    }

    const analytics = await searchQueries.getSearchAnalytics(tenant_id, query.from, query.to);
    return analytics;
  });

  // ── Index Management ──

  app.get('/search/indexes', {
    preHandler: [requirePermission('search:indexes:read')],
  }, async (request) => {
    const { tenant_id } = getContext(request);
    const indexes = await searchQueries.listSearchIndexes(tenant_id);
    return { items: indexes, total: indexes.length };
  });
}
