import type { FastifyInstance } from 'fastify';
import { AppError, createPreviewLinkSchema } from '@commercecms/shared';
import * as previewQueries from '@commercecms/db';
import * as contentQueries from '@commercecms/db';
import { requirePermission, getContext } from '@commercecms/auth';
import crypto from 'crypto';

export async function previewRoutes(app: FastifyInstance) {
  app.post('/preview/links', {
    preHandler: [requirePermission('content:entries:read')],
  }, async (request, reply) => {
    const { tenant_id, user_id } = getContext(request);
    const parsed = createPreviewLinkSchema.safeParse(request.body);
    if (!parsed.success) {
      throw AppError.validation({ issues: parsed.error.issues });
    }

    const { entry_id, password, expires_in_hours, max_views } = parsed.data;

    // Verify entry exists
    const entry = await contentQueries.getContentEntryById(entry_id);
    if (!entry) throw AppError.notFound('Content entry not found');

    const token = crypto.randomBytes(32).toString('hex');
    const passwordHash = password
      ? await (await import('@commercecms/auth')).hashPassword(password)
      : undefined;

    const expiresAt = expires_in_hours
      ? new Date(Date.now() + expires_in_hours * 60 * 60 * 1000)
      : undefined;

    const session = await previewQueries.createPreviewSession({
      tenant_id,
      entry_id,
      token,
      password_hash: passwordHash,
      expires_at: expiresAt,
      max_views,
      created_by: user_id,
    });

    return reply.code(201).send({
      url: `${process.env['R2_PUBLIC_URL'] || 'http://localhost:4000'}/preview/${token}`,
      token: session.token,
      expires_at: session.expires_at,
    });
  });

  // Public preview endpoint (no auth required — uses token)
  app.get('/preview/:token', async (request, reply) => {
    const { token } = request.params as { token: string };
    const password = (request.query as Record<string, string>)['password'];

    const session = await previewQueries.getPreviewSessionByToken(token);
    if (!session) throw AppError.notFound('Preview not found');

    if (session.expires_at && new Date(session.expires_at) < new Date()) {
      throw AppError.previewExpired();
    }

    if (session.max_views && session.view_count >= session.max_views) {
      throw AppError.previewExhausted();
    }

    if (session.password_hash) {
      if (!password) {
        return reply.code(401).send({
          error: { code: 'PREVIEW_PASSWORD_REQUIRED', message: 'Password required' },
        });
      }

      const bcrypt = await import('bcrypt');
      const valid = await bcrypt.compare(password, session.password_hash);
      if (!valid) {
        throw AppError.unauthorized('Invalid preview password');
      }
    }

    await previewQueries.incrementPreviewViewCount(session.id);

    // Fetch and render draft content
    if (session.entry_id) {
      const entry = await contentQueries.getContentEntryById(session.entry_id);
      if (!entry) throw AppError.notFound('Content entry not found');

      return reply.type('text/html').send(`
        <!DOCTYPE html>
        <html>
        <head>
          <title>Preview: ${entry.title || 'Untitled'}</title>
          <meta name="robots" content="noindex">
          <style>
            body { font-family: system-ui, sans-serif; max-width: 800px; margin: 0 auto; padding: 2rem; }
            .preview-banner { background: #f59e0b; color: #000; padding: 0.5rem 1rem; text-align: center; font-size: 0.875rem; }
          </style>
        </head>
        <body>
          <div class="preview-banner">Preview Mode — This content is not yet published</div>
          <h1>${entry.title || 'Untitled'}</h1>
          <pre>${JSON.stringify(entry.fields, null, 2)}</pre>
        </body>
        </html>
      `);
    }

    return reply.send({ preview: true, token: session.token });
  });
}
