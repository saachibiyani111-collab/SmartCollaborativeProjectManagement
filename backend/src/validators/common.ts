/** Shared zod building blocks for request validation. */
import { z } from 'zod';
import { isIsoDate } from '../domain/dates';

export const isoDate = z.string().refine(isIsoDate, 'Please use a valid date (YYYY-MM-DD).');
export const positiveId = z.coerce.number().int().positive();
export const idList = z.array(positiveId).max(200);
export const emailField = z.string().trim().toLowerCase().min(3, 'Please enter an e-mail address.').max(100).email('Please enter a valid e-mail address.');
export const optionalText = (max: number) => z.string().trim().max(max).nullish();
export const orgRole = z.enum(['ADMIN', 'PROJECT_MANAGER', 'TEAM_MEMBER']);
export const projectRole = z.enum(['MANAGER', 'CONTRIBUTOR', 'VIEWER']);
export const projectStatus = z.enum(['PLANNING', 'IN_PROGRESS', 'COMPLETED', 'ON_HOLD']);
export const priority = z.enum(['LOW', 'MEDIUM', 'HIGH']);
export const taskStatus = z.enum(['NOT_STARTED', 'IN_PROGRESS', 'IN_REVIEW', 'COMPLETED', 'BLOCKED']);
export const candidatePool = z.enum(['ORGANIZATION', 'PROJECT']).default('ORGANIZATION');
export const queryFlag = z
  .enum(['true', 'false', '1', '0'])
  .optional()
  .transform((v) => v === 'true' || v === '1');
