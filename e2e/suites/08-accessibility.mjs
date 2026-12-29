// Accessibility: every page, and the dialogs and menus used most, pass the automated WCAG 2.1 A and AA
// checks of axe-core: in the light theme, in the dark theme and on a phone-sized screen.
// An automated check finds contrast, naming and structure problems; it does not replace a test with a screen reader.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { BASE, finish, launch, open, step } from '../lib.mjs';

const axeSource = fs.readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');
const RULES = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];
const PHONE = { width: 390, height: 844 };

const PUBLIC_PAGES = ['/', '/login', '/register', '/forgot-password'];
const APP_PAGES = [
  '/dashboard',
  '/my-tasks',
  '/projects',
  '/projects/1',
  '/projects/1/board',
  '/projects/1/tasks',
  '/projects/1/team',
  '/projects/1/files',
  '/projects/1/activity',
  '/projects/1/github',
  '/board',
  '/tasks/2',
  '/allocation',
  '/workload',
  '/risk',
  '/skill-gap',
  '/what-if',
  '/reports',
  '/team',
  '/team/5',
  '/messages',
  '/messages/1',
  '/files',
  '/notifications',
  '/github',
  '/invitations',
  '/settings/profile',
  '/settings/notifications',
  '/settings/members',
];

/** Runs axe-core on what is on screen now. One readable line per rule that is broken. */
async function violations(page) {
  await page.waitForTimeout(350); // entrance animations are over: a half-transparent element would fail the contrast check
  await page.evaluate(axeSource);
  const result = await page.evaluate((tags) => window.axe.run(document, { runOnly: { type: 'tag', values: tags } }), RULES);
  return result.violations.map((v) => `${v.id} on ${v.nodes.length} element(s), first: ${v.nodes[0].target.join(' ')}`);
}

async function goto(page, path) {
  await page.goto(`${BASE}${path}`);
  await page
    .getByRole('heading')
    .first()
    .waitFor({ timeout: 15000 })
    .catch(() => {
      throw new Error(`${path}: the page did not show its heading`);
    });
  await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {}); // lists and charts have loaded
}

/** Checks a list of pages and reports every page that fails, not only the first one. */
async function checkPages(page, paths) {
  const failures = [];
  for (const path of paths) {
    await goto(page, path);
    for (const line of await violations(page)) failures.push(`${path}: ${line}`);
  }
  assert.deepEqual(failures, []);
}

/** Checks the current state of a page (an open dialog or menu). */
async function checkState(page, name) {
  const found = await violations(page);
  assert.deepEqual(found.map((line) => `${name}: ${line}`), []);
}

const setTheme = (page, theme) => page.evaluate((value) => localStorage.setItem('scpm.theme', value), theme);

const browser = await launch();
const M = await open(browser, 'manager', 'manager123');
const m = M.page;

await step('sign-in and registration pages (light theme)', async () => {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  await checkPages(page, PUBLIC_PAGES);
  await context.close();
});

await step(`all ${APP_PAGES.length} pages of the application (light theme)`, async () => {
  await checkPages(m, APP_PAGES);
});

await step('an evaluated allocation with its candidates', async () => {
  await goto(m, '/allocation');
  await m.getByRole('button', { name: /Cloud Deployment Architecture/ }).first().click();
  await m.getByRole('region', { name: 'All candidates' }).waitFor();
  await checkState(m, 'evaluated allocation');
});

await step('the new task dialog with a label chosen', async () => {
  await goto(m, '/projects/1/board');
  await m.getByRole('button', { name: 'New task' }).first().click();
  const dialog = m.getByRole('dialog');
  await dialog.waitFor();
  await dialog.getByRole('checkbox', { name: 'backend', exact: true }).click();
  await checkState(m, 'new task dialog');
  await m.keyboard.press('Escape');
});

await step('the menu of a board card and of a project', async () => {
  await goto(m, '/projects/1/board');
  await m.getByRole('button', { name: /^Move / }).first().click();
  await m.getByRole('menu').waitFor();
  await checkState(m, 'board card menu');
  await m.keyboard.press('Escape');
  await goto(m, '/projects/1');
  await m.getByRole('button', { name: 'More project actions' }).click();
  await m.getByRole('menu', { name: 'Project actions' }).waitFor();
  await checkState(m, 'project menu');
  await m.keyboard.press('Escape');
});

await step('workspace switcher, notifications, account and search in the top bar', async () => {
  await goto(m, '/dashboard');
  await m.getByRole('button', { name: /Smart Campus Labs/ }).click();
  await m.getByRole('menu', { name: 'Workspace' }).waitFor();
  await checkState(m, 'workspace switcher');
  await m.keyboard.press('Escape');

  await m.getByRole('button', { name: /^Notifications/ }).click();
  await m.getByRole('dialog', { name: 'Notifications' }).waitFor();
  await checkState(m, 'notifications');
  await m.keyboard.press('Escape');

  await m.getByRole('button', { name: /Account menu/ }).click();
  await m.getByRole('dialog', { name: 'Account' }).waitFor();
  await checkState(m, 'account');
  await m.keyboard.press('Escape');

  await m.keyboard.press('Control+k');
  await m.getByRole('combobox', { name: 'Search projects, tasks and people' }).fill('Backend');
  await m.getByRole('option', { name: /Backend Development/ }).first().waitFor();
  await checkState(m, 'search');
  await m.keyboard.press('Escape');
});

await step('Escape closes a menu and gives the focus back to its button', async () => {
  await goto(m, '/projects/1');
  const button = m.getByRole('button', { name: 'More project actions' });
  await button.click();
  await m.getByRole('menuitem', { name: 'Edit project' }).focus();
  await m.keyboard.press('Escape');
  await m.getByRole('menu', { name: 'Project actions' }).waitFor({ state: 'hidden' });
  assert.equal(await button.evaluate((element) => element === document.activeElement), true);
});

await step('a wide table can be scrolled with the keyboard when it does not fit', async () => {
  const P = await open(browser, 'manager', 'manager123', PHONE);
  await goto(P.page, '/projects/1/tasks');
  const area = P.page.getByRole('group', { name: 'Tasks of this project' });
  await area.waitFor();
  assert.equal(await area.getAttribute('tabindex'), '0');
  await area.focus();
  await P.page.keyboard.press('ArrowRight');
  await P.page.waitForTimeout(250);
  assert.ok((await area.evaluate((element) => element.scrollLeft)) > 0, 'the arrow key did not scroll the table');
  await P.context.close();
  // On a wide screen the same table fits, so it is not an extra stop for the Tab key.
  await goto(m, '/projects/1/tasks');
  assert.equal(await m.getByRole('group', { name: 'Tasks of this project' }).count(), 0);
});

await step('public and application pages in the dark theme', async () => {
  await setTheme(m, 'dark');
  await checkPages(m, [...APP_PAGES, '/this-page-does-not-exist']);
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  await page.goto(`${BASE}/login`);
  await setTheme(page, 'dark');
  await checkPages(page, PUBLIC_PAGES);
  await context.close();
  await setTheme(m, 'light');
});

await step('all pages on a phone-sized screen', async () => {
  const P = await open(browser, 'manager', 'manager123', PHONE);
  await checkPages(P.page, APP_PAGES);
  await P.context.close();
});

await step('pages only an administrator sees', async () => {
  const A = await open(browser, 'admin', 'admin123');
  await checkPages(A.page, ['/dashboard', '/settings/organization', '/settings/workspaces', '/settings/platform', '/settings/members']);
  await A.context.close();
});

await step('the pages of a team member', async () => {
  const T = await open(browser, 'aarav', 'aarav123');
  await checkPages(T.page, ['/dashboard', '/my-tasks', '/projects/1', '/projects/1/board', '/tasks/2', '/team/3', '/settings/profile']);
  await T.context.close();
});

await browser.close();
process.exit(finish() ? 1 : 0);
