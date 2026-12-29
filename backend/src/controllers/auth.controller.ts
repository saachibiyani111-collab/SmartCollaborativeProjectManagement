import type { Request, Response } from 'express';
import { env } from '../config/env';
import { notificationRepo } from '../repositories/notification.repo';
import { userRepo } from '../repositories/user.repo';
import * as authService from '../services/auth.service';
import type { NewSession } from '../services/auth.service';
import { realtime } from '../sockets/realtime';
import { authOf, paging, parseInput } from '../utils/http';
import { changePasswordSchema, forgotPasswordSchema, loginSchema, preferencesSchema, profileSchema, registerSchema, resetPasswordSchema } from '../validators/auth.schema';
import { notificationQuery } from '../validators/work.schema';
import { idParam } from '../utils/http';
import { notFound } from '../utils/errors';

function cookieOptions() {
  return { httpOnly: true, secure: env.COOKIE_SECURE, sameSite: env.COOKIE_SAMESITE, path: '/' } as const;
}

function setSessionCookie(res: Response, session: NewSession) {
  res.cookie(env.SESSION_COOKIE_NAME, session.token, { ...cookieOptions(), expires: session.expiresAt });
}

const meta = (req: Request) => ({ userAgent: req.get('user-agent') ?? null, ip: req.ip ?? null });

export const authController = {
  async register(req: Request, res: Response) {
    const { user, session } = await authService.register(parseInput(registerSchema, req.body), meta(req));
    setSessionCookie(res, session);
    res.status(201).json(await authService.bootstrap(user));
  },

  async login(req: Request, res: Response) {
    const body = parseInput(loginSchema, req.body);
    const { user, session } = await authService.login(body.identifier, body.password, meta(req));
    setSessionCookie(res, session);
    res.json(await authService.bootstrap(user));
  },

  async logout(req: Request, res: Response) {
    if (req.auth) await authService.logout(req.auth.sessionId);
    res.clearCookie(env.SESSION_COOKIE_NAME, cookieOptions());
    res.json({ ok: true });
  },

  async me(req: Request, res: Response) {
    res.json(await authService.bootstrap(authOf(req).user));
  },

  /** Like /me, but answers 200 for a visitor too, so opening the site without a session is not an error. */
  async session(req: Request, res: Response) {
    if (!req.auth) {
      res.json({ authenticated: false });
      return;
    }
    res.json({ authenticated: true, ...(await authService.bootstrap(req.auth.user)) });
  },

  async forgotPassword(req: Request, res: Response) {
    const { email } = parseInput(forgotPasswordSchema, req.body);
    const result = await authService.requestPasswordReset(email);
    res.json({
      message: 'If an account exists for this e-mail address, a reset link has been sent.',
      // Present only outside production when no mail server is configured (see README).
      devResetUrl: result.devResetUrl,
    });
  },

  async resetPassword(req: Request, res: Response) {
    const body = parseInput(resetPasswordSchema, req.body);
    await authService.resetPassword(body.token, body.password);
    res.clearCookie(env.SESSION_COOKIE_NAME, cookieOptions());
    res.json({ message: 'Your password was changed. Please sign in with the new password.' });
  },

  async changePassword(req: Request, res: Response) {
    const auth = authOf(req);
    const body = parseInput(changePasswordSchema, req.body);
    await authService.changePassword(auth.user.id, auth.sessionId, body.currentPassword, body.newPassword);
    res.json({ message: 'Your password was changed.' });
  },

  async updateProfile(req: Request, res: Response) {
    const auth = authOf(req);
    const patch = parseInput(profileSchema, req.body);
    await userRepo.updateProfile(auth.user.id, {
      fullName: patch.fullName,
      jobTitle: patch.jobTitle === undefined ? undefined : patch.jobTitle || null,
      bio: patch.bio === undefined ? undefined : patch.bio || null,
      avatarColor: patch.avatarColor,
      isAvailable: patch.isAvailable,
      weeklyCapacityHours: patch.weeklyCapacityHours,
    });
    const user = await userRepo.findById(auth.user.id);
    if (!user) throw notFound('User');
    realtime.toUser(user.id, 'profile:updated', { userId: user.id });
    res.json({ user });
  },
};

export const notificationController = {
  async list(req: Request, res: Response) {
    const auth = authOf(req);
    const { page, pageSize, limit, offset } = paging(req.query);
    const { unreadOnly, type } = parseInput(notificationQuery, req.query);
    const result = await notificationRepo.list(auth.user.id, { unreadOnly, type, limit, offset });
    res.json({ items: result.rows, total: result.total, unread: result.unread, page, pageSize });
  },

  async unreadCount(req: Request, res: Response) {
    res.json({ unread: await notificationRepo.unreadCount(authOf(req).user.id) });
  },

  async markRead(req: Request, res: Response) {
    const auth = authOf(req);
    if (!(await notificationRepo.markRead(auth.user.id, idParam(req, 'notificationId')))) throw notFound('Notification');
    const unread = await notificationRepo.unreadCount(auth.user.id);
    realtime.toUser(auth.user.id, 'notification:read', { unread }); // keep other tabs in sync
    res.json({ unread });
  },

  async markAllRead(req: Request, res: Response) {
    const auth = authOf(req);
    await notificationRepo.markAllRead(auth.user.id);
    realtime.toUser(auth.user.id, 'notification:read', { unread: 0 });
    res.json({ unread: 0 });
  },

  async remove(req: Request, res: Response) {
    const auth = authOf(req);
    await notificationRepo.delete(auth.user.id, idParam(req, 'notificationId'));
    const unread = await notificationRepo.unreadCount(auth.user.id);
    realtime.toUser(auth.user.id, 'notification:read', { unread }); // keep other tabs in sync
    res.json({ unread });
  },

  async getPreferences(req: Request, res: Response) {
    res.json({ preferences: await notificationRepo.getPreferences(authOf(req).user.id) });
  },

  async setPreferences(req: Request, res: Response) {
    const auth = authOf(req);
    const preferences = parseInput(preferencesSchema, req.body);
    await notificationRepo.setPreferences(auth.user.id, preferences);
    res.json({ preferences });
  },
};
