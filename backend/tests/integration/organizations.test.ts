/**
 * Organizations, workspaces, invitations, roles — and strict isolation between organizations.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Agent, agent, closeDatabase, db, demo, registerWithOrg, resetDatabase } from '../helpers';

let outsider: Agent; // administrator of a second, unrelated organization
let outsiderOrgId: number;

beforeAll(async () => {
  await resetDatabase();
  const other = await registerWithOrg('Olivia Outsider', 'olivia@other.example', 'Other Company');
  outsider = other.agent;
  outsiderOrgId = other.orgId;
});
afterAll(() => closeDatabase());

describe('isolation between organizations', () => {
  it('a non-member cannot open the organization or anything inside it by changing the id in the URL', async () => {
    const paths = [
      '/api/orgs/1',
      '/api/orgs/1/members',
      '/api/orgs/1/team',
      '/api/orgs/1/workspaces',
      '/api/orgs/1/dashboard',
      '/api/orgs/1/projects',
      '/api/orgs/1/projects/1',
      '/api/orgs/1/projects/1/tasks',
      '/api/orgs/1/tasks/2',
      '/api/orgs/1/conversations',
      '/api/orgs/1/conversations/1/messages',
      '/api/orgs/1/files',
      '/api/orgs/1/analytics/workload',
      '/api/orgs/1/allocation/tasks',
      '/api/orgs/1/search?q=campus',
    ];
    for (const path of paths) {
      const res = await outsider.get(path);
      expect(res.status, path).toBe(404);
    }
  });

  it('ids of another organization do not work through the own organization either', async () => {
    // project 1, task 2, conversation 1 and member 3 belong to organization 1
    const base = `/api/orgs/${outsiderOrgId}`;
    expect((await outsider.get(`${base}/projects/1`)).status).toBe(404);
    expect((await outsider.get(`${base}/projects/1/tasks`)).status).toBe(404);
    expect((await outsider.get(`${base}/tasks/2`)).status).toBe(404);
    expect((await outsider.post(`${base}/tasks/2/progress`).send({ progress: 99 })).status).toBe(404);
    expect((await outsider.delete(`${base}/tasks/2`)).status).toBe(404);
    expect((await outsider.get(`${base}/conversations/1/messages`)).status).toBe(404);
    expect((await outsider.post(`${base}/conversations/1/messages`).send({ body: 'hi' })).status).toBe(404);
    expect((await outsider.post(`${base}/conversations/direct`).send({ userId: 3 })).status).toBe(404);
    expect((await outsider.get(`${base}/team/3`)).status).toBe(404);
    expect((await outsider.post(`${base}/allocation/tasks/4/evaluate`).send({})).status).toBe(404);
    expect((await outsider.post(`${base}/analytics/what-if/run`).send({ scenario: 'DEADLINE_EARLIER', projectId: 1, daysEarlier: 3 })).status).toBe(404);
    // the data in organization 1 is untouched
    const task = await db.one<{ progress: number }>('SELECT progress FROM tasks WHERE task_id = 2');
    expect(task?.progress).toBe(35);
  });

  it('lists only the own organization and its own data', async () => {
    const mine = await outsider.get('/api/orgs');
    expect(mine.body.organizations.map((o: { name: string }) => o.name)).toEqual(['Other Company']);
    const projects = await outsider.get(`/api/orgs/${outsiderOrgId}/projects`);
    expect(projects.body.projects).toEqual([]);
    const team = await outsider.get(`/api/orgs/${outsiderOrgId}/team`);
    expect(team.body.members.map((m: { fullName: string }) => m.fullName)).toEqual(['Olivia Outsider']);
    const skills = await outsider.get(`/api/orgs/${outsiderOrgId}/skills`);
    expect(skills.body.skills).toEqual([]); // skills of organization 1 are not visible
  });

  it('the same project name may exist in two organizations but not twice in one', async () => {
    const ws = (await outsider.get(`/api/orgs/${outsiderOrgId}/workspaces`)).body.workspaces[0].id;
    const body = { name: 'Smart Campus Management System', startDate: '2026-12-01', deadline: '2026-12-31', workspaceId: ws };
    expect((await outsider.post(`/api/orgs/${outsiderOrgId}/projects`).send(body)).status).toBe(201);
    const again = await outsider.post(`/api/orgs/${outsiderOrgId}/projects`).send({ ...body, name: 'smart campus management system' });
    expect(again.status).toBe(409);
    expect(again.body.error.message).toBe("A project with the name 'smart campus management system' already exists.");
  });
});

describe('roles inside an organization', () => {
  it('only an administrator changes organization settings, roles and workspaces', async () => {
    const manager = await demo.manager();
    const member = await demo.aarav();
    expect((await manager.patch('/api/orgs/1').send({ name: 'Hacked' })).status).toBe(403);
    expect((await member.patch('/api/orgs/1/members/4').send({ role: 'ADMIN' })).status).toBe(403);
    expect((await manager.post('/api/orgs/1/workspaces').send({ name: 'Secret' })).status).toBe(403);
    expect((await member.put('/api/orgs/1/allocation/weights').send({ skill: 25, workload: 25, availability: 25, deadline: 25 })).status).toBe(403);
    expect((await member.get('/api/orgs/1/analytics/risk')).status).toBe(403);
    expect((await member.get('/api/orgs/1/allocation/tasks')).status).toBe(403);
    expect((await member.post('/api/orgs/1/projects').send({ name: 'X1', startDate: '2026-12-01', deadline: '2026-12-31', workspaceId: 1 })).status).toBe(403);

    const admin = await demo.admin();
    const updated = await admin.patch('/api/orgs/1').send({ description: 'Updated by admin', website: 'https://campus.example' });
    expect(updated.status).toBe(200);
    expect(updated.body.organization).toMatchObject({ description: 'Updated by admin', website: 'https://campus.example' });
  });

  it('role changes are applied and the last administrator is protected', async () => {
    const admin = await demo.admin();
    const promote = await admin.patch('/api/orgs/1/members/6').send({ role: 'PROJECT_MANAGER' });
    expect(promote.status).toBe(200);
    expect(promote.body.member.role).toBe('PROJECT_MANAGER');
    await admin.patch('/api/orgs/1/members/6').send({ role: 'TEAM_MEMBER' });

    const demote = await admin.patch('/api/orgs/1/members/1').send({ role: 'TEAM_MEMBER' });
    expect(demote.status).toBe(409);
    expect(demote.body.error.code).toBe('LAST_ADMIN');
    const self = await admin.patch('/api/orgs/1/members/1').send({ isActive: false });
    expect(self.status).toBe(400);
  });

  it('a deactivated member loses access to the organization immediately', async () => {
    const admin = await demo.admin();
    const ishita = await demo.ishita();
    expect((await ishita.get('/api/orgs/1/projects')).status).toBe(200);
    expect((await admin.patch('/api/orgs/1/members/8').send({ isActive: false })).status).toBe(200);
    expect((await ishita.get('/api/orgs/1/projects')).status).toBe(404);
    expect((await admin.patch('/api/orgs/1/members/8').send({ isActive: true })).status).toBe(200);
    expect((await ishita.get('/api/orgs/1/projects')).status).toBe(200);
  });
});

describe('workspaces', () => {
  it('members only see workspaces they belong to; administrators see all', async () => {
    const names = async (a: Agent) => (await a.get('/api/orgs/1/workspaces')).body.workspaces.map((w: { name: string }) => w.name);
    expect(await names(await demo.admin())).toEqual(['Product Engineering', 'Research and Analytics']);
    expect(await names(await demo.aarav())).toEqual(['Product Engineering']);
    expect(await names(await demo.kabir())).toEqual(['Research and Analytics']);
    // a project list filtered by a workspace the user is not in is refused
    expect((await (await demo.aarav()).get('/api/orgs/1/projects?workspaceId=2')).status).toBe(404);
  });

  it('create, rename, set members and delete with safety rules', async () => {
    const admin = await demo.admin();
    const created = await admin.post('/api/orgs/1/workspaces').send({ name: 'Design Lab', description: 'UI work', memberIds: [4, 8] });
    expect(created.status).toBe(201);
    const id = created.body.workspace.id;
    expect((await admin.post('/api/orgs/1/workspaces').send({ name: 'Design Lab' })).status).toBe(409);
    expect((await admin.patch(`/api/orgs/1/workspaces/${id}`).send({ name: 'Design Studio' })).body.workspace.name).toBe('Design Studio');
    const members = await admin.put(`/api/orgs/1/workspaces/${id}/members`).send({ userIds: [4, 9999] });
    expect(members.body.memberIds).toEqual([4]); // unknown users are ignored
    expect((await admin.delete('/api/orgs/1/workspaces/1')).body.error.code).toBe('DEFAULT_WORKSPACE');
    expect((await admin.delete('/api/orgs/1/workspaces/2')).body.error.code).toBe('WORKSPACE_NOT_EMPTY');
    expect((await admin.delete(`/api/orgs/1/workspaces/${id}`)).status).toBe(200);
  });
});

describe('invitations', () => {
  let inviteUrl: string;

  it('a manager may invite team members only; an administrator may invite any role', async () => {
    const manager = await demo.manager();
    const refused = await manager.post('/api/orgs/1/invitations').send({ email: 'boss@example.com', role: 'ADMIN' });
    expect(refused.status).toBe(403);
    const ok = await manager.post('/api/orgs/1/invitations').send({ email: 'New.Person@Example.com', role: 'TEAM_MEMBER', workspaceId: 1 });
    expect(ok.status).toBe(201);
    expect(ok.body.invitation).toMatchObject({ email: 'new.person@example.com', role: 'TEAM_MEMBER', state: 'PENDING', workspaceName: 'Product Engineering' });
    inviteUrl = ok.body.inviteUrl;
    expect(inviteUrl).toMatch(/^http:\/\/localhost:5173\/invite\/.{30,}$/);
    const already = await manager.post('/api/orgs/1/invitations').send({ email: 'aarav.patel@campus.edu', role: 'TEAM_MEMBER' });
    expect(already.status).toBe(409);
    expect(already.body.error.code).toBe('ALREADY_MEMBER');
    expect((await (await demo.aarav()).post('/api/orgs/1/invitations').send({ email: 'x@example.com' })).status).toBe(403);
  });

  it('only the token hash is stored and the public preview shows no secrets', async () => {
    const token = decodeURIComponent(inviteUrl.split('/invite/')[1]);
    const rows = await db.query<{ token_hash: string }>('SELECT token_hash FROM invitations');
    expect(rows.some((r) => r.token_hash === token)).toBe(false);
    const preview = await agent().get(`/api/invitations/${encodeURIComponent(token)}`);
    expect(preview.status).toBe(200);
    expect(preview.body.invitation).toMatchObject({ organizationName: 'Smart Campus Labs', email: 'new.person@example.com', role: 'TEAM_MEMBER', state: 'PENDING', accountExists: false });
    expect((await agent().get('/api/invitations/this-token-does-not-exist-000000')).status).toBe(404);
  });

  it('registration with the invitation joins the organization with the invited role', async () => {
    const token = decodeURIComponent(inviteUrl.split('/invite/')[1]);
    const wrongMail = await agent().post('/api/auth/register').send({ fullName: 'Wrong Mail', email: 'someone.else@example.com', password: 'Passw0rd!', inviteToken: token });
    expect(wrongMail.status).toBe(400);

    const a = agent();
    const res = await a.post('/api/auth/register').send({ fullName: 'New Person', email: 'new.person@example.com', password: 'Passw0rd!', inviteToken: token });
    expect(res.status).toBe(201);
    expect(res.body.organizations).toEqual([expect.objectContaining({ id: 1, role: 'TEAM_MEMBER' })]);
    expect((await a.get('/api/orgs/1/workspaces')).body.workspaces.map((w: { name: string }) => w.name)).toEqual(['Product Engineering']);

    const reuse = await agent().post('/api/auth/register').send({ fullName: 'Again', email: 'new.person2@example.com', password: 'Passw0rd!', inviteToken: token });
    expect(reuse.status).toBe(400); // an invitation works once

    // the inviter is told
    const manager = await demo.manager();
    const notes = await manager.get('/api/notifications');
    expect(notes.body.items.some((n: { title: string; message: string }) => n.title === 'Invitation accepted' && n.message.includes('New Person'))).toBe(true);
  });

  it('an existing user sees the invitation, and only the invited e-mail can accept it', async () => {
    const admin = await demo.admin();
    const inv = await admin.post('/api/orgs/1/invitations').send({ email: 'olivia@other.example', role: 'PROJECT_MANAGER' });
    expect(inv.status).toBe(201);
    const id = inv.body.invitation.id;
    const token = decodeURIComponent(inv.body.inviteUrl.split('/invite/')[1]);

    // another signed-in user cannot accept it, neither by id nor by token
    const solo = await registerWithOrg('Sam Solo', 'sam@solo.example', 'Solo Org');
    expect((await solo.agent.post(`/api/invitations/by-id/${id}/accept`)).status).toBe(404);
    expect((await solo.agent.post(`/api/invitations/${encodeURIComponent(token)}/accept`)).status).toBe(403);

    const mine = await outsider.get('/api/invitations/mine');
    expect(mine.body.invitations).toEqual([expect.objectContaining({ id, organizationName: 'Smart Campus Labs', role: 'PROJECT_MANAGER' })]);
    const accept = await outsider.post(`/api/invitations/by-id/${id}/accept`);
    expect(accept.status).toBe(200);
    const orgs = (await outsider.get('/api/orgs')).body.organizations;
    expect(orgs.map((o: { name: string; role: string }) => `${o.name}:${o.role}`).sort()).toEqual(['Other Company:ADMIN', 'Smart Campus Labs:PROJECT_MANAGER']);
    // membership gives access to the organization, but still not to projects the user is not part of
    expect((await outsider.get('/api/orgs/1/projects')).body.projects).toEqual([]);
    expect((await outsider.get('/api/orgs/1/projects/1')).status).toBe(404);
  });

  it('revoked and expired invitations cannot be used', async () => {
    const admin = await demo.admin();
    const revoked = await admin.post('/api/orgs/1/invitations').send({ email: 'revoked@example.com' });
    const revokedToken = decodeURIComponent(revoked.body.inviteUrl.split('/invite/')[1]);
    expect((await admin.delete(`/api/orgs/1/invitations/${revoked.body.invitation.id}`)).status).toBe(200);
    const r1 = await agent().post('/api/auth/register').send({ fullName: 'Revoked', email: 'revoked@example.com', password: 'Passw0rd!', inviteToken: revokedToken });
    expect(r1.status).toBe(400);

    const expired = await admin.post('/api/orgs/1/invitations').send({ email: 'late@example.com' });
    const expiredToken = decodeURIComponent(expired.body.inviteUrl.split('/invite/')[1]);
    await db.execute('UPDATE invitations SET expires_at = UTC_TIMESTAMP() - INTERVAL 1 DAY WHERE invitation_id = ?', [expired.body.invitation.id]);
    const preview = await agent().get(`/api/invitations/${encodeURIComponent(expiredToken)}`);
    expect(preview.body.invitation.state).toBe('EXPIRED');
    const r2 = await agent().post('/api/auth/register').send({ fullName: 'Late', email: 'late@example.com', password: 'Passw0rd!', inviteToken: expiredToken });
    expect(r2.status).toBe(400);

    const list = await admin.get('/api/orgs/1/invitations');
    const states = Object.fromEntries(list.body.invitations.map((i: { email: string; state: string }) => [i.email, i.state]));
    expect(states).toMatchObject({ 'revoked@example.com': 'REVOKED', 'late@example.com': 'EXPIRED', 'new.person@example.com': 'ACCEPTED' });
  });
});

describe('team, skills and availability', () => {
  it('lists members with skills and effective workload', async () => {
    const res = await (await demo.manager()).get('/api/orgs/1/team');
    const rohan = res.body.members.find((m: { fullName: string }) => m.fullName === 'Rohan Gupta');
    expect(rohan.role).toBe('TEAM_MEMBER');
    expect(rohan.workload.classification).toBe('MODERATE');
    expect(rohan.workload.score).toBeCloseTo(63.08, 10);
    expect(rohan.skills.map((s: { name: string }) => s.name).sort()).toEqual(['ML', 'MySQL', 'Python']);
    const priya = res.body.members.find((m: { fullName: string }) => m.fullName === 'Priya Sharma');
    expect(priya.workload).toBeNull(); // managers are not allocation candidates
  });

  it('saving a skill sets confidence to 1.0 + level x 0.7; members may only edit themselves', async () => {
    const aarav = await demo.aarav();
    const own = await aarav.put('/api/orgs/1/team/3/skills').send({ name: 'Docker', category: 'Infrastructure', level: 3 });
    expect(own.status).toBe(200);
    const docker = own.body.skills.find((s: { name: string }) => s.name === 'Docker');
    expect(docker).toMatchObject({ level: 3, category: 'Infrastructure' });
    expect(Number(docker.confidence)).toBeCloseTo(3.1, 10);
    expect((await aarav.put('/api/orgs/1/team/4/skills').send({ name: 'Docker', level: 5 })).status).toBe(403);
    expect((await aarav.put('/api/orgs/1/team/3/skills').send({ name: 'Docker', level: 9 })).status).toBe(400);

    const manager = await demo.manager();
    expect((await manager.put('/api/orgs/1/team/4/skills').send({ name: 'docker', level: 2 })).status).toBe(200);
    const skills = (await manager.get('/api/orgs/1/skills')).body.skills.filter((s: { name: string }) => s.name.toLowerCase() === 'docker');
    expect(skills).toHaveLength(1); // skill names are unique per organization, ignoring case
    expect((await manager.delete(`/api/orgs/1/team/4/skills/${skills[0].id}`)).status).toBe(200);
  });

  it('availability can be toggled by the member or a manager', async () => {
    const manager = await demo.manager();
    expect((await manager.put('/api/orgs/1/team/6/availability').send({ isAvailable: false })).body).toEqual({ userId: 6, isAvailable: false });
    const vikram = (await manager.get('/api/orgs/1/team')).body.members.find((m: { id: number }) => m.id === 6);
    expect(vikram.isAvailable).toBe(false);
    expect((await (await demo.aarav()).put('/api/orgs/1/team/6/availability').send({ isAvailable: true })).status).toBe(403);
    expect((await (await demo.vikram()).put('/api/orgs/1/team/6/availability').send({ isAvailable: true })).status).toBe(200);
  });
});
