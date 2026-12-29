/**
 * Express application (no network listener here, so tests can use it directly).
 */
import fs from 'node:fs';
import path from 'node:path';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { pingDatabase } from './config/db';
import { env } from './config/env';
import { attachAuth } from './middleware/auth';
import { errorHandler, notFoundHandler } from './middleware/error';
import { apiLimiter, originGuard } from './middleware/security';
import { apiRouter } from './routes';

/** Avatars of a GitHub Enterprise Server come from its own host; github.com uses avatars.githubusercontent.com. */
function githubImageSources(): string[] {
  try {
    const origin = new URL(env.GITHUB_WEB_URL).origin;
    return origin === 'https://github.com' ? [] : [origin];
  } catch {
    return [];
  }
}

/** WebSocket addresses of this installation ('self' alone is not enough in every browser). */
function socketSources(): string[] {
  const sources = new Set<string>();
  for (const address of [env.API_URL, env.APP_URL]) {
    try {
      const url = new URL(address);
      sources.add(`${url.protocol === 'https:' ? 'wss:' : 'ws:'}//${url.host}`);
    } catch {
      /* not an address: ignore */
    }
  }
  return [...sources];
}

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  if (env.TRUST_PROXY) app.set('trust proxy', 1); // behind a reverse proxy: correct client IP and https detection

  app.use(
    helmet({
      contentSecurityPolicy: {
        useDefaults: true,
        directives: {
          'default-src': ["'self'"],
          'script-src': ["'self'"],
          'style-src': ["'self'", "'unsafe-inline'"],
          'img-src': ["'self'", 'data:', 'blob:', 'https://avatars.githubusercontent.com', ...githubImageSources()],
          'font-src': ["'self'", 'data:'],
          'connect-src': ["'self'", ...socketSources()],
          'frame-src': ["'self'", 'blob:'],
          'object-src': ["'none'"],
          'frame-ancestors': ["'self'"],
          'upgrade-insecure-requests': env.isProduction && env.COOKIE_SECURE ? [] : null,
        },
      },
      crossOriginResourcePolicy: { policy: 'same-site' },
    }),
  );

  // Only the configured front-end origins may call the API with cookies.
  app.use(cors({ origin: env.corsOrigins, credentials: true }));
  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());

  app.get('/api/health', async (_req, res) => {
    const database = await pingDatabase();
    res.status(database ? 200 : 503).json({ status: database ? 'ok' : 'degraded', database, time: new Date().toISOString() });
  });

  app.use('/api', apiLimiter, originGuard, attachAuth, apiRouter);
  app.use('/api', notFoundHandler);

  // Optional single-server deployment: the API also serves the built React app.
  if (env.SERVE_FRONTEND && fs.existsSync(path.join(env.frontendDist, 'index.html'))) {
    app.use(express.static(env.frontendDist, { index: false, maxAge: env.isProduction ? '7d' : 0 }));
    app.use((req, res, next) => {
      if (req.method !== 'GET' || req.path.startsWith('/socket.io')) return next();
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(path.join(env.frontendDist, 'index.html'));
    });
  }

  app.use(errorHandler);
  return app;
}
