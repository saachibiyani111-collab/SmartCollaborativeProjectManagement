// File manager (upload, preview, download, permissions) and the notification centre with live delivery and preferences.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { BASE, BASE_RE, finish, fixture, launch, open, pdfFixture, shot, step } from '../lib.mjs';

const browser = await launch();
const P = await open(browser, 'manager', 'manager123'); // Priya, manager of project 1
const A = await open(browser, 'aarav', 'aarav123'); // contributor in project 1
const p = P.page; const a = A.page;
const PDF = pdfFixture();
const RELEASE_PLAN = fixture('release-plan.txt', 'Release plan\n- freeze on Friday\n- deploy on Monday\n');
const MEETING_NOTES = fixture('meeting-notes.md', '# Notes\nAarav will review the API.\n');
const EXE = fixture('script.exe', 'MZ fake');
const FAKE_PNG = fixture('fake.png', 'this is not an image');
let pdfId = 0; let txtId = 0;
const row = (page, name) => page.locator('li', { has: page.getByText(name, { exact: true }) }).first();

await step('Files page: upload a file to a project through the dialog', async () => {
  await p.goto(`${BASE}/files`);
  await p.getByRole('heading', { name: 'Files', level: 1 }).waitFor();
  await p.getByText('No files yet').waitFor();
  await p.getByRole('button', { name: 'Upload file' }).first().click();
  const dialog = p.getByRole('dialog', { name: 'Upload a file' });
  await dialog.getByLabel(/^Project/).selectOption({ label: 'Smart Campus Management System' });
  await dialog.locator('input[type="file"]').setInputFiles(PDF);
  await dialog.waitFor({ state: 'detached', timeout: 8000 });
  await row(p, 'design-notes.pdf').waitFor();
  await row(p, 'design-notes.pdf').getByRole('link', { name: 'Smart Campus Management System' }).waitFor();
  await p.getByText('1 file', { exact: true }).waitFor();
  const list = (await P.api('GET', '/orgs/1/files')).body;
  pdfId = list.items[0].id;
  assert.equal(list.items[0].scope, 'PROJECT');
});

await step('PDF preview opens inside the app and the download keeps the original name', async () => {
  await p.getByRole('button', { name: 'Preview design-notes.pdf' }).click();
  const dialog = p.getByRole('dialog', { name: 'design-notes.pdf' });
  const frame = dialog.locator('iframe');
  await frame.waitFor({ timeout: 8000 });
  assert.match(await frame.getAttribute('src'), new RegExp(`^blob:${BASE_RE}/`));
  await p.waitForTimeout(1500);
  await shot(p, 'pdf-preview-blob');
  const [download] = await Promise.all([p.waitForEvent('download'), dialog.getByRole('link', { name: 'Download' }).click()]);
  assert.equal(download.suggestedFilename(), 'design-notes.pdf');
  assert.equal(fs.statSync(await download.path()).size, fs.statSync(PDF).size);
  await p.keyboard.press('Escape');
});

await step('a wrong file type and a renamed file are refused with a clear message', async () => {
  await p.getByRole('button', { name: 'Upload file' }).first().click();
  const dialog = p.getByRole('dialog', { name: 'Upload a file' });
  await dialog.locator('input[type="file"]').setInputFiles(EXE);
  await p.getByText(/Files of type "\.exe" cannot be uploaded/).waitFor();
  await dialog.locator('input[type="file"]').setInputFiles(FAKE_PNG); // right extension, wrong content: refused by the server
  await p.getByText('The content of this file is not a valid .png file.').waitFor();
  await p.keyboard.press('Escape');
  assert.equal((await P.api('GET', '/orgs/1/files')).body.total, 1);
});

await step('project "Files" tab: another member sees a new upload without reloading', async () => {
  await a.goto(`${BASE}/projects/1/files`);
  await a.getByRole('heading', { name: 'Files', level: 2 }).waitFor();
  await row(a, 'design-notes.pdf').waitFor();
  await p.goto(`${BASE}/projects/1/files`);
  await p.locator('section', { has: p.getByRole('heading', { name: 'Files', level: 2 }) }).locator('input[type="file"]').setInputFiles(RELEASE_PLAN);
  await row(p, 'release-plan.txt').waitFor();
  await row(a, 'release-plan.txt').waitFor({ timeout: 8000 });
  txtId = (await P.api('GET', '/orgs/1/files?search=release')).body.items[0].id;
});

await step('text preview shows the content', async () => {
  await a.getByRole('button', { name: 'Preview release-plan.txt' }).click();
  await a.getByRole('dialog', { name: 'release-plan.txt' }).getByText('freeze on Friday').waitFor();
  await a.keyboard.press('Escape');
});

await step('a contributor can delete only their own files', async () => {
  assert.equal(await a.getByRole('button', { name: 'Delete release-plan.txt' }).count(), 0);
  assert.equal((await A.api('DELETE', `/orgs/1/files/${txtId}`)).status, 403);
  await a.locator('section', { has: a.getByRole('heading', { name: 'Files', level: 2 }) }).locator('input[type="file"]').setInputFiles(MEETING_NOTES);
  await row(a, 'meeting-notes.md').waitFor();
  await a.getByRole('button', { name: 'Delete meeting-notes.md' }).click();
  await a.getByRole('dialog', { name: 'Delete this file?' }).getByRole('button', { name: 'Delete file' }).click();
  await row(a, 'meeting-notes.md').waitFor({ state: 'detached' });
  await row(p, 'meeting-notes.md').waitFor({ state: 'detached', timeout: 8000 });
});

await step('a viewer can open files but not upload; someone outside the project gets nothing', async () => {
  assert.equal((await P.api('POST', '/orgs/1/projects/1/members', { userId: 8, role: 'VIEWER' })).status, 201);
  const I = await open(browser, 'ishita', 'ishita123');
  await I.page.goto(`${BASE}/projects/1/files`);
  await row(I.page, 'design-notes.pdf').waitFor();
  assert.equal(await I.page.getByRole('button', { name: 'Upload file' }).count(), 0);
  assert.equal(await I.page.getByRole('button', { name: /^Delete / }).count(), 0);
  const refused = await I.page.request.post(`${BASE}/api/orgs/1/files`, { headers: { Origin: BASE }, multipart: { scope: 'PROJECT', projectId: '1', file: { name: 'x.txt', mimeType: 'text/plain', buffer: Buffer.from('x') } } });
  assert.equal(refused.status(), 403);
  assert.equal((await I.api('GET', `/orgs/1/files/${pdfId}/download`)).status, 200);
  await I.context.close();
  await P.api('DELETE', '/orgs/1/projects/1/members/8');

  const K = await open(browser, 'kabir', 'kabir123'); // manages another project, not a member of this one
  assert.equal((await K.api('GET', `/orgs/1/files/${pdfId}/download`)).status, 404);
  assert.equal((await K.api('GET', `/orgs/1/files/${pdfId}/preview`)).status, 404);
  assert.equal((await K.api('DELETE', `/orgs/1/files/${pdfId}`)).status, 404);
  assert.equal((await K.api('GET', '/orgs/1/files?projectId=1')).body.total, 0);
  await K.page.goto(`${BASE}/files`);
  await K.page.getByText('No files yet').waitFor();
  await K.context.close();
});

await step('Files page: filter by project and by name; conversation attachments are listed with their conversation', async () => {
  // a task attachment and a chat attachment
  const task = await p.request.post(`${BASE}/api/orgs/1/files`, { headers: { Origin: BASE }, multipart: { scope: 'TASK', taskId: '2', file: { name: 'api-contract.json', mimeType: 'application/json', buffer: Buffer.from('{"version": 1}') } } });
  assert.equal(task.status(), 201);
  const direct = (await P.api('POST', '/orgs/1/conversations/direct', { userId: 3 })).body.conversation;
  const chatFile = await p.request.post(`${BASE}/api/orgs/1/files`, { headers: { Origin: BASE }, multipart: { scope: 'CHAT', conversationId: String(direct.id), file: { name: 'budget.csv', mimeType: 'text/csv', buffer: Buffer.from('item,cost\nserver,120\n') } } });
  const chatFileId = (await chatFile.json()).file.id;
  assert.equal((await P.api('POST', `/orgs/1/conversations/${direct.id}/messages`, { body: 'Budget attached', attachmentIds: [chatFileId] })).status, 201);

  await p.goto(`${BASE}/files`);
  await row(p, 'api-contract.json').getByRole('link', { name: 'Backend Development' }).waitFor();
  await p.getByText('3 files', { exact: true }).waitFor();
  assert.equal(await p.getByText('budget.csv').count(), 0); // chat files are a separate view
  await p.getByLabel('Search by file name').fill('contract');
  await p.getByText('1 file', { exact: true }).waitFor();
  await p.getByLabel('Search by file name').fill('nothing-like-this');
  await p.getByText('No file matches').waitFor();
  await p.getByLabel('Search by file name').fill('');
  await p.getByLabel('Project', { exact: true }).selectOption({ label: 'Smart Campus Management System' });
  await p.getByText('3 files', { exact: true }).waitFor();
  assert.deepEqual(await p.getByLabel('Project', { exact: true }).locator('option').allTextContents(), ['All projects', 'Smart Campus Management System']); // only her own projects
  await p.getByLabel('Project', { exact: true }).selectOption({ label: 'All projects' });
  const admin = await open(browser, 'admin', 'admin123');
  assert.equal((await admin.api('GET', '/orgs/1/files?projectId=2')).body.total, 0);
  assert.equal((await admin.api('GET', '/orgs/1/files?projectId=1')).body.total, 3);
  await admin.context.close();

  await p.getByRole('radio', { name: 'Conversations' }).click();
  await row(p, 'budget.csv').getByRole('link', { name: 'Aarav Patel' }).waitFor();
  await a.goto(`${BASE}/files`);
  await a.getByRole('radio', { name: 'Conversations' }).click();
  await row(a, 'budget.csv').getByRole('link', { name: 'Priya Sharma' }).waitFor();
  // Meera is not in that conversation
  const M = await open(browser, 'meera', 'meera123');
  assert.equal((await M.api('GET', '/orgs/1/files?source=chats&search=budget')).body.total, 0);
  assert.equal((await M.api('GET', `/orgs/1/files/${chatFileId}/download`)).status, 404);
  await M.context.close();
});

await step('the manager deletes a file: it is gone for everyone and cannot be downloaded any more', async () => {
  await p.getByRole('radio', { name: 'Projects and tasks' }).click();
  await p.getByRole('button', { name: 'Delete release-plan.txt' }).click();
  await p.getByRole('dialog', { name: 'Delete this file?' }).getByRole('button', { name: 'Delete file' }).click();
  await row(p, 'release-plan.txt').waitFor({ state: 'detached' });
  assert.equal((await A.api('GET', `/orgs/1/files/${txtId}/download`)).status, 404);
});

// ------------------------------------------------------------------ notifications
const V = await open(browser, 'vikram', 'vikram123');
const v = V.page;
let before = 0;
await step('a notification arrives live: bell counter and toast, without reloading', async () => {
  before = (await V.api('GET', '/notifications/unread-count')).body.unread;
  assert.equal((await P.api('PUT', '/orgs/1/tasks/6/assignee', { userId: null })).status, 200);
  assert.equal((await P.api('PUT', '/orgs/1/tasks/6/assignee', { userId: 6 })).status, 200);
  await v.getByRole('button', { name: `Notifications, ${before + 1} unread` }).waitFor({ timeout: 8000 });
  await v.getByRole('status').filter({ hasText: /assigned/i }).first().waitFor({ timeout: 4000 });
});

await step('Notifications page: unread item, opening it marks it as read and goes to the task', async () => {
  await v.goto(`${BASE}/notifications`);
  const list = v.getByRole('list', { name: 'Notifications' });
  const item = list.locator('li[data-unread="true"]').first();
  await item.getByText(/Cloud Deployment Architecture/).waitFor();
  await v.getByRole('radio', { name: `Unread (${before + 1})` }).waitFor();
  await item.getByRole('button').first().click();
  await v.waitForURL('**/tasks/6');
  await v.getByRole('button', { name: before > 0 ? `Notifications, ${before} unread` : 'Notifications' }).waitFor({ timeout: 8000 });
});

await step('filter by kind and by unread; mark all as read; delete', async () => {
  await P.api('PUT', '/orgs/1/tasks/6/assignee', { userId: null });
  await P.api('PUT', '/orgs/1/tasks/6/assignee', { userId: 6 });
  await v.goto(`${BASE}/notifications`);
  const list = v.getByRole('list', { name: 'Notifications' });
  await list.locator('li[data-unread="true"]').first().waitFor();
  await v.getByLabel('Kind of notification').selectOption({ label: 'Invitations' });
  await v.getByText('No notifications of this kind').waitFor();
  await v.getByLabel('Kind of notification').selectOption({ label: 'Task assignments' });
  await list.getByText(/Cloud Deployment Architecture/).first().waitFor();
  const total = (await V.api('GET', '/notifications?type=ASSIGNMENT')).body.total;
  await v.getByText(new RegExp(`^${total} notifications?`)).waitFor();
  await v.getByLabel('Kind of notification').selectOption({ label: 'All kinds' });
  await v.getByRole('radio', { name: /^Unread/ }).click();
  await list.locator('li[data-unread="true"]').first().waitFor();
  await v.getByRole('button', { name: 'Mark all as read' }).click();
  await v.getByText('Nothing unread').waitFor();
  await v.getByRole('button', { name: 'Notifications', exact: true }).waitFor();
  await v.getByRole('radio', { name: 'All' }).click();
  const countBefore = (await V.api('GET', '/notifications')).body.total;
  await list.getByRole('button', { name: /^Delete "/ }).first().click();
  await v.getByText(new RegExp(`^${countBefore - 1} notifications?`)).waitFor();
  assert.equal((await V.api('GET', '/notifications')).body.total, countBefore - 1);
});

await step('notification preferences are respected', async () => {
  await v.getByRole('link', { name: 'Notification settings' }).click();
  await v.waitForURL('**/settings/notifications');
  const toggle = v.getByRole('switch', { name: /Task assignments/ });
  await toggle.waitFor();
  assert.equal(await toggle.getAttribute('aria-checked'), 'true');
  await toggle.click();
  await v.waitForTimeout(600);
  assert.equal((await V.api('GET', '/notifications/preferences')).body.preferences.taskAssignments, false);
  const assignmentsBefore = (await V.api('GET', '/notifications?type=ASSIGNMENT')).body.total;
  await P.api('PUT', '/orgs/1/tasks/6/assignee', { userId: null });
  await P.api('PUT', '/orgs/1/tasks/6/assignee', { userId: 6 });
  await v.waitForTimeout(800);
  assert.equal((await V.api('GET', '/notifications?type=ASSIGNMENT')).body.total, assignmentsBefore); // switched off: nothing new
  // switched on again: the next assignment is announced
  await toggle.click();
  await v.waitForTimeout(600);
  assert.equal((await V.api('GET', '/notifications/preferences')).body.preferences.taskAssignments, true);
  await P.api('PUT', '/orgs/1/tasks/6/assignee', { userId: null });
  await P.api('PUT', '/orgs/1/tasks/6/assignee', { userId: 6 });
  await v.waitForTimeout(800);
  assert.equal((await V.api('GET', '/notifications?type=ASSIGNMENT')).body.total, assignmentsBefore + 2); // "unassigned" and "assigned"
});

await step('a notification of another person cannot be read, marked or deleted', async () => {
  const own = (await P.api('GET', '/notifications')).body.items[0];
  if (!own) throw new Error('manager has no notification to test with');
  assert.equal((await V.api('POST', `/notifications/${own.id}/read`)).status, 404);
  await V.api('DELETE', `/notifications/${own.id}`);
  assert.ok((await P.api('GET', '/notifications')).body.items.some((n) => n.id === own.id));
});

await p.goto(`${BASE}/files`); await p.waitForTimeout(600); await shot(p, 'files');
await p.goto(`${BASE}/projects/1/files`); await p.waitForTimeout(600); await shot(p, 'project-files');
await a.goto(`${BASE}/notifications`); await a.waitForTimeout(600); await shot(a, 'notifications');
await p.goto(`${BASE}/files`); await p.getByRole('button', { name: 'Upload file' }).first().click(); await p.waitForTimeout(400); await shot(p, 'upload-dialog');
await browser.close();
process.exit(finish() ? 1 : 0);
