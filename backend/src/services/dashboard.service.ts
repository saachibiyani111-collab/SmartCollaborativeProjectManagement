/**
 * Role-specific dashboards. Every number comes from MySQL through the same engine the
 * analytics pages use — nothing here is hard-coded.
 */
import { db } from '../config/db';
import { evaluateAllocation } from '../domain/allocation';
import { daysBetween } from '../domain/dates';
import { assessTasks } from '../domain/risk';
import { isCompleted } from '../domain/types';
import { workloadBreakdown } from '../domain/workload';
import { activityRepo, notificationRepo } from '../repositories/notification.repo';
import { orgRepo } from '../repositories/org.repo';
import type { OrgContext, SessionUser } from '../types';
import { accessibleProjectIds } from './access.service';
import { listConversations } from './chat.service';
import { OrgSnapshot, loadOrgSnapshot } from './snapshot.service';

function taskCard(snapshot: OrgSnapshot, taskId: number) {
  const t = snapshot.index.findById(taskId)!;
  return {
    id: t.id,
    title: t.title,
    projectId: t.projectId,
    projectName: snapshot.projects.get(t.projectId)?.name ?? '',
    priority: t.priority,
    status: t.status,
    progress: t.progress,
    deadline: t.deadline,
    daysLeft: daysBetween(snapshot.today, t.deadline),
    assignedUserName: t.assignedUserId ? (snapshot.people.get(t.assignedUserId)?.fullName ?? null) : null,
  };
}

async function adminSection(org: OrgContext, snapshot: OrgSnapshot, user: SessionUser) {
  const people = [...snapshot.people.values()];
  const [workspaces, pendingInvitations, activity] = await Promise.all([
    orgRepo.listWorkspaces(org.id, null),
    orgRepo.countPendingInvitations(org.id),
    activityRepo.listForOrg(org.id, null, 12),
  ]);
  const projects = [...snapshot.projects.values()];
  const byStatus: Record<string, number> = { PLANNING: 0, IN_PROGRESS: 0, COMPLETED: 0, ON_HOLD: 0 };
  for (const p of projects) byStatus[p.status]++;

  let platform = null;
  if (user.isPlatformAdmin) {
    const row = await db.one<{ users: number; organizations: number; projects: number; tasks: number }>(
      `SELECT (SELECT COUNT(*) FROM users) AS users, (SELECT COUNT(*) FROM organizations) AS organizations,
              (SELECT COUNT(*) FROM projects) AS projects, (SELECT COUNT(*) FROM tasks) AS tasks`,
    );
    platform = row;
  }

  return {
    totals: {
      users: people.length,
      administrators: people.filter((p) => p.role === 'ADMIN').length,
      projectManagers: people.filter((p) => p.role === 'PROJECT_MANAGER').length,
      teamMembers: people.filter((p) => p.role === 'TEAM_MEMBER').length,
      workspaces: workspaces.length,
      projects: projects.length,
      tasks: snapshot.tasks.length,
      pendingInvitations,
    },
    projectsByStatus: byStatus,
    workspaces: workspaces.map((w) => ({ id: w.id, name: w.name, memberCount: w.memberCount, projectCount: w.projectCount })),
    recentMembers: people
      .slice()
      .sort((a, b) => b.joinedAt.getTime() - a.joinedAt.getTime())
      .slice(0, 6)
      .map((p) => ({ id: p.id, fullName: p.fullName, role: p.role, joinedAt: p.joinedAt, avatarColor: p.avatarColor })),
    activity,
    platform,
  };
}

async function managerSection(org: OrgContext, snapshot: OrgSnapshot, user: SessionUser) {
  const managed = new Set(await accessibleProjectIds(org.id, user.id, org.role, 'manage'));
  const tasks = snapshot.index.findAll().filter((t) => managed.has(t.projectId));
  const open = tasks.filter((t) => !isCompleted(t));
  const risks = assessTasks(open, snapshot.index, snapshot.today);
  const highRisk = risks.filter((r) => r.riskLevel === 'HIGH_RISK');

  // Team workload: team members who belong to the managed projects
  const memberRows = managed.size
    ? await db.query<{ userId: number }>('SELECT DISTINCT user_id AS userId FROM project_members WHERE project_id IN (?)', [[...managed]])
    : [];
  const teamIds = new Set(memberRows.map((r) => r.userId));
  const team = snapshot.members
    .filter((m) => teamIds.has(m.id))
    .map((m) => {
      const b = workloadBreakdown(m.id, snapshot.index, snapshot.today);
      return { memberId: m.id, fullName: m.fullName, avatarColor: snapshot.people.get(m.id)?.avatarColor ?? null, available: m.available, score: b.score, classification: b.classification, label: b.label, activeTaskCount: b.activeTaskCount };
    })
    .sort((a, b) => b.score - a.score);

  // Smart allocation recommendations for the most urgent unassigned tasks
  const unassigned = open.filter((t) => t.assignedUserId == null).sort((a, b) => (a.deadline < b.deadline ? -1 : 1));
  const ctx = snapshot.context();
  const recommendations = unassigned.slice(0, 5).map((t) => {
    const rec = evaluateAllocation(t, ctx);
    return {
      task: taskCard(snapshot, t.id),
      recommendedMemberId: rec.recommendedMemberId,
      recommendedMemberName: rec.recommendedMemberName,
      recommendedMemberColor: rec.recommendedMemberId ? (snapshot.people.get(rec.recommendedMemberId)?.avatarColor ?? null) : null,
      overallScore: rec.overallScore,
    };
  });

  const projects = [...snapshot.projects.values()].filter((p) => managed.has(p.id));
  return {
    totals: {
      projects: projects.length,
      tasks: tasks.length,
      completed: tasks.length - open.length,
      pending: open.length,
      overdue: open.filter((t) => t.deadline < snapshot.today).length,
      highRisk: highRisk.length,
      unassigned: unassigned.length,
    },
    projects: projects.map((p) => {
      const mine = tasks.filter((t) => t.projectId === p.id);
      const progress = mine.length ? mine.reduce((s, t) => s + t.progress, 0) / mine.length : 0;
      return { id: p.id, name: p.name, status: p.status, deadline: p.deadline, daysLeft: daysBetween(snapshot.today, p.deadline), progress, totalTasks: mine.length, completedTasks: mine.filter(isCompleted).length };
    }),
    tasksByStatus: {
      NOT_STARTED: open.filter((t) => t.status === 'NOT_STARTED').length,
      IN_PROGRESS: open.filter((t) => t.status === 'IN_PROGRESS').length,
      IN_REVIEW: open.filter((t) => t.status === 'IN_REVIEW').length,
      BLOCKED: open.filter((t) => t.status === 'BLOCKED').length,
      COMPLETED: tasks.length - open.length,
    },
    highRiskTasks: highRisk.slice(0, 6).map((r) => ({ ...taskCard(snapshot, r.taskId), riskScore: r.riskScore, explanation: r.explanation })),
    // Open tasks due within two weeks (overdue ones first)
    upcomingDeadlines: open
      .filter((t) => daysBetween(snapshot.today, t.deadline) <= 14)
      .sort((a, b) => (a.deadline < b.deadline ? -1 : a.deadline > b.deadline ? 1 : a.id - b.id))
      .slice(0, 8)
      .map((t) => taskCard(snapshot, t.id)),
    teamWorkload: team,
    recommendations,
    activity: await activityRepo.listForOrg(org.id, [...managed], 12),
  };
}

async function memberSection(org: OrgContext, snapshot: OrgSnapshot, user: SessionUser) {
  const visible = await accessibleProjectIds(org.id, user.id, org.role, 'view');
  const mine = snapshot.index.findByAssignee(user.id);
  const open = mine.filter((t) => !isCompleted(t));
  const b = workloadBreakdown(user.id, snapshot.index, snapshot.today);
  const [notifications, conversations, activity] = await Promise.all([
    notificationRepo.list(user.id, { limit: 5, offset: 0 }),
    listConversations(org, user),
    activityRepo.listForOrg(org.id, visible, 10),
  ]);
  return {
    totals: {
      assigned: mine.length,
      open: open.length,
      completed: mine.length - open.length,
      overdue: open.filter((t) => t.deadline < snapshot.today).length,
      dueThisWeek: open.filter((t) => {
        const d = daysBetween(snapshot.today, t.deadline);
        return d >= 0 && d <= 7;
      }).length,
      averageProgress: open.length ? Math.round(open.reduce((s, t) => s + t.progress, 0) / open.length) : 0,
    },
    myTasks: open.slice(0, 8).map((t) => taskCard(snapshot, t.id)),
    upcomingDeadlines: open
      .filter((t) => daysBetween(snapshot.today, t.deadline) <= 14)
      .slice(0, 6)
      .map((t) => taskCard(snapshot, t.id)),
    workload: { score: b.score, classification: b.classification, label: b.label, activeTaskCount: b.activeTaskCount, volumeScore: b.volumeScore, effortScore: b.effortScore, remainingHours: b.remainingHours },
    notifications: notifications.rows,
    unreadNotifications: notifications.unread,
    conversations: conversations.slice(0, 5).map((c) => ({ id: c.id, name: c.name, type: c.type, unreadCount: c.unreadCount, lastMessage: c.lastMessage, otherUserId: c.otherUserId })),
    activity,
  };
}

export async function getDashboard(org: OrgContext, user: SessionUser) {
  const snapshot = await loadOrgSnapshot(org.id);
  const base = { role: org.role, today: snapshot.today, organization: { id: org.id, name: org.name } };
  if (org.role === 'ADMIN') {
    // An administrator also sees the delivery picture of the whole organization.
    return { ...base, admin: await adminSection(org, snapshot, user), manager: await managerSection(org, snapshot, user) };
  }
  if (org.role === 'PROJECT_MANAGER') return { ...base, manager: await managerSection(org, snapshot, user) };
  return { ...base, member: await memberSection(org, snapshot, user) };
}
