/**
 * Projects, team membership, tasks, the board rules (status / progress / dependencies),
 * assignment guards and permissions — against the real API and a real MySQL database.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Agent, closeDatabase, db, demo, registerWithOrg, resetDatabase } from '../helpers';

const ORG = '/api/orgs/1';
let admin: Agent;
let manager: Agent; // Priya, manager of project 1
let kabir: Agent; // project manager of project 2 only
let aarav: Agent; // team member, assignee of task 2
let meera: Agent; // team member, assignee of task 3
let ishita: Agent; // team member, only in project 2
let outsider: Agent;

beforeAll(async () => {
  await resetDatabase();
  [admin, manager, kabir, aarav, meera, ishita] = await Promise.all([demo.admin(), demo.manager(), demo.kabir(), demo.aarav(), demo.meera(), demo.ishita()]);
  outsider = (await registerWithOrg('Olivia Outsider', 'olivia@other.example', 'Other Company')).agent;
});
afterAll(() => closeDatabase());

const iso = (daysFromToday: number) => {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + daysFromToday);
  return d.toISOString().slice(0, 10);
};
const taskOf = async (a: Agent, id: number) => (await a.get(`${ORG}/tasks/${id}`)).body.task;

describe('projects', () => {
  let projectId = 0;

  it('lists only the projects a person belongs to; an administrator sees all', async () => {
    const names = async (a: Agent) => (await a.get(`${ORG}/projects`)).body.projects.map((p: { name: string }) => p.name).sort();
    expect(await names(admin)).toEqual(['Library Analytics Portal', 'Smart Campus Management System']);
    expect(await names(manager)).toEqual(['Smart Campus Management System']);
    expect(await names(aarav)).toEqual(['Smart Campus Management System']);
    expect(await names(ishita)).toEqual(['Library Analytics Portal']);
    const list = (await manager.get(`${ORG}/projects`)).body.projects[0];
    expect(list.stats).toEqual({ totalTasks: 8, completedTasks: 1, overdueTasks: 0, unassignedTasks: 3, progress: expect.closeTo(26.875, 3) });
    expect(list.canManage).toBe(true);
    expect((await aarav.get(`${ORG}/projects`)).body.projects[0].canManage).toBe(false);
  });

  it('a project a person is not a member of answers 404, also for its tasks', async () => {
    expect((await ishita.get(`${ORG}/projects/1`)).status).toBe(404);
    expect((await ishita.get(`${ORG}/projects/1/tasks`)).status).toBe(404);
    expect((await ishita.get(`${ORG}/tasks/2`)).status).toBe(404);
    expect((await kabir.get(`${ORG}/projects/1`)).status).toBe(404);
    expect((await outsider.get(`${ORG}/projects/1`)).status).toBe(404);
  });

  it('a project manager creates a project and becomes its manager; a team member cannot', async () => {
    const forbidden = await aarav.post(`${ORG}/projects`).send({ name: 'Not allowed', startDate: iso(0), deadline: iso(30), workspaceId: 1 });
    expect(forbidden.status).toBe(403);

    const res = await manager.post(`${ORG}/projects`).send({ name: 'Mobile App', description: 'Companion app', startDate: iso(0), deadline: iso(45), workspaceId: 1, memberIds: [3, 4, 9999] });
    expect(res.status).toBe(201);
    projectId = res.body.project.id;
    expect(res.body.project).toMatchObject({ name: 'Mobile App', status: 'PLANNING', managerId: 2, workspaceId: 1 });

    const overview = (await manager.get(`${ORG}/projects/${projectId}`)).body;
    expect(overview.access).toMatchObject({ canManage: true, projectRole: 'MANAGER' });
    expect(overview.members.map((m: { id: number; projectRole: string }) => [m.id, m.projectRole])).toEqual([
      [2, 'MANAGER'],
      [3, 'CONTRIBUTOR'],
      [4, 'CONTRIBUTOR'],
    ]);
  });

  it('validates the name, the dates and the workspace', async () => {
    const dup = await manager.post(`${ORG}/projects`).send({ name: 'mobile app', startDate: iso(0), deadline: iso(10), workspaceId: 1 });
    expect(dup.status).toBe(409);
    expect(dup.body.error.code).toBe('DUPLICATE_PROJECT');
    const dates = await manager.post(`${ORG}/projects`).send({ name: 'Bad dates', startDate: iso(10), deadline: iso(1), workspaceId: 1 });
    expect(dates.status).toBe(400);
    expect(dates.body.error.message).toBe('Project deadline cannot be earlier than start date.');
    const empty = await manager.post(`${ORG}/projects`).send({ name: ' ', startDate: iso(0), deadline: iso(10), workspaceId: 1 });
    expect(empty.status).toBe(400);
    const workspace = await manager.post(`${ORG}/projects`).send({ name: 'Wrong workspace', startDate: iso(0), deadline: iso(10), workspaceId: 999 });
    expect(workspace.status).toBe(404);
  });

  it('only the manager (or an administrator) can edit; only an administrator can change the manager', async () => {
    expect((await aarav.patch(`${ORG}/projects/${projectId}`).send({ name: 'Hacked' })).status).toBe(403);
    expect((await kabir.patch(`${ORG}/projects/${projectId}`).send({ name: 'Hacked' })).status).toBe(404);
    const ok = await manager.patch(`${ORG}/projects/${projectId}`).send({ status: 'IN_PROGRESS', description: 'Companion app for students' });
    expect(ok.status).toBe(200);
    expect(ok.body.project.status).toBe('IN_PROGRESS');
    expect((await manager.patch(`${ORG}/projects/${projectId}`).send({ managerId: 7 })).status).toBe(403);
    const moved = await admin.patch(`${ORG}/projects/${projectId}`).send({ managerId: 7 });
    expect(moved.status).toBe(200);
    expect(moved.body.project.managerId).toBe(7);
    // the former manager no longer manages it; the new one does
    expect((await kabir.get(`${ORG}/projects/${projectId}`)).body.access.canManage).toBe(true);
    expect((await admin.patch(`${ORG}/projects/${projectId}`).send({ managerId: 3 })).status).toBe(400); // a team member cannot manage
    await admin.patch(`${ORG}/projects/${projectId}`).send({ managerId: 2 });
  });

  it('adds and removes project members; removing someone unassigns their open tasks', async () => {
    const add = await manager.post(`${ORG}/projects/${projectId}/members`).send({ userId: 8, role: 'VIEWER' });
    expect(add.status).toBe(201);
    expect(add.body.members.find((m: { id: number }) => m.id === 8).projectRole).toBe('VIEWER');
    expect((await ishita.get(`${ORG}/projects/${projectId}`)).body.access).toMatchObject({ canView: true, canContribute: false, canManage: false });
    expect((await manager.post(`${ORG}/projects/${projectId}/members`).send({ userId: 8, role: 'MANAGER' })).status).toBe(400);

    const task = await manager.post(`${ORG}/projects/${projectId}/tasks`).send({ title: 'Login screen', estimatedHours: 6, deadline: iso(9), assignedUserId: 4 });
    expect(task.status).toBe(201);
    expect(task.body.task.assignedUserId).toBe(4);
    const removed = await manager.delete(`${ORG}/projects/${projectId}/members/4`);
    expect(removed.status).toBe(200);
    expect(removed.body.unassignedTasks).toBe(1);
    expect((await taskOf(manager, task.body.task.id)).assignedUserId).toBeNull();
    expect((await meera.get(`${ORG}/projects/${projectId}`)).status).toBe(404);
    expect((await manager.delete(`${ORG}/projects/${projectId}/members/2`)).status).toBe(409); // the manager stays
  });

  it('deleting a project removes its tasks; a contributor cannot delete it', async () => {
    expect((await aarav.delete(`${ORG}/projects/${projectId}`)).status).toBe(403);
    const before = await db.one<{ n: number }>('SELECT COUNT(*) AS n FROM tasks WHERE project_id = ?', [projectId]);
    expect(before?.n).toBe(1);
    expect((await manager.delete(`${ORG}/projects/${projectId}`)).status).toBe(200);
    const after = await db.one<{ n: number }>('SELECT COUNT(*) AS n FROM tasks WHERE project_id = ?', [projectId]);
    expect(after?.n).toBe(0);
    expect((await manager.get(`${ORG}/projects/${projectId}`)).status).toBe(404);
  });
});

describe('tasks', () => {
  let taskId = 0;

  it('creates a task with skills, labels and prerequisites', async () => {
    const res = await manager.post(`${ORG}/projects/1/tasks`).send({
      title: 'Attendance export',
      description: 'CSV export of attendance',
      priority: 'HIGH',
      complexity: 2,
      estimatedHours: 6,
      deadline: iso(9),
      requiredSkills: [
        { name: 'java', level: 3 },
        { name: 'Reporting', level: 2 },
      ],
      prerequisiteIds: [1],
      labelIds: [1],
    });
    expect(res.status).toBe(201);
    taskId = res.body.task.id;
    expect(res.body.task).toMatchObject({ title: 'Attendance export', status: 'NOT_STARTED', progress: 0, priority: 'HIGH', prerequisiteIds: [1], blocked: false, assignedUserId: null });
    // an existing skill is reused whatever the capitalisation, a new one is created for the organization
    expect(res.body.task.requiredSkills.map((s: { name: string; level: number }) => [s.name, s.level]).sort()).toEqual([
      ['Java', 3],
      ['Reporting', 2],
    ]);
    expect(res.body.task.labels.map((l: { name: string }) => l.name)).toEqual(['backend']);
    const skills = (await manager.get(`${ORG}/skills`)).body.skills.map((s: { name: string }) => s.name);
    expect(skills).toContain('Reporting');
  });

  it('rejects invalid tasks with the original messages', async () => {
    const title = await manager.post(`${ORG}/projects/1/tasks`).send({ title: '  ', estimatedHours: 5, deadline: iso(5) });
    expect(title.status).toBe(400);
    expect(title.body.error.details.fieldErrors.title).toBe('Task title cannot be empty.');
    const hours = await manager.post(`${ORG}/projects/1/tasks`).send({ title: 'X', estimatedHours: 0, deadline: iso(5) });
    expect(hours.status).toBe(400);
    expect(hours.body.error.details.fieldErrors.estimatedHours).toBe('Estimated hours must be greater than zero.');
    const deadline = await manager.post(`${ORG}/projects/1/tasks`).send({ title: 'X', estimatedHours: 5 });
    expect(deadline.status).toBe(400);
    const prerequisite = await manager.post(`${ORG}/projects/1/tasks`).send({ title: 'X', estimatedHours: 5, deadline: iso(5), prerequisiteIds: [9] });
    expect(prerequisite.status).toBe(400); // task 9 belongs to another project
  });

  it('only a manager of the project can create, edit or delete tasks', async () => {
    expect((await aarav.post(`${ORG}/projects/1/tasks`).send({ title: 'Mine', estimatedHours: 5, deadline: iso(5) })).status).toBe(403);
    expect((await aarav.patch(`${ORG}/tasks/${taskId}`).send({ title: 'Renamed' })).status).toBe(403);
    expect((await aarav.delete(`${ORG}/tasks/${taskId}`)).status).toBe(403);
    expect((await kabir.patch(`${ORG}/tasks/${taskId}`).send({ title: 'Renamed' })).status).toBe(404);
    const edit = await manager.patch(`${ORG}/tasks/${taskId}`).send({ title: 'Attendance CSV export', complexity: 3, requiredSkills: [{ name: 'Java', level: 4 }], labelIds: [] });
    expect(edit.status).toBe(200);
    expect(edit.body.task).toMatchObject({ title: 'Attendance CSV export', complexity: 3, labels: [] });
    expect(edit.body.task.requiredSkills).toHaveLength(1);
  });

  it('task detail shows what the viewer may do', async () => {
    const asManager = (await manager.get(`${ORG}/tasks/2`)).body;
    expect(asManager.permissions).toEqual({ canManage: true, canUpdateProgress: true, canComment: true, canAttach: true });
    expect(asManager.prerequisites).toEqual([{ id: 1, title: 'Database Design', status: 'COMPLETED', progress: 100, completed: true }]);
    expect(asManager.successors.map((s: { id: number }) => s.id)).toEqual([4]);
    const asAssignee = (await aarav.get(`${ORG}/tasks/2`)).body;
    expect(asAssignee.permissions).toEqual({ canManage: false, canUpdateProgress: true, canComment: true, canAttach: true });
    const asColleague = (await meera.get(`${ORG}/tasks/2`)).body;
    expect(asColleague.permissions).toEqual({ canManage: false, canUpdateProgress: false, canComment: true, canAttach: true });
  });

  it('filters the task list: mine, by status and by text', async () => {
    const mine = (await aarav.get(`${ORG}/tasks?assignedToMe=true`)).body.tasks.map((t: { id: number }) => t.id);
    expect(mine.sort()).toEqual([1, 2]);
    const inProgress = (await manager.get(`${ORG}/tasks?status=IN_PROGRESS`)).body.tasks.map((t: { id: number }) => t.id);
    expect(inProgress.sort()).toEqual([2, 3, 7, 8]);
    // the search covers the title and the description
    const search = (await manager.get(`${ORG}/tasks?search=pipeline`)).body.tasks.map((t: { title: string }) => t.title).sort();
    expect(search).toEqual(['Cloud Deployment Architecture', 'Python Data Pipeline']);
    expect((await manager.get(`${ORG}/tasks?search=sanitize&priority=MEDIUM`)).body.tasks.map((t: { id: number }) => t.id)).toEqual([8]);
    // a member of project 2 only never receives tasks of project 1
    const other = (await ishita.get(`${ORG}/tasks`)).body.tasks.map((t: { projectId: number }) => t.projectId);
    expect(new Set(other)).toEqual(new Set([2]));
  });

  it('deleting a task removes it from the tasks that depended on it', async () => {
    const dependant = await manager.post(`${ORG}/projects/1/tasks`).send({ title: 'Depends on export', estimatedHours: 2, deadline: iso(12), prerequisiteIds: [taskId] });
    expect(dependant.body.task.prerequisiteIds).toEqual([taskId]);
    expect((await manager.delete(`${ORG}/tasks/${taskId}`)).status).toBe(200);
    expect((await taskOf(manager, dependant.body.task.id)).prerequisiteIds).toEqual([]);
    await manager.delete(`${ORG}/tasks/${dependant.body.task.id}`);
  });
});

describe('status, progress and dependencies (the board rules)', () => {
  it('a task cannot move forward while a prerequisite is open, by status or by progress', async () => {
    // task 4 depends on task 2 (35 %) and task 3 (50 %)
    for (const body of [{ status: 'IN_PROGRESS' }, { status: 'IN_REVIEW' }, { status: 'COMPLETED' }, { progress: 10 }, { status: 'IN_PROGRESS', progress: 5 }]) {
      const res = await manager.post(`${ORG}/tasks/4/progress`).send(body);
      expect(res.status, JSON.stringify(body)).toBe(409);
      expect(res.body.error.code).toBe('DEPENDENCY_BLOCKED');
      // the sentence of the original TaskService.updateProgress()
      expect(res.body.error.message).toBe("Dependency violation between Task #4 and Prerequisite Task #2: Cannot advance progress because prerequisite task #2 ('Backend Development') is not completed.");
      expect(res.body.error.details.blockingPrerequisiteId).toBe(2);
    }
    expect(await taskOf(manager, 4)).toMatchObject({ status: 'NOT_STARTED', progress: 0, blocked: true });
    // reordering inside its column and marking it blocked are still allowed
    expect((await manager.post(`${ORG}/tasks/4/progress`).send({ position: 1500 })).status).toBe(200);
    expect((await manager.post(`${ORG}/tasks/4/progress`).send({ status: 'BLOCKED' })).body.task.status).toBe('BLOCKED');
    expect((await manager.post(`${ORG}/tasks/4/progress`).send({ status: 'NOT_STARTED' })).body.task.status).toBe('NOT_STARTED');
  });

  it('status-only moves keep status and progress consistent', async () => {
    const move = async (status: string) => (await manager.post(`${ORG}/tasks/6/progress`).send({ status })).body.task;
    expect(await move('IN_PROGRESS')).toMatchObject({ status: 'IN_PROGRESS', progress: 0, isCompleted: false });
    expect(await move('COMPLETED')).toMatchObject({ status: 'COMPLETED', progress: 100, isCompleted: true });
    expect((await taskOf(manager, 6)).completedAt).not.toBeNull();
    expect(await move('IN_REVIEW')).toMatchObject({ status: 'IN_REVIEW', progress: 90, isCompleted: false });
    expect((await taskOf(manager, 6)).completedAt).toBeNull();
    expect(await move('NOT_STARTED')).toMatchObject({ status: 'NOT_STARTED', progress: 0 });
  });

  it('progress-only changes start, complete and reopen a task', async () => {
    const set = async (progress: number) => (await manager.post(`${ORG}/tasks/6/progress`).send({ progress })).body.task;
    expect(await set(25)).toMatchObject({ status: 'IN_PROGRESS', progress: 25 });
    expect(await set(100)).toMatchObject({ status: 'COMPLETED', progress: 100 });
    expect(await set(80)).toMatchObject({ status: 'IN_PROGRESS', progress: 80 });
    expect((await manager.post(`${ORG}/tasks/6/progress`).send({ progress: 140 })).status).toBe(400);
    expect((await manager.post(`${ORG}/tasks/6/progress`).send({})).status).toBe(400);
    await manager.post(`${ORG}/tasks/6/progress`).send({ status: 'NOT_STARTED' });
  });

  it('the assignee may update their own task; other team members may not', async () => {
    expect((await meera.post(`${ORG}/tasks/2/progress`).send({ progress: 40 })).status).toBe(403);
    expect((await ishita.post(`${ORG}/tasks/2/progress`).send({ progress: 40 })).status).toBe(404);
    const own = await aarav.post(`${ORG}/tasks/2/progress`).send({ progress: 40 });
    expect(own.status).toBe(200);
    expect(own.body.task.progress).toBe(40);
  });

  it('completing a task raises skill confidence once and records the handoff to the next owner', async () => {
    // task 3 (Meera) requires UI/UX; task 4 waits for it. Give task 4 an owner first so the handoff has two people.
    const before = await db.one<{ confidence: number }>("SELECT ms.confidence FROM member_skills ms JOIN skills s ON s.skill_id = ms.skill_id WHERE ms.user_id = 4 AND s.name = 'UI/UX'");
    await manager.put(`${ORG}/tasks/4/assignee`).send({ userId: 6 });
    expect((await meera.post(`${ORG}/tasks/3/progress`).send({ status: 'COMPLETED' })).status).toBe(200);
    const after = await db.one<{ confidence: number }>("SELECT ms.confidence FROM member_skills ms JOIN skills s ON s.skill_id = ms.skill_id WHERE ms.user_id = 4 AND s.name = 'UI/UX'");
    expect(Number(after?.confidence)).toBeCloseTo(Number(before?.confidence) + 0.1, 5);

    const pair = await db.one<{ shared: number; ok: number; late: number }>(
      'SELECT shared_tasks_count AS shared, successful_handoffs AS ok, delayed_handoffs AS late FROM collaboration_history WHERE organization_id = 1 AND user1_id = 4 AND user2_id = 6',
    );
    expect(pair).toEqual({ shared: 1, ok: 1, late: 0 });

    // saving 100 % again, or re-saving the status, does not add confidence a second time
    await meera.post(`${ORG}/tasks/3/progress`).send({ progress: 100 });
    await meera.post(`${ORG}/tasks/3/progress`).send({ status: 'COMPLETED' });
    const again = await db.one<{ confidence: number }>("SELECT ms.confidence FROM member_skills ms JOIN skills s ON s.skill_id = ms.skill_id WHERE ms.user_id = 4 AND s.name = 'UI/UX'");
    expect(Number(again?.confidence)).toBeCloseTo(Number(after?.confidence), 5);
    await manager.put(`${ORG}/tasks/4/assignee`).send({ userId: null });
  });

  it('refuses self, duplicate, cross-project and circular dependencies', async () => {
    const add = (taskId: number, dependsOnTaskId: number) => manager.post(`${ORG}/tasks/${taskId}/dependencies`).send({ dependsOnTaskId });
    const self = await add(6, 6);
    expect(self.status).toBe(409);
    expect(self.body.error.message).toBe('A task cannot depend on itself.');
    // 2 -> 1 already exists: adding it again changes nothing
    const again = await add(2, 1);
    expect(again.status).toBe(201);
    expect(again.body.task.prerequisiteIds).toEqual([1]);
    // direct cycle: 2 depends on 1, so 1 cannot depend on 2
    const direct = await add(1, 2);
    expect(direct.status).toBe(409);
    expect(direct.body.error.code).toBe('DEPENDENCY_CYCLE');
    // transitive cycle: 5 -> 4 -> 2 -> 1, so 1 cannot depend on 5
    const transitive = await add(1, 5);
    expect(transitive.status).toBe(409);
    expect(transitive.body.error.code).toBe('DEPENDENCY_CYCLE');
    expect(transitive.body.error.message).toBe('Dependency violation between Task #1 and Prerequisite Task #5: Adding this dependency would introduce a cyclical dependency loop.');
    expect((await taskOf(manager, 1)).prerequisiteIds).toEqual([]);
    // tasks of another project cannot be linked
    expect((await admin.post(`${ORG}/tasks/6/dependencies`).send({ dependsOnTaskId: 9 })).status).toBe(400);
    expect((await aarav.post(`${ORG}/tasks/6/dependencies`).send({ dependsOnTaskId: 8 })).status).toBe(403);

    const ok = await add(6, 8);
    expect(ok.status).toBe(201);
    expect(ok.body.task.prerequisiteIds).toEqual([8]);
    expect(ok.body.task.blocked).toBe(true);
    const removed = await manager.delete(`${ORG}/tasks/6/dependencies/8`);
    expect(removed.body.task.prerequisiteIds).toEqual([]);
  });
});

describe('assignment guards', () => {
  it('only team members can own tasks', async () => {
    const pm = await manager.put(`${ORG}/tasks/6/assignee`).send({ userId: 2 });
    expect(pm.status).toBe(400);
    expect(pm.body.error.message).toBe('Team member with User ID 2 was not found.');
    expect((await manager.put(`${ORG}/tasks/6/assignee`).send({ userId: 9999 })).status).toBe(400);
    expect((await aarav.put(`${ORG}/tasks/6/assignee`).send({ userId: 3 })).status).toBe(403);
  });

  it('assigning records the history, adds the person to the project and notifies them', async () => {
    // Ishita (user 8) is not on project 1 yet
    const res = await manager.put(`${ORG}/tasks/5/assignee`).send({ userId: 8 });
    expect(res.status).toBe(200);
    expect(res.body.task).toMatchObject({ assignedUserId: 8, assignedUserName: 'Ishita Rao' });
    const detail = (await manager.get(`${ORG}/tasks/5`)).body;
    expect(detail.assignments[0]).toMatchObject({ userId: 8, isActive: true, assignedByName: 'Priya Sharma' });
    expect(detail.projectMembers.some((m: { id: number }) => m.id === 8)).toBe(true);
    expect((await ishita.get(`${ORG}/projects/1`)).status).toBe(200);
    const notifications = (await ishita.get('/api/notifications')).body.items;
    expect(notifications[0]).toMatchObject({ type: 'ASSIGNMENT', link: '/tasks/5', isRead: false });

    const unassign = await manager.put(`${ORG}/tasks/5/assignee`).send({ userId: null });
    expect(unassign.body.task.assignedUserId).toBeNull();
    expect((await manager.get(`${ORG}/tasks/5`)).body.assignments.every((a: { isActive: boolean }) => !a.isActive)).toBe(true);
  });

  it('nobody at 90 % effective workload or more receives another task', async () => {
    // Rohan (user 5) is at 63.08 %. Four more urgent, complex tasks push him past the limit.
    const ids: number[] = [];
    let blocked: { status: number; body: { error?: { code: string; message: string; details: { workload: number } } } } | null = null;
    for (let i = 1; i <= 4 && !blocked; i++) {
      const t = await manager.post(`${ORG}/projects/1/tasks`).send({ title: `Load test ${i}`, priority: 'HIGH', complexity: 5, estimatedHours: 20, deadline: iso(1) });
      ids.push(t.body.task.id);
      const res = await manager.put(`${ORG}/tasks/${t.body.task.id}/assignee`).send({ userId: 5 });
      if (res.status !== 200) blocked = res;
    }
    expect(blocked).not.toBeNull();
    expect(blocked?.status).toBe(409);
    expect(blocked?.body.error?.code).toBe('MEMBER_OVERLOADED');
    expect(blocked?.body.error?.details.workload).toBeGreaterThanOrEqual(90);
    expect(blocked?.body.error?.message).toMatch(/^Member ID 5 is overloaded with workload of \d+\.\d% \(exceeds safety threshold\)\.$/);
    for (const id of ids) await manager.delete(`${ORG}/tasks/${id}`);
  });
});

describe('checklist, comments and labels', () => {
  it('the assignee and the manager maintain the checklist; others cannot', async () => {
    expect((await meera.post(`${ORG}/tasks/2/subtasks`).send({ title: 'Not mine' })).status).toBe(403);
    const add = await aarav.post(`${ORG}/tasks/2/subtasks`).send({ title: 'Write DAO tests' });
    expect(add.status).toBe(201);
    const item = add.body.subtasks.find((s: { title: string }) => s.title === 'Write DAO tests');
    const done = await aarav.patch(`${ORG}/tasks/2/subtasks/${item.id}`).send({ isDone: true });
    expect(done.body.subtasks.find((s: { id: number }) => s.id === item.id).isDone).toBe(true);
    const task = await taskOf(aarav, 2);
    expect(task.subtaskCount).toBe(add.body.subtasks.length);
    expect((await manager.delete(`${ORG}/tasks/2/subtasks/${item.id}`)).status).toBe(200);
    expect((await aarav.post(`${ORG}/tasks/2/subtasks`).send({ title: '' })).status).toBe(400);
  });

  it('members comment; only the author edits; author or manager deletes; viewers cannot comment', async () => {
    const added = await meera.post(`${ORG}/tasks/2/comments`).send({ body: 'Is the DAO layer ready for the UI?' });
    expect(added.status).toBe(201);
    const comment = added.body.comments.at(-1);
    expect(comment).toMatchObject({ authorName: 'Meera Sen', body: 'Is the DAO layer ready for the UI?' });
    expect((await aarav.patch(`${ORG}/tasks/2/comments/${comment.id}`).send({ body: 'edited by someone else' })).status).toBe(403);
    expect((await manager.patch(`${ORG}/tasks/2/comments/${comment.id}`).send({ body: 'edited by the manager' })).status).toBe(403);
    expect((await meera.patch(`${ORG}/tasks/2/comments/${comment.id}`).send({ body: 'Is the DAO layer ready?' })).status).toBe(200);
    expect((await aarav.delete(`${ORG}/tasks/2/comments/${comment.id}`)).status).toBe(403);
    expect((await manager.delete(`${ORG}/tasks/2/comments/${comment.id}`)).status).toBe(200);
    // the assignee and the manager were notified about the comment
    const note = (await aarav.get('/api/notifications')).body.items.find((n: { title: string }) => n.title === 'New comment');
    expect(note.link).toBe('/tasks/2');

    await db.execute("UPDATE project_members SET role = 'VIEWER' WHERE project_id = 1 AND user_id = 6");
    const vikram = await demo.vikram();
    expect((await vikram.get(`${ORG}/tasks/2`)).status).toBe(200);
    expect((await vikram.post(`${ORG}/tasks/2/comments`).send({ body: 'I can only read' })).status).toBe(403);
    await db.execute("UPDATE project_members SET role = 'CONTRIBUTOR' WHERE project_id = 1 AND user_id = 6");
  });

  it('labels belong to a project and are managed by its manager', async () => {
    expect((await aarav.post(`${ORG}/projects/1/labels`).send({ name: 'urgent' })).status).toBe(403);
    const created = await manager.post(`${ORG}/projects/1/labels`).send({ name: 'urgent', color: 'rose' });
    expect(created.status).toBe(201);
    const label = created.body.labels.find((l: { name: string }) => l.name === 'urgent');
    expect(label.color).toBe('rose');
    expect((await manager.patch(`${ORG}/tasks/6`).send({ labelIds: [label.id] })).body.task.labels.map((l: { name: string }) => l.name)).toEqual(['urgent']);
    // a label of another project is never attached
    expect((await manager.patch(`${ORG}/tasks/6`).send({ labelIds: [6, label.id] })).body.task.labels.map((l: { id: number }) => l.id)).toEqual([label.id]);
    expect((await manager.delete(`${ORG}/projects/1/labels/${label.id}`)).status).toBe(200);
    expect((await taskOf(manager, 6)).labels).toEqual([]);
  });
});

describe('activity and search respect access', () => {
  it('project activity lists what happened and is closed to non-members', async () => {
    const items = (await manager.get(`${ORG}/projects/1/activity`)).body.items;
    expect(items.length).toBeGreaterThan(5);
    expect(items[0].summary).toEqual(expect.any(String));
    expect((await ishita.get(`${ORG}/projects/2/activity`)).status).toBe(200);
    expect((await kabir.get(`${ORG}/projects/1/activity`)).status).toBe(404);
  });

  it('global search returns only what the person may open', async () => {
    const asMember = (await ishita.get(`${ORG}/search?q=data`)).body;
    expect(asMember.tasks.map((t: { projectId: number }) => t.projectId).every((id: number) => id === 2 || id === 1)).toBe(true);
    const kabirSearch = (await kabir.get(`${ORG}/search?q=backend`)).body;
    expect(kabirSearch.tasks).toEqual([]); // "Backend Development" is in a project Kabir is not part of
    const managerSearch = (await manager.get(`${ORG}/search?q=backend`)).body;
    expect(managerSearch.tasks.map((t: { title: string }) => t.title)).toContain('Backend Development');
    expect((await manager.get(`${ORG}/search?q=vik`)).body.people.map((p: { fullName: string }) => p.fullName)).toEqual(['Vikram Singh']);
    expect((await manager.get(`${ORG}/search?q=a`)).status).toBe(400);
  });
});
