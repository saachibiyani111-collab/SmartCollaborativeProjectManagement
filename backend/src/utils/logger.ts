/**
 * Small structured logger. One JSON line per entry on stdout/stderr; errors are also appended
 * to LOG_DIR/error.log when LOG_DIR is set (useful on a server without a log collector).
 */
import fs from 'node:fs';
import path from 'node:path';
import { env } from '../config/env';

type Level = 'debug' | 'info' | 'warn' | 'error';

function write(level: Level, message: string, meta?: Record<string, unknown>) {
  if (env.isTest && level !== 'error') return;
  const entry = { time: new Date().toISOString(), level, message, ...meta };
  const line = JSON.stringify(entry);
  if (level === 'error' || level === 'warn') console.error(line);
  else console.log(line);
  if (level === 'error' && env.LOG_DIR) {
    try {
      fs.mkdirSync(env.LOG_DIR, { recursive: true });
      fs.appendFileSync(path.join(env.LOG_DIR, 'error.log'), `${line}\n`);
    } catch {
      /* logging must never crash the app */
    }
  }
}

export const logger = {
  debug: (message: string, meta?: Record<string, unknown>) => {
    if (!env.isProduction) write('debug', message, meta);
  },
  info: (message: string, meta?: Record<string, unknown>) => write('info', message, meta),
  warn: (message: string, meta?: Record<string, unknown>) => write('warn', message, meta),
  error: (message: string, meta?: Record<string, unknown>) => write('error', message, meta),
};
