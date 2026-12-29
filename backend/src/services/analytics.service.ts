/**
 * Workload, deadline-risk and skill-gap analytics on live data, using the ported engine.
 */
import { DomainMember, RISK_LABEL, isCompleted } from '../domain/types';
import { assessTasks, recommendedAction } from '../domain/risk';
import { analyzeSkillGaps } from '../domain/skillGap';
import { workloadBreakdown, workloadExplanation } from '../domain/workload';
import { projectRepo } from '../repositories/project.repo';
import type { OrgContext, SessionUser } from '../types';
import { forbidden, notFound } from '../utils/errors';
import { accessibleProjectIds } from './access.service';
import type { CandidatePool } from './allocation.service';
import { OrgSnapshot, loadOrgSnapshot } from './snapshot.service';

// ---------------------------------------------------------------- workload
export function memberWorkload(snapshot: OrgSnapshot, member: DomainMember, visibleProjects: Set<number>) {
  const b = workloadBreakdown(member.id, snapshot.index, snapshot.today);
  const person = snapshot.people.get(member.id);
  return {
    memberId: member.id,
    fullName: member.fullName,
    jobTitle: person?.jobTitle ?? null,
    avatarColor: person?.avatarColor ?? null,
    email: person?.email ?? null,
    available: member.available,
    score: b.score,
    classification: b.classification,
    label: b.label,
    activeTaskCount: b.activeTaskCount,
    volumeScore: b.volumeScore,
    effortScore: b.effortScore,
    effortScoreUncapped: b.effortScoreUncapped,
    remainingHours: b.remainingHours,
    weeklyCapacityHours: person?.weeklyCapacityHours ?? 40,
    /** Headroom before the member is fully loaded, in percentage points. */
    availableCapacity: Math.max(0, Math.round((100 - b.score) * 10) / 10),
    explanation: workloadExplanation(member, snapshot.index, snapshot.today),
    tasks: b.tasks.map((t) => {
      const task = snapshot.index.findById(t.taskId);
      const visible = task ? visibleProjects.has(task.projectId) : false;
      return {
        ...t,
        // Titles of tasks in projects the viewer cannot open are not revealed.
        taskId: visible ? t.taskId : null,
        title: visible ? t.title : 'Task in another project',
        projectId: visible ? (task?.projectId ?? null) : null,
        projectName: visible && task ? (snapshot.projects.get(task.projectId)?.name ?? '') : null,
        priority: visible ? (task?.priority ?? null) : null,
        progress: visible ? (task?.progress ?? null) : null,
        deadline: visible ? (task?.deadline ?? null) : null,
      };
    }),
    skills: member.skills,
  };
}

export async function workloadAnalytics(org: OrgContext, user: SessionUser, opts: { projectId?: number }) {
  const snapshot = await loadOrgSnapshot(org.id);
  const visible = new Set(await accessibleProjectIds(org.id, user.id, org.role, 'view'));
  let members = snapshot.members;
  if (opts.projectId) {
    if (!visible.has(opts.projectId)) throw notFound('Project');
    const ids = new Set(await projectRepo.listMemberIds(opts.projectId));
    members = members.filter((m) => ids.has(m.id));
  }
  // A team member sees only their own workload; managers and administrators see the team.
  if (org.role === 'TEAM_MEMBER') members = members.filter((m) => m.id === user.id);
  const rows = members.map((m) => memberWorkload(snapshot, m, visible)).sort((a, b) => b.score - a.score);
  const count = (cls: string) => rows.filter((r) => r.classification === cls).length;
  return {
    today: snapshot.today,
    scope: org.role === 'TEAM_MEMBER' ? ('SELF' as const) : ('TEAM' as const),
    summary: {
      members: rows.length,
      averageWorkload: rows.length ? Math.round((rows.reduce((s, r) => s + r.score, 0) / rows.length) * 10) / 10 : 0,
      low: count('LOW'),
      moderate: count('MODERATE'),
      high: count('HIGH'),
      critical: count('CRITICAL'),
      overloaded: rows.filter((r) => r.classification === 'HIGH' || r.classification === 'CRITICAL').length,
      unavailable: rows.filter((r) => !r.available).length,
      activeTasks: rows.reduce((s, r) => s + r.activeTaskCount, 0),
      remainingHours: Math.round(rows.reduce((s, r) => s + r.remainingHours, 0) * 10) / 10,
    },
    members: rows,
  };
}

// ---------------------------------------------------------------- risk
export async function riskAnalytics(org: OrgContext, user: SessionUser, opts: { projectId?: number; includeCompleted?: boolean }) {
  if (org.role === 'TEAM_MEMBER') throw forbidden('The risk monitor is available to project managers and administrators.');
  const snapshot = await loadOrgSnapshot(org.id);
  let projectIds = await accessibleProjectIds(org.id, user.id, org.role, 'manage');
  if (opts.projectId) {
    if (!projectIds.includes(opts.projectId)) throw notFound('Project');
    projectIds = [opts.projectId];
  }
  const allowed = new Set(projectIds);
  const tasks = snapshot.index.findAll().filter((t) => allowed.has(t.projectId) && (opts.includeCompleted || !isCompleted(t)));
  const assessments = assessTasks(tasks, snapshot.index, snapshot.today);

  const items = assessments.map((a) => {
    const task = snapshot.index.findById(a.taskId)!;
    const blocker = a.blockingPrerequisiteId ? snapshot.index.findById(a.blockingPrerequisiteId) : null;
    return {
      taskId: a.taskId,
      title: task.title,
      projectId: task.projectId,
      projectName: snapshot.projects.get(task.projectId)?.name ?? '',
      priority: task.priority,
      status: task.status,
      progress: task.progress,
      deadline: task.deadline,
      assignedUserId: task.assignedUserId,
      assignedUserName: task.assignedUserId ? (snapshot.people.get(task.assignedUserId)?.fullName ?? null) : null,
      riskLevel: a.riskLevel,
      riskLabel: RISK_LABEL[a.riskLevel],
      riskScore: a.riskScore,
      explanation: a.explanation,
      daysLeft: a.daysLeft,
      overdue: a.overdue,
      deadlinePressure: a.deadlinePressure,
      unassigned: a.unassigned,
      blockingPrerequisite: blocker ? { id: blocker.id, title: blocker.title } : null,
      recommendedAction: recommendedAction(a),
    };
  });

  return {
    today: snapshot.today,
    summary: {
      total: items.length,
      high: items.filter((i) => i.riskLevel === 'HIGH_RISK').length,
      medium: items.filter((i) => i.riskLevel === 'MEDIUM_RISK').length,
      low: items.filter((i) => i.riskLevel === 'LOW_RISK').length,
      overdue: items.filter((i) => i.overdue).length,
      dependencyRisks: items.filter((i) => i.blockingPrerequisite !== null).length,
      unassigned: items.filter((i) => i.unassigned).length,
      dueThisWeek: items.filter((i) => !i.overdue && i.daysLeft <= 7 && i.status !== 'COMPLETED').length,
    },
    items,
  };
}

// ---------------------------------------------------------------- skill gap
export async function skillGapAnalytics(org: OrgContext, user: SessionUser, opts: { projectId: number; pool: CandidatePool }) {
  if (org.role === 'TEAM_MEMBER') throw forbidden('Skill gap analysis is available to project managers and administrators.');
  const manageable = await accessibleProjectIds(org.id, user.id, org.role, 'manage');
  if (!manageable.includes(opts.projectId)) throw notFound('Project');
  const snapshot = await loadOrgSnapshot(org.id);
  let members = snapshot.members;
  if (opts.pool === 'PROJECT') {
    const ids = new Set(await projectRepo.listMemberIds(opts.projectId));
    members = members.filter((m) => ids.has(m.id));
  }
  const projectTasks = snapshot.index.findByProject(opts.projectId);
  const report = analyzeSkillGaps(projectTasks, members);

  // Extra figures for charts (derived from the same matrix)
  const requiredLevel: Record<string, number> = {};
  for (const t of projectTasks) {
    for (const s of t.requiredSkills) {
      const name = s.name.trim();
      requiredLevel[name] = Math.max(requiredLevel[name] ?? 0, s.level);
    }
  }
  const skills = report.skillNames.map((name, j) => {
    const levels = report.skillMatrix.map((row) => row[j]);
    const holders = levels.filter((l) => l > 0);
    const proficient = report.availableSkillProficientCounts[name];
    const demand = report.requiredSkillCounts[name];
    return {
      name,
      demand,
      proficientMembers: proficient,
      membersWithSkill: holders.length,
      highestLevel: holders.length ? Math.max(...holders) : 0,
      averageLevel: holders.length ? Math.round((holders.reduce((s, l) => s + l, 0) / holders.length) * 10) / 10 : 0,
      highestRequiredLevel: requiredLevel[name] ?? 0,
      status: proficient === 0 ? 'MISSING' : proficient === 1 && demand >= 3 ? 'UNDER_CAPACITY' : 'COVERED',
    };
  });

  return {
    projectId: opts.projectId,
    projectName: snapshot.projects.get(opts.projectId)?.name ?? '',
    pool: opts.pool,
    report,
    skills,
    summary: {
      requiredSkills: report.skillNames.length,
      covered: skills.filter((s) => s.status === 'COVERED').length,
      missing: report.missingSkills.length,
      underCapacity: report.underCapacitySkills.length,
      members: report.memberNames.length,
    },
  };
}
