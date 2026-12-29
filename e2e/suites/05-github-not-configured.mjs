// GitHub pages when the server has NO GitHub credentials (the normal state of a fresh installation).
import assert from 'node:assert/strict';
import { BASE, finish, launch, open, shot, step } from '../lib.mjs';
const browser = await launch();
const AD = await open(browser, 'admin', 'admin123');
const A = await open(browser, 'aarav', 'aarav123');

await step('administrator sees exactly what is missing and the callback address to register', async () => {
  await AD.page.goto(`${BASE}/github`);
  await AD.page.getByRole('heading', { name: 'GitHub is not set up on this server yet' }).waitFor();
  await AD.page.getByText('GITHUB_CLIENT_ID', { exact: true }).waitFor();
  await AD.page.getByText('GITHUB_CLIENT_SECRET', { exact: true }).waitFor();
  assert.equal(await AD.page.getByText('TOKEN_ENCRYPTION_KEY', { exact: true }).count(), 0); // already set in this installation
  await AD.page.getByText(`${BASE}/api/github/oauth/callback`).waitFor();
  await AD.page.getByText(BASE, { exact: true }).waitFor();
  assert.equal(await AD.page.getByRole('link', { name: 'Connect GitHub' }).count(), 0);
  await shot(AD.page, 'github-not-configured');
});

await step('a team member gets a short explanation without server details', async () => {
  await A.page.goto(`${BASE}/github`);
  await A.page.getByText('GitHub is not set up on this server yet').waitFor();
  await A.page.getByText('The person who runs this installation has to add GitHub credentials first.', { exact: false }).waitFor();
  assert.equal(await A.page.getByText('GITHUB_CLIENT_ID').count(), 0);
});

await step('project tab and task page stay usable; starting the sign-in by hand leads back with an explanation', async () => {
  const P = await open(browser, 'manager', 'manager123');
  await P.page.goto(`${BASE}/projects/1/github`);
  await P.page.getByText('GitHub is not set up on this server yet').waitFor();
  await P.page.getByRole('link', { name: 'See what is needed' }).click();
  await P.page.waitForURL('**/github');
  await P.page.goto(`${BASE}/tasks/2`);
  await P.page.getByRole('heading', { name: 'Backend Development', level: 1 }).waitFor();
  assert.equal(await P.page.getByRole('heading', { name: 'GitHub', level: 2 }).count(), 0);
  await P.page.goto(`${BASE}/api/github/oauth/start`);
  await P.page.waitForURL('**/github');
  await P.page.getByText(/GitHub integration is not configured on this server/).waitFor();
  await P.context.close();
});
await browser.close();
process.exit(finish() ? 1 : 0);
