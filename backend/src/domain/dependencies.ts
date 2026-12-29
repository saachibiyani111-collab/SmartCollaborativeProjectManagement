/**
 * Task lifecycle rules — port of service/TaskService.java and the progress logic of model/Task.java:
 * dependency cycle detection, prerequisite validation, progress/status rules and skill
 * confidence growth.
 */
import { DomainTask, TaskIndex, TaskStatus, isCompleted, sortedPrerequisites } from './types';

/** DependencyException(taskId, prerequisiteTaskId, reason) message format. */
export function dependencyMessage(taskId: number, prerequisiteTaskId: number, reason: string): string {
  return `Dependency violation between Task #${taskId} and Prerequisite Task #${prerequisiteTaskId}: ${reason}`;
}

/**
 * TaskService.detectCycle(): depth-first search along prerequisites.
 * A visited set is added so large graphs stay fast; the result is the same.
 */
export function detectCycle(current: number, target: number, tasks: TaskIndex, visited: Set<number> = new Set()): boolean {
  if (current === target) return true;
  if (visited.has(current)) return false;
  visited.add(current);
  const task = tasks.findById(current);
  if (!task) return false;
  for (const next of sortedPrerequisites(task)) {
    if (detectCycle(next, target, tasks, visited)) return true;
  }
  return false;
}

/**
 * TaskService.addDependency() validation. Returns an error message, or null when the
 * dependency "taskId depends on dependsOnTaskId" may be added.
 */
export function validateAddDependency(taskId: number, dependsOnTaskId: number, tasks: TaskIndex): string | null {
  if (taskId === dependsOnTaskId) {
    return 'A task cannot depend on itself.';
  }
  if (detectCycle(dependsOnTaskId, taskId, tasks)) {
    return dependencyMessage(taskId, dependsOnTaskId, 'Adding this dependency would introduce a cyclical dependency loop.');
  }
  return null;
}

export interface ProgressValidation {
  ok: boolean;
  message: string | null;
  blockingPrerequisiteId: number | null;
}

/** Statuses that count as "work has started", so prerequisites must be completed first. */
function advancesWork(status: TaskStatus): boolean {
  // IN_REVIEW is new in the web version and is treated exactly like IN_PROGRESS.
  return status === 'IN_PROGRESS' || status === 'IN_REVIEW' || status === 'COMPLETED';
}

/**
 * TaskService.updateProgress() prerequisite validation: progress cannot advance while a
 * prerequisite task is still open.
 */
export function validateProgressUpdate(task: DomainTask, progress: number, status: TaskStatus, tasks: TaskIndex): ProgressValidation {
  if (progress > 0 || advancesWork(status)) {
    for (const prereqId of sortedPrerequisites(task)) {
      const prereq = tasks.findById(prereqId);
      if (prereq && !isCompleted(prereq)) {
        return {
          ok: false,
          blockingPrerequisiteId: prereqId,
          message: dependencyMessage(
            task.id,
            prereqId,
            `Cannot advance progress because prerequisite task #${prereqId} ('${prereq.title}') is not completed.`,
          ),
        };
      }
    }
  }
  return { ok: true, message: null, blockingPrerequisiteId: null };
}

/** Open prerequisites of a task (used to show the "Blocked" badge). */
export function openPrerequisites(task: DomainTask, tasks: TaskIndex): DomainTask[] {
  const open: DomainTask[] = [];
  for (const id of sortedPrerequisites(task)) {
    const prereq = tasks.findById(id);
    if (prereq && !isCompleted(prereq)) open.push(prereq);
  }
  return open;
}

function clampProgress(value: number): number {
  return Math.max(0, Math.min(100, Math.trunc(value)));
}

/** Task.updateProgress(int, TaskStatus): status wins; COMPLETED forces progress to 100. */
export function applyProgressAndStatus(progress: number, status: TaskStatus): { progress: number; status: TaskStatus } {
  let next = clampProgress(progress);
  if (status === 'COMPLETED') next = 100;
  return { progress: next, status };
}

/** Task.updateProgress(int): 100 completes the task; first progress starts it. */
export function applyProgressOnly(current: { status: TaskStatus }, newProgress: number): { progress: number; status: TaskStatus } {
  const progress = clampProgress(newProgress);
  let status = current.status;
  if (progress === 100) status = 'COMPLETED';
  else if (progress > 0 && status === 'NOT_STARTED') status = 'IN_PROGRESS';
  return { progress, status };
}

/** Confidence gained per completed task on each required skill. */
export const CONFIDENCE_INCREMENT = 0.1;

/** Skill.incrementConfidence(): stays inside 0.0 .. 5.0. */
export function incrementConfidence(confidence: number, delta: number = CONFIDENCE_INCREMENT): number {
  const next = confidence + delta;
  if (next < 0.0) return 0.0;
  if (next > 5.0) return 5.0;
  return next;
}

/** TeamManagementPanel: starting confidence of a newly added skill. */
export function initialConfidence(level: number): number {
  return 1.0 + level * 0.7;
}

/** TaskService.createTask() validation messages. */
export function validateNewTask(input: { title?: string | null; estimatedHours?: number | null; deadline?: string | null }): string | null {
  if (!input.title || input.title.trim().length === 0) return 'Task title cannot be empty.';
  if (input.estimatedHours == null || input.estimatedHours <= 0) return 'Estimated hours must be greater than zero.';
  if (!input.deadline) return 'Task deadline must be specified.';
  return null;
}

/**
 * Web addition: one place that turns a board move ("status only"), a slider change ("progress
 * only") or an explicit pair into the stored status and progress.
 * It builds on the two original Task.updateProgress() overloads and keeps one invariant the
 * desktop app implied through Task.isCompleted(): progress 100 <=> status COMPLETED.
 */
export function resolveProgressChange(
  current: { status: TaskStatus; progress: number },
  input: { status?: TaskStatus; progress?: number },
): { status: TaskStatus; progress: number } {
  let status = current.status;
  let progress = current.progress;

  if (input.status !== undefined && input.progress !== undefined) {
    ({ status, progress } = applyProgressAndStatus(input.progress, input.status));
  } else if (input.progress !== undefined) {
    ({ status, progress } = applyProgressOnly({ status: current.status }, input.progress));
    if (progress < 100 && current.status === 'COMPLETED') status = 'IN_PROGRESS'; // reopened by lowering progress
  } else if (input.status !== undefined) {
    status = input.status;
    if (status === 'COMPLETED') progress = 100;
    else if (status === 'NOT_STARTED') progress = 0; // back to "To Do"
    else if (current.progress === 100) progress = 90; // moved out of "Done"
  }

  if (progress === 100) status = 'COMPLETED';
  if (status === 'COMPLETED') progress = 100;
  return { status, progress };
}
