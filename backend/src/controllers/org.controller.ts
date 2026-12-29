import type { Request, Response } from 'express';
import { db } from '../config/db';
import { activityRepo } from '../repositories/notification.repo';
import { orgRepo } from '../repositories/org.repo';
import { projectRepo } from '../repositories/project.repo';
import { skillRepo } from '../repositories/skill.repo';
import { taskRepo } from '../repositories/task.repo';
import { userRepo } from '../repositories/user.repo';
import { accessibleProjectIds } from '../services/access.service';
import { getDashboard } from '../services/dashboard.service';
import * as orgService from '../services/org.service';
import * as teamService from '../services/team.service';
import { presence } from '../sockets/realtime';
import { badRequest, notFound } from '../utils/errors';
import { authOf, idParam, orgOf, parseInput } from '../utils/http';
import {
  availabilitySchema,
  invitationSchema,
  memberPatchSchema,
  memberSkillSchema,
  organizationPatchSchema,
  organizationSchema,
  platformUserSchema,
  workspaceMembersSchema,
  workspacePatchSchema,
  workspaceSchema,
} from '../validators/auth.schema';
import { searchQuery } from '../validators/work.schema';

export const orgController = {
  async listMine(req: Request, res: Response) {
    const orgs = await orgRepo.listForUser(authOf(req).user.id);
    res.json({ organizations: orgs.map((o) => ({ id: o.organizationId, name: o.name, slug: o.slug, role: o.role })) });
  },

  async create(req: Request, res: Response) {
    const organization = await orgService.createOrganization(authOf(req).user, parseInput(organizationSchema, req.body));
    res.status(201).json({ organization: { ...organization, role: 'ADMIN' } });
  },

  async get(req: Request, res: Response) {
    const org = orgOf(req);
    const organization = await orgRepo.findById(org.id);
    res.json({ organization: { ...organization, role: org.role } });
  },

  async update(req: Request, res: Response) {
    const org = orgOf(req);
    const patch = parseInput(organizationPatchSchema, req.body);
    await orgRepo.update(org.id, { name: patch.name, description: patch.description === undefined ? undefined : patch.description || null, website: patch.website });
    res.json({ organization: { ...(await orgRepo.findById(org.id)), role: org.role } });
  },

  async dashboard(req: Request, res: Response) {
    res.json(await getDashboard(orgOf(req), authOf(req).user));
  },

  async activity(req: Request, res: Response) {
    const org = orgOf(req);
    const projectIds = org.role === 'ADMIN' ? null : await accessibleProjectIds(org.id, authOf(req).user.id, org.role);
    res.json({ items: await activityRepo.listForOrg(org.id, projectIds, 50) });
  },

  /** Global search: projects, tasks and people the user is allowed to see. */
  async search(req: Request, res: Response) {
    const org = orgOf(req);
    const user = authOf(req).user;
    const { q } = parseInput(searchQuery, req.query);
    const needle = q.toLowerCase();
    const projectIds = await accessibleProjectIds(org.id, user.id, org.role);
    const projects = (await projectRepo.list(org.id)).filter((p) => projectIds.includes(p.id));
    const names = new Map(projects.map((p) => [p.id, p.name]));
    const tasks = await taskRepo.listByProjects(projectIds);
    const people = await orgRepo.listMembers(org.id);
    res.json({
      projects: projects.filter((p) => p.name.toLowerCase().includes(needle) || (p.description ?? '').toLowerCase().includes(needle)).slice(0, 8).map((p) => ({ id: p.id, name: p.name, status: p.status })),
      tasks: tasks.filter((t) => t.title.toLowerCase().includes(needle)).slice(0, 10).map((t) => ({ id: t.id, title: t.title, projectId: t.projectId, projectName: names.get(t.projectId) ?? '', status: t.status })),
      people: people.filter((p) => p.fullName.toLowerCase().includes(needle) || p.email.toLowerCase().includes(needle)).slice(0, 8).map((p) => ({ id: p.id, fullName: p.fullName, role: p.role, avatarColor: p.avatarColor })),
    });
  },

  // ---------------------------------------------------------------- members
  async members(req: Request, res: Response) {
    const org = orgOf(req);
    const members = await orgRepo.listMembers(org.id, { includeInactive: org.role === 'ADMIN' });
    res.json({ members: members.map((m) => ({ ...m, online: presence.isOnline(m.id) })) });
  },

  async patchMember(req: Request, res: Response) {
    const org = orgOf(req);
    const actor = authOf(req).user;
    const userId = idParam(req, 'userId');
    const patch = parseInput(memberPatchSchema, req.body);
    let member = await orgRepo.getMember(org.id, userId);
    if (!member) throw notFound('Member');
    if (patch.role !== undefined) member = await orgService.changeMemberRole(org, actor, userId, patch.role);
    if (patch.isActive !== undefined) member = await orgService.setMemberActive(org, actor, userId, patch.isActive);
    res.json({ member });
  },

  // ---------------------------------------------------------------- workspaces
  async workspaces(req: Request, res: Response) {
    res.json({ workspaces: await orgService.listWorkspaces(orgOf(req), authOf(req).user.id) });
  },

  async createWorkspace(req: Request, res: Response) {
    const workspace = await orgService.createWorkspace(orgOf(req), authOf(req).user, parseInput(workspaceSchema, req.body));
    res.status(201).json({ workspace });
  },

  async updateWorkspace(req: Request, res: Response) {
    const patch = parseInput(workspacePatchSchema, req.body);
    const workspace = await orgService.updateWorkspace(orgOf(req), idParam(req, 'workspaceId'), { name: patch.name, description: patch.description === undefined ? undefined : patch.description || null });
    res.json({ workspace });
  },

  async deleteWorkspace(req: Request, res: Response) {
    await orgService.deleteWorkspace(orgOf(req), authOf(req).user, idParam(req, 'workspaceId'));
    res.json({ ok: true });
  },

  async workspaceMembers(req: Request, res: Response) {
    const org = orgOf(req);
    const workspace = await orgService.requireWorkspace(org, authOf(req).user.id, idParam(req, 'workspaceId'));
    res.json({ workspace, memberIds: await orgRepo.listWorkspaceMemberIds(workspace.id) });
  },

  async setWorkspaceMembers(req: Request, res: Response) {
    const { userIds } = parseInput(workspaceMembersSchema, req.body);
    res.json({ memberIds: await orgService.setWorkspaceMembers(orgOf(req), idParam(req, 'workspaceId'), userIds) });
  },

  // ---------------------------------------------------------------- invitations
  async invitations(req: Request, res: Response) {
    res.json({ invitations: await orgService.listInvitations(orgOf(req).id) });
  },

  async invite(req: Request, res: Response) {
    const result = await orgService.createInvitation(orgOf(req), authOf(req).user, parseInput(invitationSchema, req.body));
    res.status(201).json(result);
  },

  async revokeInvitation(req: Request, res: Response) {
    await orgService.revokeInvitation(orgOf(req), authOf(req).user, idParam(req, 'invitationId'));
    res.json({ ok: true });
  },

  // ---------------------------------------------------------------- team and skills
  async team(req: Request, res: Response) {
    res.json({ members: await teamService.listTeam(orgOf(req), authOf(req).user) });
  },

  async teamMember(req: Request, res: Response) {
    res.json(await teamService.getMemberProfile(orgOf(req), authOf(req).user, idParam(req, 'userId')));
  },

  async skills(req: Request, res: Response) {
    res.json({ skills: await skillRepo.list(orgOf(req).id) });
  },

  async saveSkill(req: Request, res: Response) {
    const skills = await teamService.saveMemberSkill(orgOf(req), authOf(req).user, idParam(req, 'userId'), parseInput(memberSkillSchema, req.body));
    res.json({ skills });
  },

  async removeSkill(req: Request, res: Response) {
    const skills = await teamService.removeMemberSkill(orgOf(req), authOf(req).user, idParam(req, 'userId'), idParam(req, 'skillId'));
    res.json({ skills });
  },

  async setAvailability(req: Request, res: Response) {
    const { isAvailable } = parseInput(availabilitySchema, req.body);
    res.json(await teamService.setAvailability(orgOf(req), authOf(req).user, idParam(req, 'userId'), isAvailable));
  },
};

export const invitationController = {
  async mine(req: Request, res: Response) {
    const invitations = await orgRepo.listPendingInvitationsForEmail(authOf(req).user.email);
    res.json({ invitations: invitations.map((i) => ({ id: i.id, organizationName: i.organizationName, workspaceName: i.workspaceName, role: i.role, inviterName: i.inviterName, expiresAt: i.expiresAt })) });
  },

  async preview(req: Request, res: Response) {
    const token = String(req.params.token ?? '');
    if (token.length < 20 || token.length > 200) throw notFound('Invitation');
    res.json({ invitation: await orgService.previewInvitation(token) });
  },

  async acceptByToken(req: Request, res: Response) {
    const token = String(req.params.token ?? '');
    if (token.length < 20 || token.length > 200) throw badRequest('This invitation link is not valid.');
    res.json(await orgService.acceptInvitation(authOf(req).user, { token }));
  },

  async acceptById(req: Request, res: Response) {
    res.json(await orgService.acceptInvitation(authOf(req).user, { id: idParam(req, 'invitationId') }));
  },
};

/** Platform administration: totals and account activation across all organizations (no project content). */
export const platformController = {
  async overview(_req: Request, res: Response) {
    const totals = await db.one(
      `SELECT (SELECT COUNT(*) FROM users) AS users, (SELECT COUNT(*) FROM users WHERE is_active = TRUE) AS activeUsers,
              (SELECT COUNT(*) FROM organizations) AS organizations, (SELECT COUNT(*) FROM projects) AS projects,
              (SELECT COUNT(*) FROM tasks) AS tasks, (SELECT COUNT(*) FROM messages) AS messages`,
    );
    const organizations = await db.query(
      `SELECT o.organization_id AS id, o.name, o.created_at AS createdAt,
              (SELECT COUNT(*) FROM organization_members m WHERE m.organization_id = o.organization_id AND m.is_active = TRUE) AS members,
              (SELECT COUNT(*) FROM projects p WHERE p.organization_id = o.organization_id) AS projects
       FROM organizations o ORDER BY o.created_at DESC LIMIT 200`,
    );
    const users = await db.query<any>(
      `SELECT u.user_id AS id, u.full_name AS fullName, u.email, u.username, u.is_active AS isActive, u.is_platform_admin AS isPlatformAdmin,
              u.created_at AS createdAt, u.last_seen_at AS lastSeenAt,
              (SELECT COUNT(*) FROM organization_members m WHERE m.user_id = u.user_id AND m.is_active = TRUE) AS organizations
       FROM users u ORDER BY u.created_at DESC LIMIT 500`,
    );
    res.json({ totals, organizations, users: users.map((u) => ({ ...u, isActive: Boolean(u.isActive), isPlatformAdmin: Boolean(u.isPlatformAdmin) })) });
  },

  async setUserActive(req: Request, res: Response) {
    const actor = authOf(req).user;
    const userId = idParam(req, 'userId');
    const { isActive } = parseInput(platformUserSchema, req.body);
    if (userId === actor.id && !isActive) throw badRequest('You cannot deactivate your own account.');
    const user = await userRepo.findById(userId);
    if (!user) throw notFound('User');
    await userRepo.setActive(userId, isActive);
    if (!isActive) await userRepo.revokeAllSessions(userId); // signed out everywhere immediately
    res.json({ userId, isActive });
  },
};
