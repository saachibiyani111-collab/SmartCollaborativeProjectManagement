/**
 * Reports — the five text reports of the desktop application (same layout) plus a JSON export
 * of a project (replaces the Java .ser/.bin serialization backups).
 */
import { env } from '../config/env';
import { deadlineRiskReport, projectSummaryReport, skillGapReport, taskStatusReport, workloadReport, ReportTask } from '../domain/reports';
import { assessTasks } from '../domain/risk';
import { analyzeSkillGaps } from '../domain/skillGap';
import { isCompleted } from '../domain/types';
import { workloadBreakdown } from '../domain/workload';
import { projectRepo } from '../repositories/project.repo';
import { taskRepo } from '../repositories/task.repo';
import type { ProjectContext } from '../types';
import { badRequest } from '../utils/errors';
import { loadOrgSnapshot } from './snapshot.service';
import { listProjectTasks } from './task.service';

export const REPORT_TYPES = ['summary', 'workload', 'task-status', 'risk', 'skill-gap'] as const;
export type ReportType = (typeof REPORT_TYPES)[number];

const TITLES: Record<ReportType, string> = {
  summary: 'Project Summary',
  workload: 'Team Workload',
  'task-status': 'Task Status',
  risk: 'Deadline Risk',
  'skill-gap': 'Skill Gap',
};

/** "yyyy-MM-dd HH:mm:ss" in the configured time zone. */
function timestamp(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: env.APP_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '00';
  return `${get('year')}-${get('month')}-${get('day')} ${get('hour')}:${get('minute')}:${get('second')}`;
}

export async function generateReport(ctx: ProjectContext, type: ReportType) {
  if (!REPORT_TYPES.includes(type)) throw badRequest('Unknown report type.');
  const { project } = ctx;
  const snapshot = await loadOrgSnapshot(project.organizationId);
  const generatedAt = timestamp();
  const domainTasks = snapshot.index.findByProject(project.id);
  const reportTasks: ReportTask[] = domainTasks.map((t) => ({
    id: t.id,
    title: t.title,
    priority: t.priority,
    status: t.status,
    progress: t.progress,
    deadline: t.deadline,
    assignedUserName: t.assignedUserId ? (snapshot.people.get(t.assignedUserId)?.fullName ?? null) : null,
  }));

  let text: string;
  switch (type) {
    case 'summary': {
      const memberIds = new Set(await projectRepo.listMemberIds(project.id));
      const memberNames = snapshot.members.filter((m) => memberIds.has(m.id)).map((m) => m.fullName);
      const progress = domainTasks.length ? domainTasks.reduce((s, t) => s + t.progress, 0) / domainTasks.length : 0.0;
      text = projectSummaryReport(
        {
          id: project.id,
          name: project.name,
          description: project.description,
          managerName: project.managerName,
          startDate: project.startDate,
          deadline: project.deadline,
          status: project.status,
          overallProgress: progress,
          completedTasks: domainTasks.filter(isCompleted).length,
          overdueTasks: domainTasks.filter((t) => !isCompleted(t) && t.deadline < snapshot.today).length,
        },
        reportTasks,
        memberNames,
        generatedAt,
      );
      break;
    }
    case 'workload':
      text = workloadReport(
        snapshot.members.map((m) => {
          const b = workloadBreakdown(m.id, snapshot.index, snapshot.today);
          return { fullName: m.fullName, available: m.available, activeTaskCount: b.activeTaskCount, score: b.score, classification: b.classification };
        }),
        generatedAt,
      );
      break;
    case 'task-status':
      text = taskStatusReport(reportTasks, generatedAt);
      break;
    case 'risk':
      text = deadlineRiskReport(assessTasks(domainTasks, snapshot.index, snapshot.today), new Map(reportTasks.map((t) => [t.id, t])), generatedAt);
      break;
    case 'skill-gap':
      text = skillGapReport(analyzeSkillGaps(domainTasks, snapshot.members), generatedAt);
      break;
  }

  const slug = project.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'project';
  return { type, title: TITLES[type], projectId: project.id, projectName: project.name, generatedAt, text, filename: `${slug}-${type}-report.txt` };
}

/** Complete, human-readable JSON export of one project. */
export async function exportProject(ctx: ProjectContext) {
  const { project } = ctx;
  const [members, tasks, labels] = await Promise.all([projectRepo.listMembers(project.id), listProjectTasks(project), taskRepo.listLabels(project.id)]);
  const detailed = [];
  for (const t of tasks) {
    detailed.push({
      id: t.id,
      title: t.title,
      description: t.description,
      priority: t.priority,
      complexity: t.complexity,
      estimatedHours: t.estimatedHours,
      progress: t.progress,
      status: t.status,
      deadline: t.deadline,
      assignee: t.assignedUserName,
      requiredSkills: t.requiredSkills.map((s) => ({ name: s.name, level: s.level })),
      prerequisiteIds: t.prerequisiteIds,
      labels: t.labels.map((l) => l.name),
      subtasks: await taskRepo.listSubtasks(t.id),
      comments: (await taskRepo.listComments(t.id)).map((c) => ({ author: c.authorName, body: c.body, createdAt: c.createdAt })),
    });
  }
  return {
    exportedAt: new Date().toISOString(),
    format: 'smart-collaborative-pm/project-export@1',
    project: { id: project.id, name: project.name, description: project.description, startDate: project.startDate, deadline: project.deadline, status: project.status, manager: project.managerName },
    members: members.map((m) => ({ fullName: m.fullName, email: m.email, projectRole: m.projectRole })),
    labels,
    tasks: detailed,
  };
}
