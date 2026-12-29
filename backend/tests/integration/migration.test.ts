/**
 * Database migration: an existing database of the Java desktop application is upgraded in place
 * without losing data, and its plain-text passwords become bcrypt hashes.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { runMigrations } from '../../src/config/migrations';
import { seedDatabase } from '../../src/scripts/seed';
import { agent, closeDatabase, db, loadLegacyDatabase, resetDatabase } from '../helpers';

const count = async (table: string) => (await db.one<{ n: number }>(`SELECT COUNT(*) AS n FROM ${table}`))?.n ?? -1;
const LEGACY_TABLES = ['users', 'projects', 'project_members', 'skills', 'member_skills', 'tasks', 'task_skills', 'task_dependencies', 'task_assignments', 'notifications', 'collaboration_history'];

describe('upgrade of a legacy database (original schema.sql + sample_data.sql)', () => {
  const before: Record<string, number> = {};

  beforeAll(async () => {
    await loadLegacyDatabase();
    for (const table of LEGACY_TABLES) before[table] = await count(table);
  });
  afterAll(() => closeDatabase());

  it('starts from the original 11 tables with plain-text passwords', async () => {
    const tables = await db.query('SELECT table_name FROM information_schema.tables WHERE table_schema = DATABASE()');
    expect(tables).toHaveLength(11);
    const admin = await db.one<{ password_hash: string }>("SELECT password_hash FROM users WHERE username = 'admin'");
    expect(admin?.password_hash).toBe('admin123');
  });

  it('applies both migrations and secures the passwords', async () => {
    const report = await runMigrations();
    expect(report.applied).toEqual(['001_legacy_baseline.sql', '002_web_platform.sql']);
    expect(report.hashedLegacyPasswords).toBe(6);
  });

  it('keeps every legacy row (only the project manager is added as a project member)', async () => {
    for (const table of LEGACY_TABLES) {
      const expected = table === 'project_members' ? before[table] + 1 : before[table];
      expect(await count(table), table).toBe(expected);
    }
    const task = await db.one('SELECT title, priority, complexity, estimated_hours, progress, status, deadline, assigned_to_user_id FROM tasks WHERE task_id = 7');
    expect(task).toEqual({ title: 'ML Grade Predictor Module', priority: 'HIGH', complexity: 5, estimated_hours: 40, progress: 20, status: 'IN_PROGRESS', deadline: '2026-10-20', assigned_to_user_id: 5 });
  });

  it('wraps the legacy data in a default organization and workspace with the original roles', async () => {
    const org = await db.one<{ organization_id: number; name: string }>('SELECT organization_id, name FROM organizations');
    expect(org?.name).toBe('Default Organization');
    const roles = await db.query<{ user_id: number; role: string }>('SELECT user_id, role FROM organization_members ORDER BY user_id');
    expect(roles.map((r) => r.role)).toEqual(['ADMIN', 'PROJECT_MANAGER', 'TEAM_MEMBER', 'TEAM_MEMBER', 'TEAM_MEMBER', 'TEAM_MEMBER']);
    const project = await db.one('SELECT organization_id, workspace_id, manager_id FROM projects WHERE project_id = 1');
    expect(project).toEqual({ organization_id: org?.organization_id, workspace_id: 1, manager_id: 2 });
    expect(await count('allocation_settings')).toBe(1);
    const weights = await db.one('SELECT weight_skill, weight_workload, weight_availability, weight_deadline FROM allocation_settings');
    expect(weights).toEqual({ weight_skill: 0.4, weight_workload: 0.25, weight_availability: 0.2, weight_deadline: 0.15 });
  });

  it('no password is stored in plain text any more and the old logins still work', async () => {
    const rows = await db.query<{ password_hash: string }>('SELECT password_hash FROM users');
    expect(rows.every((r) => /^\$2[aby]\$\d{2}\$.{53}$/.test(r.password_hash))).toBe(true);
    const login = await agent().post('/api/auth/login').send({ identifier: 'admin', password: 'admin123' });
    expect(login.status).toBe(200);
    expect(login.body.organizations).toEqual([expect.objectContaining({ name: 'Default Organization', role: 'ADMIN' })]);
    expect((await agent().post('/api/auth/login').send({ identifier: 'aarav', password: 'aarav123' })).status).toBe(200);
  });

  it('the migrated data is usable through the API', async () => {
    const a = agent();
    await a.post('/api/auth/login').send({ identifier: 'manager', password: 'manager123' });
    const tasks = await a.get('/api/orgs/1/projects/1/tasks');
    expect(tasks.status).toBe(200);
    expect(tasks.body.tasks).toHaveLength(8);
    const api = tasks.body.tasks.find((t: { id: number }) => t.id === 4);
    expect(api.requiredSkills.map((s: { name: string; level: number }) => `${s.name}:${s.level}`)).toEqual(['Java:4', 'Testing:3']);
    expect(api.prerequisiteIds).toEqual([2, 3]);
  });

  it('running the migration again changes nothing, and the seed refuses to overwrite existing data', async () => {
    const again = await runMigrations();
    expect(again.applied).toEqual([]);
    expect(again.hashedLegacyPasswords).toBe(0);
    expect(await seedDatabase()).toBe(false);
    expect(await count('users')).toBe(before.users);
  });
});

describe('demo data', () => {
  beforeAll(() => resetDatabase({ seed: false }));
  afterAll(() => closeDatabase());

  it("counts every date from the application's today, not from the clock of the MySQL server", async () => {
    expect(await seedDatabase(undefined, '2030-06-15')).toBe(true);
    const project = await db.one<{ startDate: string; deadline: string }>('SELECT start_date AS startDate, deadline FROM projects WHERE project_id = 1');
    expect(project).toEqual({ startDate: '2030-06-10', deadline: '2030-07-25' }); // 5 days ago, in 40 days
    const tasks = await db.query<{ id: number; deadline: string }>('SELECT task_id AS id, deadline FROM tasks WHERE task_id IN (6, 7) ORDER BY task_id');
    expect(tasks).toEqual([
      { id: 6, deadline: '2030-06-23' }, // in 8 days
      { id: 7, deadline: '2030-06-17' }, // in 2 days
    ]);
  });
});
