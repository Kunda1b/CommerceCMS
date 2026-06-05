import type { FastifyInstance } from 'fastify';
import { AppError, createContentTypeSchema, createContentEntrySchema, updateContentEntrySchema, listParamsSchema } from '@commercecms/shared';
import * as contentQueries from '@commercecms/db';
import { requirePermission, getContext } from '@commercecms/auth';

export async function contentRoutes(app: FastifyInstance) {
  // ── Content Types ──

  app.get('/content-types', {
    preHandler: [requirePermission('content:types:read')],
  }, async (request) => {
    const { tenant_id } = getContext(request);
    const types = await contentQueries.listContentTypes(tenant_id);
    return { items: types, total: types.length };
  });

  app.post('/content-types', {
    preHandler: [requirePermission('content:types:create')],
  }, async (request, reply) => {
    const { tenant_id } = getContext(request);
    const parsed = createContentTypeSchema.safeParse(request.body);
    if (!parsed.success) {
      throw AppError.validation({ issues: parsed.error.issues });
    }

    const contentType = await contentQueries.createContentType(tenant_id, parsed.data);
    return reply.code(201).send(contentType);
  });

  app.get('/content-types/:id', {
    preHandler: [requirePermission('content:types:read')],
  }, async (request) => {
    const { id } = request.params as { id: string };
    const contentType = await contentQueries.getContentTypeById(id);
    if (!contentType) throw AppError.notFound('Content type not found');
    return contentType;
  });

  app.put('/content-types/:id', {
    preHandler: [requirePermission('content:types:update')],
  }, async (request) => {
    const { id } = request.params as { id: string };
    const parsed = createContentTypeSchema.partial().safeParse(request.body);
    if (!parsed.success) {
      throw AppError.validation({ issues: parsed.error.issues });
    }

    const contentType = await contentQueries.updateContentType(id, parsed.data);
    if (!contentType) throw AppError.notFound('Content type not found');
    return contentType;
  });

  app.delete('/content-types/:id', {
    preHandler: [requirePermission('content:types:delete')],
  }, async (request, reply) => {
    const { id } = request.params as { id: string };
    await contentQueries.archiveContentType(id);
    return reply.code(204).send();
  });

  // ── Content Entries ──

  app.get('/content-types/:typeId/entries', {
    preHandler: [requirePermission('content:entries:read')],
  }, async (request) => {
    const { typeId } = request.params as { typeId: string };
    const { tenant_id } = getContext(request);
    const query = request.query as Record<string, string>;

    const contentType = await contentQueries.getContentTypeById(typeId);
    if (!contentType) throw AppError.notFound('Content type not found');

    const result = await contentQueries.listContentEntries(tenant_id, typeId, {
      status: query['status'],
      locale: query['locale'],
      search: query['search'],
      limit: parseInt(query['limit'] || '100', 10),
      offset: parseInt(query['offset'] || '0', 10),
      sort: query['sort'] || '-created_at',
    });

    return {
      items: result.rows,
      total: result.total,
    };
  });

  app.post('/content-types/:typeId/entries', {
    preHandler: [requirePermission('content:entries:create')],
  }, async (request, reply) => {
    const { typeId } = request.params as { typeId: string };
    const { tenant_id, user_id } = getContext(request);
    const parsed = createContentEntrySchema.safeParse(request.body);
    if (!parsed.success) {
      throw AppError.validation({ issues: parsed.error.issues });
    }

    const entry = await contentQueries.createContentEntry(tenant_id, typeId, user_id, parsed.data);
    return reply.code(201).send(entry);
  });

  app.get('/content-types/:typeId/entries/:id', {
    preHandler: [requirePermission('content:entries:read')],
  }, async (request) => {
    const { id } = request.params as { id: string };
    const entry = await contentQueries.getContentEntryById(id);
    if (!entry) throw AppError.notFound('Entry not found');
    return entry;
  });

  app.put('/content-types/:typeId/entries/:id', {
    preHandler: [requirePermission('content:entries:update')],
  }, async (request) => {
    const { id } = request.params as { id: string };
    const parsed = updateContentEntrySchema.safeParse(request.body);
    if (!parsed.success) {
      throw AppError.validation({ issues: parsed.error.issues });
    }

    const entry = await contentQueries.updateContentEntry(id, parsed.data);
    if (!entry) throw AppError.notFound('Entry not found');
    return entry;
  });

  app.delete('/content-types/:typeId/entries/:id', {
    preHandler: [requirePermission('content:entries:delete')],
  }, async (request, reply) => {
    const { id } = request.params as { id: string };
    await contentQueries.deleteContentEntry(id);
    return reply.code(204).send();
  });

  // ── Status Changes ──

  app.patch('/content-types/:typeId/entries/:id/status', {
    preHandler: [requirePermission('content:entries:publish')],
  }, async (request) => {
    const { id } = request.params as { id: string };
    const { status } = request.body as { status: string };

    if (status === 'published') {
      const entry = await contentQueries.publishContentEntry(id);
      if (!entry) throw AppError.notFound('Entry not found');
      return entry;
    }

    const entry = await contentQueries.setContentEntryStatus(id, status);
    if (!entry) throw AppError.notFound('Entry not found');
    return entry;
  });

  // ── Versions ──

  app.get('/content-types/:typeId/entries/:id/versions', {
    preHandler: [requirePermission('content:entries:read')],
  }, async (request) => {
    const { id } = request.params as { id: string };
    const versions = await contentQueries.getContentVersions(id);
    return { items: versions, total: versions.length };
  });

  // ── Localization ──

  app.put('/content-types/:typeId/entries/:id/localizations/:locale', {
    preHandler: [requirePermission('content:entries:update')],
  }, async (request) => {
    const { id, locale } = request.params as { id: string; locale: string };
    const { tenant_id } = getContext(request);
    const { fields } = request.body as { fields: Record<string, unknown> };

    const localization = await contentQueries.upsertLocalization(id, tenant_id, locale, fields);
    return localization;
  });
}
