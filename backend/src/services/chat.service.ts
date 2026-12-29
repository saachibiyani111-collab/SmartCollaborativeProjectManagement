/**
 * Real-time messaging: one-to-one, group and project conversations.
 * Messages are stored in MySQL first and then delivered through Socket.IO.
 */
import { withTransaction } from '../config/db';
import { ConversationRow, MessageRow, chatRepo } from '../repositories/chat.repo';
import { fileRepo } from '../repositories/file.repo';
import { orgRepo } from '../repositories/org.repo';
import { projectRepo } from '../repositories/project.repo';
import { presence, realtime, rooms } from '../sockets/realtime';
import type { OrgContext, ProjectRow, SessionUser } from '../types';
import { badRequest, forbidden, notFound } from '../utils/errors';
import { projectAccess } from './access.service';
import { purgeFiles } from './storage.service';
import { notify } from './notification.service';

export interface MessageDto {
  id: number;
  conversationId: number;
  senderId: number | null;
  senderName: string | null;
  senderColor: string | null;
  body: string;
  type: 'TEXT' | 'SYSTEM';
  createdAt: Date;
  editedAt: Date | null;
  deleted: boolean;
  attachments: { id: number; name: string; mimeType: string; sizeBytes: number }[];
}

function toDto(row: MessageRow, attachments: MessageDto['attachments'] = []): MessageDto {
  const deleted = row.deletedAt !== null;
  return {
    id: row.id,
    conversationId: row.conversationId,
    senderId: row.senderId,
    senderName: row.senderName,
    senderColor: row.senderColor,
    body: deleted ? '' : row.body,
    type: row.messageType,
    createdAt: row.createdAt,
    editedAt: row.editedAt,
    deleted,
    attachments: deleted ? [] : attachments,
  };
}

async function toDtos(rows: MessageRow[]): Promise<MessageDto[]> {
  const attachments = await chatRepo.attachmentsFor(rows.map((r) => r.id));
  return rows.map((r) => toDto(r, attachments.get(r.id)));
}

const directKey = (orgId: number, a: number, b: number) => `${orgId}:${Math.min(a, b)}:${Math.max(a, b)}`;

// ---------------------------------------------------------------- project conversations
/** Creates the project's chat when missing and makes its members equal to the project's members. */
export async function syncProjectConversation(project: Pick<ProjectRow, 'id' | 'organizationId' | 'name' | 'managerId'>): Promise<number> {
  let conversation = await chatRepo.findForProject(project.id);
  if (!conversation) {
    const id = await chatRepo.create({
      orgId: project.organizationId,
      type: 'PROJECT',
      name: project.name,
      description: 'Project chat',
      projectId: project.id,
      directKey: null,
      createdBy: project.managerId,
    });
    conversation = (await chatRepo.findById(id)) as ConversationRow;
  } else if (conversation.name !== project.name) {
    await chatRepo.update(conversation.id, { name: project.name });
  }
  const wanted = new Set([...(await projectRepo.listMemberIds(project.id)), project.managerId]);
  const current = new Set(await chatRepo.memberIds(conversation.id));
  const added: number[] = [];
  const removed: number[] = [];
  for (const id of wanted) {
    if (!current.has(id)) {
      await chatRepo.addMember(conversation.id, id, id === project.managerId ? 'OWNER' : 'MEMBER');
      added.push(id);
    }
  }
  for (const id of current) {
    if (!wanted.has(id)) {
      // Organization administrators who joined the chat themselves keep their access.
      const member = await orgRepo.getMember(project.organizationId, id);
      if (member?.isActive && member.role === 'ADMIN') continue;
      await chatRepo.removeMember(conversation.id, id);
      removed.push(id);
    }
  }
  if (added.length > 0) {
    realtime.join(added, rooms.conversation(conversation.id));
    realtime.toUsers(added, 'conversation:new', { conversationId: conversation.id });
  }
  if (removed.length > 0) {
    realtime.leave(removed, rooms.conversation(conversation.id));
    realtime.toUsers(removed, 'conversation:removed', { conversationId: conversation.id });
  }
  return conversation.id;
}

// ---------------------------------------------------------------- access
/**
 * The conversation must belong to the organization and the user must be a member of it.
 * For project chats the project permission is checked again on every request.
 */
export async function requireConversation(org: OrgContext, user: SessionUser, conversationId: number) {
  const conversation = await chatRepo.findById(conversationId);
  if (!conversation || conversation.organizationId !== org.id) throw notFound('Conversation');
  const membership = await chatRepo.membership(conversationId, user.id);
  if (!membership) throw notFound('Conversation');
  if (conversation.type === 'PROJECT' && conversation.projectId) {
    const project = await projectRepo.findInOrg(org.id, conversation.projectId);
    if (!project || !(await projectAccess(user.id, org.role, project)).canView) throw notFound('Conversation');
  }
  return { conversation, membership };
}

function canManageGroup(org: OrgContext, conversation: ConversationRow, memberRole: string): boolean {
  return conversation.type === 'GROUP' && (memberRole === 'OWNER' || org.role === 'ADMIN');
}

// ---------------------------------------------------------------- listing
export async function listConversations(org: OrgContext, user: SessionUser) {
  const conversations = await chatRepo.listForUser(org.id, user.id);
  const ids = conversations.map((c) => c.id);
  const [members, summaries] = await Promise.all([chatRepo.listMembers(ids), chatRepo.summaries(ids, user.id)]);
  const membersByConversation = new Map<number, typeof members>();
  for (const m of members) {
    const list = membersByConversation.get(m.conversationId) ?? [];
    list.push(m);
    membersByConversation.set(m.conversationId, list);
  }
  return conversations.map((c) => {
    const list = membersByConversation.get(c.id) ?? [];
    const other = c.type === 'DIRECT' ? list.find((m) => m.userId !== user.id) : undefined;
    const last = summaries.last.get(c.id);
    return {
      id: c.id,
      type: c.type,
      name: c.type === 'DIRECT' ? (other?.fullName ?? 'Former member') : (c.name ?? 'Conversation'),
      description: c.description,
      projectId: c.projectId,
      otherUserId: other?.userId ?? null,
      memberRole: c.memberRole,
      createdAt: c.createdAt,
      lastMessageAt: c.lastMessageAt,
      unreadCount: summaries.unread.get(c.id) ?? 0,
      lastMessage: last
        ? {
            id: last.id,
            senderId: last.senderId,
            senderName: last.senderName,
            body: last.deletedAt ? 'This message was deleted' : last.body.slice(0, 140),
            type: last.messageType,
            createdAt: last.createdAt,
          }
        : null,
      members: list.map((m) => ({
        userId: m.userId,
        fullName: m.fullName,
        avatarColor: m.avatarColor,
        jobTitle: m.jobTitle,
        memberRole: m.memberRole,
        lastReadMessageId: Number(m.lastReadMessageId),
        online: presence.isOnline(m.userId),
        lastSeenAt: m.lastSeenAt,
      })),
    };
  });
}

export async function getConversation(org: OrgContext, user: SessionUser, conversationId: number) {
  await requireConversation(org, user, conversationId);
  const all = await listConversations(org, user);
  const found = all.find((c) => c.id === conversationId);
  if (!found) throw notFound('Conversation');
  return found;
}

// ---------------------------------------------------------------- creating
export async function openDirect(org: OrgContext, user: SessionUser, otherUserId: number) {
  if (otherUserId === user.id) throw badRequest('You cannot start a conversation with yourself.');
  const allowed = await orgRepo.filterActiveMemberIds(org.id, [otherUserId]);
  if (allowed.length === 0) throw notFound('Member');
  const key = directKey(org.id, user.id, otherUserId);
  let conversation = await chatRepo.findDirect(key);
  if (!conversation) {
    const id = await withTransaction(async (tx) => {
      const newId = await chatRepo.create({ orgId: org.id, type: 'DIRECT', name: null, description: null, projectId: null, directKey: key, createdBy: user.id }, tx);
      await chatRepo.addMember(newId, user.id, 'MEMBER', tx);
      await chatRepo.addMember(newId, otherUserId, 'MEMBER', tx);
      return newId;
    });
    conversation = (await chatRepo.findById(id)) as ConversationRow;
    realtime.join([user.id, otherUserId], rooms.conversation(id));
    realtime.toUsers([user.id, otherUserId], 'conversation:new', { conversationId: id });
  }
  return getConversation(org, user, conversation.id);
}

export async function createGroup(org: OrgContext, user: SessionUser, input: { name: string; description?: string | null; memberIds: number[] }) {
  const memberIds = await orgRepo.filterActiveMemberIds(org.id, [...new Set(input.memberIds.filter((id) => id !== user.id))]);
  if (memberIds.length === 0) throw badRequest('Please add at least one other member to the group.');
  const id = await withTransaction(async (tx) => {
    const newId = await chatRepo.create(
      { orgId: org.id, type: 'GROUP', name: input.name.trim(), description: input.description?.trim() || null, projectId: null, directKey: null, createdBy: user.id },
      tx,
    );
    await chatRepo.addMember(newId, user.id, 'OWNER', tx);
    for (const memberId of memberIds) await chatRepo.addMember(newId, memberId, 'MEMBER', tx);
    await chatRepo.createMessage({ conversationId: newId, senderId: user.id, body: `${user.fullName} created the group "${input.name.trim()}"`, type: 'SYSTEM' }, tx);
    return newId;
  });
  realtime.join([user.id, ...memberIds], rooms.conversation(id));
  realtime.toUsers([user.id, ...memberIds], 'conversation:new', { conversationId: id });
  return getConversation(org, user, id);
}

async function systemMessage(conversationId: number, actorId: number, body: string) {
  const messageId = await chatRepo.createMessage({ conversationId, senderId: actorId, body, type: 'SYSTEM' });
  const row = (await chatRepo.findMessage(messageId)) as MessageRow;
  realtime.toConversation(conversationId, 'message:new', toDto(row));
}

export async function updateGroup(org: OrgContext, user: SessionUser, conversationId: number, patch: { name?: string; description?: string | null }) {
  const { conversation, membership } = await requireConversation(org, user, conversationId);
  if (!canManageGroup(org, conversation, membership.memberRole)) throw forbidden('Only the group owner can change the group.');
  const name = patch.name?.trim();
  await chatRepo.update(conversationId, { name, description: patch.description === undefined ? undefined : patch.description?.trim() || null });
  if (name && name !== conversation.name) await systemMessage(conversationId, user.id, `${user.fullName} renamed the group to "${name}"`);
  realtime.toConversation(conversationId, 'conversation:updated', { conversationId });
  return getConversation(org, user, conversationId);
}

export async function addGroupMembers(org: OrgContext, user: SessionUser, conversationId: number, userIds: number[]) {
  const { conversation, membership } = await requireConversation(org, user, conversationId);
  if (!canManageGroup(org, conversation, membership.memberRole)) throw forbidden('Only the group owner can add members.');
  const allowed = await orgRepo.filterActiveMemberIds(org.id, [...new Set(userIds)]);
  const added: number[] = [];
  for (const id of allowed) if (await chatRepo.addMember(conversationId, id)) added.push(id);
  if (added.length > 0) {
    realtime.join(added, rooms.conversation(conversationId));
    realtime.toUsers(added, 'conversation:new', { conversationId });
    await systemMessage(conversationId, user.id, `${user.fullName} added ${added.length} member${added.length === 1 ? '' : 's'}`);
    realtime.toConversation(conversationId, 'conversation:updated', { conversationId });
  }
  return getConversation(org, user, conversationId);
}

/** Removes a member (owner/admin) or lets a member leave a group. */
export async function removeGroupMember(org: OrgContext, user: SessionUser, conversationId: number, targetUserId: number) {
  const { conversation, membership } = await requireConversation(org, user, conversationId);
  if (conversation.type !== 'GROUP') throw badRequest('Members of this conversation are managed automatically.');
  const leaving = targetUserId === user.id;
  if (!leaving && !canManageGroup(org, conversation, membership.memberRole)) throw forbidden('Only the group owner can remove members.');
  const target = await chatRepo.membership(conversationId, targetUserId);
  if (!target) throw notFound('Member');
  const memberIds = await chatRepo.memberIds(conversationId);
  await chatRepo.removeMember(conversationId, targetUserId);
  if (target.memberRole === 'OWNER') {
    const next = memberIds.find((id) => id !== targetUserId);
    if (next) await chatRepo.setMemberRole(conversationId, next, 'OWNER'); // the group always keeps an owner
  }
  realtime.leave([targetUserId], rooms.conversation(conversationId));
  realtime.toUser(targetUserId, 'conversation:removed', { conversationId });
  if (memberIds.length <= 1) {
    await chatRepo.delete(conversationId); // last member left
    return;
  }
  const person = await orgRepo.getMember(org.id, targetUserId);
  await systemMessage(conversationId, user.id, leaving ? `${user.fullName} left the group` : `${user.fullName} removed ${person?.fullName ?? 'a member'}`);
  realtime.toConversation(conversationId, 'conversation:updated', { conversationId });
}

// ---------------------------------------------------------------- messages
export async function listMessages(org: OrgContext, user: SessionUser, conversationId: number, opts: { beforeId: number | null; limit: number }) {
  await requireConversation(org, user, conversationId);
  const rows = await chatRepo.listMessages(conversationId, opts.limit + 1, opts.beforeId);
  const hasMore = rows.length > opts.limit;
  const page = rows.slice(0, opts.limit).reverse(); // oldest first for display
  return { messages: await toDtos(page), hasMore };
}

export async function sendMessage(org: OrgContext, user: SessionUser, conversationId: number, input: { body: string; attachmentIds?: number[] }) {
  const { conversation } = await requireConversation(org, user, conversationId);
  const body = input.body.trim();
  const requested = [...new Set(input.attachmentIds ?? [])];
  // Only files this user uploaded for chat, in this organization, that are not attached yet.
  const attachmentIds = await fileRepo.unattachedChatFiles(org.id, user.id, requested);
  if (attachmentIds.length !== requested.length) throw badRequest('One of the attachments could not be found. Please upload it again.');
  if (body.length === 0 && attachmentIds.length === 0) throw badRequest('Please type a message or attach a file.');

  const messageId = await withTransaction(async (tx) => {
    const id = await chatRepo.createMessage({ conversationId, senderId: user.id, body }, tx);
    await chatRepo.attachFiles(id, attachmentIds, tx);
    await chatRepo.markRead(conversationId, user.id, id, tx); // the sender has read their own message
    return id;
  });

  const dto = (await toDtos([(await chatRepo.findMessage(messageId)) as MessageRow]))[0];
  realtime.toConversation(conversationId, 'message:new', dto);

  const recipients = (await chatRepo.memberIds(conversationId)).filter((id) => id !== user.id);
  const title = conversation.type === 'DIRECT' ? `New message from ${user.fullName}` : `New message in ${conversation.name ?? 'a group'}`;
  await notify(recipients, {
    orgId: org.id,
    category: 'CHAT',
    title,
    message: body.length > 0 ? `${user.fullName}: ${body.slice(0, 120)}` : `${user.fullName} shared a file`,
    link: `/messages/${conversationId}`,
    onlyOffline: true,
    dedupeByLink: true,
  });
  return dto;
}

async function requireOwnMessage(org: OrgContext, user: SessionUser, messageId: number) {
  const message = await chatRepo.findMessage(messageId);
  if (!message) throw notFound('Message');
  await requireConversation(org, user, message.conversationId);
  if (message.senderId !== user.id || message.messageType !== 'TEXT') throw forbidden('You can only change your own messages.');
  if (message.deletedAt) throw badRequest('This message was deleted.');
  return message;
}

export async function editMessage(org: OrgContext, user: SessionUser, messageId: number, body: string) {
  const message = await requireOwnMessage(org, user, messageId);
  const text = body.trim();
  if (text.length === 0) throw badRequest('A message cannot be empty.');
  await chatRepo.editMessage(messageId, text);
  const dto = (await toDtos([(await chatRepo.findMessage(messageId)) as MessageRow]))[0];
  realtime.toConversation(message.conversationId, 'message:updated', dto);
  return dto;
}

export async function deleteMessage(org: OrgContext, user: SessionUser, messageId: number) {
  const message = await requireOwnMessage(org, user, messageId);
  const attachments = (await chatRepo.attachmentsFor([messageId])).get(messageId) ?? [];
  await chatRepo.deleteMessage(messageId);
  // The files of a deleted message are removed from storage too, so they cannot be fetched by id later.
  await purgeFiles(attachments.map((a) => a.id));
  realtime.toConversation(message.conversationId, 'message:deleted', { conversationId: message.conversationId, messageId });
}

/** Read receipt: everything up to `messageId` (default: the newest message) is read. */
export async function markRead(org: OrgContext, user: SessionUser, conversationId: number, messageId?: number) {
  await requireConversation(org, user, conversationId);
  const lastId = await chatRepo.lastMessageId(conversationId);
  const upTo = Math.min(messageId ?? lastId, lastId);
  if (upTo > 0 && (await chatRepo.markRead(conversationId, user.id, upTo))) {
    realtime.toConversation(conversationId, 'conversation:read', { conversationId, userId: user.id, messageId: upTo, readAt: new Date() });
  }
  return { conversationId, lastReadMessageId: upTo };
}

export async function searchMessages(org: OrgContext, user: SessionUser, text: string, conversationId?: number) {
  let ids: number[];
  if (conversationId) {
    await requireConversation(org, user, conversationId);
    ids = [conversationId];
  } else {
    ids = (await chatRepo.listForUser(org.id, user.id)).map((c) => c.id);
  }
  const rows = await chatRepo.searchMessages(ids, text, 50);
  return toDtos(rows);
}

/** Conversation ids a socket should join for this user (membership is re-checked per request anyway). */
export async function conversationIdsFor(userId: number): Promise<number[]> {
  return chatRepo.conversationIdsForUser(userId);
}

/** Adds a user who may see the project (already verified by the caller) to its chat. */
export async function joinProjectConversation(conversationId: number, userId: number): Promise<void> {
  if (await chatRepo.addMember(conversationId, userId)) {
    realtime.join([userId], rooms.conversation(conversationId));
    realtime.toConversation(conversationId, 'conversation:updated', { conversationId });
  }
}
