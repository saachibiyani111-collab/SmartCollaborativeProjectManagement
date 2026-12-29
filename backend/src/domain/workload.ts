/**
 * Effective workload — port of service/WorkloadService.java and model/WorkloadClassification.java.
 * The arithmetic and its order are identical to the Java code so results match bit for bit.
 */
import { daysBetween } from './dates';
import { javaFixed } from './format';
import {
  DomainMember,
  DomainTask,
  PRIORITY,
  TaskIndex,
  WORKLOAD_LABEL,
  WorkloadClass,
  isCompleted,
} from './types';

/** WorkloadClassification.fromScore(). */
export function classifyWorkload(score: number): WorkloadClass {
  if (score <= 35.0) return 'LOW';
  if (score <= 70.0) return 'MODERATE';
  if (score <= 85.0) return 'HIGH';
  return 'CRITICAL';
}

export interface WorkloadTaskFactor {
  taskId: number;
  title: string;
  effort: number; // priority x complexity x remaining x 12
  urgency: number; // +10 overdue/due today, +6 due within 3 days
  dependencyOverhead: number; // +3 when the task has prerequisites
  total: number;
  daysLeft: number;
}

export interface WorkloadBreakdown {
  score: number; // 0..100
  classification: WorkloadClass;
  label: string;
  activeTaskCount: number;
  volumeScore: number; // 10 per active task, max 40
  effortScore: number; // capped at 60
  effortScoreUncapped: number;
  remainingHours: number; // extra information for the dashboard (not part of the score)
  tasks: WorkloadTaskFactor[];
}

/** Active (not completed) tasks of a member, in the original sort order. */
export function activeTasksOf(memberId: number, tasks: TaskIndex): DomainTask[] {
  return tasks.findByAssignee(memberId).filter((t) => !isCompleted(t));
}

/**
 * WorkloadService.calculateEffectiveWorkload(), returning every intermediate number as well.
 */
export function workloadBreakdown(memberId: number, tasks: TaskIndex, today: string): WorkloadBreakdown {
  const activeTasks = activeTasksOf(memberId, tasks);

  if (activeTasks.length === 0) {
    return {
      score: 0.0,
      classification: 'LOW',
      label: WORKLOAD_LABEL.LOW,
      activeTaskCount: 0,
      volumeScore: 0,
      effortScore: 0,
      effortScoreUncapped: 0,
      remainingHours: 0,
      tasks: [],
    };
  }

  // 1. Base task volume: 10 points per active task (up to 40)
  const volumeScore = Math.min(40.0, activeTasks.length * 10.0);

  // 2. Effort and complexity
  let effortScore = 0.0;
  let remainingHours = 0;
  const factors: WorkloadTaskFactor[] = [];
  for (const t of activeTasks) {
    const priorityWeight = PRIORITY[t.priority].weight;
    const complexityFactor = t.complexity / 5.0;
    const remainingFraction = (100.0 - t.progress) / 100.0;

    const effort = priorityWeight * complexityFactor * remainingFraction * 12.0;
    let taskEffort = effort;

    // 3. Deadline urgency
    const daysLeft = daysBetween(today, t.deadline);
    let urgency = 0.0;
    if (daysLeft <= 0) urgency = 10.0;
    else if (daysLeft <= 3) urgency = 6.0;
    if (urgency !== 0) taskEffort += urgency;

    // 4. Dependency coordination overhead
    const dependencyOverhead = t.prerequisiteIds.length > 0 ? 3.0 : 0.0;
    if (dependencyOverhead !== 0) taskEffort += dependencyOverhead;

    effortScore += taskEffort;
    remainingHours += (t.estimatedHours * (100 - t.progress)) / 100;
    factors.push({ taskId: t.id, title: t.title, effort, urgency, dependencyOverhead, total: taskEffort, daysLeft });
  }

  const effortScoreUncapped = effortScore;
  effortScore = Math.min(60.0, effortScore);

  let total = volumeScore + effortScore;
  total = Math.max(0.0, Math.min(100.0, total));

  const classification = classifyWorkload(total);
  return {
    score: total,
    classification,
    label: WORKLOAD_LABEL[classification],
    activeTaskCount: activeTasks.length,
    volumeScore,
    effortScore,
    effortScoreUncapped,
    remainingHours: Math.round(remainingHours * 10) / 10,
    tasks: factors,
  };
}

/** WorkloadService.calculateEffectiveWorkload(): 0.0 .. 100.0. */
export function calculateEffectiveWorkload(memberId: number, tasks: TaskIndex, today: string): number {
  return workloadBreakdown(memberId, tasks, today).score;
}

/** WorkloadService.getWorkloadExplanation(). */
export function workloadExplanation(member: Pick<DomainMember, 'id' | 'fullName'>, tasks: TaskIndex, today: string): string {
  const b = workloadBreakdown(member.id, tasks, today);
  return (
    `${member.fullName} has ${b.activeTaskCount} active task(s). Effective Workload is ${javaFixed(b.score, 1)}% (${b.label}). ` +
    'Calculated using active volume, priority multipliers, complexity ratings, and deadline pressure.'
  );
}
