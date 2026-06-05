import { query } from '../client.js';
import type { Tenant, CreateTenantInput, UpdateTenantInput } from '@commercecms/shared';

export async function createTenant(input: CreateTenantInput): Promise<Tenant> {
  const result = await query<Tenant>(
    `INSERT INTO tenants (slug, name, plan)
     VALUES ($1, $2, $3)
     RETURNING *`,
    [input.slug, input.name, input.plan || 'starter'],
  );
  return result.rows[0]!;
}

export async function getTenantById(id: string): Promise<Tenant | undefined> {
  const result = await query<Tenant>(
    'SELECT * FROM tenants WHERE id = $1',
    [id],
  );
  return result.rows[0];
}

export async function getTenantBySlug(slug: string): Promise<Tenant | undefined> {
  const result = await query<Tenant>(
    'SELECT * FROM tenants WHERE slug = $1',
    [slug],
  );
  return result.rows[0];
}

export async function listTenants(limit = 100, offset = 0): Promise<Tenant[]> {
  const result = await query<Tenant>(
    'SELECT * FROM tenants ORDER BY created_at DESC LIMIT $1 OFFSET $2',
    [limit, offset],
  );
  return result.rows;
}

export async function updateTenant(id: string, input: UpdateTenantInput): Promise<Tenant | undefined> {
  const fields: string[] = [];
  const values: unknown[] = [];
  let paramIndex = 1;

  if (input.name !== undefined) {
    fields.push(`name = $${paramIndex++}`);
    values.push(input.name);
  }
  if (input.settings !== undefined) {
    fields.push(`settings = $${paramIndex++}`);
    values.push(JSON.stringify(input.settings));
  }
  if (input.branding !== undefined) {
    fields.push(`branding = $${paramIndex++}`);
    values.push(JSON.stringify(input.branding));
  }
  if (input.features !== undefined) {
    fields.push(`features = $${paramIndex++}`);
    values.push(input.features);
  }

  if (fields.length === 0) return getTenantById(id);

  values.push(id);
  const result = await query<Tenant>(
    `UPDATE tenants SET ${fields.join(', ')} WHERE id = $${paramIndex} RETURNING *`,
    values,
  );
  return result.rows[0];
}

export async function getTenantUsage(tenantId: string): Promise<{ used: number }> {
  const result = await query<{ used: number }>(
    'SELECT COALESCE(SUM(size_bytes), 0) AS used FROM media_assets WHERE tenant_id = $1 AND is_archived = FALSE',
    [tenantId],
  );
  return { used: result.rows[0]?.used ?? 0 };
}

export async function getTenantBilling(tenantId: string) {
  const result = await query(
    'SELECT * FROM tenant_billing WHERE tenant_id = $1',
    [tenantId],
  );
  return result.rows[0];
}

export async function updateTenantStatus(id: string, status: Tenant['status']): Promise<void> {
  await query(
    'UPDATE tenants SET status = $1 WHERE id = $2',
    [status, id],
  );
}
