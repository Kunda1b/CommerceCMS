import { query } from '../client.js';
import type { User, TenantUser } from '@commercecms/shared';

export async function createUser(
  email: string,
  passwordHash: string,
  name: string,
): Promise<User> {
  const result = await query<User>(
    `INSERT INTO users (email, password_hash, name)
     VALUES ($1, $2, $3)
     RETURNING id, email, name, avatar_url, mfa_enabled, is_superadmin, last_login_at, created_at, updated_at`,
    [email.toLowerCase(), passwordHash, name],
  );
  return result.rows[0]!;
}

export async function getUserById(id: string): Promise<User | undefined> {
  const result = await query<User>(
    `SELECT id, email, name, avatar_url, mfa_enabled, is_superadmin, last_login_at, created_at, updated_at
     FROM users WHERE id = $1`,
    [id],
  );
  return result.rows[0];
}

export async function getUserByEmail(email: string): Promise<(User & { password_hash: string }) | undefined> {
  const result = await query<(User & { password_hash: string })>(
    'SELECT * FROM users WHERE email = $1',
    [email.toLowerCase()],
  );
  return result.rows[0];
}

export async function addUserToTenant(
  userId: string,
  tenantId: string,
  roleId: string,
): Promise<TenantUser> {
  const result = await query<TenantUser>(
    `INSERT INTO tenant_users (tenant_id, user_id, role_id, status, joined_at)
     VALUES ($1, $2, $3, 'active', NOW())
     RETURNING *`,
    [tenantId, userId, roleId],
  );
  return result.rows[0]!;
}

export async function getTenantUsers(tenantId: string): Promise<(TenantUser & { email: string; name: string })[]> {
  const result = await query<(TenantUser & { email: string; name: string })>(
    `SELECT tu.*, u.email, u.name
     FROM tenant_users tu
     JOIN users u ON u.id = tu.user_id
     WHERE tu.tenant_id = $1 AND tu.status = 'active'
     ORDER BY u.name`,
    [tenantId],
  );
  return result.rows;
}

export async function removeUserFromTenant(userId: string, tenantId: string): Promise<void> {
  await query(
    "UPDATE tenant_users SET status = 'disabled' WHERE user_id = $1 AND tenant_id = $2",
    [userId, tenantId],
  );
}

export async function getUserPermissions(userId: string, tenantId: string): Promise<string[]> {
  const result = await query<{ permissions: string[] }>(
    `SELECT r.permissions
     FROM tenant_users tu
     JOIN roles r ON r.id = tu.role_id
     WHERE tu.user_id = $1 AND tu.tenant_id = $2 AND tu.status = 'active'`,
    [userId, tenantId],
  );
  return result.rows[0]?.permissions ?? [];
}

export async function getUserRole(userId: string, tenantId: string): Promise<string | undefined> {
  const result = await query<{ role_id: string }>(
    'SELECT role_id FROM tenant_users WHERE user_id = $1 AND tenant_id = $2 AND status = $3',
    [userId, tenantId, 'active'],
  );
  return result.rows[0]?.role_id;
}

export async function updateLastLogin(userId: string): Promise<void> {
  await query(
    'UPDATE users SET last_login_at = NOW() WHERE id = $1',
    [userId],
  );
}

export async function storeRefreshToken(
  userId: string,
  tokenHash: string,
  expiresAt: Date,
): Promise<void> {
  await query(
    `INSERT INTO refresh_tokens (user_id, token_hash, expires_at)
     VALUES ($1, $2, $3)`,
    [userId, tokenHash, expiresAt],
  );
}

export async function revokeRefreshToken(tokenHash: string): Promise<void> {
  await query(
    'UPDATE refresh_tokens SET revoked = TRUE WHERE token_hash = $1',
    [tokenHash],
  );
}

export async function isRefreshTokenValid(tokenHash: string): Promise<boolean> {
  const result = await query<{ id: string }>(
    `SELECT id FROM refresh_tokens
     WHERE token_hash = $1 AND revoked = FALSE AND expires_at > NOW()`,
    [tokenHash],
  );
  return result.rows.length > 0;
}
