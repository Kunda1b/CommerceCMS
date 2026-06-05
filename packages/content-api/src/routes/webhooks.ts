import type { FastifyInstance } from 'fastify';
import { AppError, createWebhookSchema } from '@commercecms/shared';
import * as webhookQueries from '@commercecms/db';
import { requirePermission, getContext } from '@commercecms/auth';

export async function webhookRoutes(app: FastifyInstance) {
  app.get('/webhooks', {
    preHandler: [requirePermission('webhooks:manage:create')],
  }, async (request) => {
    const { tenant_id } = getContext(request);
    const webhooks = await webhookQueries.listWebhooks(tenant_id);
    return { items: webhooks, total: webhooks.length };
  });

  app.post('/webhooks', {
    preHandler: [requirePermission('webhooks:manage:create')],
  }, async (request, reply) => {
    const { tenant_id } = getContext(request);
    const parsed = createWebhookSchema.safeParse(request.body);
    if (!parsed.success) {
      throw AppError.validation({ issues: parsed.error.issues });
    }

    const webhook = await webhookQueries.createWebhook(tenant_id, parsed.data);
    return reply.code(201).send(webhook);
  });

  app.get('/webhooks/:id', {
    preHandler: [requirePermission('webhooks:manage:create')],
  }, async (request) => {
    const { id } = request.params as { id: string };
    const webhook = await webhookQueries.getWebhook(id);
    if (!webhook) throw AppError.notFound('Webhook not found');
    return webhook;
  });

  app.put('/webhooks/:id', {
    preHandler: [requirePermission('webhooks:manage:update')],
  }, async (request) => {
    const { id } = request.params as { id: string };
    const parsed = createWebhookSchema.partial().safeParse(request.body);
    if (!parsed.success) {
      throw AppError.validation({ issues: parsed.error.issues });
    }

    const webhook = await webhookQueries.updateWebhook(id, parsed.data);
    if (!webhook) throw AppError.notFound('Webhook not found');
    return webhook;
  });

  app.delete('/webhooks/:id', {
    preHandler: [requirePermission('webhooks:manage:delete')],
  }, async (request, reply) => {
    const { id } = request.params as { id: string };
    await webhookQueries.deleteWebhook(id);
    return reply.code(204).send();
  });

  app.get('/webhooks/:id/deliveries', {
    preHandler: [requirePermission('webhooks:manage:create')],
  }, async (request) => {
    const { id } = request.params as { id: string };
    const query = request.query as Record<string, string>;
    const deliveries = await webhookQueries.getWebhookDeliveries(id, parseInt(query['limit'] || '50', 10));
    return { items: deliveries, total: deliveries.length };
  });
}
