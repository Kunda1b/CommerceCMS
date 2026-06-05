import { AppError, type LoginInput, type LoginResponse, type RegisterInput, type RequestContext } from '@commercecms/shared';
import * as userQueries from '@commercecms/db';
import { hashPassword, verifyPassword } from './password.js';
import { jwt } from './jwt.js';
import crypto from 'crypto';

class AuthService {
  async login(input: LoginInput): Promise<LoginResponse> {
    const user = await userQueries.getUserByEmail(input.email);
    if (!user) {
      throw AppError.unauthorized('Invalid email or password');
    }

    const valid = await verifyPassword(input.password, user.password_hash);
    if (!valid) {
      throw AppError.unauthorized('Invalid email or password');
    }

    const accessToken = jwt.sign({
      sub: user.id,
    });

    const refreshToken = jwt.signRefreshToken(user.id);

    await userQueries.storeRefreshToken(
      user.id,
      this.hashToken(refreshToken.token),
      refreshToken.expiresAt,
    );

    await userQueries.updateLastLogin(user.id);

    return {
      access_token: accessToken.token,
      refresh_token: refreshToken.token,
      expires_in: accessToken.expiresIn,
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        avatar_url: user.avatar_url,
        mfa_enabled: user.mfa_enabled,
        is_superadmin: user.is_superadmin,
        last_login_at: user.last_login_at,
        created_at: user.created_at,
        updated_at: user.updated_at,
      },
    };
  }

  async register(input: RegisterInput): Promise<LoginResponse> {
    const existing = await userQueries.getUserByEmail(input.email);
    if (existing) {
      throw AppError.conflict('Email already registered');
    }

    const passwordHash = await hashPassword(input.password);
    const user = await userQueries.createUser(input.email, passwordHash, input.name);

    const accessToken = jwt.sign({ sub: user.id });
    const refreshToken = jwt.signRefreshToken(user.id);

    await userQueries.storeRefreshToken(
      user.id,
      this.hashToken(refreshToken.token),
      refreshToken.expiresAt,
    );

    return {
      access_token: accessToken.token,
      refresh_token: refreshToken.token,
      expires_in: accessToken.expiresIn,
      user,
    };
  }

  async refreshToken(refreshTokenStr: string): Promise<LoginResponse> {
    const payload = jwt.verifyRefreshToken(refreshTokenStr);
    const tokenHash = this.hashToken(refreshTokenStr);

    const valid = await userQueries.isRefreshTokenValid(tokenHash);
    if (!valid) {
      throw AppError.unauthorized('Refresh token has been revoked or expired');
    }

    await userQueries.revokeRefreshToken(tokenHash);

    const user = await userQueries.getUserById(payload.sub);
    if (!user) {
      throw AppError.unauthorized('User not found');
    }

    const accessToken = jwt.sign({ sub: user.id });
    const refreshToken = jwt.signRefreshToken(user.id);

    await userQueries.storeRefreshToken(
      user.id,
      this.hashToken(refreshToken.token),
      refreshToken.expiresAt,
    );

    return {
      access_token: accessToken.token,
      refresh_token: refreshToken.token,
      expires_in: accessToken.expiresIn,
      user,
    };
  }

  async logout(refreshTokenStr: string): Promise<void> {
    const tokenHash = this.hashToken(refreshTokenStr);
    await userQueries.revokeRefreshToken(tokenHash);
  }

  async getRequestContext(userId: string, tenantId?: string): Promise<RequestContext> {
    const user = await userQueries.getUserById(userId);
    if (!user) throw AppError.unauthorized('User not found');

    if (!tenantId) {
      return {
        tenant_id: '',
        user_id: userId,
        roles: [],
        permissions: user.is_superadmin ? ['*:*'] : [],
        is_superadmin: user.is_superadmin,
      };
    }

    const permissions = await userQueries.getUserPermissions(userId, tenantId);

    return {
      tenant_id: tenantId,
      user_id: userId,
      roles: [],
      permissions,
      is_superadmin: user.is_superadmin,
    };
  }

  private hashToken(token: string): string {
    return crypto.createHash('sha256').update(token).digest('hex');
  }
}

export const authService = new AuthService();
