export interface Webhook {
  id: string;
  tenant_id: string;
  name: string;
  url: string;
  secret?: string;
  events: string[];
  headers: Record<string, string>;
  is_active: boolean;
  retry_count: number;
  timeout_ms: number;
  created_at: string;
}

export interface WebhookDelivery {
  id: string;
  webhook_id: string;
  tenant_id: string;
  event: string;
  payload: Record<string, unknown>;
  status: 'success' | 'failed' | 'retrying';
  response_code?: number;
  response_body?: string;
  attempts: number;
  next_retry_at?: string;
  created_at: string;
}

export interface CreateWebhookInput {
  name: string;
  url: string;
  events: string[];
  secret?: string;
  headers?: Record<string, string>;
  retry_count?: number;
  timeout_ms?: number;
}

export const WEBHOOK_EVENTS = [
  'content.created',
  'content.updated',
  'content.published',
  'content.archived',
  'content.deleted',
  'media.created',
  'media.deleted',
  'media.ready',
  'workflow.approved',
  'workflow.rejected',
  'search.index.updated',
] as const;

export type WebhookEvent = (typeof WEBHOOK_EVENTS)[number];
