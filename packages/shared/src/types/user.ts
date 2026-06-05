export interface User {
  id: string;
  email: string;
  name: string;
  avatar_url?: string;
  mfa_enabled: boolean;
  is_superadmin: boolean;
  last_login_at?: string;
  created_at: string;
  updated_at: string;
}

export interface TenantUser {
  tenant_id: string;
  user_id: string;
  role_id: string;
  status: 'active' | 'invited' | 'disabled';
  invited_at?: string;
  joined_at?: string;
}

export interface LoginInput {
  email: string;
  password: string;
}

export interface LoginResponse {
  access_token: string;
  refresh_token: string;
  expires_in: number;
  user: User;
}

export interface RegisterInput {
  email: string;
  password: string;
  name: string;
}

export interface RefreshTokenInput {
  refresh_token: string;
}

export interface JwtPayload {
  sub: string;
  tenant_id?: string;
  roles?: string[];
  exp: number;
  jti: string;
}
