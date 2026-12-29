/**
 * Registration, sign-in, sign-out and password reset.
 * Sessions are random tokens kept in an HTTP-only cookie; only the SHA-256 hash is stored.
 */
import { withTransaction } from '../config/db';
import { env } from '../config/env';
import { orgRepo } from '../repositories/org.repo';
import { userRepo } from '../repositories/user.repo';
import type { SessionUser } from '../types';
import { randomToken, sha256 } from '../utils/crypto';
import { badRequest, conflict, forbidden, unauthorized } from '../utils/errors';
import { hashPassword, passwordProblem, verifyPassword } from '../utils/password';
import { sendMail } from './mail.service';
import { acceptInvitationInTx, afterInvitationAccepted, createOrganizationInTx } from './org.service';

export interface ClientMeta {
  userAgent: string | null;
  ip: string | null;
}

export interface NewSession {
  token: string;
  expiresAt: Date;
}

const AVATAR_COLORS = ['indigo', 'emerald', 'rose', 'amber', 'sky', 'violet', 'teal', 'orange', 'pink', 'cyan'];

/** Hash of a random value, compared against when the account does not exist so timing does not reveal it. */
let dummyHash: Promise<string> | null = null;
function getDummyHash(): Promise<string> {
  dummyHash ??= hashPassword(randomToken(16));
  return dummyHash;
}

export function pickAvatarColor(seed: string): string {
  let hash = 0;
  for (const ch of seed) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return AVATAR_COLORS[hash % AVATAR_COLORS.length];
}

async function uniqueUsername(email: string): Promise<string> {
  const base =
    email
      .split('@')[0]
      .toLowerCase()
      .replace(/[^a-z0-9._-]/g, '')
      .slice(0, 40) || 'user';
  let candidate = base;
  for (let i = 2; await userRepo.usernameExists(candidate); i++) candidate = `${base}${i}`.slice(0, 50);
  return candidate;
}

async function createSession(userId: number, meta: ClientMeta): Promise<NewSession> {
  const token = randomToken(32);
  const expiresAt = new Date(Date.now() + env.SESSION_TTL_DAYS * 24 * 60 * 60 * 1000);
  await userRepo.createSession({ userId, tokenHash: sha256(token), userAgent: meta.userAgent, ip: meta.ip, expiresAt });
  return { token, expiresAt };
}

export async function register(
  input: { fullName: string; email: string; password: string; organizationName?: string; inviteToken?: string },
  meta: ClientMeta,
): Promise<{ user: SessionUser; session: NewSession }> {
  const problem = passwordProblem(input.password);
  if (problem) throw badRequest(problem, { fieldErrors: { password: problem } });

  const email = input.email.trim().toLowerCase();
  if (await userRepo.findByEmail(email)) {
    throw conflict('An account with this e-mail address already exists. Please sign in instead.', 'EMAIL_TAKEN');
  }

  let invitation = null;
  if (input.inviteToken) {
    invitation = await orgRepo.findInvitationByToken(sha256(input.inviteToken));
    if (!invitation || invitation.status !== 'PENDING' || invitation.expiresAt.getTime() < Date.now()) {
      throw badRequest('This invitation is no longer valid. Please ask for a new one.');
    }
    if (invitation.email !== email) {
      throw badRequest(`This invitation was sent to ${invitation.email}. Please register with that e-mail address.`);
    }
  }

  const passwordHash = await hashPassword(input.password);
  const username = await uniqueUsername(email);
  const isFirstUser = (await userRepo.countAll()) === 0;

  const userId = await withTransaction(async (tx) => {
    const id = await userRepo.create(
      { username, passwordHash, fullName: input.fullName.trim(), email, avatarColor: pickAvatarColor(email), isPlatformAdmin: isFirstUser },
      tx,
    );
    if (invitation) {
      await acceptInvitationInTx(invitation, id, tx);
    } else if (input.organizationName?.trim()) {
      await createOrganizationInTx(id, { name: input.organizationName.trim(), description: null }, tx);
    }
    return id;
  });

  const user = (await userRepo.findById(userId)) as SessionUser;
  if (invitation) await afterInvitationAccepted(invitation, user);
  return { user, session: await createSession(userId, meta) };
}

export async function login(identifier: string, password: string, meta: ClientMeta): Promise<{ user: SessionUser; session: NewSession }> {
  const account = await userRepo.findForLogin(identifier.trim());
  const ok = await verifyPassword(password, account?.passwordHash ?? (await getDummyHash()));
  if (!account || !ok) throw unauthorized('The e-mail/username or password is not correct.');
  if (!account.isActive) throw forbidden('This account has been deactivated. Please contact your administrator.');
  const { passwordHash: _hash, isActive: _active, ...user } = account;
  return { user, session: await createSession(account.id, meta) };
}

export async function logout(sessionId: number): Promise<void> {
  await userRepo.revokeSession(sessionId);
}

/**
 * Starts a password reset. The answer is the same whether or not the address exists.
 * Outside production, when no SMTP server is configured, the link is returned so the flow can
 * be completed locally.
 */
export async function requestPasswordReset(emailInput: string): Promise<{ devResetUrl?: string }> {
  const email = emailInput.trim().toLowerCase();
  const user = await userRepo.findByEmail(email);
  if (!user) return {};
  const token = randomToken(32);
  const expiresAt = new Date(Date.now() + env.PASSWORD_RESET_TTL_MINUTES * 60 * 1000);
  await userRepo.createResetToken(user.id, sha256(token), expiresAt);
  const url = `${env.APP_URL.replace(/\/$/, '')}/reset-password?token=${encodeURIComponent(token)}`;
  const { delivered } = await sendMail({
    to: email,
    subject: 'Reset your password',
    text:
      `Hello ${user.fullName},\n\nUse this link to choose a new password (valid for ${env.PASSWORD_RESET_TTL_MINUTES} minutes):\n${url}\n\n` +
      'If you did not ask for this, you can ignore this e-mail.',
  });
  if (!delivered && !env.isProduction) return { devResetUrl: url };
  return {};
}

export async function resetPassword(token: string, newPassword: string): Promise<void> {
  const problem = passwordProblem(newPassword);
  if (problem) throw badRequest(problem, { fieldErrors: { password: problem } });
  const reset = await userRepo.findValidResetToken(sha256(token));
  if (!reset) throw badRequest('This reset link is invalid or has expired. Please request a new one.');
  const passwordHash = await hashPassword(newPassword);
  await withTransaction(async (tx) => {
    await userRepo.setPassword(reset.userId, passwordHash, tx);
    await userRepo.markResetTokenUsed(reset.resetId, tx);
    await userRepo.revokeAllSessions(reset.userId, null, tx); // sign out everywhere
  });
}

export async function changePassword(userId: number, sessionId: number, currentPassword: string, newPassword: string): Promise<void> {
  const account = await userRepo.findAuthById(userId);
  if (!account || !(await verifyPassword(currentPassword, account.passwordHash))) {
    throw badRequest('Your current password is not correct.', { fieldErrors: { currentPassword: 'Your current password is not correct.' } });
  }
  const problem = passwordProblem(newPassword);
  if (problem) throw badRequest(problem, { fieldErrors: { newPassword: problem } });
  await userRepo.setPassword(userId, await hashPassword(newPassword));
  await userRepo.revokeAllSessions(userId, sessionId); // other devices are signed out
}

/** Everything the front end needs right after loading: user, organizations, invitations, feature flags. */
export async function bootstrap(user: SessionUser) {
  const [organizations, invitations] = await Promise.all([orgRepo.listForUser(user.id), orgRepo.listPendingInvitationsForEmail(user.email)]);
  return {
    user,
    organizations: organizations.map((o) => ({ id: o.organizationId, name: o.name, slug: o.slug, role: o.role })),
    pendingInvitations: invitations.map((i) => ({
      id: i.id,
      organizationName: i.organizationName,
      role: i.role,
      inviterName: i.inviterName,
      expiresAt: i.expiresAt,
    })),
    features: { github: env.githubConfigured, email: env.smtpConfigured },
  };
}
