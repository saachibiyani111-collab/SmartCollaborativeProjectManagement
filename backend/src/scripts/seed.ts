/**
 * npm run seed — loads database/seed.sql (demo data) into an EMPTY database.
 * It never deletes anything: when users already exist the seed is skipped.
 */
import fs from 'node:fs';
import path from 'node:path';
import { closePool, db, getPool } from '../config/db';
import { env } from '../config/env';
import { ensureDatabaseExists, runMigrations, splitSqlStatements } from '../config/migrations';
import { todayInTimeZone } from '../domain/dates';

/**
 * @param todayIso the day all demo dates are counted from. The default is the application's own
 *   "today" (APP_TIMEZONE), not the date of the MySQL server: the two differ for some hours of
 *   every day when the server clock runs in another time zone, and the demo deadlines would
 *   then be one day off.
 */
export async function seedDatabase(log: (m: string) => void = () => undefined, todayIso: string = todayInTimeZone(env.APP_TIMEZONE)): Promise<boolean> {
  const existing = await db.one<{ n: number }>('SELECT COUNT(*) AS n FROM users');
  if (existing && existing.n > 0) {
    log(`Seed skipped: the database already contains ${existing.n} user(s). Existing data is never overwritten.`);
    return false;
  }
  const statements = splitSqlStatements(fs.readFileSync(path.join(env.rootDir, 'database', 'seed.sql'), 'utf8'));
  const conn = await getPool().getConnection();
  try {
    await conn.query("SET time_zone = '+00:00'");
    await conn.query('SET @today = ?', [todayIso]); // read by database/seed.sql
    await conn.beginTransaction();
    for (const statement of statements) await conn.query(statement);
    await conn.commit();
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
  log(`Seed complete: ${statements.length} statements.`);
  return true;
}

async function main() {
  await ensureDatabaseExists();
  await runMigrations((m) => console.log(m));
  const seeded = await seedDatabase((m) => console.log(m));
  if (seeded) {
    console.log('Demo logins (username / password): manager / manager123, admin / admin123, aarav / aarav123');
  }
}

if (require.main === module) {
  main()
    .catch((err) => {
      console.error(`Seed failed: ${err.message}`);
      process.exitCode = 1;
    })
    .finally(() => closePool());
}
