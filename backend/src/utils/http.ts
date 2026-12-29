/**
 * Request helpers shared by controllers: typed context access, input parsing and paging.
 */
import type { Request } from 'express';
import { z } from 'zod';
import type { AuthContext, OrgContext, ProjectContext } from '../types';
import { HttpError, badRequest, unauthorized } from './errors';

export function authOf(req: Request): AuthContext {
  if (!req.auth) throw unauthorized();
  return req.auth;
}

export function orgOf(req: Request): OrgContext {
  if (!req.org) throw new HttpError(500, 'Organization context is missing.', 'SERVER_ERROR');
  return req.org;
}

export function projectOf(req: Request): ProjectContext {
  if (!req.projectCtx) throw new HttpError(500, 'Project context is missing.', 'SERVER_ERROR');
  return req.projectCtx;
}

/** Validates input with a zod schema; a failure becomes a 400 with one message per field. */
export function parseInput<S extends z.ZodType>(schema: S, data: unknown): z.infer<S> {
  const result = schema.safeParse(data);
  if (result.success) return result.data;
  const fieldErrors: Record<string, string> = {};
  for (const issue of result.error.issues) {
    const key = issue.path.join('.') || 'form';
    if (!fieldErrors[key]) fieldErrors[key] = issue.message;
  }
  const first = Object.values(fieldErrors)[0] ?? 'Invalid input.';
  throw badRequest(first, { fieldErrors });
}

/** Reads a positive integer route parameter. */
export function idParam(req: Request, name: string): number {
  const value = Number(req.params[name]);
  if (!Number.isInteger(value) || value <= 0) throw badRequest(`Invalid ${name}.`);
  return value;
}

export const pagingSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export function paging(query: unknown): { page: number; pageSize: number; limit: number; offset: number } {
  const { page, pageSize } = parseInput(pagingSchema, query);
  return { page, pageSize, limit: pageSize, offset: (page - 1) * pageSize };
}

export function slugify(text: string): string {
  const slug = text
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  return slug || 'organization';
}
