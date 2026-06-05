import bcrypt from 'bcrypt';
import { loadAuthConfig } from './config.js';

const config = loadAuthConfig();

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, config.bcryptRounds);
}

export async function verifyPassword(
  password: string,
  hash: string,
): Promise<boolean> {
  return bcrypt.compare(password, hash);
}
