import { query } from '../client.js';
import type { Webhook, WebhookDelivery, CreateWebhookInput } from '@commercecms/shared';

export async function createWebhook(
  tenantId: string,
  input: CreateWebhookInput,
): Promise<Webhook> {
  const result = await query<Webhook>(
    `INSERT INTO webhooks (tenant_id, name, url, secret, events, headers, retry_count, timeout_ms)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
     RETURNING *`,
    [tenantId, input.name, input.url, input.secret || null, input.events, JSON.stringify(input.headers || {}), input.retry_count || 3, input.timeout_ms || 5000],
  );
  return result.rows[0]!;
}

export async function listWebhooks(tenantId: string): Promise<Webhook[]> {
  const result = await query<Webhook>(
    'SELECT * FROM webhooks WHERE tenant_id = $1 ORDER BY created_at DESC',
    [tenantId],
  );
  return result.rows;
}

export async function getWebhook(id: string): Promise<Webhook | undefined> {
  const result = await query<Webhook>('SELECT * FROM webhooks WHERE id = $1', [id]);
  return result.rows[0];
}

export async function updateWebhook(
  id: string,
  input: Partial<CreateWebhookInput>,
): Promise<Webhook | undefined> {
  const sets: string[] = [];
  const values: unknown[] = [];
  let idx = 1;

  if (input.name) { sets.push(`name = $${idx++}`); values.push(input.name); }
  if (input.url) { sets.push(`url = $${idx++}`); values.push(input.url); }
  if (input.secret !== undefined) { sets.push(`secret = $${idx++}`); values.push(input.secret); }
  if (input.events) { sets.push(`events = $${idx++}`); values.push(input.events); }
  if (input.headers) { sets.push(`headers = $${idx++}::jsonb`); values.push(JSON.stringify(input.headers)); }
  if (input.retry_count !== undefined) { sets.push(`retry_count = $${idx++}`); values.push(input.retry_count); }
  if (input.timeout_ms !== undefined) { sets.push(`timeout_ms = $${idx++}`); values.push(input.timeout_ms); }

  if (sets.length === 0) return getWebhook(id);

  values.push(id);
  const result = await query<Webhook>(
    `UPDATE webhooks SET ${sets.join(', ')} WHERE id = $${idx} RETURNING *`,
    values,
  );
  return result.rows[0];
}

export async function deleteWebhook(id: string): Promise<void> {
  await query('DELETE FROM webhooks WHERE id = $1', [id]);
}

export async function getWebhooksByEvent(tenantId: string, event: string): Promise<Webhook[]> {
  const result = await query<Webhook>(
    'SELECT * FROM webhooks WHERE tenant_id = $1 AND $2 = ANY(events) AND is_active = TRUE',
    [tenantId, event],
  );
  return result.rows;
}

export async function createWebhookDelivery(delivery: {
  webhook_id: string;
  tenant_id: string;
  event: string;
  payload: Record<string, unknown>;
}): Promise<WebhookDelivery> {
  const result = await query<WebhookDelivery>(
    `INSERT INTO webhook_deliveries (webhook_id, tenant_id, event, payload)
     VALUES ($1, $2, $3, $4)
     RETURNING *`,
    [delivery.webhook_id, delivery.tenant_id, delivery.event, JSON.stringify(delivery.payload)],
  );
  return result.rows[0]!;
}

export async function updateWebhookDeliveryStatus(
  id: string,
  status: string,
  responseCode?: number,
  responseBody?: string,
): Promise<void> {
  await query(
    'UPDATE webhook_deliveries SET status = $1, response_code = $2, response_body = $3 WHERE id = $4',
    [status, responseCode || null, responseBody || null, id],
  );
}

export async function getWebhookDeliveries(webhookId: string, limit = 50): Promise<WebhookDelivery[]> {
  const result = await query<WebhookDelivery>(
    'SELECT * FROM webhook_deliveries WHERE webhook_id = $1 ORDER BY created_at DESC LIMIT $2',
    [webhookId, limit],
  );
  return result.rows;
}
