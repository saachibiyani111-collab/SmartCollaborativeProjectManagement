/**
 * What-If simulation studio — service layer around domain/whatIf.ts.
 * `run` never writes anything. `apply` repeats the same scenario on the server and commits its
 * effect, which is the web version of "Apply Changes to Live Project" (manager approval).
 */
import { withTransaction } from '../config/db';
import { addDays } from '../domain/dates';
import { DomainTask, Priority } from '../domain/types';
import { SimulationResult, simulateMemberUnavailable, simulateNewTask, simulateProjectDeadlineMoved, simulateTaskDelay } from '../domain/whatIf';
import { projectRepo } from '../repositories/project.repo';
import { taskRepo } from '../repositories/task.repo';
import { userRepo } from '../repositories/user.repo';
import { realtime } from '../sockets/realtime';
import type { OrgContext, SessionUser } from '../types';
import { badRequest, notFound } from '../utils/errors';
import { requireProject } from './access.service';
import { logActivity } from './activity.service';
import { notify } from './notification.service';
import { loadOrgSnapshot } from './snapshot.service';
import { createTask } from './task.service';

export type WhatIfInput =
  | { scenario: 'MEMBER_UNAVAILABLE'; projectId: number; userId: number }
  | { scenario: 'TASK_DELAY'; projectId: number; taskId: number; delayDays: number }
  | {
      scenario: 'NEW_TASK';
      projectId: number;
      task: { title: string; priority: Priority; complexity?: number; estimatedHours?: number; deadline?: string; requiredSkills?: { name: string; level: number }[] };
    }
  | { scenario: 'DEADLINE_EARLIER'; projectId: number; daysEarlier: number };

export interface WhatIfChanges {
  taskDeadlines: { taskId: number; title: string; from: string; to: string }[];
  projectDeadline: { from: string; to: string } | null;
  availability: { userId: number; fullName: string; available: boolean }[];
  newTask: { title: string; priority: Priority; complexity: number; estimatedHours: number; deadline: string; requiredSkills: { name: string; level: number }[] } | null;
}

async function simulate(org: OrgContext, user: SessionUser, input: WhatIfInput) {
  const { project } = await requireProject(org.id, user.id, org.role, input.projectId, 'manage');
  const snapshot = await loadOrgSnapshot(org.id);
  const projectTasks = snapshot.index.findByProject(project.id);
  const simProject = { id: project.id, name: project.name, deadline: project.deadline };
  const liveCtx = snapshot.context();
  const changes: WhatIfChanges = { taskDeadlines: [], projectDeadline: null, availability: [], newTask: null };
  let result: SimulationResult;
  let alternatives: { taskId: number; memberId: number; fullName: string; overallScore: number }[] = [];

  switch (input.scenario) {
    case 'MEMBER_UNAVAILABLE': {
      const member = snapshot.members.find((m) => m.id === input.userId);
      if (!member) throw notFound('Team member');
      result = simulateMemberUnavailable(simProject, projectTasks, input.userId, liveCtx);
      changes.availability.push({ userId: member.id, fullName: member.fullName, available: false });
      // Hint for documented limitation L8: the best candidate who is not the absent member.
      alternatives = result.suggestedReallocations.flatMap((rec) => {
        const next = rec.candidates.find((c) => c.memberId !== input.userId && c.available);
        return next ? [{ taskId: rec.taskId, memberId: next.memberId, fullName: next.fullName, overallScore: next.overallScore }] : [];
      });
      break;
    }
    case 'TASK_DELAY': {
      if (!projectTasks.some((t) => t.id === input.taskId)) throw notFound('Task');
      result = simulateTaskDelay(simProject, projectTasks, snapshot.members, input.taskId, input.delayDays);
      break;
    }
    case 'NEW_TASK': {
      // Defaults of the desktop dialog: complexity 4, 30 hours, due in 10 days.
      const draft = {
        title: input.task.title.trim(),
        priority: input.task.priority,
        complexity: input.task.complexity ?? 4,
        estimatedHours: input.task.estimatedHours ?? 30,
        deadline: input.task.deadline ?? addDays(snapshot.today, 10),
        requiredSkills: (input.task.requiredSkills ?? []).filter((s) => s.name.trim().length > 0),
      };
      if (draft.title.length === 0) throw badRequest('Task title cannot be empty.');
      const newTask: DomainTask = {
        id: 0,
        projectId: project.id,
        title: draft.title,
        priority: draft.priority,
        complexity: draft.complexity,
        estimatedHours: draft.estimatedHours,
        progress: 0,
        status: 'NOT_STARTED',
        deadline: draft.deadline,
        assignedUserId: null,
        requiredSkills: draft.requiredSkills,
        prerequisiteIds: [],
      };
      result = simulateNewTask(simProject, projectTasks, newTask, liveCtx);
      changes.newTask = draft;
      break;
    }
    case 'DEADLINE_EARLIER': {
      result = simulateProjectDeadlineMoved(simProject, projectTasks, snapshot.members, input.daysEarlier);
      break;
    }
  }

  for (const t of projectTasks) {
    const to = result.simulatedTaskDeadlines[String(t.id)];
    if (to && to !== t.deadline) changes.taskDeadlines.push({ taskId: t.id, title: t.title, from: t.deadline, to });
  }
  if (result.simulatedProjectDeadline !== project.deadline) {
    changes.projectDeadline = { from: project.deadline, to: result.simulatedProjectDeadline };
  }
  return { project, snapshot, result, changes, alternatives };
}

export async function runWhatIf(org: OrgContext, user: SessionUser, input: WhatIfInput) {
  const { project, snapshot, result, changes, alternatives } = await simulate(org, user, input);
  return {
    scenario: input.scenario,
    project: { id: project.id, name: project.name, deadline: project.deadline, startDate: project.startDate },
    today: snapshot.today,
    result,
    changes,
    alternatives,
    applicable:
      changes.taskDeadlines.length > 0 || changes.projectDeadline !== null || changes.availability.length > 0 || changes.newTask !== null,
  };
}

/** WhatIfSimulator.applySimulationToLive(): commit the simulated changes after explicit approval. */
export async function applyWhatIf(org: OrgContext, user: SessionUser, input: WhatIfInput) {
  const { project, result, changes } = await simulate(org, user, input);
  if (changes.projectDeadline && changes.projectDeadline.to < project.startDate) {
    throw badRequest('The new project deadline would be earlier than the project start date.');
  }

  await withTransaction(async (tx) => {
    for (const change of changes.taskDeadlines) await taskRepo.update(change.taskId, { deadline: change.to }, tx);
    if (changes.projectDeadline) await projectRepo.update(project.id, { deadline: changes.projectDeadline.to }, tx);
    for (const a of changes.availability) await userRepo.setAvailability(a.userId, a.available, tx);
  });

  let createdTaskId: number | null = null;
  if (changes.newTask) {
    const created = await createTask(org, user, project.id, { ...changes.newTask, description: 'Created from a What-If simulation.' });
    createdTaskId = created.id;
  }

  await logActivity({
    orgId: org.id,
    projectId: project.id,
    actorId: user.id,
    action: 'whatif.applied',
    summary: `${user.fullName} applied a What-If simulation: ${result.scenarioDescription}`,
    metadata: changes,
  });
  for (const change of changes.taskDeadlines) realtime.toProject(project.id, 'task:updated', { projectId: project.id, taskId: change.taskId });
  if (changes.projectDeadline) realtime.toProject(project.id, 'project:updated', { projectId: project.id });
  for (const a of changes.availability) {
    realtime.toOrg(org.id, 'member:updated', { userId: a.userId });
    await notify([a.userId], {
      orgId: org.id,
      category: 'SYSTEM',
      title: 'Availability changed',
      message: `${user.fullName} marked you as unavailable.`,
      link: '/settings/profile',
      excludeUserId: user.id,
    });
  }
  if (changes.taskDeadlines.length > 0) {
    await notify(await projectRepo.listMemberIds(project.id), {
      orgId: org.id,
      category: 'DEADLINE',
      title: 'Deadlines changed',
      message: `${user.fullName} moved ${changes.taskDeadlines.length} task deadline(s) in "${project.name}".`,
      link: `/projects/${project.id}`,
      excludeUserId: user.id,
    });
  }
  return { applied: true, description: result.scenarioDescription, changes, createdTaskId };
}
