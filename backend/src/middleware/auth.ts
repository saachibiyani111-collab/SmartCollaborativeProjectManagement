/**
 * Authentication and membership middleware.
 *  - attachAuth:   resolves the HTTP-only session cookie to a user (if any)
 *  - requireAuth:  401 without a valid session
 *  - requireOrg:   the user must be an active member of :orgId (otherwise 404)
 *  - requireRole:  organization role check
 *  - loadProject:  the user must be allowed to see / contribute to / manage :projectId
 */
import type { NextFunction, Request, Response } from 'express';
import { env } from '../config/env';
import { orgRepo } from '../repositories/org.repo';
import { userRepo } from '../repositories/user.repo';
import { requireProject } from '../services/access.service';
import type { OrgRole } from '../types';
import { sha256 } from '../utils/crypto';
import { forbidden, notFound, unauthorized } from '../utils/errors';
import { authOf, idParam, orgOf } from '../utils/http';

export async function resolveSession(token: string | undefined | null) {
  if (!token || typeof token !== 'string' || token.length < 20 || token.length > 200) return null;
  return userRepo.findSession(sha256(token));
}

export async function attachAuth(req: Request, _res: Response, next: NextFunction) {
  const session = await resolveSession(req.cookies?.[env.SESSION_COOKIE_NAME]);
  if (session) {
    req.auth = { sessionId: session.sessionId, user: session.user };
  }
  next();
}

export function requireAuth(req: Request, _res: Response, next: NextFunction) {
  if (!req.auth) return next(unauthorized());
  next();
}

export async function requireOrg(req: Request, _res: Response, next: NextFunction) {
  const auth = authOf(req);
  const orgId = idParam(req, 'orgId');
  const membership = await orgRepo.membership(orgId, auth.user.id);
  if (!membership) throw notFound('Organization');
  req.org = { id: orgId, name: membership.name, role: membership.role };
  next();
}

export function requireRole(...roles: OrgRole[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!roles.includes(orgOf(req).role)) return next(forbidden('Your role does not allow this action.'));
    next();
  };
}

export function loadProject(mode: 'view' | 'contribute' | 'manage' = 'view') {
  return async (req: Request, _res: Response, next: NextFunction) => {
    const auth = authOf(req);
    const org = orgOf(req);
    req.projectCtx = await requireProject(org.id, auth.user.id, org.role, idParam(req, 'projectId'), mode);
    next();
  };
}

export function requirePlatformAdmin(req: Request, _res: Response, next: NextFunction) {
  if (!authOf(req).user.isPlatformAdmin) return next(forbidden('Only a platform administrator can do this.'));
  next();
}
