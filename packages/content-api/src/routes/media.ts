import type { FastifyInstance } from 'fastify';
import { AppError, getUploadUrlSchema, confirmUploadSchema } from '@commercecms/shared';
import * as mediaQueries from '@commercecms/db';
import { requirePermission, getContext } from '@commercecms/auth';
import crypto from 'crypto';

export async function mediaRoutes(app: FastifyInstance) {
  app.post('/media/upload-url', {
    preHandler: [requirePermission('media:assets:create')],
  }, async (request, reply) => {
    const { tenant_id, user_id } = getContext(request);
    const parsed = getUploadUrlSchema.safeParse(request.body);
    if (!parsed.success) {
      throw AppError.validation({ issues: parsed.error.issues });
    }

    // Check tenant quota
    const usage = await mediaQueries.getTenantMediaUsage(tenant_id);
    const tenant = await (await import('@commercecms/db')).getTenantById(tenant_id);
    if (tenant && usage + parsed.data.size_bytes > tenant.quota_media) {
      throw AppError.tenantQuotaExceeded('media storage');
    }

    const assetId = crypto.randomUUID();
    const ext = parsed.data.filename.split('.').pop() || 'bin';
    const storageKey = `${tenant_id}/raw/${assetId}.${ext}`;

    // Generate presigned URL (Cloudflare R2 / S3)
    const uploadUrl = `${process.env['R2_PUBLIC_URL'] || 'http://localhost:4000'}/cdn/${storageKey}`;

    await mediaQueries.createMediaAsset({
      tenant_id,
      filename: parsed.data.filename,
      original_name: parsed.data.filename,
      mime_type: parsed.data.mime_type,
      size_bytes: 0,
      storage_key: storageKey,
      uploaded_by: user_id,
      folder: parsed.data.folder,
    });

    return reply.send({
      upload_url: uploadUrl,
      asset_id: assetId,
      expires_at: new Date(Date.now() + 3600000).toISOString(),
    });
  });

  app.post('/media/confirm', {
    preHandler: [requirePermission('media:assets:create')],
  }, async (request) => {
    const parsed = confirmUploadSchema.safeParse(request.body);
    if (!parsed.success) {
      throw AppError.validation({ issues: parsed.error.issues });
    }

    const asset = await mediaQueries.getMediaAssetById(parsed.data.asset_id);
    if (!asset) throw AppError.notFound('Media asset not found');

    return asset;
  });

  app.get('/media', {
    preHandler: [requirePermission('media:assets:read')],
  }, async (request) => {
    const { tenant_id } = getContext(request);
    const query = request.query as Record<string, string>;

    const result = await mediaQueries.listMediaAssets(tenant_id, {
      folder: query['folder'],
      mime_type: query['mime_type'],
      limit: parseInt(query['limit'] || '100', 10),
      offset: parseInt(query['offset'] || '0', 10),
    });

    return {
      items: result.rows,
      total: result.total,
    };
  });

  app.get('/media/:id', {
    preHandler: [requirePermission('media:assets:read')],
  }, async (request) => {
    const { id } = request.params as { id: string };
    const asset = await mediaQueries.getMediaAssetById(id);
    if (!asset) throw AppError.notFound('Media asset not found');
    return asset;
  });

  app.delete('/media/:id', {
    preHandler: [requirePermission('media:assets:delete')],
  }, async (request, reply) => {
    const { id } = request.params as { id: string };
    await mediaQueries.softDeleteMedia(id);
    return reply.code(204).send();
  });

  app.patch('/media/:id', {
    preHandler: [requirePermission('media:assets:update')],
  }, async (request) => {
    const { id } = request.params as { id: string };
    const { alt_text, tags } = request.body as { alt_text?: string; tags?: string[] };

    const asset = await mediaQueries.updateMediaMetadata(id, { alt_text, tags });
    if (!asset) throw AppError.notFound('Media asset not found');
    return asset;
  });
}
