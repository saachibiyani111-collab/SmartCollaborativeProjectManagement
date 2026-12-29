/**
 * HTTP + Socket.IO server entry point.
 *   development:  npm run dev      production:  npm run build && npm start
 */
import http from 'node:http';
import { createApp } from './app';
import { checkDatabase, closePool } from './config/db';
import { env } from './config/env';
import { startMonitors, stopMonitors } from './jobs/monitors';
import { closeSockets, initSockets } from './sockets';
import { logger } from './utils/logger';

async function main() {
  const databaseProblem = await checkDatabase();
  if (databaseProblem) {
    logger.error(`The API did not start. ${databaseProblem} Then save any file in backend/src or run "npm run dev" again.`);
    process.exit(1);
  }

  const app = createApp();
  const server = http.createServer(app);
  const io = initSockets(server);
  startMonitors();

  server.listen(env.PORT, () => {
    logger.info(`API listening on http://localhost:${env.PORT}`, { environment: env.NODE_ENV, allowedOrigins: env.corsOrigins });
    if (!env.githubConfigured) logger.info('GitHub integration is switched off: set GITHUB_CLIENT_ID, GITHUB_CLIENT_SECRET and TOKEN_ENCRYPTION_KEY (docs/GITHUB_SETUP.md)');
    if (!env.smtpConfigured) logger.info('E-mail is in log-only mode: SMTP_HOST is not set');
  });

  const shutdown = async (signal: string) => {
    logger.info(`${signal} received, shutting down`);
    stopMonitors();
    await closeSockets(io);
    server.close(async () => {
      await closePool();
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10_000).unref();
  };
  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

process.on('unhandledRejection', (reason) => {
  logger.error('Unhandled promise rejection', { reason: String(reason) });
});

main().catch((err) => {
  logger.error('Server failed to start', { message: err.message, stack: err.stack });
  process.exit(1);
});
