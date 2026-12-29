/**
 * MySQL access (mysql2). One pool for the whole process; every query is parameterised.
 * Repositories receive a `Db` so the same code runs inside or outside a transaction.
 */
import mysql, { Pool, PoolConnection, ResultSetHeader } from 'mysql2/promise';
import { env } from './env';

export interface WriteResult {
  insertId: number;
  affectedRows: number;
}

export interface Db {
  query<T = any>(sql: string, params?: unknown[]): Promise<T[]>;
  one<T = any>(sql: string, params?: unknown[]): Promise<T | null>;
  execute(sql: string, params?: unknown[]): Promise<WriteResult>;
}

let pool: Pool | null = null;

export function connectionOptions(database: string | undefined = env.DB_NAME): mysql.PoolOptions {
  return {
    host: env.DB_HOST,
    port: env.DB_PORT,
    user: env.DB_USER,
    password: env.DB_PASSWORD,
    database,
    waitForConnections: true,
    connectionLimit: env.DB_POOL_SIZE,
    charset: 'utf8mb4',
    timezone: 'Z', // JS Date <-> DATETIME always in UTC
    dateStrings: ['DATE'], // DATE columns stay plain 'YYYY-MM-DD' strings
    decimalNumbers: true,
    supportBigNumbers: true,
    ssl: env.DB_SSL ? { rejectUnauthorized: true } : undefined,
  };
}

export function getPool(): Pool {
  if (!pool) {
    pool = mysql.createPool(connectionOptions());
    // Session time zone UTC so CURRENT_TIMESTAMP and TIMESTAMP columns agree with `timezone: 'Z'`.
    pool.on('connection', (conn) => {
      conn.query("SET time_zone = '+00:00'");
    });
  }
  return pool;
}

export async function closePool(): Promise<void> {
  if (pool) {
    const p = pool;
    pool = null;
    await p.end();
  }
}

function wrap(executor: Pool | PoolConnection): Db {
  return {
    async query<T = any>(sql: string, params: unknown[] = []): Promise<T[]> {
      const [rows] = await executor.query(sql, params);
      return rows as T[];
    },
    async one<T = any>(sql: string, params: unknown[] = []): Promise<T | null> {
      const [rows] = await executor.query(sql, params);
      const list = rows as T[];
      return list.length > 0 ? list[0] : null;
    },
    async execute(sql: string, params: unknown[] = []): Promise<WriteResult> {
      const [result] = await executor.query(sql, params);
      const header = result as ResultSetHeader;
      return { insertId: header.insertId, affectedRows: header.affectedRows };
    },
  };
}

/** Pool-backed database handle (auto-commit). */
export const db: Db = {
  query: (sql, params) => wrap(getPool()).query(sql, params),
  one: (sql, params) => wrap(getPool()).one(sql, params),
  execute: (sql, params) => wrap(getPool()).execute(sql, params),
};

/** Runs `fn` inside one transaction: commit on success, rollback on any error. */
export async function withTransaction<T>(fn: (tx: Db) => Promise<T>): Promise<T> {
  const conn = await getPool().getConnection();
  try {
    await conn.query("SET time_zone = '+00:00'");
    await conn.beginTransaction();
    const result = await fn(wrap(conn));
    await conn.commit();
    return result;
  } catch (err) {
    try {
      await conn.rollback();
    } catch {
      /* ignore rollback failure, the original error matters */
    }
    throw err;
  } finally {
    conn.release();
  }
}

export async function pingDatabase(): Promise<boolean> {
  return (await checkDatabase()) === null;
}

/**
 * Tries one query. Returns null when the database answers, otherwise a sentence that says what
 * to fix (shown in the terminal at start-up, never sent to the browser).
 */
export async function checkDatabase(): Promise<string | null> {
  try {
    await db.query('SELECT 1');
    await db.query('SELECT 1 FROM users LIMIT 1'); // fails on a database without the tables
    return null;
  } catch (err) {
    const code = String((err as { code?: string }).code ?? '');
    if (code === 'ECONNREFUSED' || code === 'ETIMEDOUT' || code === 'ENOTFOUND') {
      return `No MySQL server answers at ${env.DB_HOST}:${env.DB_PORT}. Start MySQL (Windows: Start-Service MySQL80) or correct DB_HOST / DB_PORT in .env.`;
    }
    if (code === 'ER_ACCESS_DENIED_ERROR') {
      return `MySQL refused the login of user "${env.DB_USER}". Put your MySQL user name and password in DB_USER / DB_PASSWORD in .env.`;
    }
    if (code === 'ER_DBACCESS_DENIED_ERROR') {
      return `MySQL user "${env.DB_USER}" may not open the database "${env.DB_NAME}". Give that user rights on it, or use another DB_USER in .env.`;
    }
    if (code === 'ER_BAD_DB_ERROR' || code === 'ER_NO_SUCH_TABLE') {
      return `The database "${env.DB_NAME}" is not set up yet. Run "npm run db:setup" once in the project folder.`;
    }
    return `MySQL at ${env.DB_HOST}:${env.DB_PORT} answered with an error (${code || 'unknown'}): ${(err as Error).message}`;
  }
}
