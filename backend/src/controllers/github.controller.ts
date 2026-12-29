import type { Request, Response } from 'express';
import { z } from 'zod';
import { env } from '../config/env';
import * as githubService from '../services/github.service';
import { HttpError } from '../utils/errors';
import { authOf, orgOf, parseInput, projectOf } from '../utils/http';
import { repoLinkSchema } from '../validators/work.schema';

const frontEnd = (path: string) => `${env.APP_URL.replace(/\/$/, '')}${path}`;
const stateCookie = { httpOnly: true, secure: env.COOKIE_SECURE, sameSite: 'lax', path: '/api/github' } as const;

export const githubController = {
  async status(req: Request, res: Response) {
    res.json(await githubService.connectionStatus(authOf(req).user));
  },

  /** Browser navigation: redirects to GitHub's consent page. */
  async oauthStart(req: Request, res: Response) {
    const returnTo = typeof req.query.returnTo === 'string' ? req.query.returnTo : '/github';
    try {
      const { url, cookieValue, maxAgeMs } = githubService.startOAuth(authOf(req).user, returnTo);
      res.cookie(githubService.GITHUB_STATE_COOKIE, cookieValue, { ...stateCookie, maxAge: maxAgeMs });
      res.redirect(url);
    } catch (err) {
      // This is a page navigation, so a problem is shown in the app instead of as raw JSON.
      const message = err instanceof HttpError ? err.message : 'GitHub sign-in could not be started.';
      res.redirect(frontEnd(`/github?github=error&message=${encodeURIComponent(message)}`));
    }
  },

  /** GitHub redirects here. The user is sent back to the front end with a result flag. */
  async oauthCallback(req: Request, res: Response) {
    const cookieValue = req.cookies?.[githubService.GITHUB_STATE_COOKIE];
    res.clearCookie(githubService.GITHUB_STATE_COOKIE, stateCookie);
    if (!req.auth) {
      res.redirect(frontEnd('/login?next=/github'));
      return;
    }
    if (typeof req.query.error === 'string') {
      res.redirect(frontEnd('/github?github=denied'));
      return;
    }
    try {
      const { returnTo } = await githubService.finishOAuth(
        req.auth.user,
        { code: typeof req.query.code === 'string' ? req.query.code : undefined, state: typeof req.query.state === 'string' ? req.query.state : undefined },
        cookieValue,
      );
      res.redirect(frontEnd(`${returnTo}${returnTo.includes('?') ? '&' : '?'}github=connected`));
    } catch (err) {
      const message = err instanceof HttpError ? err.message : 'GitHub sign-in failed.';
      res.redirect(frontEnd(`/github?github=error&message=${encodeURIComponent(message)}`));
    }
  },

  async disconnect(req: Request, res: Response) {
    const { revoked } = await githubService.disconnect(authOf(req).user);
    res.json({ ok: true, revoked });
  },

  async projectLinks(req: Request, res: Response) {
    res.json({ projects: await githubService.listProjectLinks(orgOf(req), authOf(req).user) });
  },

  async repos(req: Request, res: Response) {
    const query = parseInput(z.object({ page: z.coerce.number().int().min(1).max(50).default(1), search: z.string().trim().max(100).optional() }), req.query);
    res.json({ ...(await githubService.listRepositories(authOf(req).user, query)), page: query.page });
  },

  async projectRepository(req: Request, res: Response) {
    res.json(await githubService.projectRepository(projectOf(req), authOf(req).user));
  },

  async linkRepository(req: Request, res: Response) {
    const { repoFullName } = parseInput(repoLinkSchema, req.body);
    res.json({ link: await githubService.linkRepository(orgOf(req), authOf(req).user, projectOf(req), repoFullName) });
  },

  async unlinkRepository(req: Request, res: Response) {
    await githubService.unlinkRepository(orgOf(req), authOf(req).user, projectOf(req));
    res.json({ ok: true });
  },
};
