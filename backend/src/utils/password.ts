/**
 * Password hashing (bcrypt). The desktop application stored and compared plain text;
 * the web application only ever stores bcrypt hashes.
 */
import bcrypt from 'bcryptjs';
import { env } from '../config/env';

const ROUNDS = env.isTest ? 4 : 12;
const BCRYPT_PATTERN = /^\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}$/;

export function isBcryptHash(value: string): boolean {
  return BCRYPT_PATTERN.test(value);
}

export async function hashPassword(plain: string): Promise<string> {
  return bcrypt.hash(plain, ROUNDS);
}

export async function verifyPassword(plain: string, hash: string): Promise<boolean> {
  if (!isBcryptHash(hash)) return false; // never compare against a non-hashed value
  return bcrypt.compare(plain, hash);
}

/** Returns a message when the password is too weak, otherwise null. */
export function passwordProblem(password: string): string | null {
  if (password.length < 8) return 'Password must be at least 8 characters long.';
  if (password.length > 72) return 'Password must be at most 72 characters long.';
  if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) return 'Password must contain at least one letter and one number.';
  return null;
}
