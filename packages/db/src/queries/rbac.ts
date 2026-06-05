import { query } from '../client.js';
import type { Role } from '@commercecms/shared';

export async function createRole(data: {
  tenant_id?: string;
  name: string;
  description?: string;
  permissions: string[];
  is_system?: boolean;
}): Promise<Role> {
  const result = await query<Role>(
    `INSERT INTO roles (tenant_id, name, description, permissions, is_system)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING *`,
    [data.tenant_id || null, data.name, data.description || null, JSON.stringify(data.permissions), data.is_system || false],
  );
  return result.rows[0]!;
}

export async function listRoles(tenantId?: string): Promise<Role[]> {
  if (tenantId) {
    const result = await query<Role>(
      `SELECT * FROM roles WHERE tenant_id = $1 OR (tenant_id IS NULL AND is_system = TRUE) ORDER BY is_system DESC, name`,
      [tenantId],
    );
    return result.rows;
  }
  const result = await query<Role>(
    'SELECT * FROM roles ORDER BY is_system DESC, name',
  );
  return result.rows;
}

export async function getRole(id: string): Promise<Role | undefined> {
  const result = await query<Role>('SELECT * FROM roles WHERE id = $1', [id]);
  return result.rows[0];
}

export async function updateRole(
  id: string,
  data: { name?: string; description?: string; permissions?: string[] },
): Promise<Role | undefined> {
  const sets: string[] = [];
  const values: unknown[] = [];
  let idx = 1;

  if (data.name) { sets.push(`name = $${idx++}`); values.push(data.name); }
  if (data.description !== undefined) { sets.push(`description = $${idx++}`); values.push(data.description); }
  if (data.permissions) { sets.push(`permissions = $${idx++}::jsonb`); values.push(JSON.stringify(data.permissions)); }

  if (sets.length === 0) return getRole(id);

  values.push(id);
  const result = await query<Role>(
    `UPDATE roles SET ${sets.join(', ')} WHERE id = $${idx} AND is_system = FALSE RETURNING *`,
    values,
  );
  return result.rows[0];
}

export async function deleteRole(id: string): Promise<void> {
  await query('DELETE FROM roles WHERE id = $1 AND is_system = FALSE', [id]);
}

export async function getSystemRole(name: string): Promise<Role | undefined> {
  const result = await query<Role>(
    'SELECT * FROM roles WHERE is_system = TRUE AND name = $1',
    [name],
  );
  return result.rows[0];
}
