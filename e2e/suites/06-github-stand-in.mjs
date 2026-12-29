// GitHub integration in the browser against the local stand-in for GitHub (not the real github.com).
import assert from 'node:assert/strict';
import { BASE, finish, launch, open, shot, step } from '../lib.mjs';
const browser = await launch();
const P = await open(browser, 'manager', 'manager123');
const A = await open(browser, 'aarav', 'aarav123');
const p = P.page; const a = A.page;
const REPO = 'smart-campus/campus-management';

await step('connect: sign-in round trip to "GitHub" and back, the account is shown', async () => {
  await p.goto(`${BASE}/github`);
  await p.getByRole('heading', { name: 'Connect your GitHub account' }).waitFor();
  await p.getByText('read:user repo').waitFor();
  await p.getByRole('link', { name: 'Connect GitHub' }).click();
  await p.waitForURL(`${BASE}/github`, { timeout: 15000 }); // outcome flag removed from the address
  await p.getByText('GitHub connected.').waitFor();
  await p.getByRole('heading', { name: 'Your GitHub account' }).waitFor();
  await p.getByText('octo-priya', { exact: true }).waitFor();
  const cookies = await P.context.cookies();
  assert.equal(cookies.some((c) => c.name === 'scpm_gh_state'), false); // the one-time state cookie is gone
  assert.ok(!JSON.stringify(await P.api('GET', '/github/status')).includes('gho_'));
});

await step('own repositories are listed and can be filtered', async () => {
  const list = p.getByRole('list', { name: 'Repositories', exact: true });
  await list.getByRole('link', { name: REPO }).waitFor();
  assert.equal(await list.getByRole('listitem').count(), 3);
  await list.locator('li', { hasText: 'smart-campus/library-analytics' }).getByText('Private').waitFor();
  await p.getByLabel('Filter repositories by name').fill('dotfiles');
  await p.waitForFunction(() => document.querySelectorAll('ul[aria-label="Repositories"] li').length === 1);
  await p.getByLabel('Filter repositories by name').fill('');
});

await step('link a repository to the project from the project tab', async () => {
  const projects = p.getByRole('list', { name: 'Projects and their repositories' });
  await projects.getByText('No repository linked').waitFor();
  await projects.getByRole('link', { name: 'Link a repository' }).click();
  await p.waitForURL('**/projects/1/github');
  await p.getByRole('list', { name: 'Your repositories' }).getByRole('button', { name: new RegExp(REPO) }).click();
  assert.equal(await p.getByLabel(/^Repository/).inputValue(), REPO);
  await p.getByText(/Everyone in this project will see the recent commits/).waitFor();
  await p.getByRole('button', { name: 'Link repository' }).click();
  await p.getByRole('heading', { name: REPO }).waitFor();
  await p.getByText(/Linked by Priya Sharma/).waitFor();
});

await step('commits, pull requests and branches are shown', async () => {
  const commits = p.getByRole('list', { name: 'Recent commits' });
  await commits.getByRole('link', { name: 'Add attendance report endpoint' }).waitFor();
  assert.equal(await commits.getByRole('listitem').count(), 3);
  await commits.getByText('a1b2c3d', { exact: true }).waitFor();
  assert.equal(await commits.getByRole('link', { name: 'Add attendance report endpoint' }).getAttribute('href'), `https://github.example/${REPO}/commit/a1b2c3d4e5f60718293a4b5c6d7e8f9012345678`);
  await p.getByRole('tab', { name: /Pull requests/ }).click();
  const pulls = p.getByRole('list', { name: 'Pull requests' });
  await pulls.locator('li', { hasText: 'Grade predictor' }).getByText('Open', { exact: true }).waitFor();
  await pulls.locator('li', { hasText: 'Cloud deployment workflow' }).getByText('Draft', { exact: true }).waitFor();
  await pulls.locator('li', { hasText: 'Attendance report endpoint' }).getByText('Merged', { exact: true }).waitFor();
  await pulls.locator('li', { hasText: 'Experiment with GraphQL' }).getByText('Closed', { exact: true }).waitFor();
  await p.getByRole('tab', { name: /Branches/ }).click();
  const branches = p.getByRole('list', { name: 'Branches' });
  await branches.locator('li', { hasText: 'main' }).getByText('Default').waitFor();
  await branches.locator('li', { hasText: 'main' }).getByText('Protected').waitFor();
  assert.equal(await branches.getByRole('listitem').count(), 3);
  await p.getByRole('tab', { name: /Commits/ }).click();
  await shot(p, 'project-github');
});

await step('a project member without a GitHub connection sees the repository but cannot unlink it', async () => {
  await a.goto(`${BASE}/projects/1/github`);
  await a.getByRole('heading', { name: REPO }).waitFor();
  await a.getByRole('list', { name: 'Recent commits' }).getByRole('listitem').first().waitFor();
  assert.equal(await a.getByRole('button', { name: 'Unlink' }).count(), 0);
  assert.equal((await A.api('PUT', '/orgs/1/projects/1/github', { repoFullName: REPO })).status, 403);
  assert.equal((await A.api('DELETE', '/orgs/1/projects/1/github')).status, 403);
});

await step('link a commit and a pull request to a task', async () => {
  await a.goto(`${BASE}/tasks/2`);
  const panel = a.locator('section', { has: a.getByRole('heading', { name: 'GitHub', level: 2 }) });
  await panel.getByText(`Repository ${REPO}`).waitFor();
  await panel.getByLabel('Commit SHA').fill('not-a-sha');
  await panel.getByRole('button', { name: 'Link', exact: true }).click();
  await panel.getByRole('alert').getByText(/A commit is identified by its SHA/).waitFor();
  await panel.getByLabel('Commit SHA').fill('fffffff');
  await panel.getByRole('button', { name: 'Link', exact: true }).click();
  await panel.getByRole('alert').getByText(`Commit fffffff was not found in ${REPO}.`).waitFor();
  await panel.getByLabel('Commit SHA').fill('a1b2c3d');
  await panel.getByRole('button', { name: 'Link', exact: true }).click();
  const links = panel.getByRole('list', { name: 'Linked commits and pull requests' });
  await links.getByRole('link', { name: 'Add attendance report endpoint' }).waitFor();
  await panel.getByRole('radio', { name: 'Pull request' }).click();
  await panel.getByLabel('Pull request number').fill('#9');
  await panel.getByRole('button', { name: 'Link', exact: true }).click();
  await links.locator('li', { hasText: 'Attendance report endpoint' }).getByText('Merged').waitFor();
  assert.equal(await links.getByRole('listitem').count(), 2);
  await shot(a, 'task-github', { fullPage: true });
});

await step('linked items appear on the project tab and in the activity; a link can be removed', async () => {
  await p.getByRole('button', { name: 'Read again from GitHub' }).click();
  await p.getByRole('tab', { name: /Linked to tasks/ }).click();
  const tabPanel = p.getByRole('tabpanel');
  await tabPanel.getByRole('link', { name: 'Backend Development' }).first().waitFor({ timeout: 8000 });
  await tabPanel.getByText(/Pull request #9/).waitFor();
  await p.goto(`${BASE}/projects/1/activity`);
  await p.getByText(/Aarav Patel linked commit a1b2c3d to/).waitFor();
  const panel = a.locator('section', { has: a.getByRole('heading', { name: 'GitHub', level: 2 }) });
  await panel.getByRole('button', { name: 'Remove the link to commit a1b2c3d' }).click();
  await panel.getByRole('list', { name: 'Linked commits and pull requests' }).getByRole('listitem').nth(1).waitFor({ state: 'detached' });
  assert.equal((await A.api('GET', '/orgs/1/tasks/2')).body.githubLinks.length, 1);
});

await step('refusing access on GitHub leaves a clear message', async () => {
  await a.goto(`${BASE}/api/github/oauth/callback?error=access_denied&state=x`);
  await a.waitForURL(`${BASE}/github`);
  await a.getByText('GitHub was not connected because access was not approved on GitHub.').waitFor();
  await a.getByRole('heading', { name: 'Connect your GitHub account' }).waitFor();
});

await step('overview shows the linked project; disconnect revokes and forgets the token', async () => {
  await p.goto(`${BASE}/github`);
  const projects = p.getByRole('list', { name: 'Projects and their repositories' });
  await projects.getByRole('link', { name: REPO }).waitFor();
  await shot(p, 'github-connected');
  await p.getByRole('button', { name: 'Disconnect' }).click();
  await p.getByRole('dialog', { name: 'Disconnect GitHub?' }).getByRole('button', { name: 'Disconnect' }).click();
  await p.getByText('GitHub disconnected. The access token was revoked at GitHub.').waitFor();
  await p.getByRole('heading', { name: 'Connect your GitHub account' }).waitFor();
  assert.equal((await P.api('GET', '/github/status')).body.connected, false);
});

await step('without a connection the project tab explains what to do and offers to connect', async () => {
  await a.goto(`${BASE}/projects/1/github`);
  await a.getByText('Connect your GitHub account to view this repository.').waitFor();
  const connect = a.getByRole('link', { name: 'Connect GitHub' });
  assert.match(await connect.getAttribute('href'), /\/api\/github\/oauth\/start\?returnTo=%2Fprojects%2F1%2Fgithub$/);
  await connect.click(); // connecting from here returns to this tab
  await a.waitForURL(`${BASE}/projects/1/github`, { timeout: 15000 }); // the outcome flag is taken out of the address
  await a.getByText('GitHub connected.').waitFor();
  await a.getByRole('list', { name: 'Recent commits' }).getByRole('listitem').first().waitFor();
});

await step('the manager unlinks the repository', async () => {
  await p.goto(`${BASE}/projects/1/github`);
  await p.getByRole('button', { name: 'Unlink' }).click();
  await p.getByRole('dialog', { name: `Unlink ${REPO}?` }).getByRole('button', { name: 'Unlink repository' }).click();
  await p.getByText('The repository was unlinked.').waitFor();
  await p.getByText('Connect your GitHub account first').waitFor(); // she disconnected earlier
  await p.getByRole('heading', { name: 'Linked to tasks earlier' }).waitFor();
  assert.equal((await P.api('GET', '/orgs/1/projects/1/github')).body.link, null);
});

const M = await open(browser, 'aarav', 'aarav123', { width: 390, height: 844 });
await M.page.goto(`${BASE}/github`); await M.page.waitForTimeout(900); await shot(M.page, 'github-mobile', { fullPage: true });
await browser.close();
process.exit(finish() ? 1 : 0);
