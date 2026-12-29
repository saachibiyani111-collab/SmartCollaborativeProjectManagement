/**
 * Recreates a TEST database from the migrations and the demo seed. Used by the browser tests
 * (e2e/run.mjs). It refuses to run unless DB_NAME ends with "_test" or "_e2e" and UPLOAD_DIR is
 * a test folder, so it can never be pointed at real data by accident.
 *
 *   DB_NAME=smart_project_management_e2e UPLOAD_DIR=backend/.e2e-uploads npx tsx tests/reset-db.ts
 */
import { closePool } from '../src/config/db';
import { env, resetDatabase } from './helpers';

resetDatabase()
  .then(async () => {
    await closePool();
    console.log(`Test database "${env.DB_NAME}" was recreated with the demo data.`);
  })
  .catch((err) => {
    console.error((err as Error).message);
    process.exit(1);
  });
