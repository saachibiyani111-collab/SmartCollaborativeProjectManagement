/**
 * Project lifecycle and team membership — port of service/ProjectService.java, extended with
 * organization/workspace scoping, project roles, activity history and notifications.
 */
import { withTransaction } from '../config/db';
import { isCompleted } from '../domain/types';
import { fileRepo } from '../repositories/file.repo';
import { orgRepo } from '../repositories/org.repo';
import { EMPTY_STATS, projectRepo } from '../repositories/project.repo';
import { taskRepo } from '../repositories/task.repo';
import { realtime, rooms } from '../sockets/realtime';
import type { OrgContext, ProjectContext, ProjectRole, ProjectRow, ProjectStatus, SessionUser } from '../types';
import { badRequest, conflict, forbidden, notFound } from '../utils/errors';
import { accessibleProjectIds, projectAccess } from './access.service';
import { logActivity } from './activity.service';
import { syncProjectConversation } from './chat.service';
import { notify } from './notification.service';
import { requireWorkspace } from './org.service';
import { today } from './snapshot.service';
import { removeStoredFile } from './storage.service';

function assertDates(startDate: string, deadline: string) {
  if (deadline < startDate) throw badRequest('Project deadline cannot be earlier than start date.', { fieldErrors: { deadline: 'Deadline cannot be earlier than the start date.' } });
}

/** A project manager must be an active Administrator or Project Manager of the organization. */
async function assertManager(orgId: number, managerId: number) {
  const manager = await orgRepo.getMember(orgId, managerId);
  if (!manager || !manager.isActive) throw badRequest('The selected project manager is not a member of this organization.');
  if (manager.role === 'TEAM_MEMBER') throw badRequest('The selected person is a Team Member. Give them the Project Manager role first.');
  return manager;
}

export async function listProjects(org: OrgContext, user: SessionUser, filter: { workspaceId?: number | null; search?: string; status?: ProjectStatus }) {
  if (filter.workspaceId) await requireWorkspace(org, user.id, filter.workspaceId);
  let projects = await projectRepo.list(org.id, { visibleToUserId: org.role === 'ADMIN' ? null : user.id, workspaceId: filter.workspaceId ?? null });
  if (filter.status) projects = projects.filter((p) => p.status === filter.status);
  if (filter.search) {
    const q = filter.search.toLowerCase();
    projects = projects.filter((p) => p.name.toLowerCase().includes(q) || (p.description ?? '').toLowerCase().includes(q));
  }
  const ids = projects.map((p) => p.id);
  const [stats, memberCounts, managed, contributable] = await Promise.all([
    projectRepo.stats(ids, today()),
    projectRepo.memberCounts(ids),
    accessibleProjectIds(org.id, user.id, org.role, 'manage'),
    accessibleProjectIds(org.id, user.id, org.role, 'contribute'),
  ]);
  const managedSet = new Set(managed);
  const contributeSet = new Set(contributable);
  return projects.map((p) => ({
    ...p,
    stats: stats.get(p.id) ?? EMPTY_STATS,
    memberCount: memberCounts.get(p.id) ?? 0,
    canManage: managedSet.has(p.id),
    canContribute: contributeSet.has(p.id),
  }));
}

export async function getProjectOverview(ctx: ProjectContext) {
  const { project, access } = ctx;
  const todayIso = today();
  const [stats, members, tasks, workspace] = await Promise.all([
    projectRepo.stats([project.id], todayIso),
    projectRepo.listMembers(project.id),
    taskRepo.listByProjects([project.id]),
    orgRepo.findWorkspace(project.organizationId, project.workspaceId),
  ]);
  const byStatus: Record<string, number> = { NOT_STARTED: 0, IN_PROGRESS: 0, IN_REVIEW: 0, COMPLETED: 0, BLOCKED: 0 };
  const byPriority: Record<string, number> = { LOW: 0, MEDIUM: 0, HIGH: 0 };
  for (const t of tasks) {
    byStatus[isCompleted(t) ? 'COMPLETED' : t.status]++;
    byPriority[t.priority]++;
  }
  const upcoming = tasks
    .filter((t) => !isCompleted(t))
    .sort((a, b) => (a.deadline < b.deadline ? -1 : a.deadline > b.deadline ? 1 : 0))
    .slice(0, 6)
    .map((t) => ({ id: t.id, title: t.title, deadline: t.deadline, progress: t.progress, status: t.status, assignedUserName: t.assignedUserName, priority: t.priority }));
  return {
    project: { ...project, workspaceName: workspace?.name ?? null },
    access,
    stats: stats.get(project.id) ?? EMPTY_STATS,
    members,
    tasksByStatus: byStatus,
    tasksByPriority: byPriority,
    upcomingTasks: upcoming,
    today: todayIso,
  };
}

export async function createProject(
  org: OrgContext,
  user: SessionUser,
  input: { name: string; description?: string | null; startDate: string; deadline: string; status?: ProjectStatus; workspaceId: number; managerId?: number; memberIds?: number[] },
) {
  if (org.role === 'TEAM_MEMBER') throw forbidden('Only project managers and administrators can create projects.');
  const name = input.name.trim();
  if (name.length === 0) throw badRequest('Project name cannot be empty.');
  if (await projectRepo.nameExists(org.id, name)) throw conflict(`A project with the name '${name}' already exists.`, 'DUPLICATE_PROJECT');
  assertDates(input.startDate, input.deadline);
  await requireWorkspace(org, user.id, input.workspaceId);

  // A project manager creates projects for themselves; an administrator may appoint any manager.
  const managerId = org.role === 'ADMIN' ? (input.managerId ?? user.id) : user.id;
  await assertManager(org.id, managerId);
  const memberIds = (await orgRepo.filterActiveMemberIds(org.id, [...new Set(input.memberIds ?? [])])).filter((id) => id !== managerId);

  const projectId = await withTransaction(async (tx) => {
    const id = await projectRepo.create(
      {
        orgId: org.id,
        workspaceId: input.workspaceId,
        name,
        description: input.description?.trim() || null,
        startDate: input.startDate,
        deadline: input.deadline,
        status: input.status ?? 'PLANNING',
        managerId,
        createdBy: user.id,
      },
      tx,
    );
    await projectRepo.upsertMember(id, managerId, 'MANAGER', tx);
    for (const memberId of memberIds) await projectRepo.upsertMember(id, memberId, 'CONTRIBUTOR', tx);
    await orgRepo.addWorkspaceMember(input.workspaceId, managerId, tx);
    for (const memberId of memberIds) await orgRepo.addWorkspaceMember(input.workspaceId, memberId, tx);
    return id;
  });

  const project = (await projectRepo.findInOrg(org.id, projectId)) as ProjectRow;
  realtime.join([managerId, ...memberIds], rooms.project(projectId));
  await syncProjectConversation(project);
  await logActivity({ orgId: org.id, projectId, actorId: user.id, action: 'project.created', summary: `${user.fullName} created the project` });
  await notify([managerId, ...memberIds], {
    orgId: org.id,
    category: 'PROJECT',
    title: 'Added to a project',
    message: `You were added to the project "${name}".`,
    link: `/projects/${projectId}`,
    excludeUserId: user.id,
  });
  realtime.toOrg(org.id, 'project:changed', { projectId });
  return project;
}

export async function updateProject(
  org: OrgContext,
  user: SessionUser,
  ctx: ProjectContext,
  patch: Partial<{ name: string; description: string | null; startDate: string; deadline: string; status: ProjectStatus; managerId: number; workspaceId: number }>,
) {
  const { project } = ctx;
  const changes: string[] = [];
  if (patch.name !== undefined) {
    patch.name = patch.name.trim();
    if (patch.name.length === 0) throw badRequest('Project name cannot be empty.');
    if (await projectRepo.nameExists(org.id, patch.name, project.id)) throw conflict(`A project with the name '${patch.name}' already exists.`, 'DUPLICATE_PROJECT');
    if (patch.name !== project.name) changes.push('name');
  }
  assertDates(patch.startDate ?? project.startDate, patch.deadline ?? project.deadline);
  if (patch.deadline && patch.deadline !== project.deadline) changes.push(`deadline to ${patch.deadline}`);
  if (patch.status && patch.status !== project.status) changes.push(`status to ${patch.status.replace('_', ' ').toLowerCase()}`);
  if (patch.workspaceId !== undefined && patch.workspaceId !== project.workspaceId) {
    if (org.role !== 'ADMIN') throw forbidden('Only an administrator can move a project to another workspace.');
    await requireWorkspace(org, user.id, patch.workspaceId);
    changes.push('workspace');
  }
  if (patch.managerId !== undefined && patch.managerId !== project.managerId) {
    if (org.role !== 'ADMIN') throw forbidden('Only an administrator can assign a different project manager.');
    await assertManager(org.id, patch.managerId);
    changes.push('project manager');
  }

  await withTransaction(async (tx) => {
    await projectRepo.update(project.id, patch, tx);
    if (patch.managerId !== undefined && patch.managerId !== project.managerId) {
      await projectRepo.upsertMember(project.id, patch.managerId, 'MANAGER', tx);
      await projectRepo.upsertMember(project.id, project.managerId, 'CONTRIBUTOR', tx);
    }
  });

  const updated = (await projectRepo.findInOrg(org.id, project.id)) as ProjectRow;
  if (patch.managerId !== undefined && patch.managerId !== project.managerId) {
    realtime.join([patch.managerId], rooms.project(project.id));
    await notify([patch.managerId], {
      orgId: org.id,
      category: 'PROJECT',
      title: 'You are now project manager',
      message: `You are now the manager of "${updated.name}".`,
      link: `/projects/${project.id}`,
      excludeUserId: user.id,
    });
  }
  await syncProjectConversation(updated);
  if (changes.length > 0) {
    await logActivity({ orgId: org.id, projectId: project.id, actorId: user.id, action: 'project.updated', summary: `${user.fullName} changed the ${changes.join(', ')}` });
    await notify(await projectRepo.listMemberIds(project.id), {
      orgId: org.id,
      category: 'PROJECT',
      title: 'Project updated',
      message: `${user.fullName} changed the ${changes.join(', ')} of "${updated.name}".`,
      link: `/projects/${project.id}`,
      excludeUserId: user.id,
    });
  }
  realtime.toProject(project.id, 'project:updated', { projectId: project.id });
  realtime.toOrg(org.id, 'project:changed', { projectId: project.id });
  return updated;
}

export async function deleteProject(org: OrgContext, user: SessionUser, ctx: ProjectContext) {
  const { project } = ctx;
  const memberIds = await projectRepo.listMemberIds(project.id);
  const storedFiles = await fileRepo.storedNamesForProject(project.id);
  await projectRepo.delete(project.id); // tasks, chat, files rows and history are removed by foreign keys
  for (const file of storedFiles) await removeStoredFile(file.organizationId, file.storedName);
  realtime.toProject(project.id, 'project:deleted', { projectId: project.id });
  realtime.leave(memberIds, rooms.project(project.id));
  realtime.toOrg(org.id, 'project:changed', { projectId: project.id });
  await logActivity({ orgId: org.id, actorId: user.id, action: 'project.deleted', summary: `${user.fullName} deleted the project "${project.name}"` });
  await notify(memberIds, {
    orgId: org.id,
    category: 'PROJECT',
    title: 'Project deleted',
    message: `${user.fullName} deleted the project "${project.name}".`,
    link: '/projects',
    excludeUserId: user.id,
  });
}

// ---------------------------------------------------------------- members
export async function addProjectMember(org: OrgContext, user: SessionUser, ctx: ProjectContext, input: { userId: number; role: ProjectRole }) {
  const { project } = ctx;
  const member = await orgRepo.getMember(org.id, input.userId);
  if (!member || !member.isActive) throw notFound('Member');
  if (input.role === 'MANAGER' && member.role === 'TEAM_MEMBER') throw badRequest('Only project managers and administrators can be given the Manager role in a project.');
  if (input.userId === project.managerId && input.role !== 'MANAGER') throw badRequest('The project manager always has the Manager role.');
  const existing = await projectRepo.memberRole(project.id, input.userId);
  await withTransaction(async (tx) => {
    await projectRepo.upsertMember(project.id, input.userId, input.role, tx);
    await orgRepo.addWorkspaceMember(project.workspaceId, input.userId, tx);
  });
  realtime.join([input.userId], rooms.project(project.id));
  await syncProjectConversation(project);
  if (!existing) {
    await logActivity({ orgId: org.id, projectId: project.id, actorId: user.id, action: 'project.member_added', summary: `${user.fullName} added ${member.fullName} to the project` });
    await notify([input.userId], {
      orgId: org.id,
      category: 'PROJECT',
      title: 'Added to a project',
      message: `${user.fullName} added you to the project "${project.name}".`,
      link: `/projects/${project.id}`,
      excludeUserId: user.id,
    });
  }
  realtime.toProject(project.id, 'project:updated', { projectId: project.id });
  return projectRepo.listMembers(project.id);
}

export async function removeProjectMember(org: OrgContext, user: SessionUser, ctx: ProjectContext, userId: number) {
  const { project } = ctx;
  if (userId === project.managerId) throw conflict('The project manager cannot be removed. Assign another manager first.', 'IS_MANAGER');
  if (!(await projectRepo.memberRole(project.id, userId))) throw notFound('Member');
  const member = await orgRepo.getMember(org.id, userId);

  // Open tasks of the removed member go back to "unassigned" so nothing is left without a reachable owner.
  const open = (await taskRepo.listAssignedTo(userId, [project.id])).filter((t) => !isCompleted(t));
  await withTransaction(async (tx) => {
    for (const t of open) {
      await taskRepo.update(t.id, { assignedUserId: null }, tx);
      await taskRepo.deactivateAssignments(t.id, tx);
    }
    await projectRepo.removeMember(project.id, userId, tx);
  });

  const stillVisible = (await projectAccess(userId, member?.role ?? 'TEAM_MEMBER', project)).canView;
  if (!stillVisible) realtime.leave([userId], rooms.project(project.id));
  await syncProjectConversation(project);
  await logActivity({
    orgId: org.id,
    projectId: project.id,
    actorId: user.id,
    action: 'project.member_removed',
    summary: `${user.fullName} removed ${member?.fullName ?? 'a member'} from the project${open.length ? ` (${open.length} task(s) unassigned)` : ''}`,
  });
  await notify([userId], {
    orgId: org.id,
    category: 'PROJECT',
    title: 'Removed from a project',
    message: `You were removed from the project "${project.name}".`,
    link: '/projects',
    excludeUserId: user.id,
  });
  for (const t of open) realtime.toProject(project.id, 'task:updated', { projectId: project.id, taskId: t.id });
  realtime.toProject(project.id, 'project:updated', { projectId: project.id });
  return { unassignedTasks: open.length, members: await projectRepo.listMembers(project.id) };
}

/**
 * threads/ProgressMonitor.java: a project whose tasks are all at 100 % becomes COMPLETED.
 * Called after a task is completed and by the periodic monitor.
 */
export async function completeProjectIfDone(project: Pick<ProjectRow, 'id' | 'organizationId' | 'name' | 'status' | 'managerId'>): Promise<boolean> {
  if (project.status === 'COMPLETED') return false;
  const stats = (await projectRepo.stats([project.id], today())).get(project.id);
  if (!stats || stats.totalTasks === 0 || stats.progress < 100) return false;
  await projectRepo.update(project.id, { status: 'COMPLETED' });
  await logActivity({ orgId: project.organizationId, projectId: project.id, actorId: null, action: 'project.completed', summary: 'All tasks are complete. The project was marked as completed.' });
  await notify([project.managerId], {
    orgId: project.organizationId,
    category: 'PROJECT',
    title: 'Project completed',
    message: `All tasks of "${project.name}" are complete.`,
    link: `/projects/${project.id}`,
  });
  realtime.toProject(project.id, 'project:updated', { projectId: project.id });
  return true;
}
