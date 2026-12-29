/**
 * Task lifecycle — port of service/TaskService.java (validation, assignment with overload
 * guard, prerequisite rules, cycle-safe dependencies, skill confidence growth), extended with
 * subtasks, comments, labels, activity history, notifications and live updates.
 */
import { Db, withTransaction } from '../config/db';
import { OVERLOAD_THRESHOLD, overloadedMessage } from '../domain/allocation';
import { daysBetween } from '../domain/dates';
import {
  CONFIDENCE_INCREMENT,
  resolveProgressChange,
  validateAddDependency,
  validateNewTask,
  validateProgressUpdate,
} from '../domain/dependencies';
import { DomainTask, PRIORITY, Priority, STATUS_LABEL, TaskIndex, TaskStatus, isCompleted } from '../domain/types';
import { calculateEffectiveWorkload } from '../domain/workload';
import { fileRepo, githubRepo } from '../repositories/file.repo';
import { activityRepo } from '../repositories/notification.repo';
import { orgRepo } from '../repositories/org.repo';
import { projectRepo } from '../repositories/project.repo';
import { skillRepo } from '../repositories/skill.repo';
import { TaskExtras, taskRepo } from '../repositories/task.repo';
import { realtime, rooms } from '../sockets/realtime';
import type { OrgContext, ProjectAccess, ProjectRow, SessionUser, TaskRow } from '../types';
import { badRequest, conflict, forbidden, notFound } from '../utils/errors';
import { TaskAccess, accessibleProjectIds, requireProject, requireTask } from './access.service';
import { logActivity } from './activity.service';
import { syncProjectConversation } from './chat.service';
import { notify } from './notification.service';
import { completeProjectIfDone } from './project.service';
import { today } from './snapshot.service';
import { purgeFiles } from './storage.service';

export interface TaskDto extends TaskRow, TaskExtras {
  projectName: string;
  isCompleted: boolean;
  isOverdue: boolean;
  daysLeft: number;
  /** A prerequisite is still open, so this task cannot be started, reviewed or completed. */
  blocked: boolean;
  blockedBy: { id: number; title: string }[];
}

export interface SkillInput {
  name: string;
  level: number;
}

// ---------------------------------------------------------------- reading
export async function decorateTasks(rows: TaskRow[], projectNames: Map<number, string>): Promise<TaskDto[]> {
  if (rows.length === 0) return [];
  const todayIso = today();
  const extras = await taskRepo.loadExtras(rows.map((r) => r.id));
  const known = new Map<number, { title: string; status: TaskStatus; progress: number }>(rows.map((r) => [r.id, r]));
  const missing = new Set<number>();
  for (const e of extras.values()) for (const id of e.prerequisiteIds) if (!known.has(id)) missing.add(id);
  for (const brief of await taskRepo.briefs([...missing])) known.set(brief.id, brief);

  return rows.map((row) => {
    const extra = extras.get(row.id) as TaskExtras;
    const blockedBy = extra.prerequisiteIds
      .map((id) => ({ id, task: known.get(id) }))
      .filter((p) => p.task && !isCompleted(p.task))
      .map((p) => ({ id: p.id, title: p.task!.title }));
    const done = isCompleted(row);
    const daysLeft = daysBetween(todayIso, row.deadline);
    return {
      ...row,
      ...extra,
      projectName: projectNames.get(row.projectId) ?? '',
      isCompleted: done,
      isOverdue: !done && daysLeft < 0,
      daysLeft,
      blocked: !done && blockedBy.length > 0,
      blockedBy,
    };
  });
}

async function dtoOf(taskId: number, project: Pick<ProjectRow, 'id' | 'name'>): Promise<TaskDto> {
  const row = await taskRepo.findById(taskId);
  if (!row) throw notFound('Task');
  return (await decorateTasks([row], new Map([[project.id, project.name]])))[0];
}

export async function listProjectTasks(project: ProjectRow): Promise<TaskDto[]> {
  return decorateTasks(await taskRepo.listByProjects([project.id]), new Map([[project.id, project.name]]));
}

/** Tasks across all projects the user can see, with optional filters (used by My Tasks and the board). */
export async function listTasks(
  org: OrgContext,
  user: SessionUser,
  filter: { projectId?: number; assignedToMe?: boolean; status?: TaskStatus; priority?: Priority; search?: string },
): Promise<TaskDto[]> {
  let projectIds = await accessibleProjectIds(org.id, user.id, org.role, 'view');
  if (filter.projectId) projectIds = projectIds.includes(filter.projectId) ? [filter.projectId] : [];
  const names = new Map((await projectRepo.list(org.id)).map((p) => [p.id, p.name]));
  let rows = filter.assignedToMe ? await taskRepo.listAssignedTo(user.id, projectIds) : await taskRepo.listByProjects(projectIds);
  if (filter.status) rows = rows.filter((t) => t.status === filter.status);
  if (filter.priority) rows = rows.filter((t) => t.priority === filter.priority);
  if (filter.search) {
    const q = filter.search.toLowerCase();
    rows = rows.filter((t) => t.title.toLowerCase().includes(q) || (t.description ?? '').toLowerCase().includes(q));
  }
  return decorateTasks(rows, names);
}

export async function getTaskDetail(org: OrgContext, user: SessionUser, taskId: number) {
  const { task, project, access, isAssignee } = await requireTask(org.id, user.id, org.role, taskId);
  const dto = (await decorateTasks([task], new Map([[project.id, project.name]])))[0];
  const [subtasks, comments, attachments, assignments, activity, successors, prerequisites, labels, members, githubLinks, repoLink] = await Promise.all([
    taskRepo.listSubtasks(taskId),
    taskRepo.listComments(taskId),
    fileRepo.listForTask(taskId),
    taskRepo.listAssignments(taskId),
    activityRepo.listForTask(taskId, 40),
    taskRepo.successors(taskId),
    taskRepo.briefs(dto.prerequisiteIds),
    taskRepo.listLabels(project.id),
    projectRepo.listMembers(project.id),
    githubRepo.listEvents({ taskId }),
    githubRepo.getRepoLink(project.id),
  ]);
  return {
    task: dto,
    project: { id: project.id, name: project.name, deadline: project.deadline, managerId: project.managerId },
    subtasks,
    comments,
    attachments: attachments.map(publicFile),
    assignments,
    activity,
    prerequisites: prerequisites.map((p) => ({ id: p.id, title: p.title, status: p.status, progress: p.progress, completed: isCompleted(p) })),
    successors: successors.map((s) => ({ id: s.id, title: s.title })),
    projectLabels: labels,
    projectMembers: members,
    githubLinks,
    githubRepo: repoLink ? { repoFullName: repoLink.repoFullName, htmlUrl: repoLink.htmlUrl } : null,
    permissions: taskPermissions(access, isAssignee),
  };
}

export function publicFile(f: { id: number; originalName: string; mimeType: string; sizeBytes: number; uploadedBy: number | null; uploaderName: string | null; createdAt: Date }) {
  return { id: f.id, name: f.originalName, mimeType: f.mimeType, sizeBytes: f.sizeBytes, uploadedBy: f.uploadedBy, uploaderName: f.uploaderName, createdAt: f.createdAt };
}

function taskPermissions(access: ProjectAccess, isAssignee: boolean) {
  return {
    canManage: access.canManage,
    canUpdateProgress: access.canManage || (access.canContribute && isAssignee),
    canComment: access.canContribute,
    canAttach: access.canContribute,
  };
}

function emitTask(event: 'task:created' | 'task:updated', dto: TaskDto) {
  realtime.toProject(dto.projectId, event, { projectId: dto.projectId, taskId: dto.id, task: dto });
}

// ---------------------------------------------------------------- skills and labels helpers
async function resolveSkills(orgId: number, skills: SkillInput[], tx: Db): Promise<{ skillId: number; level: number }[]> {
  const seen = new Set<string>();
  const result: { skillId: number; level: number }[] = [];
  for (const s of skills) {
    const name = s.name.trim();
    if (name.length === 0 || seen.has(name.toLowerCase())) continue; // Task.addRequiredSkill ignores duplicates
    seen.add(name.toLowerCase());
    result.push({ skillId: await skillRepo.ensure(orgId, name, null, tx), level: Math.max(1, Math.min(5, Math.trunc(s.level))) });
  }
  return result;
}

async function assertLabels(projectId: number, labelIds: number[]): Promise<number[]> {
  const valid = new Set((await taskRepo.listLabels(projectId)).map((l) => l.id));
  return [...new Set(labelIds)].filter((id) => valid.has(id));
}

// ---------------------------------------------------------------- create / update / delete
export interface CreateTaskInput {
  title: string;
  description?: string | null;
  priority: Priority;
  complexity: number;
  estimatedHours: number;
  deadline: string;
  requiredSkills?: SkillInput[];
  prerequisiteIds?: number[];
  labelIds?: number[];
  assignedUserId?: number | null;
}

export async function createTask(org: OrgContext, user: SessionUser, projectId: number, input: CreateTaskInput): Promise<TaskDto> {
  const { project } = await requireProject(org.id, user.id, org.role, projectId, 'manage');
  const problem = validateNewTask(input);
  if (problem) throw badRequest(problem);

  const prerequisiteIds = [...new Set(input.prerequisiteIds ?? [])];
  if (prerequisiteIds.length > 0) {
    const found = await taskRepo.briefs(prerequisiteIds);
    if (found.length !== prerequisiteIds.length || found.some((t) => t.projectId !== projectId)) {
      throw badRequest('A prerequisite must be another task of the same project.');
    }
  }
  const labelIds = await assertLabels(projectId, input.labelIds ?? []);

  const taskId = await withTransaction(async (tx) => {
    const id = await taskRepo.create(
      {
        projectId,
        title: input.title.trim(),
        description: input.description?.trim() || null,
        priority: input.priority,
        complexity: input.complexity,
        estimatedHours: input.estimatedHours,
        deadline: input.deadline,
        createdBy: user.id,
      },
      tx,
    );
    await taskRepo.replaceSkills(id, await resolveSkills(org.id, input.requiredSkills ?? [], tx), tx);
    for (const prereq of prerequisiteIds) await taskRepo.addDependency(id, prereq, tx);
    await taskRepo.replaceLabels(id, labelIds, tx);
    return id;
  });

  await logActivity({ orgId: org.id, projectId, taskId, actorId: user.id, action: 'task.created', summary: `${user.fullName} created "${input.title.trim()}"` });
  if (input.assignedUserId) {
    await assignTask(org, user, taskId, input.assignedUserId, { score: 0, reason: `Assigned by ${user.fullName} when the task was created.` });
  }
  const dto = await dtoOf(taskId, project);
  emitTask('task:created', dto);
  return dto;
}

export async function updateTask(
  org: OrgContext,
  user: SessionUser,
  taskId: number,
  patch: Partial<{ title: string; description: string | null; priority: Priority; complexity: number; estimatedHours: number; deadline: string; requiredSkills: SkillInput[]; labelIds: number[] }>,
): Promise<TaskDto> {
  const { task, project } = await requireTask(org.id, user.id, org.role, taskId, 'manage');
  if (patch.title !== undefined && patch.title.trim().length === 0) throw badRequest('Task title cannot be empty.');
  if (patch.estimatedHours !== undefined && patch.estimatedHours <= 0) throw badRequest('Estimated hours must be greater than zero.');

  const changed: string[] = [];
  if (patch.title !== undefined && patch.title.trim() !== task.title) changed.push('title');
  if (patch.description !== undefined && (patch.description ?? '') !== (task.description ?? '')) changed.push('description');
  if (patch.priority !== undefined && patch.priority !== task.priority) changed.push(`priority to ${PRIORITY[patch.priority].label}`);
  if (patch.complexity !== undefined && patch.complexity !== task.complexity) changed.push(`complexity to ${patch.complexity}/5`);
  if (patch.estimatedHours !== undefined && patch.estimatedHours !== task.estimatedHours) changed.push(`estimate to ${patch.estimatedHours}h`);
  if (patch.deadline !== undefined && patch.deadline !== task.deadline) changed.push(`deadline to ${patch.deadline}`);
  if (patch.requiredSkills !== undefined) changed.push('required skills');
  if (patch.labelIds !== undefined) changed.push('labels');

  const labelIds = patch.labelIds !== undefined ? await assertLabels(project.id, patch.labelIds) : null;
  await withTransaction(async (tx) => {
    await taskRepo.update(
      taskId,
      {
        title: patch.title?.trim(),
        description: patch.description === undefined ? undefined : patch.description?.trim() || null,
        priority: patch.priority,
        complexity: patch.complexity,
        estimatedHours: patch.estimatedHours,
        deadline: patch.deadline,
      },
      tx,
    );
    if (patch.requiredSkills !== undefined) await taskRepo.replaceSkills(taskId, await resolveSkills(org.id, patch.requiredSkills, tx), tx);
    if (labelIds !== null) await taskRepo.replaceLabels(taskId, labelIds, tx);
  });

  if (changed.length > 0) {
    await logActivity({ orgId: org.id, projectId: project.id, taskId, actorId: user.id, action: 'task.updated', summary: `${user.fullName} changed the ${changed.join(', ')} of "${task.title}"` });
    if (patch.deadline !== undefined && patch.deadline !== task.deadline) {
      await notify([task.assignedUserId], {
        orgId: org.id,
        category: 'DEADLINE',
        title: 'Deadline changed',
        message: `The deadline of "${task.title}" is now ${patch.deadline}.`,
        link: `/tasks/${taskId}`,
        excludeUserId: user.id,
      });
    }
  }
  const dto = await dtoOf(taskId, project);
  emitTask('task:updated', dto);
  return dto;
}

export async function deleteTask(org: OrgContext, user: SessionUser, taskId: number): Promise<void> {
  const { task, project } = await requireTask(org.id, user.id, org.role, taskId, 'manage');
  const attachments = await fileRepo.listForTask(taskId);
  await taskRepo.delete(taskId); // dependencies of other tasks on this one are removed by the foreign key
  // The attachments go with the task (database rows and stored files), as the confirmation says.
  await purgeFiles(attachments.map((f) => f.id));
  if (attachments.length > 0) realtime.toProject(project.id, 'files:changed', { projectId: project.id, taskId });
  await logActivity({ orgId: org.id, projectId: project.id, actorId: user.id, action: 'task.deleted', summary: `${user.fullName} deleted "${task.title}"` });
  realtime.toProject(project.id, 'task:deleted', { projectId: project.id, taskId });
  await notify([task.assignedUserId], {
    orgId: org.id,
    category: 'PROJECT',
    title: 'Task deleted',
    message: `"${task.title}" was deleted by ${user.fullName}.`,
    link: `/projects/${project.id}`,
    excludeUserId: user.id,
  });
}

// ---------------------------------------------------------------- status / progress (Kanban, slider)
export async function changeProgress(
  org: OrgContext,
  user: SessionUser,
  taskId: number,
  input: { status?: TaskStatus; progress?: number; position?: number },
): Promise<TaskDto> {
  const { task, project, access, isAssignee } = await requireTask(org.id, user.id, org.role, taskId, 'contribute');
  if (!access.canManage && !isAssignee) throw forbidden('You can only update tasks that are assigned to you.');

  const next = resolveProgressChange(task, input);
  const statusChanged = next.status !== task.status;
  const progressChanged = next.progress !== task.progress;
  const wasCompleted = isCompleted(task);
  const nowCompleted = isCompleted(next);

  let domainTasks: DomainTask[] = [];
  if (statusChanged || progressChanged) {
    // TaskService.updateProgress(): prerequisites must be completed before work can advance.
    domainTasks = await taskRepo.loadDomainTasks(org.id, undefined, project.id);
    const index = new TaskIndex(domainTasks);
    const current = index.findById(taskId);
    if (!current) throw notFound('Task');
    const check = validateProgressUpdate(current, next.progress, next.status, index);
    if (!check.ok) throw conflict(check.message as string, 'DEPENDENCY_BLOCKED', { blockingPrerequisiteId: check.blockingPrerequisiteId });
  }

  const todayIso = today();
  const successors = !wasCompleted && nowCompleted ? await taskRepo.successors(taskId) : [];
  await withTransaction(async (tx) => {
    await taskRepo.update(
      taskId,
      {
        status: next.status,
        progress: next.progress,
        position: input.position,
        completedAt: !wasCompleted && nowCompleted ? new Date() : wasCompleted && !nowCompleted ? null : undefined,
      },
      tx,
    );
    if (!wasCompleted && nowCompleted && task.assignedUserId) {
      // Dynamic skill profile: +0.1 confidence on every required skill the assignee has (once per completion).
      const required = (await taskRepo.loadExtras([taskId], tx)).get(taskId)?.requiredSkills ?? [];
      await skillRepo.incrementConfidence(task.assignedUserId, required.map((s) => s.skillId), CONFIDENCE_INCREMENT, tx);
      // Handoff history: this task hands over to its successors.
      const onTime = todayIso <= task.deadline;
      for (const s of successors) {
        if (s.assignedUserId && s.assignedUserId !== task.assignedUserId) {
          await skillRepo.recordHandoff(org.id, task.assignedUserId, s.assignedUserId, onTime, todayIso, tx);
        }
      }
    }
  });

  if (statusChanged || progressChanged) {
    let summary: string;
    let action = 'task.progress';
    if (!wasCompleted && nowCompleted) {
      summary = `${user.fullName} completed "${task.title}"`;
      action = 'task.completed';
    } else if (wasCompleted && !nowCompleted) {
      summary = `${user.fullName} reopened "${task.title}" (${STATUS_LABEL[next.status]}, ${next.progress}%)`;
      action = 'task.reopened';
    } else if (statusChanged) {
      summary = `${user.fullName} moved "${task.title}" to ${STATUS_LABEL[next.status]}`;
      action = 'task.status';
    } else {
      summary = `${user.fullName} updated "${task.title}" to ${next.progress}%`;
    }
    await logActivity({ orgId: org.id, projectId: project.id, taskId, actorId: user.id, action, summary });
  }

  if (!wasCompleted && nowCompleted) {
    await notify([project.managerId], {
      orgId: org.id,
      category: 'PROJECT',
      title: 'Task completed',
      message: `${user.fullName} completed "${task.title}".`,
      link: `/tasks/${taskId}`,
      excludeUserId: user.id,
    });
    for (const s of successors) {
      await notify([s.assignedUserId], {
        orgId: org.id,
        category: 'PROJECT',
        title: 'Prerequisite completed',
        message: `"${task.title}" is done. Check whether you can start "${s.title}".`,
        link: `/tasks/${s.id}`,
        excludeUserId: user.id,
      });
      realtime.toProject(project.id, 'task:updated', { projectId: project.id, taskId: s.id });
    }
    await completeProjectIfDone(project);
  }

  const dto = await dtoOf(taskId, project);
  emitTask('task:updated', dto);
  return dto;
}

// ---------------------------------------------------------------- assignment
/**
 * TaskService.assignTask(): only team members can own tasks and nobody at or above 90 %
 * effective workload receives another one. `inTransaction` lets the caller add rows (for
 * example the allocation decision) to the same transaction.
 */
export async function assignTask(
  org: OrgContext,
  user: SessionUser,
  taskId: number,
  assigneeId: number | null,
  meta: { score: number; reason: string; inTransaction?: (tx: Db) => Promise<void> } = { score: 0, reason: '' },
): Promise<TaskDto> {
  const { task, project } = await requireTask(org.id, user.id, org.role, taskId, 'manage');
  const previousId = task.assignedUserId;

  if (assigneeId === null) {
    await withTransaction(async (tx) => {
      await taskRepo.update(taskId, { assignedUserId: null }, tx);
      await taskRepo.deactivateAssignments(taskId, tx);
    });
    if (previousId) {
      await logActivity({ orgId: org.id, projectId: project.id, taskId, actorId: user.id, action: 'task.unassigned', summary: `${user.fullName} unassigned "${task.title}"` });
      await notify([previousId], {
        orgId: org.id,
        category: 'ASSIGNMENT',
        title: 'Task unassigned',
        message: `You are no longer assigned to "${task.title}".`,
        link: `/tasks/${taskId}`,
        excludeUserId: user.id,
      });
    }
    const dto = await dtoOf(taskId, project);
    emitTask('task:updated', dto);
    return dto;
  }

  const member = await orgRepo.getMember(org.id, assigneeId);
  if (!member || !member.isActive || member.role !== 'TEAM_MEMBER') {
    throw badRequest(`Team member with User ID ${assigneeId} was not found.`);
  }

  if (assigneeId !== previousId) {
    const index = new TaskIndex(await taskRepo.loadDomainTasks(org.id));
    const workload = calculateEffectiveWorkload(assigneeId, index, today());
    if (workload >= OVERLOAD_THRESHOLD) {
      throw conflict(overloadedMessage(assigneeId, workload), 'MEMBER_OVERLOADED', { memberId: assigneeId, memberName: member.fullName, workload });
    }
  }

  let addedToProject = false;
  await withTransaction(async (tx) => {
    await taskRepo.update(taskId, { assignedUserId: assigneeId }, tx);
    await taskRepo.recordAssignment({ taskId, userId: assigneeId, assignedBy: user.id, score: meta.score, reason: meta.reason || `Assigned by ${user.fullName}.` }, tx);
    addedToProject = await projectRepo.addMemberIfMissing(project.id, assigneeId, tx);
    await orgRepo.addWorkspaceMember(project.workspaceId, assigneeId, tx);
    if (meta.inTransaction) await meta.inTransaction(tx);
  });

  if (addedToProject) {
    realtime.join([assigneeId], rooms.project(project.id));
    await syncProjectConversation(project);
  }
  if (assigneeId !== previousId) {
    await logActivity({
      orgId: org.id,
      projectId: project.id,
      taskId,
      actorId: user.id,
      action: previousId ? 'task.reassigned' : 'task.assigned',
      summary: `${user.fullName} assigned "${task.title}" to ${member.fullName}`,
    });
    await notify([assigneeId], {
      orgId: org.id,
      category: 'ASSIGNMENT',
      title: 'Task Assigned',
      message: `You have been assigned to "${task.title}".`,
      link: `/tasks/${taskId}`,
      excludeUserId: user.id,
    });
    await notify([previousId], {
      orgId: org.id,
      category: 'ASSIGNMENT',
      title: 'Task reassigned',
      message: `"${task.title}" was reassigned to ${member.fullName}.`,
      link: `/tasks/${taskId}`,
      excludeUserId: user.id,
    });
  }
  const dto = await dtoOf(taskId, project);
  emitTask('task:updated', dto);
  return dto;
}

// ---------------------------------------------------------------- dependencies
export async function addDependency(org: OrgContext, user: SessionUser, taskId: number, dependsOnTaskId: number): Promise<TaskDto> {
  const { task, project } = await requireTask(org.id, user.id, org.role, taskId, 'manage');
  const domainTasks = await taskRepo.loadDomainTasks(org.id, undefined, project.id);
  const index = new TaskIndex(domainTasks);
  const prerequisite = index.findById(dependsOnTaskId);
  if (taskId !== dependsOnTaskId && !prerequisite) throw badRequest('A prerequisite must be another task of the same project.');
  // TaskService.addDependency(): no self-dependency, no cycle (depth-first search)
  const problem = validateAddDependency(taskId, dependsOnTaskId, index);
  if (problem) throw conflict(problem, 'DEPENDENCY_CYCLE');
  await taskRepo.addDependency(taskId, dependsOnTaskId);
  await logActivity({
    orgId: org.id,
    projectId: project.id,
    taskId,
    actorId: user.id,
    action: 'task.dependency_added',
    summary: `${user.fullName} made "${task.title}" depend on "${prerequisite?.title}"`,
  });
  const dto = await dtoOf(taskId, project);
  emitTask('task:updated', dto);
  return dto;
}

export async function removeDependency(org: OrgContext, user: SessionUser, taskId: number, dependsOnTaskId: number): Promise<TaskDto> {
  const { task, project } = await requireTask(org.id, user.id, org.role, taskId, 'manage');
  await taskRepo.removeDependency(taskId, dependsOnTaskId);
  await logActivity({ orgId: org.id, projectId: project.id, taskId, actorId: user.id, action: 'task.dependency_removed', summary: `${user.fullName} removed a prerequisite from "${task.title}"` });
  const dto = await dtoOf(taskId, project);
  emitTask('task:updated', dto);
  return dto;
}

// ---------------------------------------------------------------- subtasks
async function requireSubtaskAccess(org: OrgContext, user: SessionUser, taskId: number): Promise<TaskAccess> {
  const found = await requireTask(org.id, user.id, org.role, taskId, 'contribute');
  if (!found.access.canManage && !found.isAssignee) throw forbidden('Only the assignee or the project manager can change the checklist.');
  return found;
}

export async function addSubtask(org: OrgContext, user: SessionUser, taskId: number, title: string) {
  const { project } = await requireSubtaskAccess(org, user, taskId);
  await taskRepo.addSubtask(taskId, title.trim());
  emitTask('task:updated', await dtoOf(taskId, project));
  return taskRepo.listSubtasks(taskId);
}

export async function updateSubtask(org: OrgContext, user: SessionUser, taskId: number, subtaskId: number, patch: { title?: string; isDone?: boolean }) {
  const { project } = await requireSubtaskAccess(org, user, taskId);
  if (!(await taskRepo.updateSubtask(taskId, subtaskId, { title: patch.title?.trim(), isDone: patch.isDone }))) throw notFound('Checklist item');
  emitTask('task:updated', await dtoOf(taskId, project));
  return taskRepo.listSubtasks(taskId);
}

export async function deleteSubtask(org: OrgContext, user: SessionUser, taskId: number, subtaskId: number) {
  const { project } = await requireSubtaskAccess(org, user, taskId);
  await taskRepo.deleteSubtask(taskId, subtaskId);
  emitTask('task:updated', await dtoOf(taskId, project));
  return taskRepo.listSubtasks(taskId);
}

// ---------------------------------------------------------------- comments
export async function addComment(org: OrgContext, user: SessionUser, taskId: number, body: string) {
  const { task, project } = await requireTask(org.id, user.id, org.role, taskId, 'contribute');
  await taskRepo.addComment(taskId, user.id, body.trim());
  await logActivity({ orgId: org.id, projectId: project.id, taskId, actorId: user.id, action: 'task.commented', summary: `${user.fullName} commented on "${task.title}"` });
  await notify([task.assignedUserId, project.managerId], {
    orgId: org.id,
    category: 'PROJECT',
    title: 'New comment',
    message: `${user.fullName} commented on "${task.title}": ${body.trim().slice(0, 100)}`,
    link: `/tasks/${taskId}`,
    excludeUserId: user.id,
  });
  emitTask('task:updated', await dtoOf(taskId, project));
  return taskRepo.listComments(taskId);
}

async function requireOwnComment(org: OrgContext, user: SessionUser, taskId: number, commentId: number, allowManager: boolean) {
  const found = await requireTask(org.id, user.id, org.role, taskId, 'contribute');
  const comment = await taskRepo.findComment(commentId);
  if (!comment || comment.taskId !== taskId) throw notFound('Comment');
  if (comment.userId !== user.id && !(allowManager && found.access.canManage)) throw forbidden('You can only change your own comments.');
  return found;
}

export async function editComment(org: OrgContext, user: SessionUser, taskId: number, commentId: number, body: string) {
  await requireOwnComment(org, user, taskId, commentId, false);
  await taskRepo.updateComment(commentId, body.trim());
  return taskRepo.listComments(taskId);
}

export async function deleteComment(org: OrgContext, user: SessionUser, taskId: number, commentId: number) {
  const { project } = await requireOwnComment(org, user, taskId, commentId, true);
  await taskRepo.deleteComment(commentId);
  emitTask('task:updated', await dtoOf(taskId, project));
  return taskRepo.listComments(taskId);
}

// ---------------------------------------------------------------- labels
const LABEL_COLORS = ['slate', 'blue', 'violet', 'emerald', 'amber', 'rose', 'sky', 'teal', 'orange', 'pink'];

export async function createLabel(projectId: number, name: string, color?: string) {
  const clean = name.trim();
  if (clean.length === 0) throw badRequest('Label name cannot be empty.');
  await taskRepo.ensureLabel(projectId, clean, color && LABEL_COLORS.includes(color) ? color : 'slate');
  return taskRepo.listLabels(projectId);
}

export async function deleteLabel(projectId: number, labelId: number) {
  await taskRepo.deleteLabel(projectId, labelId);
  realtime.toProject(projectId, 'project:updated', { projectId });
  return taskRepo.listLabels(projectId);
}
