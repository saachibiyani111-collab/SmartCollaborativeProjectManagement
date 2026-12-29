/**
 * Deterministic deadline risk detection — port of service/RiskDetectionService.java.
 * Scores, thresholds and explanation sentences are unchanged.
 */
import { daysRemaining } from './dates';
import { DomainTask, RiskLevel, TaskIndex, compareTasks, isAssigned, isCompleted, sortedPrerequisites } from './types';

export interface TaskRiskAssessment {
  taskId: number;
  riskLevel: RiskLevel;
  riskScore: number; // 0..100
  explanation: string;
  /** Extra, display-only details (not part of the original class). */
  daysLeft: number;
  overdue: boolean;
  blockingPrerequisiteId: number | null;
  unassigned: boolean;
  deadlinePressure: 'NONE' | 'LAGGING' | 'IMMINENT' | 'CRITICAL' | 'OVERDUE';
}

/** RiskDetectionService.assessTaskRisk(). */
export function assessTaskRisk(task: DomainTask, tasks: TaskIndex, today: string): TaskRiskAssessment {
  const daysLeft = daysRemaining(task.deadline, today);
  const base = {
    taskId: task.id,
    daysLeft,
    overdue: false,
    blockingPrerequisiteId: null as number | null,
    unassigned: !isAssigned(task),
    deadlinePressure: 'NONE' as TaskRiskAssessment['deadlinePressure'],
  };

  if (isCompleted(task)) {
    return { ...base, unassigned: false, riskLevel: 'LOW_RISK', riskScore: 0.0, explanation: 'Task is completed.' };
  }

  const progress = task.progress;
  const remainingWork = 100 - progress;

  let riskScore = 0.0;
  const reasons: string[] = [];

  // 1. Overdue
  if (daysLeft < 0) {
    riskScore = 100.0;
    reasons.push(`Overdue by ${Math.abs(daysLeft)} day(s) with ${remainingWork}% work unfinished.`);
    return {
      ...base,
      overdue: true,
      deadlinePressure: 'OVERDUE',
      riskLevel: 'HIGH_RISK',
      riskScore,
      explanation: reasons.join(' '),
    };
  }

  // 2. Imminent deadline versus progress
  if (daysLeft <= 2 && progress < 50) {
    riskScore += 55.0;
    base.deadlinePressure = 'CRITICAL';
    reasons.push(`Critical deadline window (${daysLeft} day(s) left) with only ${progress}% progress completed.`);
  } else if (daysLeft <= 5 && progress < 30) {
    riskScore += 35.0;
    base.deadlinePressure = 'IMMINENT';
    reasons.push(`Imminent deadline (${daysLeft} days left) with low progress (${progress}%).`);
  } else if (daysLeft <= 7 && progress < 20) {
    riskScore += 20.0;
    base.deadlinePressure = 'LAGGING';
    reasons.push(`Progress lags expected velocity (${progress}% completed, ${daysLeft} days remaining).`);
  }

  // 3. Priority
  if (task.priority === 'HIGH') {
    riskScore += 20.0;
    reasons.push('High priority elevates deliverable criticality.');
  } else if (task.priority === 'MEDIUM') {
    riskScore += 10.0;
  }

  // 4. Prerequisite bottleneck (first incomplete prerequisite)
  if (task.prerequisiteIds.length > 0) {
    for (const prereqId of sortedPrerequisites(task)) {
      const prereq = tasks.findById(prereqId);
      if (prereq && !isCompleted(prereq)) {
        base.blockingPrerequisiteId = prereqId;
        reasons.push(`Prerequisite task #${prereqId} ('${prereq.title}') is not yet completed.`);
        break;
      }
    }
    if (base.blockingPrerequisiteId !== null) riskScore += 25.0;
  }

  // 5. Unassigned
  if (!isAssigned(task)) {
    riskScore += 25.0;
    reasons.push('Task is unassigned.');
  }

  riskScore = Math.max(0.0, Math.min(100.0, riskScore));

  let level: RiskLevel;
  if (riskScore >= 60.0) {
    level = 'HIGH_RISK';
  } else if (riskScore >= 30.0) {
    level = 'MEDIUM_RISK';
  } else {
    level = 'LOW_RISK';
    if (reasons.length === 0) {
      reasons.push(`Progress (${progress}%) is on track for deadline in ${daysLeft} day(s).`);
    }
  }

  return { ...base, riskLevel: level, riskScore, explanation: reasons.join(' ') };
}

/** RiskDetectionService.assessProjectTasks(): highest risk score first (stable). */
export function assessTasks(projectTasks: DomainTask[], tasks: TaskIndex, today: string): TaskRiskAssessment[] {
  const ordered = [...projectTasks].sort(compareTasks);
  const assessments = ordered.map((t) => assessTaskRisk(t, tasks, today));
  assessments.sort((a, b) => (a.riskScore === b.riskScore ? 0 : a.riskScore < b.riskScore ? 1 : -1));
  return assessments;
}

/**
 * Recommended corrective action for the Risk Monitor.
 * This is an addition of the web version (the desktop app only showed the diagnosis);
 * it is derived from the assessment and never changes the score.
 */
export function recommendedAction(a: TaskRiskAssessment): string {
  if (a.riskLevel === 'LOW_RISK') return 'No action needed. Keep monitoring.';
  const actions: string[] = [];
  if (a.overdue) actions.push('Agree a new deadline or reallocate the task now.');
  if (a.unassigned) actions.push('Run Smart Allocation to give this task an owner.');
  if (a.blockingPrerequisiteId !== null) actions.push(`Unblock prerequisite task #${a.blockingPrerequisiteId} first.`);
  if (a.deadlinePressure === 'CRITICAL') actions.push('Ask for a reallocation suggestion or add support to finish in time.');
  if (a.deadlinePressure === 'IMMINENT') actions.push('Check progress with the assignee and reduce their other work.');
  if (a.deadlinePressure === 'LAGGING') actions.push('Review the plan with the assignee this week.');
  if (actions.length === 0) actions.push('Review priority and plan with the assignee.');
  return actions.join(' ');
}
