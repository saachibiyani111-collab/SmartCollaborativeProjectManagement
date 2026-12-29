/**
 * npm run migrate — creates the database if needed and applies all pending migrations.
 */
import { closePool } from '../config/db';
import { env } from '../config/env';
import { ensureDatabaseExists, runMigrations } from '../config/migrations';

async function main() {
  console.log(`Database: ${env.DB_USER}@${env.DB_HOST}:${env.DB_PORT}/${env.DB_NAME}`);
  await ensureDatabaseExists();
  const report = await runMigrations((m) => console.log(m));
  if (report.applied.length === 0) console.log('Database is already up to date.');
  else console.log(`Done. Applied: ${report.applied.join(', ')}`);
}

main()
  .catch((err) => {
    console.error(`Migration failed: ${err.message}`);
    process.exitCode = 1;
  })
  .finally(() => closePool());
