/**
 * What-If project simulation — port of service/WhatIfSimulator.java.
 * Every scenario works on copies; the live data is never touched. Applying a simulation is a
 * separate, explicit manager action handled by the service layer.
 */
import { AllocationContext, AllocationRecommendation, evaluateAllocation, recommendReallocation } from './allocation';
import { addDays, isAfter } from './dates';
import { DomainMember, DomainTask, PRIORITY, compareTasks, isCompleted, sortedMembers } from './types';

export interface SimProject {
  id: number;
  name: string;
  deadline: string;
}

export interface SimulationResult {
  scenarioDescription: string;
  affectedTasks: string[];
  /** [member name, description] pairs, in insertion order */
  workloadChanges: [string, string][];
  newRisks: string[];
  dependencyImpacts: string[];
  suggestedReallocations: AllocationRecommendation[];
  /** State of the sandbox after the scenario */
  simulatedProjectDeadline: string;
  simulatedTaskDeadlines: Record<string, string>;
  simulatedAvailability: Record<string, boolean>;
}

interface Sandbox {
  project: SimProject;
  tasks: DomainTask[];
  members: DomainMember[];
}

/** WhatIfSimulator.cloneProjectState(): isolated copies of project, tasks and members. */
function cloneState(project: SimProject, projectTasks: DomainTask[], members: DomainMember[]): Sandbox {
  return {
    project: { ...project },
    tasks: [...projectTasks].sort(compareTasks).map((t) => ({
      ...t,
      requiredSkills: t.requiredSkills.map((s) => ({ ...s })),
      prerequisiteIds: [...t.prerequisiteIds],
    })),
    members: sortedMembers(members).map((m) => ({ ...m, skills: m.skills.map((s) => ({ ...s })) })),
  };
}

function finish(sim: Sandbox, partial: Omit<SimulationResult, 'simulatedProjectDeadline' | 'simulatedTaskDeadlines' | 'simulatedAvailability'>): SimulationResult {
  const simulatedTaskDeadlines: Record<string, string> = {};
  for (const t of sim.tasks) simulatedTaskDeadlines[String(t.id)] = t.deadline;
  const simulatedAvailability: Record<string, boolean> = {};
  for (const m of sim.members) simulatedAvailability[String(m.id)] = m.available;
  return { ...partial, simulatedProjectDeadline: sim.project.deadline, simulatedTaskDeadlines, simulatedAvailability };
}

function emptyResult(description: string) {
  return {
    scenarioDescription: description,
    affectedTasks: [] as string[],
    workloadChanges: [] as [string, string][],
    newRisks: [] as string[],
    dependencyImpacts: [] as string[],
    suggestedReallocations: [] as AllocationRecommendation[],
  };
}

/**
 * Scenario 1 — a team member becomes unavailable.
 * As in the original, the reallocation suggestions are evaluated on the LIVE context
 * (documented limitation L8); `liveCtx` is that context.
 */
export function simulateMemberUnavailable(
  project: SimProject,
  projectTasks: DomainTask[],
  unavailableUserId: number,
  liveCtx: AllocationContext,
): SimulationResult {
  const sim = cloneState(project, projectTasks, liveCtx.members);
  const unavailable = sim.members.find((m) => m.id === unavailableUserId);
  const name = unavailable ? unavailable.fullName : `Member #${unavailableUserId}`;
  const result = emptyResult(`Member Becomes Unavailable: ${name}`);

  if (unavailable) {
    unavailable.available = false;
    result.workloadChanges.push([name, 'Status changed to UNAVAILABLE (All assigned active tasks require reallocation)']);
  }

  for (const t of sim.tasks) {
    if (!isCompleted(t) && t.assignedUserId != null && t.assignedUserId === unavailableUserId) {
      result.affectedTasks.push(`Task #${t.id} ('${t.title}') orphaned by ${name}'s absence.`);
      result.newRisks.push(`High Risk: Task #${t.id} deadline ${t.deadline} now has no active owner.`);
      result.suggestedReallocations.push(recommendReallocation(t, `${name} unavailable`, liveCtx));
    }
  }

  return finish(sim, result);
}

/** WhatIfSimulator.cascadeDelays(): push every dependent task by the same number of days. */
function cascadeDelays(sim: Sandbox, delayedTaskId: number, delayDays: number, result: ReturnType<typeof emptyResult>): void {
  for (const child of sim.tasks) {
    if (child.prerequisiteIds.includes(delayedTaskId)) {
      child.deadline = addDays(child.deadline, delayDays);
      result.dependencyImpacts.push(
        `Cascade delay: Dependent Task #${child.id} ('${child.title}') postponed by ${delayDays} day(s) to ${child.deadline}.`,
      );
      if (isAfter(child.deadline, sim.project.deadline)) {
        result.newRisks.push(
          `Critical Milestone Breach: Task #${child.id} deadline (${child.deadline}) exceeds Project Deadline (${sim.project.deadline})!`,
        );
      }
      cascadeDelays(sim, child.id, delayDays, result);
    }
  }
}

/** Scenario 2 — a task is delayed by X days (with downstream cascade). */
export function simulateTaskDelay(
  project: SimProject,
  projectTasks: DomainTask[],
  members: DomainMember[],
  taskId: number,
  delayDays: number,
): SimulationResult {
  const sim = cloneState(project, projectTasks, members);
  const target = sim.tasks.find((t) => t.id === taskId);
  const title = target ? target.title : `Task #${taskId}`;
  const result = emptyResult(`Task Delayed by ${delayDays} day(s): ${title}`);

  if (target) {
    const oldDeadline = target.deadline;
    target.deadline = addDays(oldDeadline, delayDays);
    result.affectedTasks.push(`Task #${target.id} ('${target.title}') deadline postponed from ${oldDeadline} to ${target.deadline}.`);
    cascadeDelays(sim, target.id, delayDays, result);
  }

  return finish(sim, result);
}

/** Scenario 3 — a new task is injected into the project. */
export function simulateNewTask(
  project: SimProject,
  projectTasks: DomainTask[],
  newTask: DomainTask,
  liveCtx: AllocationContext,
): SimulationResult {
  const sim = cloneState(project, projectTasks, liveCtx.members);
  const result = emptyResult(`New Task Injection: ${newTask.title} (${PRIORITY[newTask.priority].label})`);

  if (!sim.tasks.some((t) => t.id === newTask.id)) {
    sim.tasks.push({ ...newTask, projectId: project.id });
  }
  result.affectedTasks.push(
    newTask.id > 0 ? `New task #${newTask.id} added to project queue.` : `New task '${newTask.title}' added to project queue.`,
  );

  const rec = evaluateAllocation(newTask, liveCtx);
  result.suggestedReallocations.push(rec);
  if (rec.recommendedMemberId !== null && rec.recommendedMemberName !== null) {
    result.workloadChanges.push([rec.recommendedMemberName, 'Projected load increase if assigned to this member.']);
  }

  return finish(sim, result);
}

/** Scenario 4 — the project deadline moves earlier. */
export function simulateProjectDeadlineMoved(
  project: SimProject,
  projectTasks: DomainTask[],
  members: DomainMember[],
  daysEarlier: number,
): SimulationResult {
  const sim = cloneState(project, projectTasks, members);
  const newDeadline = addDays(sim.project.deadline, -daysEarlier);
  sim.project.deadline = newDeadline;
  const result = emptyResult(`Project Deadline Moved Earlier by ${daysEarlier} day(s) to ${newDeadline}`);

  for (const t of sim.tasks) {
    if (!isCompleted(t) && isAfter(t.deadline, newDeadline)) {
      result.affectedTasks.push(`Task #${t.id} ('${t.title}') deadline (${t.deadline}) now falls after project deadline (${newDeadline}).`);
      result.newRisks.push(`High Risk: Task #${t.id} must be compressed or reallocated to finish by ${newDeadline}.`);
    }
  }

  return finish(sim, result);
}
