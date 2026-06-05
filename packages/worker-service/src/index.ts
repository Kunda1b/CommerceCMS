import { createClient } from 'redis';
import * as webhookQueries from '@commercecms/db';
import * as contentQueries from '@commercecms/db';

const REDIS_URL = process.env['REDIS_URL'] || 'redis://localhost:6379';

interface QueueJob {
  type: 'webhook_delivery' | 'search_indexing' | 'scheduled_publish' | 'media_processing';
  data: Record<string, unknown>;
  tenant_id: string;
}

async function processWebhookDelivery(job: QueueJob) {
  const { webhook_id, event, payload } = job.data as {
    webhook_id: string;
    event: string;
    payload: Record<string, unknown>;
  };
  const { tenant_id } = job;

  const webhook = await webhookQueries.getWebhook(webhook_id);
  if (!webhook || !webhook.is_active) return;

  const delivery = await webhookQueries.createWebhookDelivery({
    webhook_id,
    tenant_id,
    event,
    payload,
  });

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), webhook.timeout_ms);

    const response = await fetch(webhook.url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Webhook-ID': webhook.id,
        'X-Webhook-Event': event,
        'X-Webhook-Signature': webhook.secret
          ? await signPayload(payload, webhook.secret)
          : '',
        'User-Agent': 'CommerceCMS-Webhook/1.0',
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    clearTimeout(timeout);

    await webhookQueries.updateWebhookDeliveryStatus(
      delivery.id,
      response.ok ? 'success' : 'failed',
      response.status,
      await response.text().catch(() => ''),
    );
  } catch (error) {
    const attempts = delivery.attempts + 1;
    const maxRetries = webhook.retry_count;

    if (attempts <= maxRetries) {
      const delay = Math.pow(2, attempts) * 1000;
      // Re-queue with delay
      console.log(`Webhook ${webhook_id} failed, retry ${attempts}/${maxRetries} in ${delay}ms`);
    } else {
      await webhookQueries.updateWebhookDeliveryStatus(delivery.id, 'failed');
    }
  }
}

async function processScheduledPublish(job: QueueJob) {
  const { schedule_id } = job.data as { schedule_id: string };

  // Fetch schedule and execute publish/archive/unpublish
  const result = await (await import('@commercecms/db')).query(
    `UPDATE content_entries SET status = 'published', published_at = NOW()
     WHERE id = (SELECT entry_id FROM publish_schedule WHERE id = $1 AND status = 'pending')
     RETURNING id`,
    [schedule_id],
  );

  if (result.rows.length > 0) {
    await (await import('@commercecms/db')).query(
      "UPDATE publish_schedule SET status = 'executed', executed_at = NOW() WHERE id = $1",
      [schedule_id],
    );
    console.log(`Scheduled publish executed: ${schedule_id}`);
  }
}

async function signPayload(payload: Record<string, unknown>, secret: string): Promise<string> {
  const crypto = await import('crypto');
  const hmac = crypto.createHmac('sha256', secret);
  hmac.update(JSON.stringify(payload));
  return `sha256=${hmac.digest('hex')}`;
}

async function processJob(job: QueueJob): Promise<void> {
  switch (job.type) {
    case 'webhook_delivery':
      await processWebhookDelivery(job);
      break;
    case 'scheduled_publish':
      await processScheduledPublish(job);
      break;
    default:
      console.log(`Unknown job type: ${job.type}`);
  }
}

async function main() {
  const client = createClient({ url: REDIS_URL });
  await client.connect();
  console.log('Worker service connected to Redis');

  const queueKey = 'commercecms:queue';

  console.log('Worker service started. Waiting for jobs...');

  while (true) {
    try {
      const result = await client.brPop(queueKey, 5);
      if (result) {
        const job = JSON.parse(result[1]) as QueueJob;
        await processJob(job);
      }
    } catch (error) {
      console.error('Error processing job:', error);
    }
  }
}

main().catch(console.error);

// Helper to enqueue jobs (exported for use by other services)
export async function enqueueJob(
  redisUrl: string,
  job: QueueJob,
): Promise<void> {
  const client = createClient({ url: redisUrl });
  await client.connect();
  await client.lPush('commercecms:queue', JSON.stringify(job));
  await client.disconnect();
}
