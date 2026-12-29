// Real-time chat with two people at once: delivery, unread, typing, presence, read receipts, groups, project chat, attachments.
import assert from 'node:assert/strict';
import { BASE, finish, fixture, launch, open, shot, step } from '../lib.mjs';

const browser = await launch();
const A = await open(browser, 'aarav', 'aarav123');
const M = await open(browser, 'meera', 'meera123');
const a = A.page; const m = M.page;
const thread = (p) => p.getByRole('log', { name: 'Messages' });
let directId = 0;

await step('start a direct conversation from the "New message" dialog', async () => {
  await a.goto(`${BASE}/messages`);
  await a.getByRole('button', { name: 'New message' }).click();
  const dialog = a.getByRole('dialog', { name: 'New message' });
  await dialog.getByLabel('Filter people by name').fill('meera');
  await dialog.getByRole('button', { name: /Meera Sen/ }).click();
  await a.waitForURL('**/messages/*');
  directId = Number(a.url().split('/').pop());
  await a.getByRole('heading', { name: 'Meera Sen' }).waitFor();
});

await step('presence: the other person is shown online when they open the app', async () => {
  await m.goto(`${BASE}/messages/${directId}`);
  await m.getByRole('heading', { name: 'Aarav Patel' }).waitFor();
  await a.getByRole('region', { name: 'Conversation with Meera Sen' }).locator('header p', { hasText: /^Online$/ }).waitFor({ timeout: 8000 });
  await m.getByRole('region', { name: 'Conversation with Aarav Patel' }).locator('header p', { hasText: /^Online$/ }).waitFor({ timeout: 8000 });
});

await step('typing indicator appears for the other person and goes away', async () => {
  await a.getByLabel('Message', { exact: true }).pressSequentially('Hi Meera, ', { delay: 30 });
  await m.getByText('Aarav is typing').waitFor({ timeout: 5000 });
  await m.getByText('Aarav is typing').waitFor({ state: 'detached', timeout: 9000 });
});

await step('a message is delivered instantly and is stored', async () => {
  await a.getByLabel('Message', { exact: true }).fill('Hi Meera, is the UI ready for integration?');
  await a.keyboard.press('Enter');
  await thread(m).getByText('Hi Meera, is the UI ready for integration?').waitFor({ timeout: 5000 });
  await thread(a).getByText('Hi Meera, is the UI ready for integration?').waitFor();
  const stored = (await A.api('GET', `/orgs/1/conversations/${directId}/messages`)).body.messages;
  assert.equal(stored.at(-1).body, 'Hi Meera, is the UI ready for integration?');
});

await step('read receipt: the sender sees "Read" once the other person has the conversation open', async () => {
  await a.locator('[data-testid="read-receipt"]', { hasText: 'Read' }).waitFor({ timeout: 8000 });
});

await step('reply arrives; Shift+Enter makes a new line', async () => {
  const box = m.getByLabel('Message', { exact: true });
  await box.fill('Almost.');
  await box.press('Shift+Enter');
  await box.pressSequentially('Two screens left.');
  await m.getByRole('button', { name: 'Send' }).click();
  await thread(a).getByText(/Almost\.\s+Two screens left\./).waitFor({ timeout: 5000 });
});

await step('unread badge: a message for a conversation that is not open is counted in the list and the sidebar', async () => {
  await m.goto(`${BASE}/dashboard`);
  await m.getByRole('heading', { name: 'Dashboard' }).waitFor();
  await a.getByLabel('Message', { exact: true }).fill('Ping me when done.');
  await a.keyboard.press('Enter');
  await m.getByRole('link', { name: /Messages/ }).getByLabel(/unread/).waitFor({ timeout: 8000 });
  await m.goto(`${BASE}/messages`);
  const row = m.getByRole('list', { name: 'Conversation list' }).getByRole('button', { name: /Aarav Patel/ });
  await row.getByLabel('1 unread').waitFor();
  await row.click();
  await thread(m).getByText('Ping me when done.').waitFor();
  await m.getByRole('list', { name: 'Conversation list' }).getByRole('button', { name: /Aarav Patel/ }).getByLabel(/unread/).waitFor({ state: 'detached', timeout: 8000 });
});

await step('edit and delete an own message; the other person sees both changes live', async () => {
  const mine = thread(a).locator('li[data-message-id]', { hasText: 'Ping me when done.' });
  await mine.hover();
  await mine.getByRole('button', { name: 'Message actions' }).click();
  await a.getByRole('menuitem', { name: 'Edit' }).click();
  await a.getByLabel('Edit message').fill('Ping me when you are done.');
  await a.getByRole('button', { name: 'Save message' }).click();
  await thread(m).getByText('Ping me when you are done.').waitFor({ timeout: 5000 });
  await thread(m).getByText('(edited)').waitFor();

  const edited = thread(a).locator('li[data-message-id]', { hasText: 'Ping me when you are done.' });
  await edited.hover();
  await edited.getByRole('button', { name: 'Message actions' }).click();
  await a.getByRole('menuitem', { name: 'Delete' }).click();
  await a.getByRole('button', { name: 'Delete message' }).click();
  await thread(m).getByText('This message was deleted').waitFor({ timeout: 5000 });
  assert.equal(await thread(m).getByText('Ping me when you are done.').count(), 0);
  // the other person has no actions on messages that are not theirs
  assert.equal(await thread(m).locator('li[data-message-id]', { hasText: 'Hi Meera' }).getByRole('button', { name: 'Message actions' }).count(), 0);
});

await step('attach a file to a message; the receiver can open and download it', async () => {
  await a.locator('footer input[type="file"]').setInputFiles(fixture('notes-e2e.txt', 'Integration checklist\n1. Login\n2. Dashboard\n'));
  await a.getByRole('list', { name: 'Files to send' }).getByText('notes-e2e.txt').waitFor();
  await a.getByLabel('Message', { exact: true }).fill('Checklist attached');
  await a.getByRole('button', { name: 'Send' }).click();
  const received = thread(m).locator('li[data-message-id]', { hasText: 'Checklist attached' });
  await received.getByRole('button', { name: 'notes-e2e.txt' }).waitFor({ timeout: 6000 });
  await received.getByRole('button', { name: 'notes-e2e.txt' }).click();
  await m.getByRole('dialog', { name: 'notes-e2e.txt' }).getByText('Integration checklist').waitFor();
  const [download] = await Promise.all([m.waitForEvent('download'), m.getByRole('dialog', { name: 'notes-e2e.txt' }).getByRole('link', { name: 'Download' }).click()]);
  assert.equal(download.suggestedFilename(), 'notes-e2e.txt');
  await m.keyboard.press('Escape');
});

await step('a disallowed file type is refused before upload', async () => {
  await a.locator('footer input[type="file"]').setInputFiles(fixture('tool.exe', 'MZ fake'));
  await a.getByText(/Files of type "\.exe" cannot be uploaded/).waitFor();
});

let groupUrl = '';
await step('create a group; every member gets it without reloading', async () => {
  await m.goto(`${BASE}/messages`);
  await m.getByRole('list', { name: 'Conversation list' }).waitFor();
  await a.goto(`${BASE}/messages`);
  await a.getByRole('button', { name: 'New group' }).click();
  const dialog = a.getByRole('dialog', { name: 'New group' });
  await dialog.getByLabel(/^Group name/).fill('UI integration');
  await dialog.getByRole('checkbox', { name: /Meera Sen/ }).check();
  await dialog.getByRole('checkbox', { name: /Vikram Singh/ }).check();
  await dialog.getByRole('button', { name: 'Create group' }).click();
  await a.waitForURL('**/messages/*');
  groupUrl = a.url();
  await a.getByRole('heading', { name: 'UI integration' }).waitFor();
  await a.getByText('Group, 3 members').waitFor();
  await m.getByRole('list', { name: 'Conversation list' }).getByRole('button', { name: /UI integration/ }).waitFor({ timeout: 8000 });
});

await step('group chat: messages, member list with presence, leave the group', async () => {
  await a.getByLabel('Message', { exact: true }).fill('Kickoff tomorrow at 10');
  await a.keyboard.press('Enter');
  await m.getByRole('list', { name: 'Conversation list' }).getByRole('button', { name: /UI integration/ }).click();
  await thread(m).getByText('Kickoff tomorrow at 10').waitFor({ timeout: 5000 });
  await thread(m).getByText('Aarav Patel created the group "UI integration"').waitFor();
  await m.getByRole('button', { name: 'Members' }).click();
  const dialog = m.getByRole('dialog', { name: 'UI integration' });
  await dialog.getByText('Owner, online').waitFor();
  assert.equal(await dialog.getByRole('button', { name: /Remove .* from the group/ }).count(), 0); // not the owner
  await dialog.getByRole('button', { name: 'Leave group' }).click();
  await m.getByRole('button', { name: 'Leave group' }).last().click();
  await m.waitForURL('**/messages');
  await thread(a).getByText('Meera Sen left the group').waitFor({ timeout: 6000 });
  await m.goto(groupUrl);
  await m.getByText('This conversation is not available').waitFor();
});

await step('project chat opens from the project page and message search finds text', async () => {
  await a.goto(`${BASE}/projects/1`);
  await a.getByRole('button', { name: 'Project chat' }).click();
  await a.waitForURL('**/messages/*');
  await a.getByText(/^Project chat, \d+ members$/).waitFor();
  await a.getByLabel('Search in messages').fill('integration');
  await a.getByRole('list', { name: 'Messages found' }).getByText(/is the UI ready for integration/).waitFor();
  await a.getByLabel('Search in messages').fill('zzzz-not-there');
  await a.getByText(/No message contains/).waitFor();
});

await step('a conversation of other people cannot be opened by its address', async () => {
  const I = await open(browser, 'ishita', 'ishita123');
  await I.page.goto(`${BASE}/messages/${directId}`);
  await I.page.getByText('This conversation is not available').waitFor();
  assert.equal((await I.api('GET', `/orgs/1/conversations/${directId}/messages`)).status, 404);
  await I.context.close();
});

await a.goto(`${BASE}/messages/${directId}`);
await thread(a).getByText('Checklist attached').waitFor();
await a.waitForTimeout(500);
await shot(a, 'messages');
await A.context.close(); await M.context.close();
await browser.close();
process.exit(finish() ? 1 : 0);
