/**
 * Plain-text reports — port of service/ReportService.java and interfaces/ReportGenerator.java.
 * The five reports keep their original layout (column widths, separators, wording).
 */
import { javaFixed } from './format';
import { TaskRiskAssessment } from './risk';
import { SkillGapReport } from './skillGap';
import { PRIORITY, Priority, RISK_LABEL, STATUS_LABEL, TaskStatus, WorkloadClass, WORKLOAD_LABEL } from './types';

const RULE = '='.repeat(80);

/** String.format("%-Ns"): left-justified, padded (never truncated). */
function left(value: string | number, width: number): string {
  return String(value).padEnd(width, ' ');
}

/** String.format("%Ns"): right-justified. */
function right(value: string, width: number): string {
  return value.padStart(width, ' ');
}

/** ReportGenerator.formatReportHeader(). */
export function reportHeader(title: string, generatedAt: string): string {
  return `${RULE}\n ${left(title.toUpperCase(), 76)} \n Generated: ${generatedAt}\n${RULE}\n\n`;
}

/** ReportGenerator.getReportFooter() (the "(Java OOP)" suffix of the desktop version is dropped). */
export function reportFooter(): string {
  return `\n${RULE}\n End of Report - Smart Collaborative Project Management System\n${RULE}\n`;
}

export interface ReportTask {
  id: number;
  title: string;
  priority: Priority;
  status: TaskStatus;
  progress: number;
  deadline: string;
  assignedUserName: string | null;
}

export interface ReportProject {
  id: number;
  name: string;
  description: string | null;
  managerName: string | null;
  startDate: string;
  deadline: string;
  status: string;
  overallProgress: number;
  completedTasks: number;
  overdueTasks: number;
}

const owner = (t: ReportTask) => t.assignedUserName ?? 'Unassigned';

/** 1. Project summary. */
export function projectSummaryReport(project: ReportProject, tasks: ReportTask[], memberNames: string[], generatedAt: string): string {
  let out = reportHeader(`Project Summary: ${project.name}`, generatedAt);
  out += [
    `Project ID:       #${project.id}`,
    `Manager:          ${project.managerName ?? 'Unassigned'}`,
    `Timeline:         ${project.startDate} to ${project.deadline}`,
    `Status:           ${project.status}`,
    `Overall Progress: ${javaFixed(project.overallProgress, 1)}%`,
    `Total Tasks:      ${tasks.length}`,
    `Completed Tasks:  ${project.completedTasks}`,
    `Overdue Tasks:    ${project.overdueTasks}`,
  ].join('\n');
  out += '\n\n';
  out += `--- PROJECT DESCRIPTION ---\n${project.description ?? ''}\n\n`;
  out += `--- TEAM MEMBERS ---\n${memberNames.join(', ')}\n\n`;
  out += '--- TASK BREAKDOWN ---\n';
  out += `${left('ID', 6)} | ${left('Title', 30)} | ${left('Priority', 10)} | ${left('Status', 12)} | ${left('Progress', 10)} | ${left('Assignee', 18)}\n`;
  out += `${'-'.repeat(100)}\n`;
  for (const t of tasks) {
    const title = t.title.length > 30 ? `${t.title.substring(0, 27)}...` : t.title;
    out += `${left(t.id, 6)} | ${left(title, 30)} | ${left(PRIORITY[t.priority].label, 10)} | ${left(STATUS_LABEL[t.status], 12)} | ${left(t.progress, 9)}% | ${left(owner(t), 18)}\n`;
  }
  return out + reportFooter();
}

export interface ReportWorkloadRow {
  fullName: string;
  available: boolean;
  activeTaskCount: number;
  score: number;
  classification: WorkloadClass;
}

/** 2. Team workload. */
export function workloadReport(rows: ReportWorkloadRow[], generatedAt: string): string {
  let out = reportHeader('Team Workload Analytics', generatedAt);
  out += `${left('Member Name', 20)} | ${left('Availability', 12)} | ${left('Active Tasks', 15)} | ${left('Workload %', 12)} | ${left('Classification', 15)}\n`;
  out += `${'-'.repeat(89)}\n`;
  for (const r of rows) {
    out += `${left(r.fullName, 20)} | ${left(r.available ? 'Available' : 'ON LEAVE', 12)} | ${left(r.activeTaskCount, 15)} | ${left(javaFixed(r.score, 1), 11)}% | ${left(WORKLOAD_LABEL[r.classification], 15)}\n`;
  }
  out += '\nWorkload Factors Considered: Task Volume, Priority Multiplier, Complexity, Remaining Hours, Deadline Urgency.\n';
  return out + reportFooter();
}

/** 3. Task status and progress, grouped by status. */
export function taskStatusReport(tasks: ReportTask[], generatedAt: string): string {
  let out = reportHeader('Task Lifecycle & Progress Status', generatedAt);
  const order: TaskStatus[] = ['NOT_STARTED', 'IN_PROGRESS', 'IN_REVIEW', 'COMPLETED', 'BLOCKED'];
  for (const status of order) {
    const list = tasks.filter((t) => t.status === status);
    out += `STATUS: ${STATUS_LABEL[status].toUpperCase()} (${list.length} tasks)\n`;
    for (const t of list) {
      out += `  • [#${t.id}] ${t.title} - Progress: ${t.progress}%, Due: ${t.deadline}, Owner: ${owner(t)}\n`;
    }
    out += '\n';
  }
  return out + reportFooter();
}

/** 4. Deadline risk. */
export function deadlineRiskReport(assessments: TaskRiskAssessment[], tasksById: Map<number, ReportTask>, generatedAt: string): string {
  let out = reportHeader('Deadline Risk & Critical Path Analysis', generatedAt);
  const count = (level: string) => assessments.filter((a) => a.riskLevel === level).length;
  out += `Risk Overview: High Risk: ${count('HIGH_RISK')} | Medium Risk: ${count('MEDIUM_RISK')} | Low Risk: ${count('LOW_RISK')}\n\n`;
  for (const a of assessments) {
    const t = tasksById.get(a.taskId);
    if (!t) continue;
    out += `[${left(RISK_LABEL[a.riskLevel], 11)} | Score: ${right(javaFixed(a.riskScore, 1), 5)}] Task #${t.id}: ${t.title}\n`;
    out += `   Assignee: ${owner(t)} | Deadline: ${t.deadline} | Progress: ${t.progress}%\n`;
    out += `   Diagnosis: ${a.explanation}\n\n`;
  }
  return out + reportFooter();
}

/** 5. Skill gap. */
export function skillGapReport(gap: SkillGapReport, generatedAt: string): string {
  let out = reportHeader('Project Skill Gap & Capacity Assessment', generatedAt);
  out += '--- MISSING REQUIRED SKILLS ---\n';
  if (gap.missingSkills.length === 0) {
    out += ' None. All project-required skills have at least one qualified team member.\n\n';
  } else {
    for (const g of gap.missingSkills) out += ` ✖ ${g}\n`;
    out += '\n';
  }
  out += '--- INSUFFICIENT CAPACITY / BOTTLENECK SKILLS ---\n';
  if (gap.underCapacitySkills.length === 0) {
    out += ' None. Team capacity is balanced across required domains.\n\n';
  } else {
    for (const b of gap.underCapacitySkills) out += ` ⚠ ${b}\n`;
    out += '\n';
  }
  out += '--- SKILL DEMAND VS PROFICIENT MEMBERS ---\n';
  out += `${left('Skill', 20)} | ${left('Demanding Tasks', 15)} | ${left('Proficient Members (Lvl 3+)', 25)}\n`;
  out += `${'-'.repeat(68)}\n`;
  for (const skill of Object.keys(gap.requiredSkillCounts)) {
    out += `${left(skill, 20)} | ${left(gap.requiredSkillCounts[skill], 15)} | ${left(gap.availableSkillProficientCounts[skill] ?? 0, 25)}\n`;
  }
  return out + reportFooter();
}
