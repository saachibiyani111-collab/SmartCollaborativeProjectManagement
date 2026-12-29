/**
 * Smart Allocation workflow around the ported engine (domain/allocation.ts):
 * evaluate -> manager approves or rejects -> assignment and decision are stored in MySQL.
 * Nothing is ever assigned without an explicit approval.
 */
import {
  AllocationRecommendation,
  CandidateScore,
  OVERLOAD_THRESHOLD,
  evaluateAllocation,
  recommendReallocation,
  validateWeightPercentages,
} from '../domain/allocation';
import { daysBetween } from '../domain/dates';
import { AllocationWeights, DEFAULT_WEIGHTS, DomainMember, DomainTask, isCompleted } from '../domain/types';
import { calculateEffectiveWorkload } from '../domain/workload';
import { projectRepo } from '../repositories/project.repo';
import { skillRepo } from '../repositories/skill.repo';
import type { OrgContext, SessionUser } from '../types';
import { badRequest, notFound } from '../utils/errors';
import { accessibleProjectIds, requireTask } from './access.service';
import { logActivity } from './activity.service';
import { notify } from './notification.service';
import { OrgSnapshot, loadOrgSnapshot } from './snapshot.service';
import { assignTask } from './task.service';

/** ORGANIZATION = every team member of the organization (original behaviour); PROJECT = the project team only. */
export type CandidatePool = 'ORGANIZATION' | 'PROJECT';

export interface CandidateView extends CandidateScore {
  inProject: boolean;
  overloaded: boolean;
  jobTitle: string | null;
  avatarColor: string | null;
}

async function candidatesFor(snapshot: OrgSnapshot, projectId: number, pool: CandidatePool): Promise<{ members: DomainMember[]; projectMemberIds: Set<number> }> {
  const projectMemberIds = new Set(await projectRepo.listMemberIds(projectId));
  const members = pool === 'PROJECT' ? snapshot.members.filter((m) => projectMemberIds.has(m.id)) : snapshot.members;
  return { members, projectMemberIds };
}

function decorate(rec: AllocationRecommendation, snapshot: OrgSnapshot, projectMemberIds: Set<number>): CandidateView[] {
  return rec.candidates.map((c) => {
    const person = snapshot.people.get(c.memberId);
    return {
      ...c,
      inProject: projectMemberIds.has(c.memberId),
      overloaded: c.effectiveWorkload >= OVERLOAD_THRESHOLD,
      jobTitle: person?.jobTitle ?? null,
      avatarColor: person?.avatarColor ?? null,
    };
  });
}

function taskBrief(task: DomainTask, snapshot: OrgSnapshot) {
  const assignee = task.assignedUserId ? snapshot.people.get(task.assignedUserId) : null;
  return {
    id: task.id,
    title: task.title,
    projectId: task.projectId,
    projectName: snapshot.projects.get(task.projectId)?.name ?? '',
    priority: task.priority,
    complexity: task.complexity,
    estimatedHours: task.estimatedHours,
    progress: task.progress,
    status: task.status,
    deadline: task.deadline,
    daysLeft: daysBetween(snapshot.today, task.deadline),
    requiredSkills: task.requiredSkills,
    prerequisiteIds: task.prerequisiteIds,
    assignedUserId: task.assignedUserId,
    assignedUserName: assignee?.fullName ?? null,
    unassigned: task.assignedUserId == null,
  };
}

/** Open tasks of the projects the user manages — unassigned ones first. */
export async function listAllocatableTasks(org: OrgContext, user: SessionUser, projectId?: number) {
  const snapshot = await loadOrgSnapshot(org.id);
  let projectIds = await accessibleProjectIds(org.id, user.id, org.role, 'manage');
  if (projectId) projectIds = projectIds.includes(projectId) ? [projectId] : [];
  const allowed = new Set(projectIds);
  return snapshot.index
    .findAll()
    .filter((t) => allowed.has(t.projectId) && !isCompleted(t))
    .map((t) => taskBrief(t, snapshot))
    .sort((a, b) => Number(b.unassigned) - Number(a.unassigned) || a.daysLeft - b.daysLeft);
}

async function runEvaluation(org: OrgContext, user: SessionUser, taskId: number, pool: CandidatePool, triggerReason?: string | null) {
  const { project } = await requireTask(org.id, user.id, org.role, taskId, 'manage');
  const snapshot = await loadOrgSnapshot(org.id);
  const task = snapshot.index.findById(taskId);
  if (!task) throw notFound('Task');
  const { members, projectMemberIds } = await candidatesFor(snapshot, project.id, pool);
  const ctx = snapshot.context(members);
  const recommendation = triggerReason ? recommendReallocation(task, triggerReason, ctx) : evaluateAllocation(task, ctx);
  const candidates = decorate(recommendation, snapshot, projectMemberIds);
  return { project, snapshot, task, recommendation, candidates };
}

/** Hints for the two documented limitations (L2, L8). They never change the recommendation itself. */
function hints(candidates: CandidateView[], currentAssigneeId: number | null) {
  const top = candidates[0];
  const nextBest = candidates.find((c) => c.available && !c.overloaded && c.memberId !== currentAssigneeId) ?? null;
  return {
    topIsUnavailable: top ? !top.available : false,
    topIsOverloaded: top ? top.overloaded : false,
    topIsCurrentAssignee: top ? top.memberId === currentAssigneeId : false,
    nextBestAvailable: nextBest ? { memberId: nextBest.memberId, fullName: nextBest.fullName, overallScore: nextBest.overallScore } : null,
  };
}

export async function evaluateTask(org: OrgContext, user: SessionUser, taskId: number, pool: CandidatePool, triggerReason?: string | null) {
  const { snapshot, task, recommendation, candidates } = await runEvaluation(org, user, taskId, pool, triggerReason);
  return {
    task: taskBrief(task, snapshot),
    pool,
    weights: snapshot.weights,
    recommendation: { ...recommendation, candidates },
    hints: hints(candidates, task.assignedUserId),
    evaluatedOn: snapshot.today,
  };
}

function decisionRow(
  org: OrgContext,
  user: SessionUser,
  projectId: number,
  taskId: number,
  decision: 'APPROVED' | 'REJECTED',
  recommendation: AllocationRecommendation,
  candidates: CandidateView[],
  chosen: CandidateView | null,
  weights: AllocationWeights,
  note: string | null,
  triggerReason: string | null,
) {
  const basis = chosen ?? candidates[0] ?? null;
  return {
    orgId: org.id,
    projectId,
    taskId,
    decision,
    recommendedUserId: recommendation.recommendedMemberId,
    chosenUserId: decision === 'APPROVED' ? (chosen?.memberId ?? null) : null,
    decidedBy: user.id,
    overallScore: basis?.overallScore ?? 0,
    skillScore: basis?.skillMatch ?? 0,
    workloadScore: basis?.workloadScore ?? 0,
    availabilityScore: basis?.availabilityScore ?? 0,
    deadlineScore: basis?.deadlineFit ?? 0,
    handoffBonus: basis?.handoffBonus ?? 0,
    weights,
    candidates: candidates.map((c) => ({
      memberId: c.memberId,
      fullName: c.fullName,
      overallScore: c.overallScore,
      skillMatch: c.skillMatch,
      workloadScore: c.workloadScore,
      availabilityScore: c.availabilityScore,
      deadlineFit: c.deadlineFit,
      handoffBonus: c.handoffBonus,
      summaryReason: c.summaryReason,
    })),
    explanation: recommendation.detailedReason,
    triggerReason,
    note,
  };
}

/**
 * Manager approval. The evaluation is repeated on the server (the client's numbers are never
 * trusted), the overload guard applies, and assignment + history + decision are one transaction.
 */
export async function approveAllocation(
  org: OrgContext,
  user: SessionUser,
  taskId: number,
  input: { userId?: number | null; pool: CandidatePool; note?: string | null; triggerReason?: string | null },
) {
  const { project, snapshot, task, recommendation, candidates } = await runEvaluation(org, user, taskId, input.pool, input.triggerReason);
  if (candidates.length === 0) throw badRequest('No team members registered in the system.');
  const chosenId = input.userId ?? recommendation.recommendedMemberId;
  const chosen = candidates.find((c) => c.memberId === chosenId);
  if (!chosen) throw badRequest('The selected person is not one of the evaluated candidates.');

  const row = decisionRow(org, user, project.id, taskId, 'APPROVED', recommendation, candidates, chosen, snapshot.weights, input.note?.trim() || null, input.triggerReason?.trim() || null);
  const dto = await assignTask(org, user, taskId, chosen.memberId, {
    score: chosen.overallScore,
    reason: recommendation.detailedReason,
    inTransaction: async (tx) => {
      await skillRepo.recordDecision(row, tx);
    },
  });

  const overridden = chosen.memberId !== recommendation.recommendedMemberId;
  await logActivity({
    orgId: org.id,
    projectId: project.id,
    taskId,
    actorId: user.id,
    action: 'allocation.approved',
    summary: `${user.fullName} approved ${chosen.fullName} for "${task.title}" (score ${chosen.overallScore.toFixed(1)}${overridden ? ', manager override' : ''})`,
  });
  await notify([project.managerId], {
    orgId: org.id,
    category: 'ALLOCATION',
    title: 'Allocation approved',
    message: `${user.fullName} assigned "${task.title}" to ${chosen.fullName}.`,
    link: `/tasks/${taskId}`,
    excludeUserId: user.id,
  });
  return { task: dto, chosen: { memberId: chosen.memberId, fullName: chosen.fullName, overallScore: chosen.overallScore }, overridden };
}

export async function rejectAllocation(
  org: OrgContext,
  user: SessionUser,
  taskId: number,
  input: { pool: CandidatePool; note?: string | null; triggerReason?: string | null },
) {
  const { project, snapshot, task, recommendation, candidates } = await runEvaluation(org, user, taskId, input.pool, input.triggerReason);
  const row = decisionRow(org, user, project.id, taskId, 'REJECTED', recommendation, candidates, null, snapshot.weights, input.note?.trim() || null, input.triggerReason?.trim() || null);
  await skillRepo.recordDecision(row);
  await logActivity({
    orgId: org.id,
    projectId: project.id,
    taskId,
    actorId: user.id,
    action: 'allocation.rejected',
    summary: `${user.fullName} rejected the recommendation for "${task.title}"`,
  });
  await notify([project.managerId], {
    orgId: org.id,
    category: 'ALLOCATION',
    title: 'Recommendation rejected',
    message: `${user.fullName} rejected the recommendation for "${task.title}". The assignment is unchanged.`,
    link: `/tasks/${taskId}`,
    excludeUserId: user.id,
  });
  return { rejected: true };
}

export async function listDecisions(org: OrgContext, user: SessionUser, opts: { projectId?: number; limit: number; offset: number }) {
  let projectIds = await accessibleProjectIds(org.id, user.id, org.role, 'manage');
  if (opts.projectId) projectIds = projectIds.includes(opts.projectId) ? [opts.projectId] : [];
  return skillRepo.listDecisions(org.id, org.role === 'ADMIN' && !opts.projectId ? null : projectIds, opts.limit, opts.offset);
}

// ---------------------------------------------------------------- weights
export async function getWeights(orgId: number) {
  const weights = await skillRepo.getWeights(orgId);
  return { weights, defaults: DEFAULT_WEIGHTS, percentages: toPercentages(weights) };
}

function toPercentages(w: AllocationWeights) {
  const pct = (v: number) => Math.round(v * 10000) / 100;
  return { skill: pct(w.skill), workload: pct(w.workload), availability: pct(w.availability), deadline: pct(w.deadline) };
}

/** AdminDashboardPanel.saveWeights(): four percentages that must sum to exactly 100. */
export async function setWeights(org: OrgContext, user: SessionUser, pct: { skill: number; workload: number; availability: number; deadline: number }) {
  const problem = validateWeightPercentages(pct.skill, pct.workload, pct.availability, pct.deadline);
  if (problem) throw badRequest(problem);
  const weights = { skill: pct.skill / 100.0, workload: pct.workload / 100.0, availability: pct.availability / 100.0, deadline: pct.deadline / 100.0 };
  await skillRepo.setWeights(org.id, weights, user.id);
  await logActivity({
    orgId: org.id,
    actorId: user.id,
    action: 'allocation.weights_changed',
    summary: `${user.fullName} set the allocation weights to Skill ${pct.skill}% / Workload ${pct.workload}% / Availability ${pct.availability}% / Deadline ${pct.deadline}%`,
  });
  return getWeights(org.id);
}

// ---------------------------------------------------------------- predictive reallocation
/**
 * Predictive reallocation triggers from docs/TECHNICAL_INNOVATION.md §5:
 * assignee unavailable, assignee workload above 85 %, imminent deadline with low progress,
 * delayed prerequisite. Each hit produces a suggestion that still needs manager approval.
 */
export async function reallocationSuggestions(org: OrgContext, user: SessionUser, opts: { projectId?: number; pool: CandidatePool }) {
  const snapshot = await loadOrgSnapshot(org.id);
  let projectIds = await accessibleProjectIds(org.id, user.id, org.role, 'manage');
  if (opts.projectId) projectIds = projectIds.includes(opts.projectId) ? [opts.projectId] : [];
  const allowed = new Set(projectIds);
  const workloadCache = new Map<number, number>();
  const workloadOf = (id: number) => {
    if (!workloadCache.has(id)) workloadCache.set(id, calculateEffectiveWorkload(id, snapshot.index, snapshot.today));
    return workloadCache.get(id) as number;
  };

  const suggestions = [];
  for (const task of snapshot.index.findAll()) {
    if (!allowed.has(task.projectId) || isCompleted(task) || task.assignedUserId == null) continue;
    const assignee = snapshot.people.get(task.assignedUserId);
    const triggers: string[] = [];
    if (!assignee || !assignee.isAvailable) triggers.push(`${assignee?.fullName ?? 'Assignee'} unavailable`);
    if (workloadOf(task.assignedUserId) > 85.0) triggers.push('Assignee overload');
    const daysLeft = daysBetween(snapshot.today, task.deadline);
    if (daysLeft <= 2 && task.progress < 50) triggers.push('Imminent deadline with low progress');
    const delayed = task.prerequisiteIds.map((id) => snapshot.index.findById(id)).find((p) => p && !isCompleted(p) && p.deadline < snapshot.today);
    if (delayed) triggers.push(`Prerequisite #${delayed.id} delayed`);
    if (triggers.length === 0) continue;

    const { members, projectMemberIds } = await candidatesFor(snapshot, task.projectId, opts.pool);
    const reason = triggers.join('; ');
    const recommendation = recommendReallocation(task, reason, snapshot.context(members));
    const candidates = decorate(recommendation, snapshot, projectMemberIds);
    suggestions.push({
      task: taskBrief(task, snapshot),
      triggers,
      triggerReason: reason,
      assigneeWorkload: workloadOf(task.assignedUserId),
      recommendation: { ...recommendation, candidates },
      hints: hints(candidates, task.assignedUserId),
    });
  }
  suggestions.sort((a, b) => b.triggers.length - a.triggers.length || a.task.daysLeft - b.task.daysLeft);
  return { pool: opts.pool, evaluatedOn: snapshot.today, suggestions: suggestions.slice(0, 50) };
}
