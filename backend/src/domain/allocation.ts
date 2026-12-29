/**
 * Adaptive Skill-Workload Task Allocation and Reallocation Engine.
 * Port of service/SmartTaskAllocator.java. Formula, weights, thresholds, ranking and the
 * explanation texts are unchanged. Parity with the Java output is checked by tests/parity.
 *
 *   overall = clamp( skill x Ws + workloadSuitability x Ww + availability x Wa + deadlineFit x Wd + handoffBonus )
 *   defaults: Ws 0.40, Ww 0.25, Wa 0.20, Wd 0.15
 */
import { CollaborationIndex, calculateHandoffBonus } from './collaboration';
import { daysRemaining } from './dates';
import { clamp, javaFixed } from './format';
import {
  AllocationWeights,
  DomainMember,
  DomainTask,
  TaskIndex,
  WORKLOAD_LABEL,
  WorkloadClass,
  findMemberSkill,
  isCompleted,
  sortedMembers,
} from './types';
import { calculateEffectiveWorkload, classifyWorkload } from './workload';

export interface AllocationContext {
  today: string;
  members: DomainMember[];
  tasks: TaskIndex;
  collaboration: CollaborationIndex;
  weights: AllocationWeights;
}

export interface CandidateScore {
  memberId: number;
  fullName: string;
  available: boolean;
  overallScore: number;
  skillMatch: number;
  workloadScore: number; // suitability (inverted workload)
  availabilityScore: number;
  deadlineFit: number;
  handoffBonus: number;
  summaryReason: string;
  /** Extra, display-only values (not part of the original CandidateScore class). */
  effectiveWorkload: number;
  workloadClass: WorkloadClass;
  activeTaskCount: number;
}

export interface AllocationRecommendation {
  taskId: number;
  recommendedMemberId: number | null;
  recommendedMemberName: string | null;
  overallScore: number;
  skillScore: number;
  workloadScore: number;
  availabilityScore: number;
  deadlineScore: number;
  handoffBonus: number;
  detailedReason: string;
  candidates: CandidateScore[];
}

/** Skill compatibility, 0.0 .. 100.0. */
export function calculateSkillCompatibility(member: DomainMember, task: DomainTask): number {
  const required = task.requiredSkills;
  if (required.length === 0) {
    return 85.0; // general task without specific skill constraints
  }

  let totalScore = 0.0;
  for (const req of required) {
    const memberSkill = findMemberSkill(member, req.name);
    if (!memberSkill) {
      totalScore += 0.0; // member completely lacks this required skill
    } else {
      const reqLvl = req.level;
      const memLvl = memberSkill.level;
      if (memLvl >= reqLvl) {
        const base = 100.0;
        const bonus = (memLvl - reqLvl) * 2.5 + memberSkill.confidence * 1.5;
        totalScore += Math.min(100.0, base + bonus);
      } else {
        const ratio = memLvl / reqLvl;
        totalScore += ratio * 70.0;
      }
    }
  }
  return Math.max(0.0, Math.min(100.0, totalScore / required.length));
}

/** Workload suitability, 0.0 .. 100.0 (lower workload = higher suitability). */
export function workloadSuitabilityFromLoad(workload: number): number {
  let suitability = 100.0 - workload;
  if (workload > 80.0) {
    suitability = Math.max(0.0, suitability - 25.0); // heavy penalty near the critical ceiling
  }
  return Math.max(0.0, Math.min(100.0, suitability));
}

export function calculateWorkloadSuitability(member: DomainMember, ctx: Pick<AllocationContext, 'tasks' | 'today'>): number {
  return workloadSuitabilityFromLoad(calculateEffectiveWorkload(member.id, ctx.tasks, ctx.today));
}

/** Availability, 0.0 .. 100.0. */
export function calculateAvailabilityScore(member: DomainMember, ctx: Pick<AllocationContext, 'tasks'>): number {
  if (!member.available) {
    return 0.0; // explicitly unavailable / on leave
  }
  const activeTaskCount = ctx.tasks.findByAssignee(member.id).filter((t) => !isCompleted(t)).length;
  if (activeTaskCount === 0) return 100.0;
  if (activeTaskCount === 1) return 90.0;
  if (activeTaskCount === 2) return 75.0;
  if (activeTaskCount === 3) return 50.0;
  return 20.0;
}

/** Deadline suitability, 0.0 .. 100.0. */
export function calculateDeadlineSuitability(
  member: DomainMember,
  task: DomainTask,
  ctx: Pick<AllocationContext, 'tasks' | 'today'>,
): number {
  const daysLeft = daysRemaining(task.deadline, ctx.today);
  if (daysLeft <= 0) return 30.0; // overdue task needs rapid triage

  const currentLoad = calculateEffectiveWorkload(member.id, ctx.tasks, ctx.today);
  const estimatedDaysNeeded = Math.ceil(task.estimatedHours / 6.0); // 6 working hours per day
  const safetyMargin = daysLeft - estimatedDaysNeeded;

  if (safetyMargin >= 5 && currentLoad <= 60.0) return 95.0;
  if (safetyMargin >= 2 && currentLoad <= 75.0) return 80.0;
  if (safetyMargin >= 0 && currentLoad <= 85.0) return 60.0;
  return 35.0;
}

/**
 * SmartTaskAllocator.evaluateAllocation(): score every candidate, rank them and build the
 * explainable recommendation. Nothing is assigned here — a manager has to approve.
 */
export function evaluateAllocation(task: DomainTask, ctx: AllocationContext): AllocationRecommendation {
  const members = sortedMembers(ctx.members);
  const w = ctx.weights;

  if (members.length === 0) {
    return {
      taskId: task.id,
      recommendedMemberId: null,
      recommendedMemberName: null,
      overallScore: 0.0,
      skillScore: 0.0,
      workloadScore: 0.0,
      availabilityScore: 0.0,
      deadlineScore: 0.0,
      handoffBonus: 0.0,
      detailedReason: 'No team members registered in the system.',
      candidates: [],
    };
  }

  const scores: CandidateScore[] = members.map((m) => {
    const effectiveWorkload = calculateEffectiveWorkload(m.id, ctx.tasks, ctx.today);
    const workloadClass = classifyWorkload(effectiveWorkload);
    const skillScore = calculateSkillCompatibility(m, task);
    const workloadScore = workloadSuitabilityFromLoad(effectiveWorkload);
    const availScore = calculateAvailabilityScore(m, ctx);
    const deadlineScore = calculateDeadlineSuitability(m, task, ctx);
    const handoffBonus = calculateHandoffBonus(m.id, task, ctx.tasks, ctx.collaboration);

    // Scoring formula
    const weightedBase =
      skillScore * w.skill + workloadScore * w.workload + availScore * w.availability + deadlineScore * w.deadline;

    // Handoff synergy bonus (up to 10 points)
    const finalScore = clamp(weightedBase + handoffBonus);

    let summaryReason =
      `Skill: ${javaFixed(skillScore, 0)}%, Workload: ${javaFixed(100.0 - workloadScore, 0)}% (${WORKLOAD_LABEL[workloadClass]}), ` +
      `Avail: ${javaFixed(availScore, 0)}%, Fit: ${javaFixed(deadlineScore, 0)}%`;
    if (handoffBonus > 0) {
      summaryReason += ` [+${javaFixed(handoffBonus, 1)} Handoff Bonus]`;
    }

    return {
      memberId: m.id,
      fullName: m.fullName,
      available: m.available,
      overallScore: finalScore,
      skillMatch: skillScore,
      workloadScore,
      availabilityScore: availScore,
      deadlineFit: deadlineScore,
      handoffBonus,
      summaryReason,
      effectiveWorkload,
      workloadClass,
      activeTaskCount: ctx.tasks.findByAssignee(m.id).filter((t) => !isCompleted(t)).length,
    };
  });

  // Arrays.parallelSort(CandidateScore[]) — descending overall score, stable for ties
  scores.sort((a, b) => (a.overallScore === b.overallScore ? 0 : a.overallScore < b.overallScore ? 1 : -1));

  const best = scores[0];

  let explanation = '';
  explanation += `Recommended Member: ${best.fullName}\n`;
  explanation += `Overall Adaptive Score: ${javaFixed(best.overallScore, 1)} / 100\n`;
  explanation += 'Reasoning Breakdown:\n';
  explanation += ` - Skill Compatibility (${javaFixed(w.skill * 100, 0)}% weight): ${javaFixed(best.skillMatch, 1)}% match for required skills.\n`;
  explanation += ` - Effective Workload (${javaFixed(w.workload * 100, 0)}% weight): Current load is ${javaFixed(100.0 - best.workloadScore, 1)}% (${WORKLOAD_LABEL[best.workloadClass]}).\n`;
  explanation += ` - Availability (${javaFixed(w.availability * 100, 0)}% weight): ${best.available ? 'Active and available' : 'Unavailable'}\n`;
  explanation += ` - Deadline Suitability (${javaFixed(w.deadline * 100, 0)}% weight): Score ${javaFixed(best.deadlineFit, 1)}% based on velocity and due date.\n`;
  if (best.handoffBonus > 0) {
    explanation += ` - Handoff Optimization: +${javaFixed(best.handoffBonus, 1)} bonus from successful historical collaboration.\n`;
  }

  return {
    taskId: task.id,
    recommendedMemberId: best.memberId,
    recommendedMemberName: best.fullName,
    overallScore: best.overallScore,
    skillScore: best.skillMatch,
    workloadScore: best.workloadScore,
    availabilityScore: best.availabilityScore,
    deadlineScore: best.deadlineFit,
    handoffBonus: best.handoffBonus,
    detailedReason: explanation,
    candidates: scores,
  };
}

/**
 * SmartTaskAllocator.recommendReallocation(): the same evaluation with an audit header.
 * The actual assignment never changes without manager approval.
 */
export function recommendReallocation(task: DomainTask, triggerReason: string, ctx: AllocationContext): AllocationRecommendation {
  const rec = evaluateAllocation(task, ctx);
  const header = `[PREDICTIVE REALLOCATION TRIGGERED: ${triggerReason}]\n`;
  return {
    ...rec,
    detailedReason: `${header}${rec.detailedReason}\nAction Required: Project Manager approval required to confirm reallocation.`,
  };
}

/** TaskService.assignTask() guard: assignment is refused at 90 % workload or more. */
export const OVERLOAD_THRESHOLD = 90.0;

/** OverloadedMemberException message. */
export function overloadedMessage(memberId: number, workload: number): string {
  return `Member ID ${memberId} is overloaded with workload of ${javaFixed(workload, 1)}% (exceeds safety threshold).`;
}

/** AdminDashboardPanel.saveWeights(): the four percentages must sum to exactly 100. */
export function validateWeightPercentages(skill: number, workload: number, availability: number, deadline: number): string | null {
  const values = [skill, workload, availability, deadline];
  if (values.some((v) => !Number.isFinite(v) || v < 0)) return 'Please enter valid numeric percentages.';
  const total = skill + workload + availability + deadline;
  if (Math.abs(total - 100.0) > 0.001) {
    return `Weights must sum exactly to 100%. Current sum: ${total}%`;
  }
  return null;
}
