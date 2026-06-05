import type { FastifyInstance } from 'fastify';
import { authService } from '@commercecms/auth';
import { AppError, loginSchema, registerSchema, refreshTokenSchema } from '@commercecms/shared';

export async function authRoutes(app: FastifyInstance) {
  app.post('/login', async (request, reply) => {
    const parsed = loginSchema.safeParse(request.body);
    if (!parsed.success) {
      throw AppError.validation({ issues: parsed.error.issues });
    }

    const result = await authService.login(parsed.data);
    return reply.send(result);
  });

  app.post('/register', async (request, reply) => {
    const parsed = registerSchema.safeParse(request.body);
    if (!parsed.success) {
      throw AppError.validation({ issues: parsed.error.issues });
    }

    const result = await authService.register(parsed.data);
    return reply.code(201).send(result);
  });

  app.post('/refresh', async (request, reply) => {
    const parsed = refreshTokenSchema.safeParse(request.body);
    if (!parsed.success) {
      throw AppError.validation({ issues: parsed.error.issues });
    }

    const result = await authService.refreshToken(parsed.data.refresh_token);
    return reply.send(result);
  });

  app.post('/logout', async (request, reply) => {
    const parsed = refreshTokenSchema.safeParse(request.body);
    if (!parsed.success) {
      throw AppError.validation({ issues: parsed.error.issues });
    }

    await authService.logout(parsed.data.refresh_token);
    return reply.send({ message: 'Logged out successfully' });
  });
}
