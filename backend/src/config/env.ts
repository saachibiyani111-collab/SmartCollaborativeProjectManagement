/**
 * Environment configuration. Values come from the project-root `.env` (or `backend/.env`).
 * Nothing secret is hard-coded; see `.env.example` for every variable.
 */
import path from 'node:path';
import dotenv from 'dotenv';
import { z } from 'zod';

const rootDir = path.resolve(__dirname, '../../..');
dotenv.config({ path: path.join(rootDir, '.env'), quiet: true });
dotenv.config({ path: path.resolve(__dirname, '../../.env'), quiet: true });

const bool = (fallback: boolean) =>
  z
    .string()
    .optional()
    .transform((v) => (v === undefined || v === '' ? fallback : ['1', 'true', 'yes', 'on'].includes(v.toLowerCase())));

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(5000),
  APP_URL: z.string().default('http://localhost:5173'),
  API_URL: z.string().default('http://localhost:5000'),
  CORS_ORIGINS: z.string().optional(),
  TRUST_PROXY: bool(false),
  SERVE_FRONTEND: bool(false),

  DB_HOST: z.string().default('127.0.0.1'),
  DB_PORT: z.coerce.number().int().positive().default(3306),
  DB_USER: z.string().default('root'),
  DB_PASSWORD: z.string().default(''),
  DB_NAME: z.string().default('smart_project_management'),
  DB_SSL: bool(false),
  DB_POOL_SIZE: z.coerce.number().int().positive().default(10),

  SESSION_COOKIE_NAME: z.string().default('scpm_session'),
  SESSION_TTL_DAYS: z.coerce.number().positive().default(7),
  COOKIE_SECURE: bool(false),
  COOKIE_SAMESITE: z.enum(['lax', 'strict', 'none']).default('lax'),
  TOKEN_ENCRYPTION_KEY: z.string().optional(),

  APP_TIMEZONE: z.string().default('Asia/Kolkata'),
  UPLOAD_DIR: z.string().optional(),
  MAX_UPLOAD_MB: z.coerce.number().positive().default(10),
  LOG_DIR: z.string().optional(),

  SMTP_HOST: z.string().optional(),
  SMTP_PORT: z.coerce.number().int().positive().default(587),
  SMTP_SECURE: bool(false),
  SMTP_USER: z.string().optional(),
  SMTP_PASSWORD: z.string().optional(),
  SMTP_FROM: z.string().default('Smart Collaborative PM <no-reply@localhost>'),

  GITHUB_CLIENT_ID: z.string().optional(),
  GITHUB_CLIENT_SECRET: z.string().optional(),
  GITHUB_OAUTH_SCOPE: z.string().default('read:user repo'),
  GITHUB_WEB_URL: z.string().default('https://github.com'),
  GITHUB_API_URL: z.string().default('https://api.github.com'),

  MONITOR_INTERVAL_SECONDS: z.coerce.number().int().min(0).default(300),
  INVITATION_TTL_DAYS: z.coerce.number().positive().default(7),
  PASSWORD_RESET_TTL_MINUTES: z.coerce.number().positive().default(60),
  RATE_LIMIT_DISABLED: bool(false),
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  const lines = parsed.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`).join('\n');
  throw new Error(`Invalid environment configuration:\n${lines}`);
}
const e = parsed.data;

if (e.NODE_ENV === 'production' && e.COOKIE_SAMESITE === 'none' && !e.COOKIE_SECURE) {
  throw new Error('COOKIE_SAMESITE=none requires COOKIE_SECURE=true (browsers reject it otherwise).');
}

export const env = {
  ...e,
  isProduction: e.NODE_ENV === 'production',
  isTest: e.NODE_ENV === 'test',
  rootDir,
  corsOrigins: (e.CORS_ORIGINS ?? e.APP_URL)
    .split(',')
    .map((s) => s.trim().replace(/\/$/, ''))
    .filter(Boolean),
  uploadDir: path.resolve(rootDir, e.UPLOAD_DIR ?? 'uploads'),
  migrationsDir: path.join(rootDir, 'database', 'migrations'),
  frontendDist: path.join(rootDir, 'frontend', 'dist'),
  smtpConfigured: Boolean(e.SMTP_HOST),
  encryptionKeyValid: /^[0-9a-fA-F]{64}$/.test(e.TOKEN_ENCRYPTION_KEY ?? ''),
  githubConfigured: Boolean(e.GITHUB_CLIENT_ID && e.GITHUB_CLIENT_SECRET && /^[0-9a-fA-F]{64}$/.test(e.TOKEN_ENCRYPTION_KEY ?? '')),
};

export type Env = typeof env;
