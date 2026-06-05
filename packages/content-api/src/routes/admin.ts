import type { FastifyInstance } from 'fastify';
import { AppError, createRoleSchema, createTenantSchema, updateTenantSchema } from '@commercecms/shared';
import * as tenantQueries from '@commercecms/db';
import * as userQueries from '@commercecms/db';
import * as rbacQueries from '@commercecms/db';
import { requirePermission, getContext } from '@commercecms/auth';

export async function adminRoutes(app: FastifyInstance) {
  // ── Tenant ──

  app.get('/tenant', async (request) => {
    const { tenant_id } = getContext(request);
    const tenant = await tenantQueries.getTenantById(tenant_id);
    if (!tenant) throw AppError.notFound('Tenant not found');
    return tenant;
  });

  app.put('/tenant', {
    preHandler: [requirePermission('tenant:settings:update')],
  }, async (request) => {
    const { tenant_id } = getContext(request);
    const parsed = updateTenantSchema.safeParse(request.body);
    if (!parsed.success) {
      throw AppError.validation({ issues: parsed.error.issues });
    }

    const tenant = await tenantQueries.updateTenant(tenant_id, parsed.data);
    if (!tenant) throw AppError.notFound('Tenant not found');
    return tenant;
  });

  app.get('/tenant/billing', {
    preHandler: [requirePermission('tenant:billing:read')],
  }, async (request) => {
    const { tenant_id } = getContext(request);
    const billing = await tenantQueries.getTenantBilling(tenant_id);
    return billing || { message: 'No billing info' };
  });

  app.get('/tenant/usage', async (request) => {
    const { tenant_id } = getContext(request);
    const usage = await tenantQueries.getTenantUsage(tenant_id);
    const tenant = await tenantQueries.getTenantById(tenant_id);
    return {
      media: usage,
      quota: {
        media: tenant?.quota_media || 0,
        search: tenant?.quota_search || 0,
        users: tenant?.quota_users || 0,
      },
    };
  });

  // ── Users ──

  app.get('/users', {
    preHandler: [requirePermission('users:manage:invite')],
  }, async (request) => {
    const { tenant_id } = getContext(request);
    const users = await userQueries.getTenantUsers(tenant_id);
    return { items: users, total: users.length };
  });

  app.delete('/users/:id', {
    preHandler: [requirePermission('users:manage:remove')],
  }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const { tenant_id } = getContext(request);
    await userQueries.removeUserFromTenant(id, tenant_id);
    return reply.code(204).send();
  });

  // ── Roles ──

  app.get('/roles', {
    preHandler: [requirePermission('roles:manage:create')],
  }, async (request) => {
    const { tenant_id } = getContext(request);
    const roles = await rbacQueries.listRoles(tenant_id);
    return { items: roles, total: roles.length };
  });

  app.post('/roles', {
    preHandler: [requirePermission('roles:manage:create')],
  }, async (request, reply) => {
    const { tenant_id } = getContext(request);
    const parsed = createRoleSchema.safeParse(request.body);
    if (!parsed.success) {
      throw AppError.validation({ issues: parsed.error.issues });
    }

    const role = await rbacQueries.createRole({
      tenant_id,
      name: parsed.data.name,
      description: parsed.data.description,
      permissions: parsed.data.permissions,
    });
    return reply.code(201).send(role);
  });

  app.put('/roles/:id', {
    preHandler: [requirePermission('roles:manage:update')],
  }, async (request) => {
    const { id } = request.params as { id: string };
    const parsed = createRoleSchema.partial().safeParse(request.body);
    if (!parsed.success) {
      throw AppError.validation({ issues: parsed.error.issues });
    }

    const role = await rbacQueries.updateRole(id, parsed.data);
    if (!role) throw AppError.notFound('Role not found');
    return role;
  });

  app.delete('/roles/:id', {
    preHandler: [requirePermission('roles:manage:delete')],
  }, async (request, reply) => {
    const { id } = request.params as { id: string };
    await rbacQueries.deleteRole(id);
    return reply.code(204).send();
  });
}
