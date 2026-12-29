/**
 * Organizations, members, workspaces and invitations.
 */
import { Db, withTransaction } from '../config/db';
import { env } from '../config/env';
import { InvitationRow, orgRepo } from '../repositories/org.repo';
import { userRepo } from '../repositories/user.repo';
import { realtime, rooms } from '../sockets/realtime';
import type { OrgContext, OrgRole, SessionUser } from '../types';
import { ROLE_LABEL } from '../types';
import { randomToken, sha256 } from '../utils/crypto';
import { badRequest, conflict, forbidden, notFound } from '../utils/errors';
import { slugify } from '../utils/http';
import { logActivity } from './activity.service';
import { sendMail } from './mail.service';
import { notify } from './notification.service';

// ---------------------------------------------------------------- organizations
export async function createOrganizationInTx(userId: number, input: { name: string; description: string | null }, tx: Db): Promise<number> {
  const base = slugify(input.name);
  let slug = base;
  for (let i = 2; await orgRepo.slugExists(slug, tx); i++) slug = `${base}-${i}`;
  const orgId = await orgRepo.create({ name: input.name, slug, description: input.description, createdBy: userId }, tx);
  await orgRepo.addMember(orgId, userId, 'ADMIN', tx);
  const workspaceId = await orgRepo.createWorkspace({ orgId, name: 'General', description: 'Default workspace', isDefault: true, createdBy: userId }, tx);
  await orgRepo.addWorkspaceMember(workspaceId, userId, tx);
  return orgId;
}

export async function createOrganization(user: SessionUser, input: { name: string; description?: string | null }) {
  const orgId = await withTransaction((tx) => createOrganizationInTx(user.id, { name: input.name.trim(), description: input.description?.trim() || null }, tx));
  realtime.join([user.id], rooms.org(orgId));
  await logActivity({ orgId, actorId: user.id, action: 'organization.created', summary: `${user.fullName} created the organization` });
  return orgRepo.findById(orgId);
}

// ---------------------------------------------------------------- members
export async function changeMemberRole(org: OrgContext, actor: SessionUser, userId: number, role: OrgRole) {
  const member = await orgRepo.getMember(org.id, userId);
  if (!member) throw notFound('Member');
  if (member.role === role) return member;
  if (member.role === 'ADMIN' && (await orgRepo.countAdmins(org.id)) <= 1) {
    throw conflict('An organization needs at least one administrator. Make someone else an administrator first.', 'LAST_ADMIN');
  }
  await orgRepo.setMemberRole(org.id, userId, role);
  await logActivity({ orgId: org.id, actorId: actor.id, action: 'member.role_changed', summary: `${actor.fullName} changed ${member.fullName}'s role to ${ROLE_LABEL[role]}` });
  await notify([userId], {
    orgId: org.id,
    category: 'SYSTEM',
    title: 'Your role changed',
    message: `Your role in ${org.name} is now ${ROLE_LABEL[role]}.`,
    link: '/dashboard',
    excludeUserId: actor.id,
  });
  realtime.toUser(userId, 'membership:changed', { organizationId: org.id });
  return orgRepo.getMember(org.id, userId);
}

export async function setMemberActive(org: OrgContext, actor: SessionUser, userId: number, active: boolean) {
  const member = await orgRepo.getMember(org.id, userId);
  if (!member) throw notFound('Member');
  if (!active) {
    if (userId === actor.id) throw badRequest('You cannot deactivate your own membership.');
    if (member.role === 'ADMIN' && member.isActive && (await orgRepo.countAdmins(org.id)) <= 1) {
      throw conflict('An organization needs at least one active administrator.', 'LAST_ADMIN');
    }
  }
  await orgRepo.setMemberActive(org.id, userId, active);
  if (active) realtime.join([userId], rooms.org(org.id));
  else realtime.leave([userId], rooms.org(org.id));
  realtime.toUser(userId, 'membership:changed', { organizationId: org.id });
  await logActivity({
    orgId: org.id,
    actorId: actor.id,
    action: active ? 'member.reactivated' : 'member.deactivated',
    summary: `${actor.fullName} ${active ? 'reactivated' : 'deactivated'} ${member.fullName}`,
  });
  return orgRepo.getMember(org.id, userId);
}

// ---------------------------------------------------------------- workspaces
export async function listWorkspaces(org: OrgContext, userId: number) {
  return orgRepo.listWorkspaces(org.id, org.role === 'ADMIN' ? null : userId);
}

/** The workspace must belong to the organization and be visible to the user. */
export async function requireWorkspace(org: OrgContext, userId: number, workspaceId: number) {
  const workspace = await orgRepo.findWorkspace(org.id, workspaceId);
  if (!workspace) throw notFound('Workspace');
  if (org.role !== 'ADMIN' && !(await orgRepo.isWorkspaceMember(workspaceId, userId))) throw notFound('Workspace');
  return workspace;
}

export async function createWorkspace(org: OrgContext, actor: SessionUser, input: { name: string; description?: string | null; memberIds?: number[] }) {
  const name = input.name.trim();
  if (await orgRepo.workspaceNameExists(org.id, name)) throw conflict(`A workspace named "${name}" already exists.`, 'DUPLICATE_WORKSPACE');
  const memberIds = await orgRepo.filterActiveMemberIds(org.id, [...new Set([actor.id, ...(input.memberIds ?? [])])]);
  const workspaceId = await withTransaction(async (tx) => {
    const id = await orgRepo.createWorkspace({ orgId: org.id, name, description: input.description?.trim() || null, isDefault: false, createdBy: actor.id }, tx);
    for (const memberId of memberIds) await orgRepo.addWorkspaceMember(id, memberId, tx);
    return id;
  });
  await logActivity({ orgId: org.id, actorId: actor.id, action: 'workspace.created', summary: `${actor.fullName} created the workspace "${name}"` });
  return orgRepo.findWorkspace(org.id, workspaceId);
}

export async function updateWorkspace(org: OrgContext, workspaceId: number, patch: { name?: string; description?: string | null }) {
  const workspace = await orgRepo.findWorkspace(org.id, workspaceId);
  if (!workspace) throw notFound('Workspace');
  if (patch.name !== undefined) {
    patch.name = patch.name.trim();
    if (await orgRepo.workspaceNameExists(org.id, patch.name, workspaceId)) throw conflict(`A workspace named "${patch.name}" already exists.`, 'DUPLICATE_WORKSPACE');
  }
  await orgRepo.updateWorkspace(workspaceId, patch);
  return orgRepo.findWorkspace(org.id, workspaceId);
}

export async function deleteWorkspace(org: OrgContext, actor: SessionUser, workspaceId: number) {
  const workspace = await orgRepo.findWorkspace(org.id, workspaceId);
  if (!workspace) throw notFound('Workspace');
  if (workspace.isDefault) throw conflict('The default workspace cannot be deleted.', 'DEFAULT_WORKSPACE');
  if ((await orgRepo.workspaceProjectCount(workspaceId)) > 0) {
    throw conflict('This workspace still contains projects. Move or delete them first.', 'WORKSPACE_NOT_EMPTY');
  }
  await orgRepo.deleteWorkspace(workspaceId);
  await logActivity({ orgId: org.id, actorId: actor.id, action: 'workspace.deleted', summary: `${actor.fullName} deleted the workspace "${workspace.name}"` });
}

export async function setWorkspaceMembers(org: OrgContext, workspaceId: number, userIds: number[]) {
  const workspace = await orgRepo.findWorkspace(org.id, workspaceId);
  if (!workspace) throw notFound('Workspace');
  const wanted = new Set(await orgRepo.filterActiveMemberIds(org.id, [...new Set(userIds)]));
  const current = new Set(await orgRepo.listWorkspaceMemberIds(workspaceId));
  await withTransaction(async (tx) => {
    for (const id of wanted) if (!current.has(id)) await orgRepo.addWorkspaceMember(workspaceId, id, tx);
    for (const id of current) if (!wanted.has(id)) await orgRepo.removeWorkspaceMember(workspaceId, id, tx);
  });
  return [...wanted];
}

// ---------------------------------------------------------------- invitations
function inviteUrl(token: string): string {
  return `${env.APP_URL.replace(/\/$/, '')}/invite/${encodeURIComponent(token)}`;
}

export function invitationState(inv: Pick<InvitationRow, 'status' | 'expiresAt'>): 'PENDING' | 'ACCEPTED' | 'REVOKED' | 'EXPIRED' {
  if (inv.status === 'PENDING' && inv.expiresAt.getTime() < Date.now()) return 'EXPIRED';
  return inv.status;
}

export async function createInvitation(org: OrgContext, actor: SessionUser, input: { email: string; role: OrgRole; workspaceId?: number | null }) {
  const email = input.email.trim().toLowerCase();
  if (org.role !== 'ADMIN' && input.role !== 'TEAM_MEMBER') {
    throw forbidden('Only an administrator can invite project managers or administrators.');
  }
  let workspaceId: number | null = null;
  if (input.workspaceId) {
    const workspace = await requireWorkspace(org, actor.id, input.workspaceId);
    workspaceId = workspace.id;
  }
  const existingUser = await userRepo.findByEmail(email);
  if (existingUser) {
    const member = await orgRepo.getMember(org.id, existingUser.id);
    if (member?.isActive) throw conflict(`${member.fullName} is already a member of this organization.`, 'ALREADY_MEMBER');
  }

  const token = randomToken(32);
  const expiresAt = new Date(Date.now() + env.INVITATION_TTL_DAYS * 24 * 60 * 60 * 1000);
  const invitationId = await withTransaction(async (tx) => {
    await orgRepo.revokePendingForEmail(org.id, email, tx); // a new invitation replaces an older pending one
    return orgRepo.createInvitation({ orgId: org.id, workspaceId, email, role: input.role, tokenHash: sha256(token), invitedBy: actor.id, expiresAt }, tx);
  });

  const url = inviteUrl(token);
  const { delivered } = await sendMail({
    to: email,
    subject: `${actor.fullName} invited you to ${org.name}`,
    text:
      `Hello,\n\n${actor.fullName} invited you to join "${org.name}" as ${ROLE_LABEL[input.role]} on Smart Collaborative Project Management.\n\n` +
      `Accept the invitation: ${url}\n\nThe link is valid until ${expiresAt.toUTCString()}.`,
  });
  if (existingUser) {
    await notify([existingUser.id], {
      orgId: null,
      category: 'INVITATION',
      title: 'New invitation',
      message: `${actor.fullName} invited you to join ${org.name} as ${ROLE_LABEL[input.role]}.`,
      link: '/invitations',
    });
  }
  await logActivity({ orgId: org.id, actorId: actor.id, action: 'invitation.sent', summary: `${actor.fullName} invited ${email} as ${ROLE_LABEL[input.role]}` });
  const invitation = (await orgRepo.findInvitationById(invitationId)) as InvitationRow;
  return { invitation: { ...invitation, state: invitationState(invitation) }, inviteUrl: url, emailDelivered: delivered };
}

export async function listInvitations(orgId: number) {
  const list = await orgRepo.listInvitations(orgId);
  return list.map((i) => ({ ...i, state: invitationState(i) }));
}

export async function revokeInvitation(org: OrgContext, actor: SessionUser, invitationId: number) {
  const invitation = await orgRepo.findInvitationById(invitationId);
  if (!invitation || invitation.organizationId !== org.id) throw notFound('Invitation');
  if (invitation.status !== 'PENDING') throw conflict('This invitation is no longer pending.', 'NOT_PENDING');
  await orgRepo.setInvitationStatus(invitationId, 'REVOKED');
  await logActivity({ orgId: org.id, actorId: actor.id, action: 'invitation.revoked', summary: `${actor.fullName} revoked the invitation for ${invitation.email}` });
}

/** Public preview for the invitation page (no account needed, token is the secret). */
export async function previewInvitation(token: string) {
  const invitation = await orgRepo.findInvitationByToken(sha256(token));
  if (!invitation) throw notFound('Invitation');
  return {
    organizationName: invitation.organizationName,
    workspaceName: invitation.workspaceName,
    email: invitation.email,
    role: invitation.role,
    inviterName: invitation.inviterName,
    expiresAt: invitation.expiresAt,
    state: invitationState(invitation),
    accountExists: (await userRepo.findByEmail(invitation.email)) !== null,
  };
}

/** Membership rows for an accepted invitation. Runs inside the caller's transaction. */
export async function acceptInvitationInTx(invitation: InvitationRow, userId: number, tx: Db): Promise<void> {
  const existing = await orgRepo.getMember(invitation.organizationId, userId, tx);
  // Never lower the role of somebody who is already a member.
  await orgRepo.addMember(invitation.organizationId, userId, existing?.isActive ? existing.role : invitation.role, tx);
  const workspaceId = invitation.workspaceId ?? (await orgRepo.defaultWorkspaceId(invitation.organizationId, tx));
  if (workspaceId) await orgRepo.addWorkspaceMember(workspaceId, userId, tx);
  await orgRepo.setInvitationStatus(invitation.id, 'ACCEPTED', userId, tx);
}

export async function afterInvitationAccepted(invitation: InvitationRow, user: SessionUser): Promise<void> {
  realtime.join([user.id], rooms.org(invitation.organizationId));
  await logActivity({
    orgId: invitation.organizationId,
    actorId: user.id,
    action: 'invitation.accepted',
    summary: `${user.fullName} joined the organization as ${ROLE_LABEL[invitation.role]}`,
  });
  await notify([invitation.invitedBy], {
    orgId: invitation.organizationId,
    category: 'INVITATION',
    title: 'Invitation accepted',
    message: `${user.fullName} accepted your invitation to ${invitation.organizationName}.`,
    link: '/team',
  });
}

/** Accept by token (link from the e-mail) or by id (list of the signed-in user's invitations). */
export async function acceptInvitation(user: SessionUser, by: { token?: string; id?: number }) {
  const invitation = by.token ? await orgRepo.findInvitationByToken(sha256(by.token)) : by.id ? await orgRepo.findInvitationById(by.id) : null;
  if (!invitation) throw notFound('Invitation');
  if (invitation.email !== user.email.toLowerCase()) {
    // By id the invitation must not even be visible to another person.
    if (!by.token) throw notFound('Invitation');
    throw forbidden(`This invitation was sent to ${invitation.email}. Please sign in with that e-mail address.`);
  }
  const state = invitationState(invitation);
  if (state === 'EXPIRED') throw badRequest('This invitation has expired. Please ask for a new one.');
  if (state !== 'PENDING') throw badRequest('This invitation is no longer valid.');
  await withTransaction((tx) => acceptInvitationInTx(invitation, user.id, tx));
  await afterInvitationAccepted(invitation, user);
  return { organizationId: invitation.organizationId, organizationName: invitation.organizationName };
}
