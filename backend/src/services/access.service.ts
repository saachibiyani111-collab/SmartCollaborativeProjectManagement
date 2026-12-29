/**
 * Resource-level authorization. Every controller and socket handler goes through these
 * functions, so access rules live in exactly one place.
 *
 *   Organization ADMIN            -> everything inside the organization
 *   Project manager / MANAGER     -> manage that project
 *   CONTRIBUTOR                   -> view; update own tasks; comment; upload
 *   VIEWER                        -> view only
 *   anybody else                  -> the project does not exist for them (404)
 */
import { projectRepo } from '../repositories/project.repo';
import { taskRepo } from '../repositories/task.repo';
import type { OrgRole, ProjectAccess, ProjectRow, TaskRow } from '../types';
import { forbidden, notFound } from '../utils/errors';

export async function projectAccess(userId: number, orgRole: OrgRole, project: Pick<ProjectRow, 'id' | 'managerId'>): Promise<ProjectAccess> {
  if (orgRole === 'ADMIN') return { canView: true, canContribute: true, canManage: true, projectRole: 'ADMIN' };
  const role = await projectRepo.memberRole(project.id, userId);
  if (project.managerId === userId || role === 'MANAGER') {
    return { canView: true, canContribute: true, canManage: true, projectRole: 'MANAGER' };
  }
  if (role === 'CONTRIBUTOR') return { canView: true, canContribute: true, canManage: false, projectRole: 'CONTRIBUTOR' };
  if (role === 'VIEWER') return { canView: true, canContribute: false, canManage: false, projectRole: 'VIEWER' };
  return { canView: false, canContribute: false, canManage: false, projectRole: null };
}

/** Project ids the user may view (`view`), add to (`contribute`) or manage (`manage`) in the organization. */
export async function accessibleProjectIds(orgId: number, userId: number, orgRole: OrgRole, mode: 'view' | 'contribute' | 'manage' = 'view'): Promise<number[]> {
  if (orgRole === 'ADMIN') return projectRepo.allProjectIds(orgId);
  if (mode === 'manage') return projectRepo.managedProjectIds(orgId, userId);
  if (mode === 'contribute') return projectRepo.contributableProjectIds(orgId, userId);
  return projectRepo.visibleProjectIds(orgId, userId);
}

export interface TaskAccess {
  task: TaskRow;
  project: ProjectRow;
  access: ProjectAccess;
  /** The signed-in user is the assignee of this task. */
  isAssignee: boolean;
}

/**
 * Loads a task and proves the user may see it. A task of another organization, or of a project
 * the user cannot see, is reported as "not found".
 */
export async function requireTask(orgId: number, userId: number, orgRole: OrgRole, taskId: number, mode: 'view' | 'contribute' | 'manage' = 'view'): Promise<TaskAccess> {
  const task = await taskRepo.findWithOrg(taskId);
  if (!task || task.organizationId !== orgId) throw notFound('Task');
  const project = await projectRepo.findInOrg(orgId, task.projectId);
  if (!project) throw notFound('Task');
  const access = await projectAccess(userId, orgRole, project);
  if (!access.canView) throw notFound('Task');
  if (mode === 'manage' && !access.canManage) throw forbidden('Only the project manager can change this.');
  if (mode === 'contribute' && !access.canContribute) throw forbidden('You have read-only access to this project.');
  return { task, project, access, isAssignee: task.assignedUserId === userId };
}

export async function requireProject(orgId: number, userId: number, orgRole: OrgRole, projectId: number, mode: 'view' | 'contribute' | 'manage' = 'view') {
  const project = await projectRepo.findInOrg(orgId, projectId);
  if (!project) throw notFound('Project');
  const access = await projectAccess(userId, orgRole, project);
  if (!access.canView) throw notFound('Project');
  if (mode === 'manage' && !access.canManage) throw forbidden('Only the project manager can change this.');
  if (mode === 'contribute' && !access.canContribute) throw forbidden('You have read-only access to this project.');
  return { project, access };
}
