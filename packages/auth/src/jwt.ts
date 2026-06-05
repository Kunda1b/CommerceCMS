import jwtLib from 'jsonwebtoken';
import { loadAuthConfig } from './config.js';
import type { JwtPayload } from '@commercecms/shared';
import { AppError } from '@commercecms/shared';

const config = loadAuthConfig();

function parseDuration(duration: string): number {
  const match = duration.match(/^(\d+)([smhd])$/);
  if (!match) return 900;

  const value = parseInt(match[1]!, 10);
  switch (match[2]) {
    case 's': return value;
    case 'm': return value * 60;
    case 'h': return value * 3600;
    case 'd': return value * 86400;
    default: return 900;
  }
}

export const jwt = {
  sign(payload: Omit<JwtPayload, 'exp' | 'jti'>): { token: string; expiresIn: number } {
    const expiresIn = parseDuration(config.jwtAccessTtl);
    const token = jwtLib.sign(
      { ...payload, jti: crypto.randomUUID() },
      config.jwtSecret,
      { expiresIn, issuer: config.jwtIssuer },
    );
    return { token, expiresIn };
  },

  signRefreshToken(userId: string): { token: string; expiresAt: Date } {
    const expiresIn = parseDuration(config.jwtRefreshTtl);
    const expiresAt = new Date(Date.now() + expiresIn * 1000);
    const token = jwtLib.sign(
      { sub: userId, type: 'refresh', jti: crypto.randomUUID() },
      config.jwtSecret,
      { expiresIn, issuer: config.jwtIssuer },
    );
    return { token, expiresAt };
  },

  verify(token: string): JwtPayload {
    try {
      return jwtLib.verify(token, config.jwtSecret, {
        issuer: config.jwtIssuer,
      }) as JwtPayload;
    } catch (err) {
      if (err instanceof jwtLib.TokenExpiredError) {
        throw AppError.unauthorized('Token expired');
      }
      if (err instanceof jwtLib.JsonWebTokenError) {
        throw AppError.unauthorized('Invalid token');
      }
      throw AppError.unauthorized('Token verification failed');
    }
  },

  verifyRefreshToken(token: string): { sub: string } {
    try {
      const payload = jwtLib.verify(token, config.jwtSecret, {
        issuer: config.jwtIssuer,
      }) as { sub: string; type: string };
      if (payload.type !== 'refresh') {
        throw AppError.unauthorized('Invalid token type');
      }
      return { sub: payload.sub };
    } catch (err) {
      if (err instanceof AppError) throw err;
      throw AppError.unauthorized('Invalid refresh token');
    }
  },
};
