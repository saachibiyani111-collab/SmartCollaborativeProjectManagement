/**
 * GitHub integration, end to end against a local stand-in for GitHub (tests/mocks/github-mock.ts):
 * OAuth web flow with state and PKCE, encrypted token storage, repositories, commits, pull
 * requests, branches, links to tasks, permissions and failure handling.
 *
 * These tests prove that the application follows the GitHub protocol as documented. They do not
 * prove a connection to the real github.com; that needs an OAuth App (see docs/GITHUB_SETUP.md).
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { encryptSecret } from '../../src/utils/crypto';
import { Agent, agent as visitor, closeDatabase, db, demo, env, registerWithOrg, resetDatabase } from '../helpers';
import { GithubMock, startGithubMock } from '../mocks/github-mock';

const ORG = '/api/orgs/1';
const APP = 'http://localhost:5173';
const REPO = 'smart-campus/campus-management';
let mock: GithubMock;
let manager: Agent; // user 2, manager of project 1
let aarav: Agent; // contributor in project 1
let kabir: Agent; // manager of project 2, not in project 1
let admin: Agent;

const location = (res: { headers: Record<string, string> }) => new URL(res.headers.location);
const stateCookieOf = (res: { headers: Record<string, unknown> }) => ((res.headers['set-cookie'] as string[] | undefined) ?? []).find((c) => c.startsWith('scpm_gh_state=')) ?? '';

/** Plays the part of the browser: start at the application, "approve" at GitHub, come back with the code. */
async function approveAtGithub(who: Agent, returnTo?: string) {
  const start = await who.get(`/api/github/oauth/start${returnTo ? `?returnTo=${encodeURIComponent(returnTo)}` : ''}`);
  expect(start.status).toBe(302);
  const consent = await fetch(start.headers.location, { redirect: 'manual' });
  expect(consent.status).toBe(302);
  const back = new URL(consent.headers.get('location') as string);
  return { start, code: back.searchParams.get('code') as string, state: back.searchParams.get('state') as string, callbackPath: `${back.pathname}${back.search}` };
}
async function connect(who: Agent, returnTo?: string) {
  const { callbackPath } = await approveAtGithub(who, returnTo);
  return who.get(callbackPath);
}
const storedToken = async (userId: number) => (await db.one<{ token: string }>('SELECT access_token_enc AS token FROM github_integrations WHERE user_id = ?', [userId]))?.token ?? null;

beforeAll(async () => {
  await resetDatabase();
  mock = await startGithubMock(45731);
  [manager, aarav, kabir, admin] = await Promise.all([demo.manager(), demo.aarav(), demo.kabir(), demo.admin()]);
});

afterAll(async () => {
  await mock.close();
  await closeDatabase();
});

beforeEach(() => mock.reset());

describe('connection status', () => {
  it('needs a session', async () => {
    expect((await visitor().get('/api/github/status')).status).toBe(401);
    expect((await visitor().get('/api/github/repos')).status).toBe(401);
    expect((await visitor().get('/api/github/oauth/start')).status).toBe(401);
    expect((await visitor().delete('/api/github/connection')).status).toBe(401);
  });

  it('reports that nothing is connected yet, and where GitHub has to send people back', async () => {
    const res = await manager.get('/api/github/status');
    expect(res.body).toMatchObject({
      configured: true,
      connected: false,
      login: null,
      missing: [],
      callbackUrl: 'http://localhost:5000/api/github/oauth/callback',
      homepageUrl: APP,
      requestedScope: 'read:user repo',
      webUrl: 'http://127.0.0.1:45731',
      setupHint: null,
    });
    expect((await manager.get('/api/github/repos')).body.error).toMatchObject({ code: 'GITHUB_NOT_CONNECTED', message: 'Connect your GitHub account first.' });
  });

  it('names exactly which settings are missing when the server is not configured', async () => {
    const saved = { id: env.GITHUB_CLIENT_ID, secret: env.GITHUB_CLIENT_SECRET };
    try {
      env.GITHUB_CLIENT_SECRET = undefined;
      const partly = (await manager.get('/api/github/status')).body;
      expect(partly).toMatchObject({ configured: false, connected: false, missing: ['GITHUB_CLIENT_SECRET'] });
      expect(partly.setupHint).toBe('Create a GitHub OAuth App with the callback URL http://localhost:5000/api/github/oauth/callback and set GITHUB_CLIENT_SECRET.');

      env.GITHUB_CLIENT_ID = undefined;
      expect((await manager.get('/api/github/status')).body.missing).toEqual(['GITHUB_CLIENT_ID', 'GITHUB_CLIENT_SECRET']);
      const repos = await manager.get('/api/github/repos');
      expect(repos.status).toBe(503);
      expect(repos.body.error).toMatchObject({ code: 'GITHUB_NOT_CONFIGURED', message: 'GitHub integration is not configured on this server. An administrator has to set GITHUB_CLIENT_ID, GITHUB_CLIENT_SECRET.' });
      // starting the sign-in is a page navigation: the person lands in the app with an explanation, not on raw JSON
      const start = await manager.get('/api/github/oauth/start');
      expect(start.status).toBe(302);
      expect(location(start).origin).toBe(APP);
      expect(location(start).searchParams.get('github')).toBe('error');
      expect(location(start).searchParams.get('message')).toContain('not configured');
      expect((await manager.put(`${ORG}/projects/1/github`).send({ repoFullName: REPO })).status).toBe(503);
      expect(mock.requests).toHaveLength(0); // GitHub is never contacted
    } finally {
      env.GITHUB_CLIENT_ID = saved.id;
      env.GITHUB_CLIENT_SECRET = saved.secret;
    }
  });
});

describe('OAuth web flow', () => {
  it('sends the browser to GitHub with state and PKCE, and keeps them in an encrypted HTTP-only cookie', async () => {
    const start = await manager.get('/api/github/oauth/start');
    expect(start.status).toBe(302);
    const to = location(start);
    expect(`${to.origin}${to.pathname}`).toBe('http://127.0.0.1:45731/login/oauth/authorize');
    expect(to.searchParams.get('client_id')).toBe('test-client-id');
    expect(to.searchParams.get('redirect_uri')).toBe('http://localhost:5000/api/github/oauth/callback');
    expect(to.searchParams.get('scope')).toBe('read:user repo');
    expect(to.searchParams.get('allow_signup')).toBe('false');
    expect(to.searchParams.get('code_challenge_method')).toBe('S256');
    expect(to.searchParams.get('code_challenge')).toMatch(/^[A-Za-z0-9_-]{43}$/); // base64url of a SHA-256 digest
    const state = to.searchParams.get('state') as string;
    expect(state.length).toBeGreaterThanOrEqual(20);
    expect(to.search).not.toContain('client_secret');

    const cookie = stateCookieOf(start);
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('Path=/api/github');
    expect(cookie).toContain('SameSite=Lax');
    expect(cookie).toMatch(/Max-Age=600/);
    expect(decodeURIComponent(cookie)).not.toContain(state); // neither the state nor the PKCE verifier is readable in the cookie

    // every start gets its own state and challenge
    const again = location(await manager.get('/api/github/oauth/start'));
    expect(again.searchParams.get('state')).not.toBe(state);
    expect(again.searchParams.get('code_challenge')).not.toBe(to.searchParams.get('code_challenge'));
  });

  it('completes the flow: exchanges the code with the PKCE verifier and stores the token encrypted', async () => {
    const done = await connect(manager);
    expect(done.status).toBe(302);
    expect(done.headers.location).toBe(`${APP}/github?github=connected`);
    expect(stateCookieOf(done)).toMatch(/^scpm_gh_state=;/); // the state cookie is used once

    const exchange = mock.requests.find((r) => r.path === '/login/oauth/access_token');
    expect(exchange?.body).toMatchObject({ client_id: 'test-client-id', client_secret: 'test-client-secret', redirect_uri: 'http://localhost:5000/api/github/oauth/callback' });
    expect(exchange?.body.code_verifier).toMatch(/^[A-Za-z0-9_-]{43,128}$/);
    expect(exchange?.headers.accept).toBe('application/json');
    const profile = mock.requests.find((r) => r.path === '/api/user');
    expect(profile?.headers.authorization).toMatch(/^Bearer gho_mock_/);
    expect(profile?.headers['x-github-api-version']).toBe('2022-11-28');

    const [token] = [...mock.tokens.keys()];
    const stored = (await storedToken(2)) as string;
    expect(stored.startsWith('v1:')).toBe(true);
    expect(stored).not.toContain(token); // encrypted at rest
    expect(Buffer.from(stored.split(':')[3], 'base64').toString('utf8')).not.toContain('gho_');

    const status = (await manager.get('/api/github/status')).body;
    expect(status).toMatchObject({ configured: true, connected: true, login: 'octo-priya', scope: 'read:user,repo' });
    expect(JSON.stringify(status)).not.toContain('gho_'); // the token never reaches the browser
    expect((await aarav.get('/api/github/status')).body.connected).toBe(false); // a connection belongs to one person
  });

  it('returns to the page the person came from, but never to another site', async () => {
    expect((await connect(manager, '/projects/1/github')).headers.location).toBe(`${APP}/projects/1/github?github=connected`);
    expect((await connect(manager, '/projects/1/github?tab=x')).headers.location).toBe(`${APP}/projects/1/github?tab=x&github=connected`);
    for (const elsewhere of ['https://evil.example/steal', '//evil.example', '/\\evil.example', 'javascript:alert(1)', '/a b', '/x#@evil.example']) {
      expect((await connect(manager, elsewhere)).headers.location, elsewhere).toBe(`${APP}/github?github=connected`);
    }
  });

  it('refuses a callback whose state does not belong to this browser', async () => {
    const before = await storedToken(3);
    // 1. no cookie at all (for example a link opened in another browser)
    const { code, state } = await approveAtGithub(aarav);
    const stranger = await demo.aarav();
    const noCookie = await stranger.get(`/api/github/oauth/callback?code=${code}&state=${state}`);
    expect(location(noCookie).searchParams.get('github')).toBe('error');
    expect(location(noCookie).searchParams.get('message')).toBe('The GitHub sign-in session expired. Please try again.');

    // 2. a state that was not issued to this browser
    const second = await approveAtGithub(aarav);
    const wrongState = await aarav.get(`/api/github/oauth/callback?code=${second.code}&state=${'x'.repeat(22)}`);
    expect(location(wrongState).searchParams.get('message')).toBe('The GitHub sign-in state is invalid or expired. Please try again.');

    // 3. an attacker's code and state planted into the victim's browser (login CSRF): the victim has another cookie
    const attacker = await approveAtGithub(kabir);
    await approveAtGithub(aarav); // the victim's own, different state cookie
    const planted = await aarav.get(`/api/github/oauth/callback?code=${attacker.code}&state=${attacker.state}`);
    expect(location(planted).searchParams.get('github')).toBe('error');

    // 4. a cookie that was tampered with or made up
    const forged = await aarav.get(`/api/github/oauth/callback?code=${attacker.code}&state=${attacker.state}`).set('Cookie', 'scpm_gh_state=v1:AAAA:BBBB:CCCC');
    expect(location(forged).searchParams.get('message')).toBe('The GitHub sign-in state is invalid. Please try again.');

    expect(await storedToken(3)).toBe(before); // nothing was connected
    expect(mock.requests.filter((r) => r.path === '/login/oauth/access_token')).toHaveLength(0); // and no code was ever sent to GitHub
  });

  it('refuses an expired state and a state that was issued to another person', async () => {
    const session = async (who: Agent) => ((await who.get('/api/auth/session')).body.user.id as number);
    const make = (userId: number, expires: number) => encodeURIComponent(encryptSecret(JSON.stringify({ state: 'fixed-state-value-123456', userId, expires, returnTo: '/github', verifier: 'v'.repeat(64) })));
    const me = await session(aarav);
    const expired = await aarav.get('/api/github/oauth/callback?code=abc&state=fixed-state-value-123456').set('Cookie', `scpm_gh_state=${make(me, Date.now() - 1000)}`);
    expect(location(expired).searchParams.get('message')).toBe('The GitHub sign-in state is invalid or expired. Please try again.');
    const someoneElse = await aarav.get('/api/github/oauth/callback?code=abc&state=fixed-state-value-123456').set('Cookie', `scpm_gh_state=${make(me + 1, Date.now() + 60_000)}`);
    expect(location(someoneElse).searchParams.get('message')).toBe('The GitHub sign-in state is invalid or expired. Please try again.');
    expect(mock.requests).toHaveLength(0);
  });

  it('handles a refusal at GitHub, a code that was already used and a visitor who is not signed in', async () => {
    const denied = await aarav.get('/api/github/oauth/callback?error=access_denied&error_description=The+user+has+denied+your+application+access.&state=abc');
    expect(denied.headers.location).toBe(`${APP}/github?github=denied`);

    // an older attempt is finished after a newer one was started: its state no longer matches the cookie
    const older = await approveAtGithub(aarav);
    await approveAtGithub(aarav);
    const stale = await aarav.get(older.callbackPath);
    expect(location(stale).searchParams.get('message')).toBe('The GitHub sign-in state is invalid or expired. Please try again.');

    // a callback address that is opened a second time: the cookie was used up by the first visit
    const attempt = await approveAtGithub(aarav);
    const cookie = stateCookieOf(attempt.start).split(';')[0];
    expect((await aarav.get(attempt.callbackPath)).headers.location).toBe(`${APP}/github?github=connected`);
    const replay = await aarav.get(attempt.callbackPath);
    expect(location(replay).searchParams.get('message')).toBe('The GitHub sign-in session expired. Please try again.');
    // and even with the cookie put back, GitHub accepts a code only once
    const reused = await aarav.get(attempt.callbackPath).set('Cookie', cookie);
    expect(location(reused).searchParams.get('message')).toBe('GitHub rejected the sign-in: The code passed is incorrect or expired.');

    const anonymous = await visitor().get('/api/github/oauth/callback?code=abc&state=def');
    expect(anonymous.headers.location).toBe(`${APP}/login?next=/github`);
    const missing = await aarav.get('/api/github/oauth/callback');
    expect(location(missing).searchParams.get('message')).toBe('GitHub did not return an authorization code.');
  });

  it('stores the account that actually approved, and replaces an earlier connection', async () => {
    mock.account = { id: 9100, login: 'octo-aarav', avatar_url: 'https://avatars.githubusercontent.com/u/9100' };
    await connect(aarav);
    expect((await aarav.get('/api/github/status')).body).toMatchObject({ connected: true, login: 'octo-aarav', avatarUrl: 'https://avatars.githubusercontent.com/u/9100' });
    expect((await db.query('SELECT 1 FROM github_integrations WHERE user_id = 3')).length).toBe(1);
  });
});

describe('repositories', () => {
  it('lists the repositories of the connected account', async () => {
    const res = await manager.get('/api/github/repos');
    expect(res.status).toBe(200);
    expect(res.body.repositories.map((r: { fullName: string }) => r.fullName)).toEqual([REPO, 'smart-campus/library-analytics', 'octo-priya/dotfiles']);
    expect(res.body.repositories[1]).toMatchObject({ isPrivate: true, defaultBranch: 'develop', language: 'Python', description: null });
    expect(res.body.repositories[0]).toMatchObject({ id: 101, stars: 12, forks: 3, openIssues: 4, htmlUrl: `https://github.example/${REPO}` });
    const call = mock.requests.find((r) => r.path === '/api/user/repos');
    expect(call?.query).toMatchObject({ sort: 'updated', per_page: '50', page: '1' });
    expect((await manager.get('/api/github/repos?search=LIBRARY')).body.repositories.map((r: { fullName: string }) => r.fullName)).toEqual(['smart-campus/library-analytics']);
    expect(res.body).toMatchObject({ page: 1, hasMore: false });
    expect((await manager.get('/api/github/repos?page=2')).body).toEqual({ repositories: [], hasMore: false, page: 2 });
    expect((await manager.get('/api/github/repos?page=0')).status).toBe(400);
  });

  it('links a repository to a project: managers only, and only a repository the person can read', async () => {
    const byContributor = await aarav.put(`${ORG}/projects/1/github`).send({ repoFullName: REPO });
    expect(byContributor.status).toBe(403);
    expect((await kabir.put(`${ORG}/projects/1/github`).send({ repoFullName: REPO })).status).toBe(404); // not his project

    for (const bad of ['campus-management', 'a/b/c', 'owner/', '/repo', 'owner /repo', '../..', './repo', 'owner/..', 'owner/repo?x=1', 'owner/repo#frag', 'https://github.com/owner/repo']) {
      const res = await manager.put(`${ORG}/projects/1/github`).send({ repoFullName: bad });
      expect(res.status, bad).toBe(400);
    }
    expect(mock.requests.filter((r) => r.path.startsWith('/api/repos'))).toHaveLength(0); // nothing odd was sent on to GitHub

    const unknown = await manager.put(`${ORG}/projects/1/github`).send({ repoFullName: 'smart-campus/does-not-exist' });
    expect(unknown.status).toBe(404);
    expect(unknown.body.error.message).toBe('The repository "smart-campus/does-not-exist" was not found, or your GitHub account cannot see it.');

    const linked = await manager.put(`${ORG}/projects/1/github`).send({ repoFullName: 'Smart-Campus/Campus-Management' });
    expect(linked.status).toBe(200);
    expect(linked.body.link).toMatchObject({ projectId: 1, repoFullName: REPO, repoId: 101, defaultBranch: 'main', isPrivate: false, linkedBy: 2, linkedByName: 'Priya Sharma', htmlUrl: `https://github.example/${REPO}` });
    expect(JSON.stringify((await manager.get(`${ORG}/projects/1/activity`)).body)).toContain(`Priya Sharma linked the GitHub repository ${REPO}`);
  });

  it('shows repository, commits, pull requests and branches of the linked project', async () => {
    const res = await manager.get(`${ORG}/projects/1/github`);
    expect(res.status).toBe(200);
    const data = res.body;
    expect(data).toMatchObject({ configured: true, error: null, link: { repoFullName: REPO } });
    expect(data.repository).toMatchObject({ fullName: REPO, defaultBranch: 'main', language: 'TypeScript', stars: 12 });
    expect(data.commits).toHaveLength(3);
    expect(data.commits[0]).toEqual({
      sha: 'a1b2c3d4e5f60718293a4b5c6d7e8f9012345678',
      shortSha: 'a1b2c3d',
      message: 'Add attendance report endpoint', // first line only
      author: 'octo-aarav',
      avatarUrl: 'https://avatars.githubusercontent.com/u/10',
      date: '2026-11-18T09:30:00Z',
      url: `https://github.example/${REPO}/commit/a1b2c3d4e5f60718293a4b5c6d7e8f9012345678`,
    });
    expect(data.commits[2]).toMatchObject({ author: 'Unknown Author', avatarUrl: null }); // a commit without a GitHub account
    expect(data.pullRequests.map((p: { number: number; state: string }) => [p.number, p.state])).toEqual([[12, 'open'], [11, 'draft'], [9, 'merged'], [7, 'closed']]);
    expect(data.pullRequests[0]).toMatchObject({ title: 'Grade predictor: data cleaning pipeline', author: 'octo-rohan', head: 'feature/grade-predictor', base: 'main' });
    expect(data.branches).toEqual([
      { name: 'main', protected: true, isDefault: true },
      { name: 'feature/grade-predictor', protected: false, isDefault: false },
      { name: 'ci/deploy', protected: false, isDefault: false },
    ]);
    expect(data.linkedEvents).toEqual([]);
    expect(JSON.stringify(data)).not.toContain('gho_');
    const pulls = mock.requests.find((r) => r.path === `/api/repos/${REPO}/pulls`);
    expect(pulls?.query).toMatchObject({ state: 'all', sort: 'updated', direction: 'desc' });
  });

  it('a project member without an own GitHub connection sees it through the connection of whoever linked it', async () => {
    const meera = await demo.meera();
    expect((await meera.get('/api/github/status')).body.connected).toBe(false);
    const res = await meera.get(`${ORG}/projects/1/github`);
    expect(res.body.repository.fullName).toBe(REPO);
    expect(res.body.commits).toHaveLength(3);
    const linkerToken = [...mock.tokens.entries()].filter(([, u]) => u.login === 'octo-priya').map(([t]) => t);
    const used = mock.requests.find((r) => r.path === `/api/repos/${REPO}`)?.headers.authorization?.replace('Bearer ', '') as string;
    expect(linkerToken).toContain(used);
  });

  it('is closed to people outside the project and to other organizations', async () => {
    expect((await kabir.get(`${ORG}/projects/1/github`)).status).toBe(404);
    expect((await kabir.delete(`${ORG}/projects/1/github`)).status).toBe(404);
    const other = await registerWithOrg('Olivia Outsider', 'olivia@other.example', 'Other Company');
    expect((await other.agent.get(`${ORG}/projects/1/github`)).status).toBe(404);
    expect((await other.agent.get(`/api/orgs/${other.orgId}/projects/1/github`)).status).toBe(404);
    expect((await other.agent.put(`/api/orgs/${other.orgId}/projects/1/github`).send({ repoFullName: REPO })).status).toBe(404);
    expect((await other.agent.get(`/api/orgs/${other.orgId}/github/projects`)).body.projects).toEqual([]);
  });

  it('gives an overview of linked repositories per project', async () => {
    const mine = (await manager.get(`${ORG}/github/projects`)).body.projects;
    expect(mine).toEqual([{ projectId: 1, projectName: 'Smart Campus Management System', canManage: true, repoFullName: REPO, htmlUrl: `https://github.example/${REPO}` }]);
    expect((await aarav.get(`${ORG}/github/projects`)).body.projects).toMatchObject([{ projectId: 1, canManage: false, repoFullName: REPO }]);
    expect((await kabir.get(`${ORG}/github/projects`)).body.projects).toMatchObject([{ projectId: 2, projectName: 'Library Analytics Portal', canManage: true, repoFullName: null, htmlUrl: null }]);
    expect((await admin.get(`${ORG}/github/projects`)).body.projects).toHaveLength(2);
  });
});

describe('linking commits and pull requests to tasks', () => {
  it('links a commit by its SHA and a pull request by its number', async () => {
    const commit = await aarav.post(`${ORG}/tasks/2/github-links`).send({ type: 'COMMIT', ref: 'a1b2c3d' });
    expect(commit.status).toBe(201);
    expect(commit.body.links).toMatchObject([
      { taskId: 2, taskTitle: 'Backend Development', repoFullName: REPO, eventType: 'COMMIT', externalId: 'a1b2c3d4e5f60718293a4b5c6d7e8f9012345678', title: 'Add attendance report endpoint', author: 'octo-aarav', state: null, linkedByName: 'Aarav Patel' },
    ]);
    const pull = await aarav.post(`${ORG}/tasks/2/github-links`).send({ type: 'PULL_REQUEST', ref: '#9' });
    expect(pull.status).toBe(201);
    expect(pull.body.links[0]).toMatchObject({ eventType: 'PULL_REQUEST', externalId: '9', title: 'Attendance report endpoint', state: 'merged', url: `https://github.example/${REPO}/pull/9` });
    expect(pull.body.links).toHaveLength(2);

    // linking the same commit again (full SHA this time) does not duplicate it
    const again = await aarav.post(`${ORG}/tasks/2/github-links`).send({ type: 'COMMIT', ref: 'A1B2C3D4E5F60718293A4B5C6D7E8F9012345678' });
    expect(again.body.links).toHaveLength(2);

    const task = (await manager.get(`${ORG}/tasks/2`)).body;
    expect(task.githubRepo).toEqual({ repoFullName: REPO, htmlUrl: `https://github.example/${REPO}` });
    expect(task.githubLinks.map((l: { eventType: string }) => l.eventType)).toEqual(['PULL_REQUEST', 'COMMIT']);
    expect((await manager.get(`${ORG}/projects/1/github`)).body.linkedEvents).toHaveLength(2);
    const activity = JSON.stringify((await manager.get(`${ORG}/projects/1/activity`)).body);
    expect(activity).toContain('Aarav Patel linked commit a1b2c3d to \\"Backend Development\\"');
    expect(activity).toContain('Aarav Patel linked pull request #9 to \\"Backend Development\\"');
  });

  it('refuses references that are not a SHA or a number, and ones GitHub does not know', async () => {
    for (const ref of ['not-a-sha', 'abc', '12345678/../..', 'a1b2c3d; rm -rf', '']) {
      expect((await aarav.post(`${ORG}/tasks/2/github-links`).send({ type: 'COMMIT', ref })).status, `commit "${ref}"`).toBe(400);
    }
    for (const ref of ['nine', '9/files', '-1', '9.5']) {
      expect((await aarav.post(`${ORG}/tasks/2/github-links`).send({ type: 'PULL_REQUEST', ref })).status, `pull "${ref}"`).toBe(400);
    }
    expect((await aarav.post(`${ORG}/tasks/2/github-links`).send({ type: 'ISSUE', ref: '1' })).status).toBe(400);
    const unknownCommit = await aarav.post(`${ORG}/tasks/2/github-links`).send({ type: 'COMMIT', ref: 'fffffff' });
    expect(unknownCommit.status).toBe(404);
    expect(unknownCommit.body.error.message).toBe(`Commit fffffff was not found in ${REPO}.`);
    const unknownPull = await aarav.post(`${ORG}/tasks/2/github-links`).send({ type: 'PULL_REQUEST', ref: '404' });
    expect(unknownPull.body.error.message).toBe(`Pull request #404 was not found in ${REPO}.`);
  });

  it('needs a linked repository and the right to work on the task', async () => {
    const noRepo = await kabir.post(`${ORG}/tasks/9/github-links`).send({ type: 'COMMIT', ref: 'a1b2c3d' }); // project 2 has no repository
    expect(noRepo.status).toBe(409);
    expect(noRepo.body.error).toMatchObject({ code: 'NO_REPOSITORY', message: 'Link a GitHub repository to this project first.' });
    expect((await kabir.post(`${ORG}/tasks/2/github-links`).send({ type: 'COMMIT', ref: 'a1b2c3d' })).status).toBe(404); // a task of a project he is not in

    await manager.post(`${ORG}/projects/1/members`).send({ userId: 8, role: 'VIEWER' });
    const ishita = await demo.ishita();
    expect((await ishita.get(`${ORG}/projects/1/github`)).status).toBe(200); // a viewer may look
    expect((await ishita.post(`${ORG}/tasks/2/github-links`).send({ type: 'COMMIT', ref: 'b2c3d4e' })).status).toBe(403);
    const linkId = (await manager.get(`${ORG}/tasks/2`)).body.githubLinks[0].id;
    expect((await ishita.delete(`${ORG}/tasks/2/github-links/${linkId}`)).status).toBe(403);
    await manager.delete(`${ORG}/projects/1/members/8`);
  });

  it('removes a link', async () => {
    const links = (await manager.get(`${ORG}/tasks/2`)).body.githubLinks as { id: number; eventType: string }[];
    const commit = links.find((l) => l.eventType === 'COMMIT') as { id: number };
    const wrongTask = await aarav.delete(`${ORG}/tasks/1/github-links/${commit.id}`); // the link belongs to task 2
    expect(wrongTask.status).toBe(200);
    expect((await manager.get(`${ORG}/tasks/2`)).body.githubLinks).toHaveLength(2);
    const removed = await aarav.delete(`${ORG}/tasks/2/github-links/${commit.id}`);
    expect(removed.body.links.map((l: { eventType: string }) => l.eventType)).toEqual(['PULL_REQUEST']);
  });
});

describe('when GitHub says no', () => {
  it('reports a rate limit, a refusal and a server error without breaking the page', async () => {
    mock.failWith = 'rate-limit';
    const limited = await manager.get('/api/github/repos');
    expect(limited.status).toBe(429);
    expect(limited.body.error).toMatchObject({ code: 'GITHUB_RATE_LIMIT' });
    const page = await manager.get(`${ORG}/projects/1/github`); // the project tab still answers, with the reason
    expect(page.status).toBe(200);
    expect(page.body).toMatchObject({ repository: null, commits: [], errorCode: 'GITHUB_RATE_LIMIT', error: 'GitHub is limiting requests right now. Please try again in a few minutes.' });
    expect(page.body.link.repoFullName).toBe(REPO);

    mock.failWith = 'forbidden';
    expect((await manager.get('/api/github/repos')).body.error).toMatchObject({ code: 'GITHUB_FORBIDDEN' });
    mock.failWith = 'server-error';
    const broken = await manager.get('/api/github/repos');
    expect(broken.status).toBe(502);
    expect(broken.body.error.message).toBe('GitHub returned an error (500).');
  });

  it('asks to connect again when the token was revoked at GitHub', async () => {
    for (const [token, user] of [...mock.tokens.entries()]) if (user.login === 'octo-priya') mock.revoke(token);
    const repos = await manager.get('/api/github/repos');
    expect(repos.status).toBe(409);
    expect(repos.body.error).toMatchObject({ code: 'GITHUB_RECONNECT', message: 'Your GitHub connection has expired or was revoked. Please connect GitHub again.' });
    expect((await manager.get(`${ORG}/projects/1/github`)).body).toMatchObject({ errorCode: 'GITHUB_RECONNECT', repository: null });
    // connecting again repairs it
    expect((await connect(manager)).headers.location).toBe(`${APP}/github?github=connected`);
    expect((await manager.get(`${ORG}/projects/1/github`)).body.error).toBeNull();
  });

  it('says so when GitHub cannot be reached at all', async () => {
    const saved = env.GITHUB_API_URL;
    try {
      env.GITHUB_API_URL = 'http://127.0.0.1:9/api'; // nothing listens there
      const res = await manager.get('/api/github/repos');
      expect(res.status).toBe(503);
      expect(res.body.error.code).toBe('GITHUB_UNREACHABLE');
      expect((await manager.get(`${ORG}/projects/1/github`)).body).toMatchObject({ errorCode: 'GITHUB_UNREACHABLE', repository: null });
    } finally {
      env.GITHUB_API_URL = saved;
    }
  });
});

describe('disconnecting and unlinking', () => {
  it('disconnect revokes the token at GitHub and forgets it here', async () => {
    const tokensBefore = [...mock.tokens.entries()].filter(([, u]) => u.login === 'octo-priya').map(([t]) => t);
    expect(tokensBefore.length).toBeGreaterThan(0);
    const res = await manager.delete('/api/github/connection');
    expect(res.body).toEqual({ ok: true, revoked: true });
    const call = mock.requests.find((r) => r.method === 'DELETE');
    expect(call?.path).toBe('/api/applications/test-client-id/token');
    expect(call?.headers.authorization).toBe(`Basic ${Buffer.from('test-client-id:test-client-secret').toString('base64')}`);
    expect(tokensBefore).toContain(call?.body.access_token);
    expect(mock.tokens.has(call?.body.access_token)).toBe(false);
    expect(await storedToken(2)).toBeNull();
    expect((await manager.get('/api/github/status')).body).toMatchObject({ connected: false, login: null });
    expect((await manager.delete('/api/github/connection')).body).toEqual({ ok: true, revoked: false }); // nothing left to revoke
  });

  it('without the connection of the person who linked it, members are asked to connect their own account', async () => {
    const meera = await demo.meera();
    const res = await meera.get(`${ORG}/projects/1/github`);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ repository: null, errorCode: 'GITHUB_NOT_CONNECTED', error: 'Connect your GitHub account to view this repository.' });
    expect(res.body.linkedEvents).toHaveLength(1); // links that were made earlier stay visible
    // Aarav still has his own connection
    expect((await aarav.get(`${ORG}/projects/1/github`)).body.repository.fullName).toBe(REPO);
  });

  it('still forgets the connection when GitHub cannot be reached for the revocation', async () => {
    const saved = env.GITHUB_API_URL;
    try {
      env.GITHUB_API_URL = 'http://127.0.0.1:9/api';
      expect((await aarav.delete('/api/github/connection')).body).toEqual({ ok: true, revoked: false });
    } finally {
      env.GITHUB_API_URL = saved;
    }
    expect(await storedToken(3)).toBeNull();
  });

  it('unlinks the repository: managers only; links to tasks stay as history', async () => {
    expect((await aarav.delete(`${ORG}/projects/1/github`)).status).toBe(403);
    expect((await manager.delete(`${ORG}/projects/1/github`)).status).toBe(200);
    const after = (await manager.get(`${ORG}/projects/1/github`)).body;
    expect(after).toMatchObject({ link: null, repository: null, commits: [], error: null });
    expect(after.linkedEvents).toHaveLength(1);
    expect((await manager.delete(`${ORG}/projects/1/github`)).status).toBe(404);
    expect((await manager.get(`${ORG}/tasks/2`)).body.githubRepo).toBeNull();
    expect(JSON.stringify((await manager.get(`${ORG}/projects/1/activity`)).body)).toContain(`Priya Sharma unlinked the GitHub repository ${REPO}`);
  });
});
