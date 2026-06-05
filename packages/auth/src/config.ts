export interface AuthConfig {
  jwtSecret: string;
  jwtIssuer: string;
  jwtAccessTtl: string;
  jwtRefreshTtl: string;
  bcryptRounds: number;
  mfaIssuer: string;
}

export function loadAuthConfig(): AuthConfig {
  return {
    jwtSecret: process.env['JWT_SECRET'] || 'dev-secret-change-in-production',
    jwtIssuer: process.env['JWT_ISSUER'] || 'commercecms',
    jwtAccessTtl: process.env['JWT_ACCESS_TTL'] || '15m',
    jwtRefreshTtl: process.env['JWT_REFRESH_TTL'] || '7d',
    bcryptRounds: parseInt(process.env['BCRYPT_ROUNDS'] || '12', 10),
    mfaIssuer: process.env['MFA_ISSUER'] || 'CommerceCMS',
  };
}
