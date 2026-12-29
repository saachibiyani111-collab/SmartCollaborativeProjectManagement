/**
 * Conversations (one-to-one, group, project), their members and messages.
 */
import { Db, db } from '../config/db';

export type ConversationType = 'DIRECT' | 'GROUP' | 'PROJECT';

export interface ConversationRow {
  id: number;
  organizationId: number;
  type: ConversationType;
  name: string | null;
  description: string | null;
  projectId: number | null;
  createdBy: number | null;
  createdAt: Date;
  lastMessageAt: Date | null;
}

export interface ConversationMemberRow {
  conversationId: number;
  userId: number;
  fullName: string;
  avatarColor: string | null;
  jobTitle: string | null;
  memberRole: 'OWNER' | 'MEMBER';
  lastReadMessageId: number;
  lastReadAt: Date | null;
  lastSeenAt: Date | null;
}

export interface MessageRow {
  id: number;
  conversationId: number;
  senderId: number | null;
  senderName: string | null;
  senderColor: string | null;
  body: string;
  messageType: 'TEXT' | 'SYSTEM';
  createdAt: Date;
  editedAt: Date | null;
  deletedAt: Date | null;
}

const CONVERSATION_SELECT = `SELECT c.conversation_id AS id, c.organization_id AS organizationId, c.type, c.name, c.description,
  c.project_id AS projectId, c.created_by AS createdBy, c.created_at AS createdAt, c.last_message_at AS lastMessageAt FROM conversations c`;

const MESSAGE_SELECT = `SELECT m.message_id AS id, m.conversation_id AS conversationId, m.sender_id AS senderId, u.full_name AS senderName,
  u.avatar_color AS senderColor, m.body, m.message_type AS messageType, m.created_at AS createdAt, m.edited_at AS editedAt, m.deleted_at AS deletedAt
  FROM messages m LEFT JOIN users u ON u.user_id = m.sender_id`;

export const chatRepo = {
  async findById(conversationId: number, conn: Db = db): Promise<ConversationRow | null> {
    return conn.one(`${CONVERSATION_SELECT} WHERE c.conversation_id = ?`, [conversationId]);
  },

  async findDirect(directKey: string, conn: Db = db): Promise<ConversationRow | null> {
    return conn.one(`${CONVERSATION_SELECT} WHERE c.direct_key = ?`, [directKey]);
  },

  async findForProject(projectId: number, conn: Db = db): Promise<ConversationRow | null> {
    return conn.one(`${CONVERSATION_SELECT} WHERE c.project_id = ?`, [projectId]);
  },

  async create(
    input: { orgId: number; type: ConversationType; name: string | null; description: string | null; projectId: number | null; directKey: string | null; createdBy: number | null },
    conn: Db = db,
  ): Promise<number> {
    const result = await conn.execute(
      'INSERT INTO conversations (organization_id, type, name, description, project_id, direct_key, created_by) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [input.orgId, input.type, input.name, input.description, input.projectId, input.directKey, input.createdBy],
    );
    return result.insertId;
  },

  async update(conversationId: number, patch: { name?: string; description?: string | null }, conn: Db = db): Promise<void> {
    const sets: string[] = [];
    const params: unknown[] = [];
    if (patch.name !== undefined) (sets.push('name = ?'), params.push(patch.name));
    if (patch.description !== undefined) (sets.push('description = ?'), params.push(patch.description));
    if (sets.length === 0) return;
    params.push(conversationId);
    await conn.execute(`UPDATE conversations SET ${sets.join(', ')} WHERE conversation_id = ?`, params);
  },

  async delete(conversationId: number, conn: Db = db): Promise<void> {
    await conn.execute('DELETE FROM conversations WHERE conversation_id = ?', [conversationId]);
  },

  /** Conversations of the organization in which the user is a member. */
  async listForUser(orgId: number, userId: number, conn: Db = db): Promise<(ConversationRow & { lastReadMessageId: number; memberRole: string })[]> {
    return conn.query(
      `${CONVERSATION_SELECT.replace('FROM conversations c', ', cm.last_read_message_id AS lastReadMessageId, cm.member_role AS memberRole FROM conversations c')}
       JOIN conversation_members cm ON cm.conversation_id = c.conversation_id AND cm.user_id = ?
       WHERE c.organization_id = ?
       ORDER BY COALESCE(c.last_message_at, c.created_at) DESC`,
      [userId, orgId],
    );
  },

  async conversationIdsForUser(userId: number, conn: Db = db): Promise<number[]> {
    const rows = await conn.query<{ id: number }>('SELECT conversation_id AS id FROM conversation_members WHERE user_id = ?', [userId]);
    return rows.map((r) => r.id);
  },

  // ---------------------------------------------------------------- members
  async membership(conversationId: number, userId: number, conn: Db = db): Promise<{ memberRole: 'OWNER' | 'MEMBER'; lastReadMessageId: number } | null> {
    return conn.one('SELECT member_role AS memberRole, last_read_message_id AS lastReadMessageId FROM conversation_members WHERE conversation_id = ? AND user_id = ?', [
      conversationId,
      userId,
    ]);
  },

  async listMembers(conversationIds: number[], conn: Db = db): Promise<ConversationMemberRow[]> {
    if (conversationIds.length === 0) return [];
    return conn.query(
      `SELECT cm.conversation_id AS conversationId, cm.user_id AS userId, u.full_name AS fullName, u.avatar_color AS avatarColor,
              u.job_title AS jobTitle, cm.member_role AS memberRole, cm.last_read_message_id AS lastReadMessageId,
              cm.last_read_at AS lastReadAt, u.last_seen_at AS lastSeenAt
       FROM conversation_members cm JOIN users u ON u.user_id = cm.user_id
       WHERE cm.conversation_id IN (?) ORDER BY u.full_name`,
      [conversationIds],
    );
  },

  async memberIds(conversationId: number, conn: Db = db): Promise<number[]> {
    const rows = await conn.query<{ userId: number }>('SELECT user_id AS userId FROM conversation_members WHERE conversation_id = ?', [conversationId]);
    return rows.map((r) => r.userId);
  },

  async addMember(conversationId: number, userId: number, role: 'OWNER' | 'MEMBER' = 'MEMBER', conn: Db = db): Promise<boolean> {
    const result = await conn.execute('INSERT IGNORE INTO conversation_members (conversation_id, user_id, member_role) VALUES (?, ?, ?)', [conversationId, userId, role]);
    return result.affectedRows > 0;
  },

  async removeMember(conversationId: number, userId: number, conn: Db = db): Promise<void> {
    await conn.execute('DELETE FROM conversation_members WHERE conversation_id = ? AND user_id = ?', [conversationId, userId]);
  },

  async setMemberRole(conversationId: number, userId: number, role: 'OWNER' | 'MEMBER', conn: Db = db): Promise<void> {
    await conn.execute('UPDATE conversation_members SET member_role = ? WHERE conversation_id = ? AND user_id = ?', [role, conversationId, userId]);
  },

  /** Marks messages up to `messageId` as read. Returns true when the read position moved forward. */
  async markRead(conversationId: number, userId: number, messageId: number, conn: Db = db): Promise<boolean> {
    const result = await conn.execute(
      `UPDATE conversation_members SET last_read_message_id = ?, last_read_at = UTC_TIMESTAMP()
       WHERE conversation_id = ? AND user_id = ? AND last_read_message_id < ?`,
      [messageId, conversationId, userId, messageId],
    );
    return result.affectedRows > 0;
  },

  // ---------------------------------------------------------------- messages
  async createMessage(input: { conversationId: number; senderId: number | null; body: string; type?: 'TEXT' | 'SYSTEM' }, conn: Db = db): Promise<number> {
    const result = await conn.execute('INSERT INTO messages (conversation_id, sender_id, body, message_type) VALUES (?, ?, ?, ?)', [
      input.conversationId,
      input.senderId,
      input.body,
      input.type ?? 'TEXT',
    ]);
    await conn.execute('UPDATE conversations SET last_message_at = UTC_TIMESTAMP() WHERE conversation_id = ?', [input.conversationId]);
    return result.insertId;
  },

  async findMessage(messageId: number, conn: Db = db): Promise<MessageRow | null> {
    return conn.one(`${MESSAGE_SELECT} WHERE m.message_id = ?`, [messageId]);
  },

  /** Newest-first page of messages; pass `beforeId` to load older ones. */
  async listMessages(conversationId: number, limit: number, beforeId: number | null, conn: Db = db): Promise<MessageRow[]> {
    return conn.query(
      `${MESSAGE_SELECT} WHERE m.conversation_id = ? ${beforeId ? 'AND m.message_id < ?' : ''} ORDER BY m.message_id DESC LIMIT ?`,
      beforeId ? [conversationId, beforeId, limit] : [conversationId, limit],
    );
  },

  async lastMessageId(conversationId: number, conn: Db = db): Promise<number> {
    const row = await conn.one<{ id: number | null }>('SELECT MAX(message_id) AS id FROM messages WHERE conversation_id = ?', [conversationId]);
    return Number(row?.id ?? 0);
  },

  async editMessage(messageId: number, body: string, conn: Db = db): Promise<void> {
    await conn.execute('UPDATE messages SET body = ?, edited_at = UTC_TIMESTAMP() WHERE message_id = ?', [body, messageId]);
  },

  /** Soft delete: the row stays for ordering, the text is removed. */
  async deleteMessage(messageId: number, conn: Db = db): Promise<void> {
    await conn.execute("UPDATE messages SET body = '', deleted_at = UTC_TIMESTAMP() WHERE message_id = ?", [messageId]);
    await conn.execute('DELETE FROM message_attachments WHERE message_id = ?', [messageId]);
  },

  async searchMessages(conversationIds: number[], text: string, limit: number, conn: Db = db): Promise<MessageRow[]> {
    if (conversationIds.length === 0) return [];
    const like = `%${text.replace(/[\\%_]/g, (ch) => `\\${ch}`)}%`;
    return conn.query(
      `${MESSAGE_SELECT} WHERE m.conversation_id IN (?) AND m.deleted_at IS NULL AND m.message_type = 'TEXT' AND m.body LIKE ?
       ORDER BY m.message_id DESC LIMIT ?`,
      [conversationIds, like, limit],
    );
  },

  /** Last message and unread count per conversation, for the conversation list. */
  async summaries(conversationIds: number[], userId: number, conn: Db = db) {
    const last = new Map<number, MessageRow>();
    const unread = new Map<number, number>();
    if (conversationIds.length === 0) return { last, unread };
    const lastRows = await conn.query<MessageRow>(
      `${MESSAGE_SELECT} WHERE m.message_id IN (SELECT MAX(message_id) FROM messages WHERE conversation_id IN (?) GROUP BY conversation_id)`,
      [conversationIds],
    );
    for (const row of lastRows) last.set(row.conversationId, row);
    const unreadRows = await conn.query<{ conversationId: number; n: number }>(
      `SELECT m.conversation_id AS conversationId, COUNT(*) AS n
       FROM messages m JOIN conversation_members cm ON cm.conversation_id = m.conversation_id AND cm.user_id = ?
       WHERE m.conversation_id IN (?) AND m.message_id > cm.last_read_message_id AND m.deleted_at IS NULL
         AND (m.sender_id IS NULL OR m.sender_id <> ?) AND m.message_type = 'TEXT'
       GROUP BY m.conversation_id`,
      [userId, conversationIds, userId],
    );
    for (const row of unreadRows) unread.set(row.conversationId, Number(row.n));
    return { last, unread };
  },

  // ---------------------------------------------------------------- attachments
  async attachFiles(messageId: number, fileIds: number[], conn: Db = db): Promise<void> {
    for (const fileId of fileIds) await conn.execute('INSERT IGNORE INTO message_attachments (message_id, file_id) VALUES (?, ?)', [messageId, fileId]);
  },

  async attachmentsFor(messageIds: number[], conn: Db = db) {
    const map = new Map<number, { id: number; name: string; mimeType: string; sizeBytes: number }[]>();
    if (messageIds.length === 0) return map;
    const rows = await conn.query<{ messageId: number; id: number; name: string; mimeType: string; sizeBytes: number }>(
      `SELECT ma.message_id AS messageId, f.file_id AS id, f.original_name AS name, f.mime_type AS mimeType, f.size_bytes AS sizeBytes
       FROM message_attachments ma JOIN files f ON f.file_id = ma.file_id WHERE ma.message_id IN (?) ORDER BY f.file_id`,
      [messageIds],
    );
    for (const r of rows) {
      const list = map.get(r.messageId) ?? [];
      list.push({ id: r.id, name: r.name, mimeType: r.mimeType, sizeBytes: Number(r.sizeBytes) });
      map.set(r.messageId, list);
    }
    return map;
  },
};
