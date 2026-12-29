// Sign-in, registration, password reset, invitations, roles in the navigation, search, themes.
import assert from 'node:assert/strict';
import { BASE, launch } from '../lib.mjs';

const stamp = Date.now().toString(36);
const browser = await launch();
const results = [];
const problems = [];
const step = async (name, fn) => {
  try { await fn(); results.push(`PASS  ${name}`); }
  catch (e) { results.push(`FAIL  ${name}\n      ${String(e.message).split('\n')[0]}`); }
};
async function ctx() {
  const context = await browser.newContext({ viewport: { width: 1366, height: 850 } });
  const page = await context.newPage();
  page.on('pageerror', (e) => problems.push(`[pageerror] ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error' && !/status of 4\d\d/.test(m.text())) problems.push(`[console] ${m.text()}`); });
  return { context, page };
}
async function login(page, id, pw) {
  await page.goto(`${BASE}/login`);
  await page.getByLabel(/^E-mail or username/).fill(id);
  await page.getByLabel(/^Password/).fill(pw);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.waitForURL('**/dashboard');
}

const email = `e2e.${stamp}@example.test`;
const { context: c1, page } = await ctx();

await step('guest opening /dashboard is sent to sign-in', async () => {
  await page.goto(`${BASE}/dashboard`);
  await page.waitForURL('**/login');
  await page.getByRole('heading', { name: 'Sign in' }).waitFor();
});

await step('registration validates the form in the browser', async () => {
  await page.goto(`${BASE}/register`);
  await page.getByRole('button', { name: 'Create account' }).click();
  await page.getByText('Please enter your full name.').waitFor();
  await page.getByLabel(/^Password/).fill('short');
  await page.getByLabel(/^Repeat password/).fill('different');
  await page.getByRole('button', { name: 'Create account' }).click();
  await page.getByText('Use at least 8 characters.').waitFor();
  await page.getByText('The two passwords are not the same.').waitFor();
});

await step('register without an organization leads to onboarding', async () => {
  await page.getByLabel(/^Full name/).fill('Elena Test');
  await page.getByLabel(/^E-mail address/).fill(email);
  await page.getByLabel(/^Password/).fill('Passw0rd123');
  await page.getByLabel(/^Repeat password/).fill('Passw0rd123');
  await page.getByRole('button', { name: 'Create account' }).click();
  await page.waitForURL('**/onboarding');
  await page.getByRole('heading', { name: 'Welcome, Elena' }).waitFor();
});

await step('registering the same e-mail again is refused with a clear message', async () => {
  const { context, page: p2 } = await ctx();
  await p2.goto(`${BASE}/register`);
  await p2.getByLabel(/^Full name/).fill('Someone Else');
  await p2.getByLabel(/^E-mail address/).fill(email);
  await p2.getByLabel(/^Password/).fill('Passw0rd123');
  await p2.getByLabel(/^Repeat password/).fill('Passw0rd123');
  await p2.getByRole('button', { name: 'Create account' }).click();
  await p2.getByText('An account with this e-mail address already exists').waitFor();
  await context.close();
});

await step('create an organization and land on the administrator dashboard', async () => {
  await page.getByLabel(/^Organization name/).fill(`E2E Org ${stamp}`);
  await page.getByRole('button', { name: 'Create organization' }).click();
  await page.waitForURL('**/dashboard');
  await page.getByRole('tab', { name: 'Organization' }).waitFor();
  await page.getByText('People by role').waitFor();
  await page.getByRole('tab', { name: 'Delivery' }).click();
  await page.getByText('No projects to manage yet').waitFor();
});

await step('the session survives a reload (HTTP-only cookie)', async () => {
  await page.reload();
  await page.getByRole('heading', { name: 'Dashboard' }).waitFor();
  const cookies = await c1.cookies();
  const session = cookies.find((c) => c.name === 'scpm_session');
  assert.ok(session, 'session cookie present');
  assert.equal(session.httpOnly, true);
  const visibleToScript = await page.evaluate(() => document.cookie.includes('scpm_session'));
  assert.equal(visibleToScript, false);
});

await step('sign out from the profile menu', async () => {
  await page.getByRole('button', { name: /Account menu/ }).click();
  await page.getByRole('dialog', { name: 'Account' }).getByRole('button', { name: 'Sign out' }).click();
  await page.waitForURL('**/login');
  await page.goto(`${BASE}/dashboard`);
  await page.waitForURL('**/login');
});

await step('forgot password, reset through the link, sign in with the new password', async () => {
  await page.getByRole('link', { name: 'Forgot your password?' }).click();
  await page.getByLabel(/^E-mail address/).fill(email);
  await page.getByRole('button', { name: 'Send reset link' }).click();
  await page.getByRole('heading', { name: 'Check your inbox' }).waitFor();
  await page.getByRole('link', { name: 'Open the reset link' }).click();
  await page.getByRole('heading', { name: 'Choose a new password' }).waitFor();
  await page.getByLabel(/^New password/).fill('NewPassw0rd456');
  await page.getByLabel(/^Repeat new password/).fill('NewPassw0rd456');
  await page.getByRole('button', { name: 'Save new password' }).click();
  await page.waitForURL('**/login');
  await page.getByText('Your password was changed').waitFor();
  // old password no longer works
  await page.getByLabel(/^E-mail or username/).fill(email);
  await page.getByLabel(/^Password/).fill('Passw0rd123');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.getByText('The e-mail/username or password is not correct.').waitFor();
  await page.getByLabel(/^Password/).fill('NewPassw0rd456');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.waitForURL('**/dashboard');
});
await c1.close();

// ---- invitation: admin invites, the invitee registers through the link
let inviteUrl = '';
const invitee = `invitee.${stamp}@example.test`;
{
  const { context, page: admin } = await ctx();
  await step('an administrator creates an invitation (API) and the link opens the invitation page', async () => {
    await login(admin, 'admin', 'admin123');
    const res = await admin.request.post(`${BASE}/api/orgs/1/invitations`, { data: { email: invitee, role: 'TEAM_MEMBER' }, headers: { Origin: BASE } });
    assert.equal(res.status(), 201);
    inviteUrl = (await res.json()).inviteUrl;
    assert.match(inviteUrl, /\/invite\//);
  });
  await context.close();
}
{
  const { context, page: p } = await ctx();
  await step('the invitee registers from the invitation and joins as team member', async () => {
    await p.goto(inviteUrl);
    await p.getByRole('heading', { name: 'Join Smart Campus Labs' }).waitFor();
    await p.getByRole('button', { name: 'Create account and join' }).click();
    await p.waitForURL('**/register?invite=**');
    assert.equal(await p.getByLabel(/^E-mail address/).inputValue(), invitee);
    await p.getByLabel(/^Full name/).fill('Ivan Invitee');
    await p.getByLabel(/^Password/).fill('Passw0rd123');
    await p.getByLabel(/^Repeat password/).fill('Passw0rd123');
    await p.getByRole('button', { name: 'Create account' }).click();
    await p.waitForURL('**/dashboard');
    await p.getByText('My workload').waitFor();
    assert.equal(await p.getByRole('link', { name: 'Smart allocation' }).count(), 0);
  });
  await step('the used invitation link reports that it was already accepted', async () => {
    await p.goto(inviteUrl);
    await p.getByText('This invitation has already been accepted').waitFor();
  });
  await context.close();
}

// ---- shell: search, notifications, workspace switcher, theme
{
  const { context, page: p } = await ctx();
  await login(p, 'manager', 'manager123');
  await step('global search finds a task and opens it', async () => {
    await p.getByRole('combobox', { name: 'Search projects, tasks and people' }).fill('Backend');
    await p.getByRole('option', { name: /Backend Development/ }).first().waitFor();
    await p.keyboard.press('Enter');
    await p.waitForURL('**/tasks/**');
  });
  await step('global search shows people and an empty result message', async () => {
    await p.goto(`${BASE}/dashboard`);
    const box = p.getByRole('combobox', { name: 'Search projects, tasks and people' });
    await box.fill('Vikram');
    await p.getByRole('option', { name: /Vikram Singh/ }).waitFor();
    await box.fill('zzzz-nothing');
    await p.getByText('Nothing matches').waitFor();
    await p.keyboard.press('Escape');
  });
  await step('notification bell lists notifications and marks all as read', async () => {
    // something to be notified about: the administrator adds this person to another project
    const admin = await ctx();
    await login(admin.page, 'admin', 'admin123');
    const added = await admin.page.request.fetch(`${BASE}/api/orgs/1/projects/2/members`, { method: 'POST', data: { userId: 2, role: 'CONTRIBUTOR' }, headers: { Origin: BASE } });
    assert.ok([200, 201].includes(added.status()), `adding a member answered ${added.status()}`);
    await admin.context.close();
    const bell = p.getByRole('button', { name: /^Notifications, \d+ unread$/ });
    await bell.waitFor({ timeout: 8000 }); // arrives without reloading
    await bell.click();
    await p.getByRole('dialog', { name: 'Notifications' }).getByText('Added to a project').waitFor();
    await p.getByRole('button', { name: 'Mark all as read' }).click();
    await p.getByRole('button', { name: 'Notifications', exact: true }).waitFor();
    await p.keyboard.press('Escape');
  });
  await step('workspace switcher lists the workspaces and remembers the choice', async () => {
    await p.getByRole('button', { name: /Smart Campus Labs/ }).click();
    await p.getByRole('menuitem', { name: /Product Engineering/ }).click();
    await p.getByRole('button', { name: /Product Engineering/ }).waitFor();
    await p.reload();
    await p.getByRole('button', { name: /Product Engineering/ }).waitFor();
    await p.getByRole('button', { name: /Product Engineering/ }).click();
    await p.getByRole('menuitem', { name: 'All workspaces' }).click();
  });
  await step('dark theme is applied and remembered', async () => {
    await p.getByRole('button', { name: 'Switch to dark theme' }).click();
    assert.equal(await p.evaluate(() => document.documentElement.classList.contains('dark')), true);
    await p.reload();
    await p.getByRole('heading', { name: 'Dashboard' }).waitFor();
    assert.equal(await p.evaluate(() => document.documentElement.classList.contains('dark')), true);
    await p.getByRole('button', { name: 'Switch to light theme' }).click();
  });
  await context.close();
}

await browser.close();
console.log(results.join('\n'));
console.log(problems.length ? `\nBrowser problems:\n${problems.join('\n')}` : '\nNo page errors.');
const failed = results.filter((r) => r.startsWith('FAIL')).length;
console.log(`\n${results.length - failed} passed, ${failed} failed`);
process.exit(failed || problems.length ? 1 : 0);
