/**
 * Database migration runner.
 *  - Runs database/migrations/*.sql in file-name order, once each (tracked in schema_migrations).
 *  - Never drops tables or rows. Statements that were already applied (for example after an
 *    interrupted run) are recognised by their MySQL error code and skipped.
 *  - After the SQL migrations, legacy plain-text passwords are replaced by bcrypt hashes.
 */
import fs from 'node:fs';
import path from 'node:path';
import mysql from 'mysql2/promise';
import { hashPassword, isBcryptHash } from '../utils/password';
import { connectionOptions, getPool } from './db';
import { env } from './env';

/** "Already exists / already gone" errors — safe to skip when a migration is re-run. */
const ALREADY_APPLIED = new Set([
  1050, // table already exists
  1060, // duplicate column name
  1061, // duplicate key name
  1091, // can't drop: column/key does not exist
  1826, // duplicate foreign key constraint name
  1022, // duplicate key (constraint name) on write
]);

export function splitSqlStatements(sql: string): string[] {
  const withoutComments = sql
    .split(/\r?\n/)
    .filter((line) => !line.trim().startsWith('--'))
    .join('\n');
  return withoutComments
    .split(/;\s*(?:\r?\n|$)/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

/** Creates the database itself when it does not exist yet. */
export async function ensureDatabaseExists(): Promise<void> {
  const options = connectionOptions(undefined);
  const conn = await mysql.createConnection({
    host: options.host,
    port: options.port,
    user: options.user,
    password: options.password,
    ssl: options.ssl,
  });
  try {
    await conn.query(`CREATE DATABASE IF NOT EXISTS \`${env.DB_NAME.replace(/`/g, '')}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
  } finally {
    await conn.end();
  }
}

async function tableExists(conn: mysql.PoolConnection, table: string): Promise<boolean> {
  const [rows] = await conn.query('SELECT 1 FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = ?', [table]);
  return (rows as unknown[]).length > 0;
}

/** Checks that must pass before a migration starts, so existing data is never damaged. */
async function preflight(conn: mysql.PoolConnection, file: string): Promise<void> {
  if (file.startsWith('002_') && (await tableExists(conn, 'users'))) {
    const [rows] = await conn.query(
      `SELECT LOWER(TRIM(email)) AS email, COUNT(*) AS n FROM users
       WHERE email IS NOT NULL AND TRIM(email) <> '' GROUP BY LOWER(TRIM(email)) HAVING n > 1`,
    );
    const duplicates = rows as { email: string; n: number }[];
    if (duplicates.length > 0) {
      const list = duplicates.map((d) => `${d.email} (${d.n} users)`).join(', ');
      throw new Error(
        `Migration ${file} stopped before changing anything: these e-mail addresses are used by more than one user: ${list}. ` +
          'The web application signs users in by e-mail, so each address must be unique. Please give those users different e-mail addresses and run the migration again.',
      );
    }
  }
}

export interface MigrationReport {
  applied: string[];
  skippedStatements: number;
  hashedLegacyPasswords: number;
}

export async function runMigrations(log: (message: string) => void = () => undefined): Promise<MigrationReport> {
  const report: MigrationReport = { applied: [], skippedStatements: 0, hashedLegacyPasswords: 0 };
  const conn = await getPool().getConnection();
  try {
    await conn.query("SET time_zone = '+00:00'");
    await conn.query(
      `CREATE TABLE IF NOT EXISTS schema_migrations (
         version VARCHAR(120) NOT NULL PRIMARY KEY,
         applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
       ) ENGINE=InnoDB`,
    );
    const [doneRows] = await conn.query('SELECT version FROM schema_migrations');
    const done = new Set((doneRows as { version: string }[]).map((r) => r.version));

    const files = fs
      .readdirSync(env.migrationsDir)
      .filter((f) => f.endsWith('.sql'))
      .sort();

    for (const file of files) {
      if (done.has(file)) continue;
      await preflight(conn, file);
      const statements = splitSqlStatements(fs.readFileSync(path.join(env.migrationsDir, file), 'utf8'));
      log(`Applying ${file} (${statements.length} statements)`);
      for (const statement of statements) {
        try {
          await conn.query(statement);
        } catch (err) {
          const errno = (err as { errno?: number }).errno;
          if (errno !== undefined && ALREADY_APPLIED.has(errno)) {
            report.skippedStatements++;
            continue;
          }
          const preview = statement.replace(/\s+/g, ' ').slice(0, 160);
          throw new Error(`Migration ${file} failed at: ${preview} ... -> ${(err as Error).message}`);
        }
      }
      await conn.query('INSERT INTO schema_migrations (version) VALUES (?)', [file]);
      report.applied.push(file);
    }

    report.hashedLegacyPasswords = await hashLegacyPasswords(conn);
    if (report.hashedLegacyPasswords > 0) {
      log(`Secured ${report.hashedLegacyPasswords} legacy plain-text password(s) with bcrypt`);
    }
  } finally {
    conn.release();
  }
  return report;
}

/** Replaces every password value that is not a bcrypt hash by the bcrypt hash of that value. */
async function hashLegacyPasswords(conn: mysql.PoolConnection): Promise<number> {
  const [rows] = await conn.query('SELECT user_id, password_hash FROM users');
  let count = 0;
  for (const row of rows as { user_id: number; password_hash: string }[]) {
    if (!isBcryptHash(row.password_hash)) {
      await conn.query('UPDATE users SET password_hash = ? WHERE user_id = ?', [await hashPassword(row.password_hash), row.user_id]);
      count++;
    }
  }
  return count;
}
