/**
 * Tokens and encryption helpers.
 *  - Session, invitation and password-reset tokens are random; only their SHA-256 hash is stored.
 *  - GitHub access tokens and the short-lived GitHub sign-in state are encrypted with AES-256-GCM
 *    (TOKEN_ENCRYPTION_KEY). Authenticated encryption also proves that a value was written by this server.
 */
import crypto from 'node:crypto';
import { env } from '../config/env';
import { serviceUnavailable } from './errors';

export function randomToken(bytes = 32): string {
  return crypto.randomBytes(bytes).toString('base64url');
}

export function sha256(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function encryptionKey(): Buffer {
  const raw = env.TOKEN_ENCRYPTION_KEY;
  if (!raw || !/^[0-9a-fA-F]{64}$/.test(raw)) {
    throw serviceUnavailable(
      'TOKEN_ENCRYPTION_KEY is not configured. Set it to 64 hexadecimal characters in the .env file.',
      'ENCRYPTION_KEY_MISSING',
    );
  }
  return Buffer.from(raw, 'hex');
}

export function encryptSecret(plain: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', encryptionKey(), iv);
  const data = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  return ['v1', iv.toString('base64'), cipher.getAuthTag().toString('base64'), data.toString('base64')].join(':');
}

export function decryptSecret(stored: string): string {
  const [version, iv, tag, data] = stored.split(':');
  if (version !== 'v1' || !iv || !tag || !data) throw new Error('Unsupported secret format');
  const decipher = crypto.createDecipheriv('aes-256-gcm', encryptionKey(), Buffer.from(iv, 'base64'));
  decipher.setAuthTag(Buffer.from(tag, 'base64'));
  return Buffer.concat([decipher.update(Buffer.from(data, 'base64')), decipher.final()]).toString('utf8');
}

export function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}
