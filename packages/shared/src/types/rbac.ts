export interface Role {
  id: string;
  tenant_id?: string;
  name: string;
  description?: string;
  is_system: boolean;
  permissions: string[];
  created_at: string;
}

export interface Permission {
  resource: string;
  action: string;
  description?: string;
}

export const SYSTEM_ROLES = {
  ADMIN: 'admin',
  EDITOR: 'editor',
  REVIEWER: 'reviewer',
  PUBLISHER: 'publisher',
  VIEWER: 'viewer',
} as const;

export function hasPermission(
  userPermissions: string[],
  required: string,
): boolean {
  const [resource, action] = required.split(':') as [string, string];

  if (userPermissions.includes(required)) return true;
  if (userPermissions.includes(`${resource}:${action}:manage`)) return true;
  if (userPermissions.includes(`${resource}:*`)) return true;
  if (userPermissions.includes('*:*')) return true;

  return false;
}

export function hasAnyPermission(
  userPermissions: string[],
  required: string[],
): boolean {
  return required.some((p) => hasPermission(userPermissions, p));
}

export function hasAllPermissions(
  userPermissions: string[],
  required: string[],
): boolean {
  return required.every((p) => hasPermission(userPermissions, p));
}
