import type { FastifyRequest, FastifyReply } from 'fastify';
import { jwt } from './jwt.js';
import { authService } from './service.js';
import { AppError, hasPermission as checkPermission } from '@commercecms/shared';

export async function authMiddleware(
  request: FastifyRequest,
  _reply: FastifyReply,
): Promise<void> {
  const authHeader = request.headers['authorization'];
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    throw AppError.unauthorized('Missing or invalid authorization header');
  }

  const token = authHeader.slice(7);
  const payload = jwt.verify(token);

  const tenantId = (request.headers['x-tenant-id'] as string) || '';
  const context = await authService.getRequestContext(payload.sub, tenantId);

  (request as any).context = context;
  (request as any).userId = payload.sub;
}

export function requirePermission(permission: string) {
  return async (request: FastifyRequest, _reply: FastifyReply): Promise<void> => {
    const context = (request as any).context as { permissions: string[]; is_superadmin: boolean };
    if (!context) throw AppError.unauthorized();

    if (context.is_superadmin) return;

    if (!checkPermission(context.permissions, permission)) {
      throw AppError.forbidden(`Missing required permission: ${permission}`);
    }
  };
}

export async function tenantMiddleware(
  request: FastifyRequest,
  _reply: FastifyReply,
): Promise<void> {
  const tenantId = request.headers['x-tenant-id'] as string;

  if (!tenantId) {
    const hostname = request.hostname;
    const tenantSlug = hostname.split('.')[0];
    if (tenantSlug) {
      const { getTenantBySlug } = await import('@commercecms/db');
      const tenant = await getTenantBySlug(tenantSlug);
      if (tenant) {
        (request as any).tenantId = tenant.id;
        return;
      }
    }
    throw AppError.badRequest('Tenant not identified. Provide X-Tenant-ID header or use tenant subdomain.');
  }

  (request as any).tenantId = tenantId;
}

export function getContext(request: FastifyRequest): {
  tenant_id: string;
  user_id: string;
  permissions: string[];
  is_superadmin: boolean;
} {
  return (request as any).context || {
    tenant_id: (request as any).tenantId || '',
    user_id: '',
    permissions: [],
    is_superadmin: false,
  };
}
