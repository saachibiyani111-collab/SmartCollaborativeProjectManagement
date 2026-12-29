/**
 * Typed HTTP errors. They replace the custom Java exceptions (DependencyException,
 * OverloadedMemberException, DuplicateProjectException, ...) and keep their messages.
 */
export class HttpError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly code: string = 'ERROR',
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = 'HttpError';
  }
}

export const badRequest = (message: string, details?: unknown) => new HttpError(400, message, 'BAD_REQUEST', details);
export const unauthorized = (message = 'Please sign in to continue.') => new HttpError(401, message, 'UNAUTHORIZED');
export const forbidden = (message = 'You do not have permission to do this.') => new HttpError(403, message, 'FORBIDDEN');
export const notFound = (what = 'Item') => new HttpError(404, `${what} was not found.`, 'NOT_FOUND');
export const conflict = (message: string, code = 'CONFLICT', details?: unknown) => new HttpError(409, message, code, details);
export const unprocessable = (message: string, code = 'UNPROCESSABLE', details?: unknown) => new HttpError(422, message, code, details);
export const tooLarge = (message: string) => new HttpError(413, message, 'TOO_LARGE');
export const serviceUnavailable = (message: string, code = 'UNAVAILABLE') => new HttpError(503, message, code);
