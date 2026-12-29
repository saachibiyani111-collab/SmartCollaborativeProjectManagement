/**
 * Request hardening: origin check for state-changing requests (CSRF defence for cookie
 * sessions) and rate limiting.
 */
import type { NextFunction, Request, Response } from 'express';
import rateLimit from 'express-rate-limit';
import { env } from '../config/env';
import { forbidden } from '../utils/errors';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * A browser always sends an Origin header on cross-site POST/PUT/PATCH/DELETE. When it is present
 * it must be one of the configured front-end origins (or the API's own origin when the API serves
 * the front end itself). Requests from other sites are rejected before any cookie is trusted.
 */
export function originGuard(req: Request, _res: Response, next: NextFunction) {
  if (SAFE_METHODS.has(req.method)) return next();
  const origin = req.get('origin');
  if (!origin) return next(); // non-browser clients (tests, scripts) do not send Origin
  const normalized = origin.replace(/\/$/, '');
  const self = `${req.protocol}://${req.get('host')}`;
  if (env.corsOrigins.includes(normalized) || normalized === self) return next();
  next(forbidden('This request came from a website that is not allowed.'));
}

export function createLimiter(options: { windowMs: number; limit: number; message: string }) {
  return rateLimit({
    windowMs: options.windowMs,
    limit: options.limit,
    standardHeaders: true,
    legacyHeaders: false,
    skip: () => env.RATE_LIMIT_DISABLED,
    handler: (_req, res) => {
      res.status(429).json({ error: { message: options.message, code: 'RATE_LIMITED' } });
    },
  });
}

/** Sign-in, registration and password reset: 30 attempts per 15 minutes per address. */
export const authLimiter = createLimiter({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  message: 'Too many attempts. Please wait a few minutes and try again.',
});

/** General API ceiling: 600 requests per minute per address. */
export const apiLimiter = createLimiter({
  windowMs: 60 * 1000,
  limit: 600,
  message: 'Too many requests. Please slow down.',
});

/** Uploads: 60 per 10 minutes per address. */
export const uploadLimiter = createLimiter({
  windowMs: 10 * 60 * 1000,
  limit: 60,
  message: 'Too many uploads. Please wait a few minutes.',
});
