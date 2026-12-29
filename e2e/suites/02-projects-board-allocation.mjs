// Projects, tasks, the Kanban board with drag and drop, dependencies, smart allocation and the analytics pages.
import assert from 'node:assert/strict';
import { BASE, drag, finish, launch, open, step } from '../lib.mjs';

const browser = await launch();
const mgr = await open(browser, 'manager', 'manager123');
const { page, api } = mgr;
const column = (p, id) => p.locator(`[data-column="${id}"]`);
const card = (p, title) => p.locator('li[data-task-id]').filter({ has: p.getByRole('link', { name: title, exact: true }) });
const cardIn = (p, col, title) => column(p, col).locator('li[data-task-id]').filter({ has: p.getByRole('link', { name: title, exact: true }) });
const tasksOf = async () => (await api('GET', '/orgs/1/projects/1/tasks')).body.tasks;
const byTitle = async (title) => (await tasksOf()).find((t) => t.title === title);

await page.goto(`${BASE}/projects/1/board`);
await card(page, 'Cloud Deployment Architecture').waitFor();

await step('board shows the four columns with the seeded tasks', async () => {
  for (const [id, n] of [['NOT_STARTED', 3], ['IN_PROGRESS', 4], ['IN_REVIEW', 0], ['COMPLETED', 1]]) assert.equal(await column(page, id).locator('li[data-task-id]').count(), n, id);
});

// a second person watches the same board (real-time check)
const watcher = await open(browser, 'aarav', 'aarav123');
await watcher.page.goto(`${BASE}/projects/1/board`);
await card(watcher.page, 'Cloud Deployment Architecture').waitFor();

await step('drag a task to "In progress": saved on the server', async () => {
  await drag(page, card(page, 'Cloud Deployment Architecture'), column(page, 'IN_PROGRESS').locator('ul'));
  await cardIn(page, 'IN_PROGRESS', 'Cloud Deployment Architecture').waitFor();
  await page.waitForTimeout(600);
  assert.equal((await byTitle('Cloud Deployment Architecture')).status, 'IN_PROGRESS');
});

await step('the move appears on another user\'s board without a reload (Socket.IO)', async () => {
  await column(watcher.page, 'IN_PROGRESS').locator('li[data-task-id]', { hasText: 'Cloud Deployment Architecture' }).waitFor({ timeout: 8000 });
});

await step('the move survives a reload', async () => {
  await page.reload();
  await cardIn(page, 'IN_PROGRESS', 'Cloud Deployment Architecture').waitFor();
});

await step('a task that waits for another task cannot be dragged forward: rolled back with the reason', async () => {
  await drag(page, card(page, 'System Documentation'), column(page, 'IN_REVIEW').locator('ul'));
  await page.getByText(/Cannot advance progress because prerequisite task/).waitFor({ timeout: 8000 });
  await column(page, 'NOT_STARTED').locator('li[data-task-id]', { hasText: 'System Documentation' }).waitFor();
  const t = await byTitle('System Documentation');
  assert.equal(t.status, 'NOT_STARTED');
  assert.equal(t.progress, 0);
});

await step('the same rule holds when the API is called directly (cannot be bypassed)', async () => {
  const t = await byTitle('System Documentation');
  const res = await api('POST', `/orgs/1/tasks/${t.id}/progress`, { status: 'COMPLETED' });
  assert.equal(res.status, 409);
  assert.equal(res.body.error.code, 'DEPENDENCY_BLOCKED');
});

await step('move a task to Done from the card menu: progress becomes 100%', async () => {
  await card(page, 'Backend Development').getByRole('button', { name: /Move "Backend Development"/ }).click();
  await page.getByRole('menuitem', { name: 'Done' }).click();
  await column(page, 'COMPLETED').locator('li[data-task-id]', { hasText: 'Backend Development' }).waitFor();
  await page.waitForTimeout(500);
  const t = await byTitle('Backend Development');
  assert.equal(t.status, 'COMPLETED'); assert.equal(t.progress, 100);
});

await step('reorder inside a column: the new order is saved', async () => {
  const before = (await column(page, 'IN_PROGRESS').locator('li[data-task-id]').allInnerTexts()).map((t) => t.split('\n').find((l) => /Pipeline|Predictor|Frontend|Cloud/.test(l)));
  const cards = column(page, 'IN_PROGRESS').locator('li[data-task-id]');
  const last = cards.nth((await cards.count()) - 1); const first = cards.nth(0);
  const lastTitle = (await last.locator('a').first().innerText()).trim();
  await drag(page, last, first, { dy: -30 });
  await page.waitForTimeout(600);
  await page.reload();
  await column(page, 'IN_PROGRESS').locator('li[data-task-id]').first().waitFor();
  const firstTitle = (await column(page, 'IN_PROGRESS').locator('li[data-task-id]').first().locator('a').first().innerText()).trim();
  assert.equal(firstTitle, lastTitle, `order before: ${before.join(' / ')}`);
});

await step('a team member can move only their own task', async () => {
  const w = watcher.page;
  await w.reload();
  await card(w, 'Frontend UI Components').waitFor();
  assert.equal(await card(w, 'Frontend UI Components').getByRole('button', { name: /^Move/ }).count(), 0);
  const res = await watcher.api('POST', `/orgs/1/tasks/${(await byTitle('Frontend UI Components')).id}/progress`, { status: 'COMPLETED' });
  assert.equal(res.status, 403);
});
await watcher.context.close();

let newTaskId = 0;
await step('create a task with required skills from the board', async () => {
  await page.getByRole('button', { name: 'New task' }).click();
  const dialog = page.getByRole('dialog', { name: 'New task' });
  await dialog.getByRole('button', { name: 'Create task' }).click();
  await dialog.getByText('Please enter a title.').waitFor();
  await dialog.getByLabel(/^Title/).fill('E2E payment gateway');
  await dialog.getByLabel(/^Estimated hours/).fill('12');
  await dialog.getByRole('button', { name: 'Add skill' }).click();
  await dialog.getByLabel('Skill 1 name').fill('Java');
  await dialog.getByLabel('Skill 1 minimum level').selectOption('4');
  await dialog.getByRole('button', { name: 'Create task' }).click();
  await page.getByText('Task "E2E payment gateway" created.').waitFor();
  await column(page, 'NOT_STARTED').locator('li[data-task-id]', { hasText: 'E2E payment gateway' }).waitFor();
  newTaskId = (await byTitle('E2E payment gateway')).id;
  assert.ok(newTaskId > 0);
});

await step('smart allocation: evaluate, compare candidates, approve the recommendation', async () => {
  await page.goto(`${BASE}/allocation?task=${newTaskId}`);
  await page.getByRole('region', { name: 'Recommended candidate' }).waitFor();
  const rows = page.getByRole('region', { name: 'All candidates' }).locator('tbody tr');
  assert.ok((await rows.count()) >= 4);
  const scores = (await rows.locator('td:nth-child(4)').allInnerTexts()).map(Number);
  assert.deepEqual(scores, [...scores].sort((a, b) => b - a), 'candidates are ranked by overall score');
  const recommended = (await page.getByRole('region', { name: 'Recommended candidate' }).locator('p').nth(1).innerText()).trim();
  await page.getByRole('button', { name: `Approve and assign to ${recommended}` }).click();
  await page.getByText(`Assigned to ${recommended}.`, { exact: true }).waitFor();
  assert.equal((await byTitle('E2E payment gateway')).assignedUserName, recommended);
});

await step('the decision is recorded in the history with its scores', async () => {
  await page.getByRole('tab', { name: 'Decision history' }).click();
  const row = page.locator('tbody tr', { hasText: 'E2E payment gateway' }).first();
  await row.waitFor();
  assert.match(await row.innerText(), /Approved/);
  await row.getByRole('button', { name: /Show details/ }).click();
  await page.getByText('Candidates at that moment').waitFor();
});

await step('manager override and rejection are both possible', async () => {
  const t = await byTitle('API Integration and Testing');
  await page.goto(`${BASE}/allocation?task=${t.id}`);
  await page.getByRole('region', { name: 'All candidates' }).waitFor();
  await page.getByRole('radio', { name: 'Choose Aarav Patel' }).check();
  await page.getByText('Your choice differs from the recommendation').waitFor();
  await page.getByLabel('Note for the decision record').fill('Aarav knows this module');
  await page.getByRole('button', { name: 'Approve and assign to Aarav Patel' }).click();
  await page.getByText(/Assigned to Aarav Patel \(your choice/).waitFor();
  const other = await byTitle('System Documentation');
  await page.goto(`${BASE}/allocation?task=${other.id}`);
  await page.getByRole('button', { name: 'Reject recommendation' }).click();
  await page.getByText('Recommendation rejected. The assignment was not changed.').waitFor();
  assert.equal((await byTitle('System Documentation')).assignedUserId, null);
});

await step('a circular dependency is refused', async () => {
  // Backend Development -> depends on Database Design. Making Database Design depend on Backend Development closes a cycle.
  const db = await byTitle('Database Design'); const be = await byTitle('Backend Development');
  await page.goto(`${BASE}/tasks/${db.id}`);
  await page.getByLabel('Task this one depends on').selectOption(String(be.id));
  await page.getByRole('button', { name: 'Add dependency' }).click();
  await page.getByText(/would introduce a cyclical dependency loop/).waitFor({ timeout: 8000 });
  assert.equal((await byTitle('Database Design')).prerequisiteIds.length, 0);
});

await step('task page: progress slider, checklist and comment', async () => {
  const t = await byTitle('Python Data Pipeline');
  await page.goto(`${BASE}/tasks/${t.id}`);
  await page.getByLabel(/^Progress:/).fill('60');
  await page.getByRole('button', { name: 'Save progress' }).click();
  await page.getByLabel('New checklist item').fill('Write loader tests');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await page.getByRole('checkbox', { name: 'Write loader tests' }).check();
  await page.getByLabel('Write a comment').fill('Loader is ready for review.');
  await page.getByRole('button', { name: 'Add comment' }).click();
  await page.getByText('Loader is ready for review.').waitFor();
  await page.waitForTimeout(400);
  const after = await byTitle('Python Data Pipeline');
  assert.equal(after.progress, 60); assert.equal(after.subtaskDone, 1); assert.equal(after.commentCount, 1);
});

await step('what-if simulation runs without changing live data', async () => {
  const before = JSON.stringify(await tasksOf());
  await page.goto(`${BASE}/what-if`);
  await page.getByLabel(/^Person/).selectOption({ label: 'Rohan Gupta' });
  await page.getByRole('button', { name: 'Run simulation' }).click();
  await page.getByRole('heading', { name: /Affected tasks/ }).waitFor();
  await page.getByText(/Rohan Gupta is marked as unavailable/).waitFor();
  assert.equal(JSON.stringify(await tasksOf()), before);
  const team = (await api('GET', '/orgs/1/team')).body.members.find((m) => m.fullName === 'Rohan Gupta');
  assert.equal(team.isAvailable, true);
});

await step('reports: text report is shown and can be downloaded', async () => {
  await page.goto(`${BASE}/reports`);
  const text = page.getByLabel('Project Summary report text');
  await text.waitFor();
  assert.match(await text.innerText(), /SMART CAMPUS MANAGEMENT SYSTEM/);
  assert.match(await text.innerText(), /Overall Progress:/);
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('link', { name: 'Download .txt' }).click()]);
  assert.match(download.suggestedFilename(), /summary-report\.txt$/);
  await page.getByRole('radio', { name: /Deadline risk/ }).click();
  await page.getByLabel('Deadline Risk report text').waitFor();
});

/**
 * Opens a dialog and types into one of its fields in the same instant, the way a very fast machine
 * (or this test on a fast machine) does. Returns what the field holds shortly afterwards.
 */
function typedAtOnce(target, buttonName, fieldName) {
  return target.evaluate(
    async ([button, field]) => {
      [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === button).click();
      for (let i = 0; i < 5 && !document.querySelector('[role="dialog"]'); i++) await null; // React renders the dialog in a microtask
      const input = document.querySelector(`[role="dialog"] [name="${field}"]`);
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, 'Typed at once');
      input.dispatchEvent(new Event('input', { bubbles: true }));
      await new Promise((resolve) => setTimeout(resolve, 400));
      return document.querySelector(`[role="dialog"] [name="${field}"]`).value;
    },
    [buttonName, fieldName],
  );
}

await step('what is typed in the instant a dialog opens is kept', async () => {
  await page.goto(`${BASE}/projects`);
  await page.getByRole('button', { name: 'New project' }).waitFor();
  assert.equal(await typedAtOnce(page, 'New project', 'name'), 'Typed at once');
  await page.goto(`${BASE}/projects/1/board`);
  await page.getByRole('button', { name: 'New task' }).first().waitFor();
  assert.equal(await typedAtOnce(page, 'New task', 'title'), 'Typed at once');
});

await step('projects: create a project, then delete it', async () => {
  await page.goto(`${BASE}/projects`);
  await page.getByRole('button', { name: 'New project' }).click();
  const dialog = page.getByRole('dialog', { name: 'New project' });
  await dialog.getByLabel(/^Project name/).fill('Smart Campus Management System');
  await dialog.getByRole('button', { name: 'Create project' }).click();
  await dialog.getByText(/already exists/).waitFor();
  await dialog.getByLabel(/^Project name/).fill('E2E Mobile App');
  await dialog.getByRole('button', { name: 'Create project' }).click();
  await page.waitForURL('**/projects/*');
  await page.getByRole('heading', { name: 'E2E Mobile App' }).waitFor();
  await page.getByRole('button', { name: 'More project actions' }).click();
  await page.getByRole('menuitem', { name: 'Delete project' }).click();
  await page.getByRole('button', { name: 'Delete project' }).click();
  await page.waitForURL('**/projects');
  assert.equal((await api('GET', '/orgs/1/projects')).body.projects.some((p) => p.name === 'E2E Mobile App'), false);
});
await mgr.context.close();

// ---- team member: own skills, availability, forbidden pages
const member = await open(browser, 'aarav', 'aarav123');
await step('a team member edits their own skills and availability', async () => {
  const p = member.page;
  await p.goto(`${BASE}/settings/profile`);
  await p.getByLabel('Skill', { exact: true }).fill('Docker');
  await p.getByRole('button', { name: 'Add skill' }).click();
  await p.getByText('Docker saved at level 3.').waitFor();
  await p.getByRole('switch', { name: 'Available for new tasks' }).click();
  await p.getByText('You are marked as unavailable.').waitFor();
  const me = (await member.api('GET', '/orgs/1/team')).body.members.find((m) => m.username === 'aarav');
  assert.equal(me.isAvailable, false);
  assert.ok(me.skills.some((s) => s.name === 'Docker' && s.level === 3));
  await p.getByRole('switch', { name: 'Available for new tasks' }).click();
  await p.getByText('You are marked as available.').waitFor();
});
await step('manager-only pages are closed to a team member (UI and API)', async () => {
  const p = member.page;
  for (const path of ['/allocation', '/risk', '/skill-gap', '/reports', '/what-if']) {
    await p.goto(`${BASE}${path}`);
    await p.getByText('You do not have access').waitFor();
  }
  assert.equal((await member.api('GET', '/orgs/1/analytics/risk')).status, 403);
  assert.equal((await member.api('GET', '/orgs/1/allocation/tasks')).status, 403);
  assert.equal((await member.api('PUT', '/orgs/1/allocation/weights', { skill: 25, workload: 25, availability: 25, deadline: 25 })).status, 403);
  const wl = (await member.api('GET', '/orgs/1/analytics/workload')).body;
  assert.equal(wl.scope, 'SELF'); assert.equal(wl.members.length, 1);
});
await member.context.close();

// ---- administrator: weights and members
const admin = await open(browser, 'admin', 'admin123');
await step('only weights that add up to 100 can be saved; saved weights are used by the engine', async () => {
  const p = admin.page;
  await p.goto(`${BASE}/allocation`);
  await p.getByRole('tab', { name: 'Weights' }).click();
  await p.getByLabel('Skill compatibility').fill('50');
  await p.getByText(/Total: 110%/).waitFor();
  assert.equal(await p.getByRole('button', { name: 'Save weights' }).isDisabled(), true);
  await p.getByLabel('Workload suitability').fill('15');
  await p.getByText('Total: 100%').waitFor();
  await p.getByRole('button', { name: 'Save weights' }).click();
  await p.getByText(/Weights saved/).waitFor();
  const w = (await admin.api('GET', '/orgs/1/allocation/weights')).body.weights;
  assert.deepEqual(w, { skill: 0.5, workload: 0.15, availability: 0.2, deadline: 0.15 });
  const bad = await admin.api('PUT', '/orgs/1/allocation/weights', { skill: 50, workload: 50, availability: 20, deadline: 15 });
  assert.equal(bad.status, 400);
  await p.getByRole('button', { name: 'Use the defaults' }).click();
  await p.getByRole('button', { name: 'Save weights' }).click();
  await p.getByText(/Weights saved/).first().waitFor();
  await p.waitForTimeout(300);
  assert.deepEqual((await admin.api('GET', '/orgs/1/allocation/weights')).body.weights, { skill: 0.4, workload: 0.25, availability: 0.2, deadline: 0.15 });
});
await step('administrator invites a person and gets a link; role change works', async () => {
  const p = admin.page;
  await p.goto(`${BASE}/settings/members`);
  await p.getByLabel(/^E-mail address/).fill(`new.${Date.now().toString(36)}@example.test`);
  await p.getByRole('button', { name: 'Send invitation' }).click();
  const link = p.getByLabel('Invitation link');
  await link.waitFor();
  assert.match(await link.inputValue(), /\/invite\/[A-Za-z0-9_-]{20,}/);
  await p.getByLabel('Role of Ishita Rao').selectOption('PROJECT_MANAGER');
  await p.getByText('Role changed to project manager.').waitFor();
  await p.getByLabel('Role of Ishita Rao').selectOption('TEAM_MEMBER');
  await p.getByText('Role changed to team member.').waitFor();
});
await admin.context.close();

await browser.close();
process.exit(finish() ? 1 : 0);
