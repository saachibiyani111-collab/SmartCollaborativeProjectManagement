/**
 * Notifications (list, read state, preferences, privacy) and the background monitors that
 * replace the three desktop threads (deadline risk alerts, deadline reminders, project completion).
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { runMonitorCycle } from '../../src/jobs/monitors';
import { notify } from '../../src/services/notification.service';
import { today } from '../../src/services/snapshot.service';
import { Agent, agent as visitor, closeDatabase, db, demo, registerWithOrg, resetDatabase } from '../helpers';

const ORG = '/api/orgs/1';
let manager: Agent; // user 2, manager of project 1
let aarav: Agent; // user 3
let meera: Agent; // user 4
let rohan: Agent; // user 5
let vikram: Agent; // user 6

interface Note {
  id: number;
  title: string;
  message: string;
  type: string;
  isRead: boolean;
  link: string | null;
  createdAt: string;
}
const list = async (who: Agent, query = '') => (await who.get(`/api/notifications${query}`)).body as { items: Note[]; total: number; unread: number; page: number; pageSize: number };
const about = async (who: Agent, link: string, type?: string) => (await list(who, '?pageSize=100')).items.filter((n) => n.link === link && (!type || n.type === type));
const day = (offset: number) => {
  const d = new Date(`${today()}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + offset);
  return d.toISOString().slice(0, 10);
};

/** A task in project 1 with exactly the state a monitor test needs (dates are set directly). */
async function makeTask(title: string, options: { deadlineInDays: number; assignee?: number | null; progress?: number; priority?: 'LOW' | 'MEDIUM' | 'HIGH'; projectId?: number }) {
  const created = await manager.post(`${ORG}/projects/${options.projectId ?? 1}/tasks`).send({ title, priority: options.priority ?? 'LOW', complexity: 1, estimatedHours: 1, deadline: day(30) });
  if (created.status !== 201) throw new Error(`task not created: ${JSON.stringify(created.body)}`);
  const id = created.body.task.id as number;
  const progress = options.progress ?? 0;
  await db.execute('UPDATE tasks SET deadline = ?, assigned_to_user_id = ?, progress = ?, status = ? WHERE task_id = ?', [
    day(options.deadlineInDays),
    options.assignee ?? null,
    progress,
    progress >= 100 ? 'COMPLETED' : progress > 0 ? 'IN_PROGRESS' : 'NOT_STARTED',
    id,
  ]);
  return id;
}

beforeAll(async () => {
  await resetDatabase();
  [manager, aarav, meera, rohan, vikram] = await Promise.all([demo.manager(), demo.aarav(), demo.meera(), demo.rohan(), demo.vikram()]);
});

afterAll(async () => {
  await closeDatabase();
});

describe('notification centre', () => {
  it('needs a session', async () => {
    expect((await visitor().get('/api/notifications')).status).toBe(401);
    expect((await visitor().get('/api/notifications/unread-count')).status).toBe(401);
    expect((await visitor().post('/api/notifications/read-all')).status).toBe(401);
    expect((await visitor().get('/api/notifications/preferences')).status).toBe(401);
  });

  it('creates a notification for the people concerned, not for the person who acted', async () => {
    await db.execute('DELETE FROM notifications'); // start from a clean slate; the seed has a few examples
    expect(await notify([3, 4, 4, null, undefined, 2, 0, -5], { orgId: 1, category: 'PROJECT', title: 'Project update', message: 'The deadline moved.', link: '/projects/1', excludeUserId: 2 })).toBe(2);
    expect((await list(aarav)).items).toMatchObject([{ title: 'Project update', message: 'The deadline moved.', type: 'PROJECT', isRead: false, link: '/projects/1' }]);
    expect((await list(meera)).total).toBe(1); // listed once although her id was given twice
    expect((await list(manager)).total).toBe(0); // the actor is not told about their own action
    expect(await notify([], { orgId: 1, category: 'SYSTEM', title: 'x', message: 'y' })).toBe(0);
  });

  it('lists only own notifications, newest first, with paging and filters', async () => {
    await notify([3], { orgId: 1, category: 'ASSIGNMENT', title: 'Task Assigned', message: 'You have been assigned to "A".', link: '/tasks/1' });
    await notify([3], { orgId: 1, category: 'RISK', title: 'Critical Deadline Risk', message: 'High Risk Alert', link: '/tasks/2' });
    await notify([3], { orgId: 1, category: 'DEADLINE', title: 'Deadline reminder', message: '"A" is due tomorrow (0% done).', link: '/tasks/1' });
    await notify([3], { orgId: 1, category: 'SYSTEM', title: 'Password changed', message: 'Your password was changed.', link: '/settings/profile' });

    const all = await list(aarav);
    expect(all.items.map((n) => n.type)).toEqual(['SYSTEM', 'DEADLINE', 'ALERT', 'ASSIGNMENT', 'PROJECT']); // risk alerts keep the original type name ALERT
    expect(all).toMatchObject({ total: 5, unread: 5, page: 1 });
    expect(all.items[0]).not.toHaveProperty('userId', 4);

    const second = await list(aarav, '?page=2&pageSize=2');
    expect(second.items.map((n) => n.type)).toEqual(['ALERT', 'ASSIGNMENT']);
    expect(second).toMatchObject({ total: 5, page: 2, pageSize: 2 });

    expect((await list(aarav, '?type=ALERT')).items.map((n) => n.title)).toEqual(['Critical Deadline Risk']);
    expect((await list(aarav, '?type=CHAT')).total).toBe(0);
    expect((await aarav.get('/api/notifications?type=EVERYTHING')).status).toBe(400);
    expect((await aarav.get('/api/notifications?page=0')).status).toBe(400);
    expect((await aarav.get('/api/notifications/unread-count')).body).toEqual({ unread: 5 });
    expect((await list(meera)).total).toBe(1); // nothing of Aarav's leaks into her list
  });

  it('marks one or all as read', async () => {
    const [first, second] = (await list(aarav)).items;
    const res = await aarav.post(`/api/notifications/${first.id}/read`);
    expect(res.body).toEqual({ unread: 4 });
    expect((await aarav.post(`/api/notifications/${first.id}/read`)).body).toEqual({ unread: 4 }); // again: no change
    const unread = await list(aarav, '?unreadOnly=true');
    expect(unread.total).toBe(4);
    expect(unread.items.some((n) => n.id === first.id)).toBe(false);
    expect((await list(aarav, '?unreadOnly=true&type=SYSTEM')).total).toBe(0);
    expect((await list(aarav)).items.find((n) => n.id === second.id)?.isRead).toBe(false);

    expect((await aarav.post('/api/notifications/read-all')).body).toEqual({ unread: 0 });
    expect((await list(aarav)).unread).toBe(0);
    expect((await list(aarav)).total).toBe(5); // read, not removed
    expect((await list(meera)).unread).toBe(1); // "all" means all of mine
  });

  it("never reads, marks or deletes another person's notification", async () => {
    const hers = (await list(meera)).items[0];
    expect((await aarav.post(`/api/notifications/${hers.id}/read`)).status).toBe(404);
    expect((await aarav.delete(`/api/notifications/${hers.id}`)).status).toBe(200); // answers without touching it
    expect((await list(meera)).items[0]).toMatchObject({ id: hers.id, isRead: false });
    expect((await aarav.post('/api/notifications/abc/read')).status).toBe(400);
    expect((await aarav.post('/api/notifications/999999/read')).status).toBe(404);
  });

  it('deletes own notifications', async () => {
    const mine = (await list(aarav)).items;
    expect((await aarav.delete(`/api/notifications/${mine[0].id}`)).body).toEqual({ unread: 0 });
    const after = await list(aarav);
    expect(after.total).toBe(4);
    expect(after.items.some((n) => n.id === mine[0].id)).toBe(false);
  });

  it('does not repeat an unread notification for the same link when asked to de-duplicate', async () => {
    const input = { orgId: 1, category: 'CHAT' as const, title: 'New message from Priya Sharma', message: 'Priya Sharma: hello', link: '/messages/77', dedupeByLink: true };
    expect(await notify([6], input)).toBe(1);
    expect(await notify([6], { ...input, message: 'Priya Sharma: are you there?' })).toBe(0);
    expect(await about(vikram, '/messages/77')).toHaveLength(1);
    await vikram.post('/api/notifications/read-all');
    expect(await notify([6], input)).toBe(1); // once it was read, the next message is announced again
    expect(await about(vikram, '/messages/77')).toHaveLength(2);
  });
});

describe('notification preferences', () => {
  const ALL_ON = { taskAssignments: true, deadlineReminders: true, riskAlerts: true, projectUpdates: true, chatMessages: true, invitations: true, allocationDecisions: true };

  it('everything is on until the person changes it', async () => {
    expect((await rohan.get('/api/notifications/preferences')).body).toEqual({ preferences: ALL_ON });
  });

  it('saves the choice per person', async () => {
    const saved = await rohan.put('/api/notifications/preferences').send({ ...ALL_ON, deadlineReminders: false, chatMessages: false });
    expect(saved.status).toBe(200);
    expect((await rohan.get('/api/notifications/preferences')).body.preferences).toEqual({ ...ALL_ON, deadlineReminders: false, chatMessages: false });
    expect((await meera.get('/api/notifications/preferences')).body.preferences).toEqual(ALL_ON); // hers are untouched
    expect((await rohan.put('/api/notifications/preferences').send({ ...ALL_ON, riskAlerts: 'no' })).status).toBe(400);
    expect((await rohan.put('/api/notifications/preferences').send({ deadlineReminders: false })).status).toBe(400); // the whole set is required
  });

  it('a switched-off kind is not created at all; the others still are', async () => {
    const before = (await list(rohan)).total;
    expect(await notify([5], { orgId: 1, category: 'DEADLINE', title: 'Deadline reminder', message: 'due tomorrow', link: '/tasks/3' })).toBe(0);
    expect(await notify([5], { orgId: 1, category: 'CHAT', title: 'New message', message: 'hi', link: '/messages/1' })).toBe(0);
    expect(await notify([5], { orgId: 1, category: 'ASSIGNMENT', title: 'Task Assigned', message: 'You have been assigned.', link: '/tasks/3' })).toBe(1);
    expect(await notify([5], { orgId: 1, category: 'SYSTEM', title: 'Password changed', message: 'Your password was changed.' })).toBe(1); // account notices cannot be switched off
    expect((await list(rohan)).total).toBe(before + 2);
    // a mixed audience: only the person who opted out is skipped
    expect(await notify([4, 5], { orgId: 1, category: 'DEADLINE', title: 'Deadline reminder', message: 'due today', link: '/tasks/3' })).toBe(1);
  });

  it('assigning a task respects the preference of the assignee', async () => {
    await vikram.put('/api/notifications/preferences').send({ ...ALL_ON, taskAssignments: false });
    const taskId = await makeTask('Preference check', { deadlineInDays: 20 });
    expect((await manager.put(`${ORG}/tasks/${taskId}/assignee`).send({ userId: 6 })).status).toBe(200);
    expect(await about(vikram, `/tasks/${taskId}`)).toHaveLength(0);
    await vikram.put('/api/notifications/preferences').send(ALL_ON);
    await manager.put(`${ORG}/tasks/${taskId}/assignee`).send({ userId: null });
    expect((await about(vikram, `/tasks/${taskId}`)).map((n) => n.title)).toEqual(['Task unassigned']);
    await manager.delete(`${ORG}/tasks/${taskId}`);
  });
});

describe('background monitors', () => {
  let overdueId = 0;

  it('alerts the project manager and the assignee about a high-risk task, once per day', async () => {
    overdueId = await makeTask('Payment gateway', { deadlineInDays: -1, assignee: 3, priority: 'HIGH' });
    const report = await runMonitorCycle();
    expect(report.organizations).toBe((await db.one<{ n: number }>('SELECT COUNT(*) AS n FROM organizations'))?.n);
    expect(report.riskAlerts).toBeGreaterThanOrEqual(2);

    const forAssignee = await about(aarav, `/tasks/${overdueId}`, 'ALERT');
    expect(forAssignee).toHaveLength(1);
    expect(forAssignee[0]).toMatchObject({
      title: 'Critical Deadline Risk',
      message: `High Risk Alert: Task #${overdueId} 'Payment gateway' deadline is critical! Reason: Overdue by 1 day(s) with 100% work unfinished.`,
      isRead: false,
    });
    expect(await about(manager, `/tasks/${overdueId}`, 'ALERT')).toHaveLength(1);
    expect(await about(meera, `/tasks/${overdueId}`)).toHaveLength(0); // nobody else

    // The desktop thread repeated the alert every 20 seconds; here a second scan on the same day adds nothing.
    const again = await runMonitorCycle();
    expect(again.riskAlerts).toBe(0);
    expect(again.deadlineReminders).toBe(0);
    expect(await about(aarav, `/tasks/${overdueId}`, 'ALERT')).toHaveLength(1);
  });

  it('alerts again on the next day while the task is still at risk, and stops when it is done', async () => {
    await db.execute('UPDATE risk_alerts SET alert_date = ? WHERE task_id = ?', [day(-1), overdueId]); // as if the alert was sent yesterday
    await runMonitorCycle();
    expect(await about(aarav, `/tasks/${overdueId}`, 'ALERT')).toHaveLength(2);

    await db.execute(`UPDATE tasks SET progress = 100, status = 'COMPLETED' WHERE task_id = ?`, [overdueId]);
    await db.execute('DELETE FROM risk_alerts WHERE task_id = ?', [overdueId]); // a new day again
    await runMonitorCycle();
    expect(await about(aarav, `/tasks/${overdueId}`, 'ALERT')).toHaveLength(2); // completed work is not a risk
  });

  it('a task without an assignee alerts the manager only', async () => {
    const id = await makeTask('Nobody owns this', { deadlineInDays: -3 });
    await runMonitorCycle();
    const notes = await about(manager, `/tasks/${id}`, 'ALERT');
    expect(notes).toHaveLength(1);
    expect(notes[0].message).toContain('Overdue by 3 day(s)');
    expect((await db.query('SELECT user_id FROM notifications WHERE link = ?', [`/tasks/${id}`])).length).toBe(1);
  });

  it('reminds the assignee of work that is due today or tomorrow', async () => {
    const tomorrow = await makeTask('Write release notes', { deadlineInDays: 1, assignee: 4, progress: 60 });
    const dueToday = await makeTask('Tag the release', { deadlineInDays: 0, assignee: 4, progress: 80 });
    const later = await makeTask('Plan next sprint', { deadlineInDays: 3, assignee: 4, progress: 80 });
    const done = await makeTask('Already finished', { deadlineInDays: 1, assignee: 4, progress: 100 });
    const unowned = await makeTask('Due but unassigned', { deadlineInDays: 1, progress: 60 });

    const report = await runMonitorCycle();
    expect(report.deadlineReminders).toBeGreaterThanOrEqual(2);
    expect(await about(meera, `/tasks/${tomorrow}`, 'DEADLINE')).toMatchObject([{ title: 'Deadline reminder', message: '"Write release notes" is due tomorrow (60% done).' }]);
    expect(await about(meera, `/tasks/${dueToday}`, 'DEADLINE')).toMatchObject([{ message: '"Tag the release" is due today (80% done).' }]);
    expect(await about(meera, `/tasks/${later}`, 'DEADLINE')).toHaveLength(0);
    expect(await about(meera, `/tasks/${done}`)).toHaveLength(0);
    expect((await db.query(`SELECT 1 FROM notifications WHERE link = ? AND type = 'DEADLINE'`, [`/tasks/${unowned}`])).length).toBe(0);
    expect(await about(manager, `/tasks/${tomorrow}`, 'DEADLINE')).toHaveLength(0); // a reminder is for the person doing the work

    expect((await runMonitorCycle()).deadlineReminders).toBe(0); // not repeated on the same day
    expect(await about(meera, `/tasks/${tomorrow}`, 'DEADLINE')).toHaveLength(1);
  });

  it('respects the preferences of the person', async () => {
    // Rohan switched deadline reminders off earlier in this file
    const reminder = await makeTask('Rohan is busy', { deadlineInDays: 1, assignee: 5, progress: 70 });
    await meera.put('/api/notifications/preferences').send({ taskAssignments: true, deadlineReminders: true, riskAlerts: false, projectUpdates: true, chatMessages: true, invitations: true, allocationDecisions: true });
    const risky = await makeTask('Meera muted risk alerts', { deadlineInDays: -2, assignee: 4 });
    await runMonitorCycle();
    expect(await about(rohan, `/tasks/${reminder}`, 'DEADLINE')).toHaveLength(0);
    expect(await about(meera, `/tasks/${risky}`, 'ALERT')).toHaveLength(0);
    expect(await about(manager, `/tasks/${risky}`, 'ALERT')).toHaveLength(1); // the manager still hears about it
  });

  it('marks a project as completed when all its tasks are at 100 %', async () => {
    const admin = await demo.admin();
    const created = await admin.post(`${ORG}/projects`).send({ workspaceId: 1, name: 'Website refresh', startDate: day(-10), deadline: day(20), managerId: 2 });
    expect(created.status).toBe(201);
    const projectId = created.body.project.id as number;
    const first = await makeTask('Design', { deadlineInDays: 10, projectId });
    const second = await makeTask('Build', { deadlineInDays: 12, projectId });

    await db.execute(`UPDATE tasks SET progress = 100, status = 'COMPLETED' WHERE task_id = ?`, [first]);
    expect((await runMonitorCycle()).projectsCompleted).toBe(0); // one task is still open
    expect((await manager.get(`${ORG}/projects/${projectId}`)).body.project.status).not.toBe('COMPLETED');

    await db.execute(`UPDATE tasks SET progress = 100, status = 'COMPLETED' WHERE task_id = ?`, [second]);
    expect((await runMonitorCycle()).projectsCompleted).toBe(1);
    expect((await manager.get(`${ORG}/projects/${projectId}`)).body.project.status).toBe('COMPLETED');
    const completed = (await about(manager, `/projects/${projectId}`, 'PROJECT')).filter((n) => n.title === 'Project completed');
    expect(completed).toMatchObject([{ message: 'All tasks of "Website refresh" are complete.' }]);
    expect((await runMonitorCycle()).projectsCompleted).toBe(0); // reported once

    // an empty project is not "complete"
    const empty = await admin.post(`${ORG}/projects`).send({ workspaceId: 1, name: 'Nothing planned yet', startDate: day(0), deadline: day(20), managerId: 2 });
    await runMonitorCycle();
    expect((await manager.get(`${ORG}/projects/${empty.body.project.id}`)).body.project.status).not.toBe('COMPLETED');
  });

  it('keeps organizations apart', async () => {
    const other = await registerWithOrg('Olivia Outsider', 'olivia@other.example', 'Other Company');
    const base = `/api/orgs/${other.orgId}`;
    const workspace = (await other.agent.get(`${base}/workspaces`)).body.workspaces[0];
    const project = await other.agent.post(`${base}/projects`).send({ workspaceId: workspace.id, name: 'Their project', startDate: day(-5), deadline: day(30) });
    expect(project.status).toBe(201);
    const task = await other.agent.post(`${base}/projects/${project.body.project.id}/tasks`).send({ title: 'Their late task', estimatedHours: 2, deadline: day(5) });
    await db.execute('UPDATE tasks SET deadline = ?, assigned_to_user_id = ? WHERE task_id = ?', [day(-4), other.userId, task.body.task.id]);

    await runMonitorCycle();
    const theirs = (await list(other.agent, '?pageSize=100')).items.filter((n) => n.link === `/tasks/${task.body.task.id}`);
    expect(theirs).toHaveLength(1); // manager and assignee are the same person: one alert, not two
    expect(theirs[0].message).toContain("'Their late task'");
    const leaked = await db.query(`SELECT n.user_id FROM notifications n WHERE n.link = ? AND n.user_id <> ?`, [`/tasks/${task.body.task.id}`, other.userId]);
    expect(leaked).toHaveLength(0);
  });
});
