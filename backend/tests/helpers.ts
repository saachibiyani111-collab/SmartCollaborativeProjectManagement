/**
 * Shared helpers for the integration tests (real Express app + real MySQL test database).
 */
import fs from 'node:fs';
import path from 'node:path';
import mysql from 'mysql2/promise';
import request from 'supertest';
import { createApp } from '../src/app';
import { closePool, connectionOptions, db } from '../src/config/db';
import { env } from '../src/config/env';
import { runMigrations } from '../src/config/migrations';
import { seedDatabase } from '../src/scripts/seed';

export const app = createApp();
export type Agent = ReturnType<typeof request.agent>;

/**
 * Guard: the destructive reset below may only ever run on a database whose name ends in "_test"
 * (integration tests) or "_e2e" (browser tests). It can never touch the development or a real database.
 */
function assertTestDatabase() {
  if (!/_(test|e2e)$/.test(env.DB_NAME)) {
    throw new Error(`Refusing to reset "${env.DB_NAME}": tests only run on a database whose name ends with "_test" or "_e2e".`);
  }
}

/** The same guard for files: only a folder that was made for tests is ever emptied. */
function assertTestUploads() {
  const name = path.basename(env.uploadDir);
  if (name !== '.test-uploads' && name !== '.e2e-uploads') {
    throw new Error(`Refusing to delete "${env.uploadDir}": tests only clean the folders .test-uploads and .e2e-uploads (set UPLOAD_DIR).`);
  }
}
function removeTestUploads() {
  assertTestUploads();
  fs.rmSync(env.uploadDir, { recursive: true, force: true });
}

async function adminConnection() {
  const o = connectionOptions(undefined);
  return mysql.createConnection({ host: o.host, port: o.port, user: o.user, password: o.password, multipleStatements: true });
}

/** Drops and recreates the test database, then applies all migrations. */
export async function resetDatabase(options: { seed?: boolean } = { seed: true }) {
  assertTestDatabase();
  assertTestUploads(); // checked before anything is changed
  await closePool();
  const conn = await adminConnection();
  await conn.query(`DROP DATABASE IF EXISTS \`${env.DB_NAME}\``);
  await conn.query(`CREATE DATABASE \`${env.DB_NAME}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
  await conn.end();
  await runMigrations();
  if (options.seed !== false) await seedDatabase();
  removeTestUploads();
}

/** Loads the ORIGINAL legacy schema + sample data (from the backup folder) into the test database. */
export async function loadLegacyDatabase() {
  assertTestDatabase();
  await closePool();
  const conn = await adminConnection();
  await conn.query(`DROP DATABASE IF EXISTS \`${env.DB_NAME}\``);
  for (const file of ['schema.sql', 'sample_data.sql']) {
    const sql = fs
      .readFileSync(path.join(env.rootDir, 'legacy-java-backup', 'database', file), 'utf8')
      .replace(/smart_project_management/g, env.DB_NAME);
    await conn.query(sql);
  }
  await conn.end();
}

export async function closeDatabase() {
  await closePool();
  removeTestUploads();
}

export function agent(): Agent {
  return request.agent(app);
}

export async function loginAs(identifier: string, password: string): Promise<Agent> {
  const a = agent();
  const res = await a.post('/api/auth/login').send({ identifier, password });
  if (res.status !== 200) throw new Error(`Login failed for ${identifier}: ${res.status} ${JSON.stringify(res.body)}`);
  return a;
}

/** Demo accounts from database/seed.sql (organization 1). */
export const demo = {
  admin: () => loginAs('admin', 'admin123'),
  manager: () => loginAs('manager', 'manager123'),
  aarav: () => loginAs('aarav', 'aarav123'),
  meera: () => loginAs('meera', 'meera123'),
  rohan: () => loginAs('rohan', 'rohan123'),
  vikram: () => loginAs('vikram', 'vikram123'),
  kabir: () => loginAs('kabir', 'kabir123'),
  ishita: () => loginAs('ishita', 'ishita123'),
};

/** Registers a brand-new user who creates their own organization. Returns the agent and ids. */
export async function registerWithOrg(name: string, email: string, organizationName: string, password = 'Passw0rd!') {
  const a = agent();
  const res = await a.post('/api/auth/register').send({ fullName: name, email, password, organizationName });
  if (res.status !== 201) throw new Error(`Registration failed: ${res.status} ${JSON.stringify(res.body)}`);
  return { agent: a, userId: res.body.user.id as number, orgId: res.body.organizations[0].id as number };
}

export function sessionCookieOf(a: Agent): string {
  // supertest keeps cookies in its jar; this returns "name=value" for use in a Socket.IO handshake
  const jar = (a as unknown as { jar: { getCookies: (opts: unknown) => { name: string; value: string }[] } }).jar;
  const cookies = jar.getCookies({ domain: '127.0.0.1', path: '/', secure: false, script: false });
  const session = cookies.find((c) => c.name === env.SESSION_COOKIE_NAME);
  if (!session) throw new Error('No session cookie in agent');
  return `${session.name}=${session.value}`;
}

export { db, env };
