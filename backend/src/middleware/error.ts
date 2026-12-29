/**
 * 404 handler and the single error handler. Errors are logged; clients only ever receive a
 * safe message (never a stack trace or SQL text).
 */
import type { NextFunction, Request, Response } from 'express';
import { HttpError } from '../utils/errors';
import { logger } from '../utils/logger';

export function notFoundHandler(req: Request, res: Response) {
  res.status(404).json({ error: { message: 'This address does not exist.', code: 'NOT_FOUND' } });
}

// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function errorHandler(err: any, req: Request, res: Response, _next: NextFunction) {
  if (res.headersSent) return;

  if (err instanceof HttpError) {
    if (err.status >= 500) logger.error(err.message, { path: req.path, code: err.code });
    res.status(err.status).json({ error: { message: err.message, code: err.code, details: err.details } });
    return;
  }

  // Upload errors (multer)
  if (err?.name === 'MulterError') {
    const tooBig = err.code === 'LIMIT_FILE_SIZE';
    res.status(tooBig ? 413 : 400).json({
      error: { message: tooBig ? 'The file is larger than the allowed size.' : 'The upload could not be processed.', code: tooBig ? 'TOO_LARGE' : 'UPLOAD_ERROR' },
    });
    return;
  }

  // Body parser errors
  if (err?.type === 'entity.parse.failed') {
    res.status(400).json({ error: { message: 'The request body is not valid JSON.', code: 'BAD_REQUEST' } });
    return;
  }
  if (err?.type === 'entity.too.large') {
    res.status(413).json({ error: { message: 'The request is too large.', code: 'TOO_LARGE' } });
    return;
  }

  // Client errors raised inside Express itself (for example a stored file that vanished while it was being sent)
  if (typeof err?.status === 'number' && err.status >= 400 && err.status < 500) {
    const missing = err.status === 404;
    res.status(err.status).json({ error: { message: missing ? 'This item was not found.' : 'The request could not be processed.', code: missing ? 'NOT_FOUND' : 'BAD_REQUEST' } });
    return;
  }

  // MySQL duplicate key that was not handled explicitly
  if (err?.code === 'ER_DUP_ENTRY') {
    res.status(409).json({ error: { message: 'This item already exists.', code: 'CONFLICT' } });
    return;
  }

  logger.error('Unhandled error', { path: req.path, method: req.method, message: err?.message, stack: err?.stack, sqlCode: err?.code });
  res.status(500).json({ error: { message: 'Something went wrong on the server. Please try again.', code: 'SERVER_ERROR' } });
}
