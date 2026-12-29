/**
 * Smart allocation, workload, risk, skill gap, what-if, reports and dashboards through the API.
 *
 * The first block compares the live API (MySQL -> repositories -> ported engine) with the output
 * of the ORIGINAL Java services for the same data: scenario "legacy-seed-data" of the golden file
 * that tests/parity generates by running the untouched Java classes.
 */
import fs from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Agent, closeDatabase, db, demo, resetDatabase } from '../helpers';

const ORG = '/api/orgs/1';
let admin: Agent;
let manager: Agent;
let kabir: Agent;
let aarav: Agent;
let rohan: Agent;

interface GoldenCandidate { memberId: number; overallScore: number; skillMatch: number; workloadScore: number; availabilityScore: number; deadlineFit: number; handoffBonus: number; summaryReason: string }
interface GoldenScenario {
  name: string;
  today: string;
  tasks: { id: number; title: string; deadline: string }[];
  expected: {
    workload: { memberId: number; score: number; classification: string; explanation: string; activeCount: number }[];
    risk: { taskId: number; level: string; score: number; explanation: string }[];
    skillGap: { skillNames: string[]; memberNames: string[]; matrix: number[][]; missingSkills: string[]; underCapacitySkills: string[]; requiredSkillCounts: Record<string, number>; availableSkillProficientCounts: Record<string, number>; hasGaps: boolean };
    allocation: { taskId: number; recommendedMemberId: number; overallScore: number; skillScore: number; workloadScore: number; availabilityScore: number; deadlineScore: number; handoffBonus: number; detailedReason: string; candidates: GoldenCandidate[] }[];
  };
}
const golden = (JSON.parse(fs.readFileSync(path.join(__dirname, '../parity/golden/legacy-golden.json'), 'utf8')) as { scenarios: GoldenScenario[] }).scenarios.find((s) => s.name === 'legacy-seed-data') as GoldenScenario;

beforeAll(async () => {
  await resetDatabase();
  [admin, manager, kabir, aarav, rohan] = await Promise.all([demo.admin(), demo.manager(), demo.kabir(), demo.aarav(), demo.rohan()]);
});
afterAll(() => closeDatabase());

const dayDiff = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);

describe('live API results equal the original Java results for the same data', () => {
  it('the seeded project has the same tasks at the same distance from today as the Java scenario', async () => {
    const tasks = (await manager.get(`${ORG}/projects/1/tasks`)).body.tasks as { id: number; title: string; daysLeft: number }[];
    expect(tasks).toHaveLength(golden.tasks.length);
    for (const g of golden.tasks) {
      const live = tasks.find((t) => t.id === g.id);
      expect(live?.title).toBe(g.title);
      expect(live?.daysLeft, g.title).toBe(dayDiff(golden.today, g.deadline));
    }
  });

  it('smart allocation: every candidate score, the ranking and the explanation', async () => {
    for (const expected of golden.expected.allocation) {
      const res = await manager.post(`${ORG}/allocation/tasks/${expected.taskId}/evaluate`).send({ pool: 'PROJECT' });
      expect(res.status).toBe(200);
      const rec = res.body.recommendation;
      expect(rec.recommendedMemberId, `task ${expected.taskId}`).toBe(expected.recommendedMemberId);
      expect(rec.overallScore).toBe(expected.overallScore);
      expect([rec.skillScore, rec.workloadScore, rec.availabilityScore, rec.deadlineScore, rec.handoffBonus]).toEqual([expected.skillScore, expected.workloadScore, expected.availabilityScore, expected.deadlineScore, expected.handoffBonus]);
      expect(rec.detailedReason).toBe(expected.detailedReason);
      expect(rec.candidates.map((c: GoldenCandidate) => c.memberId)).toEqual(expected.candidates.map((c) => c.memberId));
      rec.candidates.forEach((c: GoldenCandidate, i: number) => {
        const g = expected.candidates[i];
        expect([c.overallScore, c.skillMatch, c.workloadScore, c.availabilityScore, c.deadlineFit, c.handoffBonus, c.summaryReason], `task ${expected.taskId}, member ${g.memberId}`).toEqual([
          g.overallScore,
          g.skillMatch,
          g.workloadScore,
          g.availabilityScore,
          g.deadlineFit,
          g.handoffBonus,
          g.summaryReason,
        ]);
      });
      expect(res.body.weights).toEqual({ skill: 0.4, workload: 0.25, availability: 0.2, deadline: 0.15 });
    }
  });

  it('workload: score, class, task count and explanation of every team member', async () => {
    const members = (await manager.get(`${ORG}/analytics/workload?projectId=1`)).body.members as { memberId: number; score: number; classification: string; activeTaskCount: number; explanation: string }[];
    expect(members.map((m) => m.memberId).sort()).toEqual(golden.expected.workload.map((w) => w.memberId).sort());
    for (const g of golden.expected.workload) {
      const live = members.find((m) => m.memberId === g.memberId);
      expect([live?.score, live?.classification, live?.activeTaskCount, live?.explanation]).toEqual([g.score, g.classification, g.activeCount, g.explanation]);
    }
  });

  it('deadline risk: level, score and explanation of every task', async () => {
    const items = (await manager.get(`${ORG}/analytics/risk?projectId=1&includeCompleted=true`)).body.items as { taskId: number; riskLevel: string; riskScore: number; explanation: string }[];
    expect(items.map((i) => i.taskId)).toEqual(golden.expected.risk.map((r) => r.taskId)); // same order: highest risk first
    for (const g of golden.expected.risk) {
      const live = items.find((i) => i.taskId === g.taskId);
      expect([live?.riskLevel, live?.riskScore, live?.explanation]).toEqual([g.level, g.score, g.explanation]);
    }
  });

  it('skill gap: matrix, demand, supply and gaps', async () => {
    const report = (await manager.get(`${ORG}/analytics/skill-gap?projectId=1&pool=PROJECT`)).body.report;
    const g = golden.expected.skillGap;
    expect(report.skillNames).toEqual(g.skillNames);
    expect(report.memberNames).toEqual(g.memberNames);
    expect(report.skillMatrix).toEqual(g.matrix);
    expect(report.requiredSkillCounts).toEqual(g.requiredSkillCounts);
    expect(report.availableSkillProficientCounts).toEqual(g.availableSkillProficientCounts);
    expect([report.missingSkills, report.underCapacitySkills, report.hasGaps]).toEqual([g.missingSkills, g.underCapacitySkills, g.hasGaps]);
  });
});

describe('smart allocation workflow', () => {
  it('lists open tasks of managed projects, unassigned first', async () => {
    const tasks = (await manager.get(`${ORG}/allocation/tasks`)).body.tasks as { id: number; unassigned: boolean; projectId: number }[];
    expect(tasks.every((t) => t.projectId === 1)).toBe(true);
    expect(tasks.map((t) => t.id)).toEqual([6, 4, 5, 7, 8, 2, 3]);
    expect(tasks.slice(0, 3).every((t) => t.unassigned)).toBe(true);
    const all = (await admin.get(`${ORG}/allocation/tasks`)).body.tasks as { projectId: number }[];
    expect(new Set(all.map((t) => t.projectId))).toEqual(new Set([1, 2]));
    expect((await kabir.get(`${ORG}/allocation/tasks?projectId=1`)).body.tasks).toEqual([]);
  });

  it('team members cannot use smart allocation; a manager cannot evaluate another manager\'s task', async () => {
    expect((await aarav.get(`${ORG}/allocation/tasks`)).status).toBe(403);
    expect((await aarav.post(`${ORG}/allocation/tasks/6/evaluate`).send({})).status).toBe(403);
    expect((await aarav.post(`${ORG}/allocation/tasks/6/approve`).send({})).status).toBe(403);
    expect((await kabir.post(`${ORG}/allocation/tasks/6/evaluate`).send({})).status).toBe(404);
    expect((await kabir.post(`${ORG}/allocation/tasks/6/approve`).send({})).status).toBe(404);
  });

  it('evaluating never assigns anything', async () => {
    const res = await manager.post(`${ORG}/allocation/tasks/6/evaluate`).send({});
    expect(res.status).toBe(200);
    expect(res.body.pool).toBe('ORGANIZATION');
    expect(res.body.recommendation.recommendedMemberName).toBe('Vikram Singh');
    // organization pool: Ishita (not on the project) is a candidate as well and flagged
    const ishita = res.body.recommendation.candidates.find((c: { fullName: string }) => c.fullName === 'Ishita Rao');
    expect(ishita.inProject).toBe(false);
    expect((await manager.get(`${ORG}/tasks/6`)).body.task.assignedUserId).toBeNull();
    const decisions = await db.one<{ n: number }>('SELECT COUNT(*) AS n FROM allocation_decisions');
    expect(decisions?.n).toBe(0);
  });

  it('approving assigns the task and stores the decision with scores, weights and candidates', async () => {
    const res = await manager.post(`${ORG}/allocation/tasks/6/approve`).send({ pool: 'PROJECT', note: 'Cloud specialist' });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ overridden: false, chosen: { fullName: 'Vikram Singh' } });
    expect(res.body.task).toMatchObject({ id: 6, assignedUserId: 6, assignedUserName: 'Vikram Singh' });

    const history = (await manager.get(`${ORG}/tasks/6`)).body.assignments[0];
    expect(history).toMatchObject({ userId: 6, isActive: true });
    expect(history.score).toBeCloseTo(res.body.chosen.overallScore, 2);
    expect(history.reason).toMatch(/^Recommended Member: Vikram Singh/);

    const decision = (await manager.get(`${ORG}/allocation/decisions`)).body.items[0];
    expect(decision).toMatchObject({ taskId: 6, decision: 'APPROVED', recommendedUserName: 'Vikram Singh', chosenUserName: 'Vikram Singh', decidedByName: 'Priya Sharma', note: 'Cloud specialist' });
    expect(decision.weights).toEqual({ skill: 0.4, workload: 0.25, availability: 0.2, deadline: 0.15 });
    expect(decision.candidates).toHaveLength(4);
    expect(decision.candidates[0]).toMatchObject({ fullName: 'Vikram Singh', skillMatch: 100 });
    // the assignee is told
    const vikram = await demo.vikram();
    expect((await vikram.get('/api/notifications')).body.items[0]).toMatchObject({ type: 'ASSIGNMENT', link: '/tasks/6' });
  });

  it('a manager may choose another candidate (override) or reject; both are recorded', async () => {
    const override = await manager.post(`${ORG}/allocation/tasks/5/approve`).send({ pool: 'PROJECT', userId: 3 });
    expect(override.status).toBe(200);
    expect(override.body.overridden).toBe(true);
    expect(override.body.task.assignedUserName).toBe('Aarav Patel');

    const outside = await manager.post(`${ORG}/allocation/tasks/4/approve`).send({ pool: 'PROJECT', userId: 8 });
    expect(outside.status).toBe(400); // Ishita is not a candidate in the project pool
    expect(outside.body.error.message).toBe('The selected person is not one of the evaluated candidates.');

    const reject = await manager.post(`${ORG}/allocation/tasks/4/reject`).send({ note: 'Wait for the backend' });
    expect(reject.status).toBe(200);
    expect((await manager.get(`${ORG}/tasks/4`)).body.task.assignedUserId).toBeNull();
    const items = (await manager.get(`${ORG}/allocation/decisions`)).body.items;
    expect(items.map((d: { taskId: number; decision: string }) => [d.taskId, d.decision])).toEqual([
      [4, 'REJECTED'],
      [5, 'APPROVED'],
      [6, 'APPROVED'],
    ]);
    expect(items[0]).toMatchObject({ chosenUserName: null, note: 'Wait for the backend' });
    // decision history of another manager's project is not visible
    expect((await kabir.get(`${ORG}/allocation/decisions`)).body.items).toEqual([]);
  });

  it('weights: readable by everyone, changeable only by an administrator, must add up to 100', async () => {
    expect((await aarav.get(`${ORG}/allocation/weights`)).body.percentages).toEqual({ skill: 40, workload: 25, availability: 20, deadline: 15 });
    expect((await manager.put(`${ORG}/allocation/weights`).send({ skill: 25, workload: 25, availability: 25, deadline: 25 })).status).toBe(403);
    const wrong = await admin.put(`${ORG}/allocation/weights`).send({ skill: 40, workload: 30, availability: 20, deadline: 15 });
    expect(wrong.status).toBe(400);
    expect(wrong.body.error.message).toBe('Weights must sum exactly to 100%. Current sum: 105%');
    expect((await admin.put(`${ORG}/allocation/weights`).send({ skill: -10, workload: 60, availability: 30, deadline: 20 })).status).toBe(400);

    const before = (await manager.post(`${ORG}/allocation/tasks/4/evaluate`).send({ pool: 'PROJECT' })).body.recommendation.candidates[0];
    const saved = await admin.put(`${ORG}/allocation/weights`).send({ skill: 10, workload: 60, availability: 20, deadline: 10 });
    expect(saved.status).toBe(200);
    expect(saved.body.weights).toEqual({ skill: 0.1, workload: 0.6, availability: 0.2, deadline: 0.1 });
    const after = (await manager.post(`${ORG}/allocation/tasks/4/evaluate`).send({ pool: 'PROJECT' })).body;
    expect(after.weights).toEqual({ skill: 0.1, workload: 0.6, availability: 0.2, deadline: 0.1 });
    const same = after.recommendation.candidates.find((c: { memberId: number }) => c.memberId === before.memberId);
    const expected = Math.min(100, same.skillMatch * 0.1 + same.workloadScore * 0.6 + same.availabilityScore * 0.2 + same.deadlineFit * 0.1 + same.handoffBonus);
    expect(same.overallScore).toBeCloseTo(expected, 9);
    await admin.put(`${ORG}/allocation/weights`).send({ skill: 40, workload: 25, availability: 20, deadline: 15 });
  });

  it('reallocation checks list assigned tasks whose trigger fired, with a recommendation', async () => {
    // Rohan's task 7 is due in 2 days at 20 % -> "Imminent deadline with low progress"
    const first = (await manager.get(`${ORG}/allocation/reallocation?pool=PROJECT`)).body.suggestions as { task: { id: number }; triggers: string[]; recommendation: { detailedReason: string } }[];
    const task7 = first.find((s) => s.task.id === 7);
    expect(task7?.triggers).toContain('Imminent deadline with low progress');
    expect(task7?.recommendation.detailedReason).toMatch(/^\[PREDICTIVE REALLOCATION TRIGGERED: /);

    // marking the assignee unavailable adds a trigger for every open task they own
    await manager.put(`${ORG}/team/5/availability`).send({ isAvailable: false });
    const second = (await manager.get(`${ORG}/allocation/reallocation?pool=PROJECT`)).body.suggestions as { task: { id: number }; triggers: string[]; hints: { topIsUnavailable: boolean; nextBestAvailable: { fullName: string } | null } }[];
    const ids = second.filter((s) => s.triggers.includes('Rohan Gupta unavailable')).map((s) => s.task.id).sort();
    expect(ids).toEqual([7, 8]);
    const hinted = second.find((s) => s.task.id === 8);
    // documented limitation L2: an unavailable person can still rank first; the hint names the next available one
    if (hinted?.hints.topIsUnavailable) expect(hinted.hints.nextBestAvailable).not.toBeNull();
    await manager.put(`${ORG}/team/5/availability`).send({ isAvailable: true });
  });
});

describe('analytics access', () => {
  it('a team member sees only their own workload; risk and skill gap are for managers', async () => {
    const mine = (await rohan.get(`${ORG}/analytics/workload`)).body;
    expect(mine.scope).toBe('SELF');
    expect(mine.members.map((m: { fullName: string }) => m.fullName)).toEqual(['Rohan Gupta']);
    expect(mine.members[0].tasks.map((t: { title: string }) => t.title).sort()).toEqual(['ML Grade Predictor Module', 'Python Data Pipeline']);
    expect((await rohan.get(`${ORG}/analytics/risk`)).status).toBe(403);
    expect((await rohan.get(`${ORG}/analytics/skill-gap?projectId=1`)).status).toBe(403);
    expect((await rohan.post(`${ORG}/analytics/what-if/run`).send({ scenario: 'DEADLINE_EARLIER', projectId: 1, daysEarlier: 3 })).status).toBe(403);
    // the team directory shows a member their own workload only
    const team = (await rohan.get(`${ORG}/team`)).body.members as { id: number; workload: unknown }[];
    expect(team.filter((m) => m.workload !== null).map((m) => m.id)).toEqual([5]);
    expect((await rohan.get(`${ORG}/team/3`)).body.workload).toBeNull();
  });

  it('a manager sees risk only for the projects they manage; task titles of other projects stay hidden in workload', async () => {
    const risk = (await manager.get(`${ORG}/analytics/risk`)).body;
    expect(new Set(risk.items.map((i: { projectId: number }) => i.projectId))).toEqual(new Set([1]));
    expect(risk.summary.total).toBe(risk.items.length);
    expect((await manager.get(`${ORG}/analytics/risk?projectId=2`)).status).toBe(404);
    expect((await manager.get(`${ORG}/analytics/skill-gap?projectId=2`)).status).toBe(404);
    expect((await manager.get(`${ORG}/analytics/skill-gap`)).status).toBe(400);

    // Kabir manages project 2. Rohan is on both projects; his project 1 tasks appear without their titles.
    const workload = (await kabir.get(`${ORG}/analytics/workload`)).body;
    expect(workload.scope).toBe('TEAM');
    const rohanRow = workload.members.find((m: { fullName: string }) => m.fullName === 'Rohan Gupta');
    expect(rohanRow.score).toBeCloseTo(63.08, 2);
    expect(rohanRow.tasks.map((t: { title: string; taskId: number | null }) => [t.title, t.taskId])).toEqual([
      ['Task in another project', null],
      ['Task in another project', null],
    ]);
  });
});

describe('what-if simulation', () => {
  const snapshot = async () => JSON.stringify(await db.query('SELECT task_id, deadline, status, progress, assigned_to_user_id FROM tasks ORDER BY task_id'));

  it('running a scenario changes nothing in the database', async () => {
    const before = await snapshot();
    const delay = await manager.post(`${ORG}/analytics/what-if/run`).send({ scenario: 'TASK_DELAY', projectId: 1, taskId: 2, delayDays: 5 });
    expect(delay.status).toBe(200);
    expect(delay.body.result.scenarioDescription).toMatch(/Backend Development/);
    // task 4 depends on task 2 and task 5 on task 4: both move with it
    expect(delay.body.changes.taskDeadlines.map((c: { taskId: number }) => c.taskId).sort()).toEqual([2, 4, 5]);
    expect(delay.body.applicable).toBe(true);

    const absent = await manager.post(`${ORG}/analytics/what-if/run`).send({ scenario: 'MEMBER_UNAVAILABLE', projectId: 1, userId: 5 });
    expect(absent.status).toBe(200);
    expect(absent.body.changes.availability).toEqual([{ userId: 5, fullName: 'Rohan Gupta', available: false }]);
    expect(absent.body.result.affectedTasks.length).toBe(2);
    expect(absent.body.result.suggestedReallocations.length).toBe(2);

    const urgent = await manager.post(`${ORG}/analytics/what-if/run`).send({ scenario: 'NEW_TASK', projectId: 1, task: { title: 'Hotfix login', priority: 'HIGH', estimatedHours: 6, requiredSkills: [{ name: 'Java', level: 4 }] } });
    expect(urgent.status).toBe(200);
    expect(urgent.body.changes.newTask.title).toBe('Hotfix login');
    expect(urgent.body.result.suggestedReallocations[0].recommendedMemberName).toEqual(expect.any(String));

    const earlier = await manager.post(`${ORG}/analytics/what-if/run`).send({ scenario: 'DEADLINE_EARLIER', projectId: 1, daysEarlier: 30 });
    expect(earlier.status).toBe(200);
    expect(earlier.body.changes.projectDeadline.to < earlier.body.changes.projectDeadline.from).toBe(true);
    expect(earlier.body.result.newRisks.length).toBeGreaterThan(0);

    expect(await snapshot()).toBe(before);
    expect((await db.one<{ a: number }>('SELECT is_available AS a FROM users WHERE user_id = 5'))?.a).toBe(1);
  });

  it('applying a scenario commits exactly the simulated changes', async () => {
    const run = (await manager.post(`${ORG}/analytics/what-if/run`).send({ scenario: 'TASK_DELAY', projectId: 1, taskId: 2, delayDays: 3 })).body;
    const applied = await manager.post(`${ORG}/analytics/what-if/apply`).send({ scenario: 'TASK_DELAY', projectId: 1, taskId: 2, delayDays: 3 });
    expect(applied.status).toBe(200);
    expect(applied.body.applied).toBe(true);
    for (const change of run.changes.taskDeadlines as { taskId: number; to: string }[]) {
      expect((await manager.get(`${ORG}/tasks/${change.taskId}`)).body.task.deadline).toBe(change.to);
    }
    const created = await manager.post(`${ORG}/analytics/what-if/apply`).send({ scenario: 'NEW_TASK', projectId: 1, task: { title: 'Hotfix login', priority: 'HIGH', estimatedHours: 6 } });
    expect(created.body.createdTaskId).toEqual(expect.any(Number));
    expect((await manager.get(`${ORG}/tasks/${created.body.createdTaskId}`)).body.task).toMatchObject({ title: 'Hotfix login', assignedUserId: null, status: 'NOT_STARTED' });
  });

  it('validates the scenario and the project', async () => {
    expect((await manager.post(`${ORG}/analytics/what-if/run`).send({ scenario: 'TASK_DELAY', projectId: 1, taskId: 2, delayDays: 0 })).status).toBe(400);
    expect((await manager.post(`${ORG}/analytics/what-if/run`).send({ scenario: 'UNKNOWN', projectId: 1 })).status).toBe(400);
    expect((await manager.post(`${ORG}/analytics/what-if/run`).send({ scenario: 'DEADLINE_EARLIER', projectId: 2, daysEarlier: 3 })).status).toBe(404);
    expect((await manager.post(`${ORG}/analytics/what-if/run`).send({ scenario: 'MEMBER_UNAVAILABLE', projectId: 1, userId: 2 })).status).toBe(404); // a manager is not a team member
  });
});

describe('reports and export', () => {
  it('generates the five reports in the original layout', async () => {
    const summary = (await manager.get(`${ORG}/projects/1/reports/summary`)).body.report;
    expect(summary.title).toBe('Project Summary');
    expect(summary.text).toContain(' PROJECT SUMMARY: SMART CAMPUS MANAGEMENT SYSTEM');
    expect(summary.text).toContain('Manager:          Priya Sharma');
    expect(summary.text).toContain('--- TASK BREAKDOWN ---');
    expect(summary.filename).toBe('smart-campus-management-system-summary-report.txt');
    for (const type of ['workload', 'task-status', 'risk', 'skill-gap']) {
      const res = await manager.get(`${ORG}/projects/1/reports/${type}`);
      expect(res.status, type).toBe(200);
      expect(res.body.report.text.length).toBeGreaterThan(200);
      expect(res.body.report.text).toMatch(/Generated: \d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}/);
    }
    expect((await manager.get(`${ORG}/projects/1/reports/nonsense`)).status).toBe(400);
  });

  it('downloads a report as a text file and the project as JSON; only managers of the project may', async () => {
    const download = await manager.get(`${ORG}/projects/1/reports/risk?download=1`);
    expect(download.status).toBe(200);
    expect(download.headers['content-type']).toMatch(/^text\/plain/);
    expect(download.headers['content-disposition']).toBe('attachment; filename="smart-campus-management-system-risk-report.txt"');
    const exported = await manager.get(`${ORG}/projects/1/export`);
    expect(exported.headers['content-disposition']).toBe('attachment; filename="project-1-export.json"');
    const data = JSON.parse(exported.text);
    expect(data.project.name).toBe('Smart Campus Management System');
    expect(data.tasks.length).toBeGreaterThanOrEqual(8);
    expect(JSON.stringify(data)).not.toMatch(/password/i);
    expect((await aarav.get(`${ORG}/projects/1/reports/summary`)).status).toBe(403);
    expect((await aarav.get(`${ORG}/projects/1/export`)).status).toBe(403);
    expect((await kabir.get(`${ORG}/projects/1/export`)).status).toBe(404);
  });
});

describe('dashboards by role', () => {
  it('administrator: organization totals plus the delivery picture of every project', async () => {
    const d = (await admin.get(`${ORG}/dashboard`)).body;
    expect(d.role).toBe('ADMIN');
    expect(d.admin.totals).toMatchObject({ users: 8, administrators: 1, projectManagers: 2, teamMembers: 5, workspaces: 2, projects: 2 });
    expect(d.admin.platform).toMatchObject({ organizations: 1 });
    expect(d.manager.totals.projects).toBe(2);
    expect(d.member).toBeUndefined();
  });

  it('project manager: only the projects they manage', async () => {
    const d = (await kabir.get(`${ORG}/dashboard`)).body;
    expect(d.role).toBe('PROJECT_MANAGER');
    expect(d.admin).toBeUndefined();
    expect(d.manager.projects.map((p: { name: string }) => p.name)).toEqual(['Library Analytics Portal']);
    expect(d.manager.totals).toMatchObject({ projects: 1, tasks: 4, completed: 0 });
    expect(d.manager.upcomingDeadlines.every((t: { projectName: string }) => t.projectName === 'Library Analytics Portal')).toBe(true);
    expect(d.manager.recommendations.length).toBeGreaterThan(0);
    expect(d.manager.activity.every((a: { projectId: number }) => a.projectId === 2)).toBe(true);
  });

  it('team member: own tasks, workload, notifications and conversations', async () => {
    const d = (await rohan.get(`${ORG}/dashboard`)).body;
    expect(d.role).toBe('TEAM_MEMBER');
    expect(d.manager).toBeUndefined();
    expect(d.member.totals).toMatchObject({ assigned: 2, open: 2, completed: 0 });
    expect(d.member.myTasks.map((t: { id: number }) => t.id).sort()).toEqual([7, 8]);
    expect(d.member.workload.score).toBeCloseTo(63.08, 2);
    expect(Array.isArray(d.member.notifications)).toBe(true);
    expect(Array.isArray(d.member.conversations)).toBe(true);
  });
});
