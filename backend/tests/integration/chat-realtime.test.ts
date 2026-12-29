/**
 * Chat (REST) and real-time delivery (Socket.IO) against a real HTTP server and MySQL.
 * Sockets authenticate with the same HTTP-only session cookie as the REST API.
 */
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import type { Server } from 'socket.io';
import { io as connectClient, Socket } from 'socket.io-client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { closeSockets, initSockets } from '../../src/sockets';
import { Agent, app, closeDatabase, demo, registerWithOrg, resetDatabase, sessionCookieOf } from '../helpers';

const ORG = '/api/orgs/1';
let server: http.Server;
let io: Server;
let url = '';
let manager: Agent; // user 2, manager of project 1
let aarav: Agent; // user 3, project 1
let meera: Agent; // user 4, project 1
let ishita: Agent; // user 8, project 2 only
let outsider: Agent; // another organization
const sockets: Socket[] = [];

interface Recorded {
  event: string;
  payload: any;
}
type Client = Socket & { seen: Recorded[] };

const EVENTS = ['message:new', 'message:updated', 'message:deleted', 'typing', 'conversation:read', 'conversation:new', 'conversation:removed', 'presence:update', 'presence:snapshot', 'task:updated', 'task:created', 'notification:new', 'project:activity', 'files:changed'];

function connect(agent: Agent | null, options: { cookie?: string; origin?: string } = {}): Promise<Client> {
  return new Promise((resolve, reject) => {
    const cookie = options.cookie ?? (agent ? sessionCookieOf(agent) : undefined);
    const headers: Record<string, string> = {};
    if (cookie) headers.Cookie = cookie;
    if (options.origin) headers.Origin = options.origin;
    const socket = connectClient(url, { transports: ['websocket'], extraHeaders: headers, reconnection: false, forceNew: true }) as Client;
    socket.seen = [];
    for (const event of EVENTS) socket.on(event, (payload) => socket.seen.push({ event, payload }));
    sockets.push(socket);
    socket.once('connect', () => resolve(socket));
    socket.once('connect_error', (err) => reject(err));
  });
}

async function waitFor(socket: Client, event: string, match: (payload: any) => boolean = () => true, timeoutMs = 3000): Promise<any> {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    const hit = socket.seen.find((r) => r.event === event && match(r.payload));
    if (hit) return hit.payload;
    await new Promise((r) => setTimeout(r, 20));
  }
  throw new Error(`Timed out waiting for "${event}". Seen: ${socket.seen.map((r) => r.event).join(', ') || 'nothing'}`);
}

/** Gives events that should NOT arrive time to arrive, then returns what did. */
async function settle(ms = 350) {
  await new Promise((r) => setTimeout(r, ms));
}
const count = (socket: Client, event: string, match: (payload: any) => boolean = () => true) => socket.seen.filter((r) => r.event === event && match(r.payload)).length;

beforeAll(async () => {
  await resetDatabase();
  server = http.createServer(app);
  io = initSockets(server);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  [manager, aarav, meera, ishita] = await Promise.all([demo.manager(), demo.aarav(), demo.meera(), demo.ishita()]);
  outsider = (await registerWithOrg('Olivia Outsider', 'olivia@other.example', 'Other Company')).agent;
});

afterAll(async () => {
  for (const s of sockets) s.close();
  await closeSockets(io);
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await closeDatabase();
});

describe('conversations over REST', () => {
  let directId = 0;
  let groupId = 0;

  it('lists only the conversations a person is a member of', async () => {
    const mine = (await aarav.get(`${ORG}/conversations`)).body.conversations as { id: number; type: string; name: string; unreadCount: number }[];
    expect(mine.length).toBeGreaterThanOrEqual(2);
    expect(mine.some((c) => c.type === 'PROJECT' && c.name === 'Smart Campus Management System')).toBe(true);
    const ishitaList = (await ishita.get(`${ORG}/conversations`)).body.conversations as { name: string }[];
    expect(ishitaList.some((c) => c.name === 'Smart Campus Management System')).toBe(false);
    // somebody from another organization cannot list or open anything here
    expect((await outsider.get(`${ORG}/conversations`)).status).toBe(404);
    for (const c of mine) {
      expect((await outsider.get(`${ORG}/conversations/${c.id}/messages`)).status).toBe(404);
    }
  });

  it('a conversation and its messages are closed to non-members, also when the id is guessed', async () => {
    const project = mine(await aarav.get(`${ORG}/conversations`), 'PROJECT');
    expect((await ishita.get(`${ORG}/conversations/${project.id}`)).status).toBe(404);
    expect((await ishita.get(`${ORG}/conversations/${project.id}/messages`)).status).toBe(404);
    expect((await ishita.post(`${ORG}/conversations/${project.id}/messages`).send({ body: 'let me in' })).status).toBe(404);
    expect((await ishita.post(`${ORG}/conversations/${project.id}/read`).send({})).status).toBe(404);
    expect((await ishita.get(`${ORG}/messages/search?q=grade&conversationId=${project.id}`)).status).toBe(404);
  });

  it('opens one direct conversation per pair, whoever starts it', async () => {
    const first = await aarav.post(`${ORG}/conversations/direct`).send({ userId: 8 });
    expect(first.status).toBe(201);
    directId = first.body.conversation.id;
    expect(first.body.conversation).toMatchObject({ type: 'DIRECT', name: 'Ishita Rao', otherUserId: 8 });
    const again = await ishita.post(`${ORG}/conversations/direct`).send({ userId: 3 });
    expect(again.body.conversation.id).toBe(directId);
    expect(again.body.conversation.name).toBe('Aarav Patel');
    expect((await aarav.post(`${ORG}/conversations/direct`).send({ userId: 3 })).status).toBe(400);
    expect((await aarav.post(`${ORG}/conversations/direct`).send({ userId: 9999 })).status).toBe(404);
  });

  it('stores messages, counts unread ones and records read receipts', async () => {
    const empty = await aarav.post(`${ORG}/conversations/${directId}/messages`).send({ body: '   ' });
    expect(empty.status).toBe(400);
    const sent = await aarav.post(`${ORG}/conversations/${directId}/messages`).send({ body: 'Hi Ishita, can you review the dashboard?' });
    expect(sent.status).toBe(201);
    expect(sent.body.message).toMatchObject({ conversationId: directId, senderId: 3, senderName: 'Aarav Patel', body: 'Hi Ishita, can you review the dashboard?', type: 'TEXT', deleted: false, attachments: [] });
    await aarav.post(`${ORG}/conversations/${directId}/messages`).send({ body: 'No rush.' });

    const forIshita = mineById(await ishita.get(`${ORG}/conversations`), directId);
    expect(forIshita.unreadCount).toBe(2);
    expect(forIshita.lastMessage.body).toBe('No rush.');
    expect(mineById(await aarav.get(`${ORG}/conversations`), directId).unreadCount).toBe(0); // own messages are read

    const read = await ishita.post(`${ORG}/conversations/${directId}/read`).send({});
    expect(read.body.lastReadMessageId).toBe(forIshita.lastMessage.id);
    expect(mineById(await ishita.get(`${ORG}/conversations`), directId).unreadCount).toBe(0);
    const seenByAarav = mineById(await aarav.get(`${ORG}/conversations`), directId).members.find((m: { userId: number }) => m.userId === 8);
    expect(seenByAarav.lastReadMessageId).toBe(forIshita.lastMessage.id);
    // an offline recipient also got one notification (not one per message)
    const notes = (await ishita.get('/api/notifications')).body.items.filter((n: { link: string }) => n.link === `/messages/${directId}`);
    expect(notes).toHaveLength(1);
    expect(notes[0]).toMatchObject({ type: 'CHAT', title: 'New message from Aarav Patel' });
  });

  it('pages through older messages', async () => {
    for (let i = 1; i <= 6; i++) await ishita.post(`${ORG}/conversations/${directId}/messages`).send({ body: `message ${i}` });
    const newest = (await aarav.get(`${ORG}/conversations/${directId}/messages?limit=3`)).body;
    expect(newest.messages.map((m: { body: string }) => m.body)).toEqual(['message 4', 'message 5', 'message 6']);
    expect(newest.hasMore).toBe(true);
    const older = (await aarav.get(`${ORG}/conversations/${directId}/messages?limit=10&beforeId=${newest.messages[0].id}`)).body;
    expect(older.messages.map((m: { body: string }) => m.body)).toEqual(['Hi Ishita, can you review the dashboard?', 'No rush.', 'message 1', 'message 2', 'message 3']);
    expect(older.hasMore).toBe(false);
  });

  it('only the author edits or deletes a message; a deleted message keeps its place without its text', async () => {
    const messages = (await aarav.get(`${ORG}/conversations/${directId}/messages`)).body.messages as { id: number; senderId: number; body: string }[];
    const own = messages.find((m) => m.senderId === 3 && m.body === 'No rush.')!;
    const theirs = messages.find((m) => m.senderId === 8)!;
    expect((await aarav.patch(`${ORG}/messages/${theirs.id}`).send({ body: 'changed' })).status).toBe(403);
    expect((await aarav.delete(`${ORG}/messages/${theirs.id}`)).status).toBe(403);
    expect((await meera.patch(`${ORG}/messages/${own.id}`).send({ body: 'changed' })).status).toBe(404); // not in the conversation
    const edited = await aarav.patch(`${ORG}/messages/${own.id}`).send({ body: 'No rush at all.' });
    expect(edited.body.message).toMatchObject({ body: 'No rush at all.', deleted: false });
    expect(edited.body.message.editedAt).not.toBeNull();
    expect((await aarav.patch(`${ORG}/messages/${own.id}`).send({ body: ' ' })).status).toBe(400);
    expect((await aarav.delete(`${ORG}/messages/${own.id}`)).status).toBe(200);
    const after = (await ishita.get(`${ORG}/conversations/${directId}/messages`)).body.messages.find((m: { id: number }) => m.id === own.id);
    expect(after).toMatchObject({ deleted: true, body: '' });
    expect((await aarav.patch(`${ORG}/messages/${own.id}`).send({ body: 'again' })).status).toBe(400);
  });

  it('searches only in the conversations of the person', async () => {
    const hits = (await ishita.get(`${ORG}/messages/search?q=dashboard`)).body.messages as { conversationId: number; body: string }[];
    expect(hits.some((m) => m.conversationId === directId && m.body.includes('dashboard'))).toBe(true);
    // Meera is not in that direct conversation: the same words are not found through her search
    const meeraHits = (await meera.get(`${ORG}/messages/search?q=review the dashboard`)).body.messages as { conversationId: number }[];
    expect(meeraHits.every((m) => m.conversationId !== directId)).toBe(true);
    expect((await ishita.get(`${ORG}/messages/search?q=No rush at all`)).body.messages).toEqual([]); // deleted
    expect((await ishita.get(`${ORG}/messages/search?q=a`)).status).toBe(400);
  });

  it('groups: create, rename, add and remove members, leave, ownership', async () => {
    expect((await aarav.post(`${ORG}/conversations/group`).send({ name: 'Solo', memberIds: [3] })).status).toBe(400);
    const created = await aarav.post(`${ORG}/conversations/group`).send({ name: 'Release crew', description: 'Release planning', memberIds: [4, 8, 9999] });
    expect(created.status).toBe(201);
    groupId = created.body.conversation.id;
    expect(created.body.conversation).toMatchObject({ type: 'GROUP', name: 'Release crew', memberRole: 'OWNER' });
    expect(created.body.conversation.members.map((m: { userId: number }) => m.userId).sort()).toEqual([3, 4, 8]);
    const first = (await meera.get(`${ORG}/conversations/${groupId}/messages`)).body.messages[0];
    expect(first).toMatchObject({ type: 'SYSTEM', body: 'Aarav Patel created the group "Release crew"' });

    // only the owner (or an administrator) manages the group
    expect((await meera.patch(`${ORG}/conversations/${groupId}`).send({ name: 'Mine now' })).status).toBe(403);
    expect((await meera.post(`${ORG}/conversations/${groupId}/members`).send({ userIds: [5] })).status).toBe(403);
    expect((await meera.delete(`${ORG}/conversations/${groupId}/members/8`)).status).toBe(403);
    expect((await aarav.patch(`${ORG}/conversations/${groupId}`).send({ name: 'Release team' })).body.conversation.name).toBe('Release team');
    const added = await aarav.post(`${ORG}/conversations/${groupId}/members`).send({ userIds: [5] });
    expect(added.body.conversation.members.map((m: { userId: number }) => m.userId).sort()).toEqual([3, 4, 5, 8]);
    expect((await aarav.delete(`${ORG}/conversations/${groupId}/members/8`)).status).toBe(200);
    expect((await ishita.get(`${ORG}/conversations/${groupId}`)).status).toBe(404);

    // the owner leaves: the group keeps an owner
    expect((await aarav.delete(`${ORG}/conversations/${groupId}/members/3`)).status).toBe(200);
    expect((await aarav.get(`${ORG}/conversations/${groupId}`)).status).toBe(404);
    const afterLeave = (await meera.get(`${ORG}/conversations/${groupId}`)).body.conversation;
    expect(afterLeave.members.filter((m: { memberRole: string }) => m.memberRole === 'OWNER')).toHaveLength(1);
    // members of a direct conversation cannot be changed
    expect((await aarav.delete(`${ORG}/conversations/${directId}/members/8`)).status).toBe(400);
  });

  it('project chat: its members are the project members', async () => {
    const opened = await manager.get(`${ORG}/projects/1/conversation`);
    expect(opened.status).toBe(200);
    const chat = opened.body.conversation;
    expect(chat).toMatchObject({ type: 'PROJECT', projectId: 1 });
    expect(chat.members.map((m: { userId: number }) => m.userId).sort()).toEqual([2, 3, 4, 5, 6]);
    expect((await ishita.get(`${ORG}/projects/1/conversation`)).status).toBe(404);

    // joining the project gives access to its chat; leaving takes it away
    await manager.post(`${ORG}/projects/1/members`).send({ userId: 8, role: 'CONTRIBUTOR' });
    expect((await ishita.get(`${ORG}/conversations/${chat.id}/messages`)).status).toBe(200);
    await manager.delete(`${ORG}/projects/1/members/8`);
    expect((await ishita.get(`${ORG}/conversations/${chat.id}/messages`)).status).toBe(404);
    expect((await ishita.post(`${ORG}/conversations/${chat.id}/messages`).send({ body: 'still here?' })).status).toBe(404);
  });
});

function mine(res: { body: { conversations: any[] } }, type: string) {
  return res.body.conversations.find((c) => c.type === type);
}
function mineById(res: { body: { conversations: any[] } }, id: number) {
  return res.body.conversations.find((c) => c.id === id);
}

describe('Socket.IO: authentication', () => {
  it('refuses a connection without a session, with a wrong session or from another origin', async () => {
    await expect(connect(null)).rejects.toThrow('UNAUTHORIZED');
    await expect(connect(null, { cookie: 'scpm_session=not-a-real-session-token-000000000000' })).rejects.toThrow('UNAUTHORIZED');
    await expect(connect(aarav, { origin: 'https://evil.example' })).rejects.toThrow();
    const ok = await connect(aarav, { origin: 'http://localhost:5173' });
    expect(ok.connected).toBe(true);
    ok.close();
  });

  it('a signed-out session cannot connect any more', async () => {
    const temp = await demo.vikram();
    const cookie = sessionCookieOf(temp);
    const first = await connect(null, { cookie });
    expect(first.connected).toBe(true);
    first.close();
    await temp.post('/api/auth/logout');
    await expect(connect(null, { cookie })).rejects.toThrow('UNAUTHORIZED');
  });
});

describe('Socket.IO: chat delivery', () => {
  let a: Client;
  let m: Client;
  let i: Client;
  let projectChatId = 0;

  beforeAll(async () => {
    projectChatId = (await manager.get(`${ORG}/projects/1/conversation`)).body.conversation.id;
    [a, m, i] = await Promise.all([connect(aarav), connect(meera), connect(ishita)]);
  });

  it('a message reaches the members of the conversation at once, and nobody else', async () => {
    const sent = await aarav.post(`${ORG}/conversations/${projectChatId}/messages`).send({ body: 'Standup in five minutes' });
    const received = await waitFor(m, 'message:new', (p) => p.id === sent.body.message.id);
    expect(received).toMatchObject({ conversationId: projectChatId, senderName: 'Aarav Patel', body: 'Standup in five minutes' });
    await waitFor(a, 'message:new', (p) => p.id === sent.body.message.id); // the sender's other tabs get it too
    await settle();
    expect(count(i, 'message:new', (p) => p.conversationId === projectChatId)).toBe(0);
  });

  it('edits and deletions are delivered', async () => {
    const sent = (await aarav.post(`${ORG}/conversations/${projectChatId}/messages`).send({ body: 'Typo herre' })).body.message;
    await aarav.patch(`${ORG}/messages/${sent.id}`).send({ body: 'Typo here' });
    expect(await waitFor(m, 'message:updated', (p) => p.id === sent.id)).toMatchObject({ body: 'Typo here' });
    await aarav.delete(`${ORG}/messages/${sent.id}`);
    expect(await waitFor(m, 'message:deleted', (p) => p.messageId === sent.id)).toEqual({ conversationId: projectChatId, messageId: sent.id });
  });

  it('typing is relayed to the other members only, and only for conversations the sender belongs to', async () => {
    a.emit('typing', { conversationId: projectChatId, isTyping: true });
    expect(await waitFor(m, 'typing', (p) => p.conversationId === projectChatId)).toEqual({ conversationId: projectChatId, userId: 3, fullName: 'Aarav Patel', isTyping: true });
    a.emit('typing', { conversationId: projectChatId, isTyping: false });
    await waitFor(m, 'typing', (p) => p.isTyping === false);
    // Ishita is not a member: she receives nothing, and her own "typing" for this chat is ignored
    i.emit('typing', { conversationId: projectChatId, isTyping: true });
    await settle();
    expect(count(i, 'typing')).toBe(0);
    expect(count(a, 'typing')).toBe(0); // the sender does not get an echo
    expect(count(m, 'typing', (p) => p.userId === 8)).toBe(0);
  });

  it('a read receipt is delivered to the conversation', async () => {
    const sent = (await aarav.post(`${ORG}/conversations/${projectChatId}/messages`).send({ body: 'Please confirm you saw this' })).body.message;
    await meera.post(`${ORG}/conversations/${projectChatId}/read`).send({});
    const receipt = await waitFor(a, 'conversation:read', (p) => p.userId === 4 && p.messageId >= sent.id);
    expect(receipt.conversationId).toBe(projectChatId);
  });

  it('a new direct conversation works without reconnecting', async () => {
    const opened = await meera.post(`${ORG}/conversations/direct`).send({ userId: 8 });
    const id = opened.body.conversation.id;
    await waitFor(i, 'conversation:new', (p) => p.conversationId === id);
    await meera.post(`${ORG}/conversations/${id}/messages`).send({ body: 'Welcome to the team' });
    expect(await waitFor(i, 'message:new', (p) => p.conversationId === id)).toMatchObject({ body: 'Welcome to the team' });
    await settle();
    expect(count(a, 'message:new', (p) => p.conversationId === id)).toBe(0);
    // online recipients are not sent a notification for chat messages
    expect(count(i, 'notification:new', (p) => p.link === `/messages/${id}`)).toBe(0);
  });
});

describe('Socket.IO: presence', () => {
  it('announces a person once when they come online and once when their last tab closes', async () => {
    const watcher = await connect(manager);
    const rohan = await demo.rohan();

    const tab1 = await connect(rohan);
    expect(await waitFor(watcher, 'presence:update', (p) => p.userId === 5)).toMatchObject({ userId: 5, online: true });
    expect((await waitFor(tab1, 'presence:snapshot')).onlineUserIds).toEqual(expect.arrayContaining([2, 5]));
    expect((await manager.get(`${ORG}/team`)).body.members.find((x: { id: number }) => x.id === 5).online).toBe(true);

    const tab2 = await connect(rohan);
    await settle();
    expect(count(watcher, 'presence:update', (p) => p.userId === 5 && p.online)).toBe(1); // a second tab is not announced again

    tab1.close();
    await settle();
    expect(count(watcher, 'presence:update', (p) => p.userId === 5 && !p.online)).toBe(0); // still online in the other tab

    tab2.close();
    expect(await waitFor(watcher, 'presence:update', (p) => p.userId === 5 && p.online === false)).toMatchObject({ userId: 5, online: false });
    const profile = (await manager.get(`${ORG}/team/5`)).body.member;
    expect(profile.online).toBe(false);
    expect(profile.lastSeenAt).not.toBeNull();
    watcher.close();
  });

  it('a tab that closes while the server is still setting it up does not leave the person online', async () => {
    const watcher = await connect(manager);
    const kabir = await demo.kabir();
    // The client is "connected" as soon as the handshake is done; the server is still loading
    // organizations, projects and conversations for this socket when the tab goes away.
    for (let i = 0; i < 5; i++) (await connect(kabir)).close();
    await settle(600);
    const profile = (await manager.get(`${ORG}/team/7`)).body.member;
    expect(profile.online).toBe(false);
    const updates = watcher.seen.filter((r) => r.event === 'presence:update' && r.payload.userId === 7);
    if (updates.length > 0) expect(updates[updates.length - 1].payload.online).toBe(false); // the last word is "offline"
    expect(io.of('/').adapter.rooms.get('user:7')).toBeUndefined(); // no room keeps a socket that is gone
    watcher.close();
  });

  it('presence stays inside the organization', async () => {
    const other = await connect(outsider);
    const vikram = await demo.vikram();
    const tab = await connect(vikram);
    await settle();
    expect(count(other, 'presence:update', (p) => p.userId === 6)).toBe(0);
    expect((await waitFor(other, 'presence:snapshot')).onlineUserIds).not.toContain(6);
    tab.close();
    other.close();
  });
});

describe('Socket.IO: tasks and notifications reach only the people entitled to them', () => {
  it('a board move is broadcast to the project, not to the rest of the organization', async () => {
    const member = await connect(meera);
    const nonMember = await connect(ishita);
    const outside = await connect(outsider);
    const moved = await manager.post(`${ORG}/tasks/6/progress`).send({ status: 'IN_PROGRESS' });
    expect(moved.status).toBe(200);
    const event = await waitFor(member, 'task:updated', (p) => p.taskId === 6);
    expect(event).toMatchObject({ projectId: 1, taskId: 6 });
    expect(event.task).toMatchObject({ id: 6, status: 'IN_PROGRESS' });
    await waitFor(member, 'project:activity');
    await settle();
    expect(count(nonMember, 'task:updated')).toBe(0);
    expect(count(nonMember, 'project:activity')).toBe(0);
    expect(count(outside, 'task:updated')).toBe(0);
    await manager.post(`${ORG}/tasks/6/progress`).send({ status: 'NOT_STARTED' });

    // a new task is announced to the project in the same way
    const created = await manager.post(`${ORG}/projects/1/tasks`).send({ title: 'Announced to the team', estimatedHours: 3, deadline: new Date(Date.now() + 10 * 86_400_000).toISOString().slice(0, 10) });
    expect(created.status).toBe(201);
    const announced = await waitFor(member, 'task:created', (p) => p.taskId === created.body.task.id);
    expect(announced.task).toMatchObject({ title: 'Announced to the team', projectId: 1 });
    await settle();
    expect(count(nonMember, 'task:created')).toBe(0);
    expect(count(outside, 'task:created')).toBe(0);
    await manager.delete(`${ORG}/tasks/${created.body.task.id}`);
    member.close();
    nonMember.close();
    outside.close();
  });

  it('a notification goes to its recipient only', async () => {
    const recipient = await connect(await demo.vikram());
    const bystander = await connect(meera);
    await manager.put(`${ORG}/tasks/6/assignee`).send({ userId: 6 });
    const note = await waitFor(recipient, 'notification:new', (p) => p.link === '/tasks/6');
    expect(note).toMatchObject({ type: 'ASSIGNMENT', isRead: false });
    expect(note.message).toContain('Cloud Deployment Architecture');
    await settle();
    expect(count(bystander, 'notification:new', (p) => p.link === '/tasks/6')).toBe(0);
    await manager.put(`${ORG}/tasks/6/assignee`).send({ userId: null });
    recipient.close();
    bystander.close();
  });

  it('after losing access to a project a connected person stops receiving its events', async () => {
    await manager.post(`${ORG}/projects/1/members`).send({ userId: 8, role: 'CONTRIBUTOR' });
    const socket = await connect(ishita);
    await manager.post(`${ORG}/tasks/6/progress`).send({ position: 6100 });
    await waitFor(socket, 'task:updated', (p) => p.taskId === 6);

    await manager.delete(`${ORG}/projects/1/members/8`);
    socket.seen.length = 0;
    await manager.post(`${ORG}/tasks/6/progress`).send({ position: 6200 });
    const projectChat = (await manager.get(`${ORG}/projects/1/conversation`)).body.conversation.id;
    await manager.post(`${ORG}/conversations/${projectChat}/messages`).send({ body: 'Only for the team' });
    await settle(450);
    expect(count(socket, 'task:updated')).toBe(0);
    expect(count(socket, 'message:new', (p) => p.conversationId === projectChat)).toBe(0);
    socket.close();
  });
});
