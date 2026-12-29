/**
 * Background monitors — the server-side replacement of the three desktop threads:
 *   threads/DeadlineMonitor.java  -> high-risk alerts (once per task per day instead of every 20 s)
 *   threads/ProgressMonitor.java  -> a project with all tasks at 100 % becomes COMPLETED
 *   threads/NotificationMonitor   -> not needed: notifications are pushed through Socket.IO
 * plus deadline reminders for tasks due today or tomorrow.
 */
import { db } from '../config/db';
import { env } from '../config/env';
import { daysBetween } from '../domain/dates';
import { assessTaskRisk } from '../domain/risk';
import { isCompleted } from '../domain/types';
import { notificationRepo } from '../repositories/notification.repo';
import { purgeUnsentChatUploads } from '../services/file.service';
import { notify } from '../services/notification.service';
import { completeProjectIfDone } from '../services/project.service';
import { loadOrgSnapshot } from '../services/snapshot.service';
import { logger } from '../utils/logger';

export interface MonitorReport {
  organizations: number;
  riskAlerts: number;
  deadlineReminders: number;
  projectsCompleted: number;
  unsentUploadsRemoved: number;
}

export async function runMonitorCycle(): Promise<MonitorReport> {
  const report: MonitorReport = { organizations: 0, riskAlerts: 0, deadlineReminders: 0, projectsCompleted: 0, unsentUploadsRemoved: 0 };
  const orgs = await db.query<{ id: number }>('SELECT organization_id AS id FROM organizations');
  for (const org of orgs) {
    report.organizations++;
    const snapshot = await loadOrgSnapshot(org.id);

    for (const task of snapshot.index.findAll()) {
      if (isCompleted(task)) continue;
      const project = snapshot.projects.get(task.projectId);
      if (!project) continue;

      // DeadlineMonitor.scanDeadlines(): alert the project manager and the assignee about HIGH risk
      const assessment = assessTaskRisk(task, snapshot.index, snapshot.today);
      if (assessment.riskLevel === 'HIGH_RISK' && (await notificationRepo.claimAlert(task.id, snapshot.today, 'RISK'))) {
        report.riskAlerts += await notify([project.managerId, task.assignedUserId], {
          orgId: org.id,
          category: 'RISK',
          title: 'Critical Deadline Risk',
          message: `High Risk Alert: Task #${task.id} '${task.title}' deadline is critical! Reason: ${assessment.explanation}`,
          link: `/tasks/${task.id}`,
        });
      }

      // Deadline reminder for the assignee: due today or tomorrow
      const daysLeft = daysBetween(snapshot.today, task.deadline);
      if (task.assignedUserId && (daysLeft === 0 || daysLeft === 1) && (await notificationRepo.claimAlert(task.id, snapshot.today, 'DUE'))) {
        report.deadlineReminders += await notify([task.assignedUserId], {
          orgId: org.id,
          category: 'DEADLINE',
          title: 'Deadline reminder',
          message: `"${task.title}" is due ${daysLeft === 0 ? 'today' : 'tomorrow'} (${task.progress}% done).`,
          link: `/tasks/${task.id}`,
        });
      }
    }

    // ProgressMonitor.calculateMetrics()
    for (const project of snapshot.projects.values()) {
      if (await completeProjectIfDone(project)) report.projectsCompleted++;
    }
  }
  report.unsentUploadsRemoved = await purgeUnsentChatUploads();
  return report;
}

let timer: NodeJS.Timeout | null = null;
let running = false;

export function startMonitors() {
  if (env.MONITOR_INTERVAL_SECONDS <= 0 || timer) return;
  const tick = async () => {
    if (running) return; // never overlap two cycles
    running = true;
    try {
      const report = await runMonitorCycle();
      if (report.riskAlerts + report.deadlineReminders + report.projectsCompleted + report.unsentUploadsRemoved > 0) logger.info('Monitor cycle', { ...report });
    } catch (err) {
      logger.error('Monitor cycle failed', { message: (err as Error).message });
    } finally {
      running = false;
    }
  };
  timer = setInterval(tick, env.MONITOR_INTERVAL_SECONDS * 1000);
  timer.unref();
  setTimeout(tick, 5000).unref(); // first scan shortly after start
  logger.info(`Background monitors started (every ${env.MONITOR_INTERVAL_SECONDS}s)`);
}

export function stopMonitors() {
  if (timer) clearInterval(timer);
  timer = null;
}
