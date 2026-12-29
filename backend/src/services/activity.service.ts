/**
 * Activity history for projects and tasks, delivered live to everyone who can see the project.
 */
import { activityRepo } from '../repositories/notification.repo';
import { realtime } from '../sockets/realtime';

export interface ActivityInput {
  orgId: number;
  projectId?: number | null;
  taskId?: number | null;
  actorId: number | null;
  action: string;
  summary: string;
  metadata?: unknown;
}

export async function logActivity(input: ActivityInput) {
  const row = await activityRepo.create({
    orgId: input.orgId,
    projectId: input.projectId ?? null,
    taskId: input.taskId ?? null,
    actorId: input.actorId,
    action: input.action,
    summary: input.summary,
    metadata: input.metadata,
  });
  if (row.projectId) realtime.toProject(row.projectId, 'project:activity', row);
  else realtime.toOrg(input.orgId, 'org:activity', row);
  return row;
}
