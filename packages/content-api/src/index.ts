import Fastify from 'fastify';
import cors from '@fastify/cors';
import rateLimit from '@fastify/rate-limit';
import { authMiddleware, tenantMiddleware } from '@commercecms/auth';
import { contentRoutes } from './routes/content.js';
import { mediaRoutes } from './routes/media.js';
import { searchRoutes } from './routes/search.js';
import { webhookRoutes } from './routes/webhooks.js';
import { previewRoutes } from './routes/preview.js';
import { adminRoutes } from './routes/admin.js';
import { authRoutes } from './routes/auth.js';

const port = parseInt(process.env['PORT'] || '4000', 10);
const logLevel = process.env['LOG_LEVEL'] || 'info';

async function main() {
  const app = Fastify({
    logger: {
      level: logLevel,
      transport: logLevel === 'debug'
        ? { target: 'pino-pretty', options: { colorize: true } }
        : undefined,
    },
  });

  await app.register(cors, {
    origin: true,
    credentials: true,
  });

  await app.register(rateLimit, {
    max: 100,
    timeWindow: '1 minute',
  });

  app.addHook('onRequest', tenantMiddleware);

  // Auth routes (public)
  await app.register(authRoutes, { prefix: '/api/v1/auth' });

  // Protected routes
  app.addHook('onRequest', authMiddleware);

  await app.register(contentRoutes, { prefix: '/api/v1' });
  await app.register(mediaRoutes, { prefix: '/api/v1' });
  await app.register(searchRoutes, { prefix: '/api/v1' });
  await app.register(webhookRoutes, { prefix: '/api/v1' });
  await app.register(previewRoutes, { prefix: '/api/v1' });
  await app.register(adminRoutes, { prefix: '/api/v1' });

  // Health check
  app.get('/health', async () => ({
    status: 'ok',
    timestamp: new Date().toISOString(),
    version: '0.1.0',
  }));

  try {
    await app.listen({ port, host: '0.0.0.0' });
    app.log.info(`Server listening on port ${port}`);
  } catch (err) {
    app.log.fatal(err);
    process.exit(1);
  }
}

main();
