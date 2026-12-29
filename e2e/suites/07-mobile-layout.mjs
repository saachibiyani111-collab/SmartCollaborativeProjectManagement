// The same pages on a phone-sized screen (390 x 844): navigation drawer, no sideways scrolling, usable forms.
import assert from 'node:assert/strict';
import { BASE, finish, launch, open, shot, step } from '../lib.mjs';

const PHONE = { width: 390, height: 844 };
const browser = await launch();

/** A page must fit the screen: nothing may force the whole page to scroll sideways. */
async function fits(page, path, ready) {
  await page.goto(`${BASE}${path}`);
  await ready(page).waitFor();
  await page.waitForTimeout(300);
  const { page: pageWidth, screen } = await page.evaluate(() => ({ page: document.documentElement.scrollWidth, screen: window.innerWidth }));
  assert.ok(pageWidth <= screen + 1, `${path} is ${pageWidth}px wide on a ${screen}px screen`);
}
const heading = (name, level = 1) => (page) => page.getByRole('heading', { name, level });

const M = await open(browser, 'manager', 'manager123', PHONE);
const m = M.page;

await step('the sidebar becomes a drawer that opens, navigates and closes', async () => {
  assert.equal(await m.getByRole('navigation', { name: 'Main navigation' }).isVisible(), false);
  await m.getByRole('button', { name: 'Open navigation' }).click();
  const nav = m.getByRole('navigation', { name: 'Main navigation' });
  await nav.waitFor();
  await nav.getByRole('link', { name: 'Projects' }).click();
  await m.waitForURL('**/projects');
  await m.getByRole('heading', { name: 'Projects', level: 1 }).waitFor();
  await nav.waitFor({ state: 'hidden' }); // the drawer closes after choosing a page
  await m.getByRole('button', { name: 'Open navigation' }).click();
  await m.getByRole('button', { name: 'Close navigation' }).click();
  await nav.waitFor({ state: 'hidden' });
});

await step('search opens from the top bar on a small screen', async () => {
  await m.getByRole('button', { name: 'Search', exact: true }).click();
  const box = m.getByRole('combobox', { name: 'Search projects, tasks and people' });
  await box.fill('Backend');
  await m.getByRole('option', { name: /Backend Development/ }).first().click();
  await m.waitForURL('**/tasks/**');
});

await step('work pages fit a phone screen', async () => {
  await fits(m, '/dashboard', heading('Dashboard'));
  await fits(m, '/my-tasks', heading('My tasks'));
  await fits(m, '/projects', heading('Projects'));
  await fits(m, '/projects/1', heading('Smart Campus Management System'));
  await fits(m, '/projects/1/tasks', heading('Smart Campus Management System'));
  await fits(m, '/projects/1/team', heading('Smart Campus Management System'));
  await fits(m, '/tasks/2', heading('Backend Development'));
  await fits(m, '/team', heading('Team'));
  await shot(m, 'mobile-team');
});

await step('the board scrolls inside its own area, not the whole page', async () => {
  await fits(m, '/board/1', (page) => page.getByRole('region', { name: /To do/ }));
  await m.getByRole('region', { name: /Done/ }).scrollIntoViewIfNeeded();
  await m.getByRole('region', { name: /Done/ }).getByText('Database Design').waitFor();
  await shot(m, 'mobile-board');
});

await step('insight pages fit a phone screen', async () => {
  await fits(m, '/allocation', heading('Smart allocation'));
  await fits(m, '/workload', heading('Workload analytics'));
  await fits(m, '/risk', heading('Risk monitor'));
  await fits(m, '/skill-gap', heading('Skill gap analysis'));
  await fits(m, '/what-if', heading('What-if simulation'));
  await fits(m, '/reports', heading('Reports'));
});

await step('collaboration and settings pages fit a phone screen', async () => {
  await fits(m, '/messages', heading('Messages'));
  await fits(m, '/files', heading('Files'));
  await fits(m, '/notifications', heading('Notifications'));
  await fits(m, '/github', heading('GitHub'));
  await fits(m, '/settings/profile', heading('Settings'));
  await fits(m, '/settings/notifications', heading('Settings'));
});

await step('a conversation can be opened, written in and left again', async () => {
  await m.goto(`${BASE}/messages`);
  await m.getByRole('list', { name: 'Conversation list' }).getByRole('button').first().click();
  await m.getByRole('log', { name: 'Messages' }).waitFor();
  assert.equal(await m.getByRole('list', { name: 'Conversation list' }).isVisible(), false); // one pane at a time
  await m.getByLabel('Message', { exact: true }).fill('Sent from a phone');
  await m.getByRole('button', { name: 'Send' }).click();
  await m.getByRole('log', { name: 'Messages' }).getByText('Sent from a phone').waitFor();
  await m.getByRole('button', { name: 'Back to conversations' }).click();
  await m.getByRole('list', { name: 'Conversation list' }).waitFor();
});

await step('sign-in and registration pages fit a phone screen', async () => {
  const context = await browser.newContext({ viewport: PHONE });
  const page = await context.newPage();
  await fits(page, '/', (p) => p.getByRole('link', { name: /Sign in/ }).first());
  await fits(page, '/login', heading('Sign in'));
  await fits(page, '/register', heading('Create your account'));
  await fits(page, '/forgot-password', (p) => p.getByRole('button', { name: /reset link/i }));
  await context.close();
});

await browser.close();
process.exit(finish() ? 1 : 0);
