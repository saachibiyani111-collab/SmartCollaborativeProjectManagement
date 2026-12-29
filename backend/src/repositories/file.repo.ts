/**
 * File metadata, task attachments and GitHub integration records.
 */
import { Db, db } from '../config/db';

export type FileScope = 'PROJECT' | 'TASK' | 'CHAT';

export interface FileRow {
  id: number;
  organizationId: number;
  projectId: number | null;
  projectName: string | null;
  uploadedBy: number | null;
  uploaderName: string | null;
  originalName: string;
  storedName: string;
  mimeType: string;
  extension: string;
  sizeBytes: number;
  scope: FileScope;
  createdAt: Date;
  taskId: number | null;
  taskTitle: string | null;
}

const FILE_SELECT = `SELECT f.file_id AS id, f.organization_id AS organizationId, f.project_id AS projectId, p.name AS projectName,
    f.uploaded_by AS uploadedBy, u.full_name AS uploaderName, f.original_name AS originalName, f.stored_name AS storedName,
    f.mime_type AS mimeType, f.extension, f.size_bytes AS sizeBytes, f.scope, f.created_at AS createdAt,
    ta.task_id AS taskId, t.title AS taskTitle
  FROM files f
  LEFT JOIN users u ON u.user_id = f.uploaded_by
  LEFT JOIN projects p ON p.project_id = f.project_id
  LEFT JOIN task_attachments ta ON ta.file_id = f.file_id
  LEFT JOIN tasks t ON t.task_id = ta.task_id`;

const toFile = (r: any): FileRow => ({ ...r, sizeBytes: Number(r.sizeBytes) });

export const fileRepo = {
  async create(
    input: {
      orgId: number;
      projectId: number | null;
      uploadedBy: number;
      originalName: string;
      storedName: string;
      mimeType: string;
      extension: string;
      sizeBytes: number;
      scope: FileScope;
    },
    conn: Db = db,
  ): Promise<number> {
    const result = await conn.execute(
      `INSERT INTO files (organization_id, project_id, uploaded_by, original_name, stored_name, mime_type, extension, size_bytes, scope)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [input.orgId, input.projectId, input.uploadedBy, input.originalName, input.storedName, input.mimeType, input.extension, input.sizeBytes, input.scope],
    );
    return result.insertId;
  },

  async findById(fileId: number, conn: Db = db): Promise<FileRow | null> {
    const row = await conn.one(`${FILE_SELECT} WHERE f.file_id = ?`, [fileId]);
    return row ? toFile(row) : null;
  },

  /** Project and task files of the given projects. */
  async listForProjects(orgId: number, projectIds: number[], opts: { search?: string; limit: number; offset: number }, conn: Db = db) {
    if (projectIds.length === 0) return { rows: [] as FileRow[], total: 0 };
    const where = [`f.organization_id = ?`, `f.scope IN ('PROJECT', 'TASK')`, `f.project_id IN (?)`];
    const params: unknown[] = [orgId, projectIds];
    if (opts.search) {
      where.push('f.original_name LIKE ?');
      params.push(`%${opts.search.replace(/[\\%_]/g, (ch) => `\\${ch}`)}%`);
    }
    const total = await conn.one<{ n: number }>(`SELECT COUNT(*) AS n FROM files f WHERE ${where.join(' AND ')}`, params);
    const rows = await conn.query(`${FILE_SELECT} WHERE ${where.join(' AND ')} ORDER BY f.file_id DESC LIMIT ? OFFSET ?`, [...params, opts.limit, opts.offset]);
    return { rows: rows.map(toFile), total: total?.n ?? 0 };
  },

  /** Chat attachments in conversations the user belongs to. */
  async listForConversations(orgId: number, conversationIds: number[], opts: { search?: string; limit: number; offset: number }, conn: Db = db) {
    if (conversationIds.length === 0) return { rows: [] as FileRow[], total: 0 };
    const where = [
      'f.organization_id = ?',
      `f.scope = 'CHAT'`,
      `EXISTS (SELECT 1 FROM message_attachments ma JOIN messages m ON m.message_id = ma.message_id WHERE ma.file_id = f.file_id AND m.conversation_id IN (?))`,
    ];
    const params: unknown[] = [orgId, conversationIds];
    if (opts.search) {
      where.push('f.original_name LIKE ?');
      params.push(`%${opts.search.replace(/[\\%_]/g, (ch) => `\\${ch}`)}%`);
    }
    const total = await conn.one<{ n: number }>(`SELECT COUNT(*) AS n FROM files f WHERE ${where.join(' AND ')}`, params);
    const rows = await conn.query(`${FILE_SELECT} WHERE ${where.join(' AND ')} ORDER BY f.file_id DESC LIMIT ? OFFSET ?`, [...params, opts.limit, opts.offset]);
    return { rows: rows.map(toFile), total: total?.n ?? 0 };
  },

  async listForTask(taskId: number, conn: Db = db): Promise<FileRow[]> {
    const rows = await conn.query(`${FILE_SELECT} WHERE ta.task_id = ? ORDER BY f.file_id DESC`, [taskId]);
    return rows.map(toFile);
  },

  async attachToTask(taskId: number, fileId: number, conn: Db = db): Promise<void> {
    await conn.execute('INSERT IGNORE INTO task_attachments (task_id, file_id) VALUES (?, ?)', [taskId, fileId]);
  },

  /** Conversation ids in which the file was shared. */
  async conversationsOfFile(fileId: number, conn: Db = db): Promise<number[]> {
    const rows = await conn.query<{ id: number }>(
      `SELECT DISTINCT m.conversation_id AS id FROM message_attachments ma JOIN messages m ON m.message_id = ma.message_id WHERE ma.file_id = ?`,
      [fileId],
    );
    return rows.map((r) => r.id);
  },

  /** For each file: the conversations it was shared in (lowest id first). */
  async conversationsOfFiles(fileIds: number[], conn: Db = db): Promise<Map<number, number[]>> {
    const map = new Map<number, number[]>();
    if (fileIds.length === 0) return map;
    const rows = await conn.query<{ fileId: number; conversationId: number }>(
      `SELECT DISTINCT ma.file_id AS fileId, m.conversation_id AS conversationId
       FROM message_attachments ma JOIN messages m ON m.message_id = ma.message_id
       WHERE ma.file_id IN (?) ORDER BY m.conversation_id`,
      [fileIds],
    );
    for (const r of rows) map.set(r.fileId, [...(map.get(r.fileId) ?? []), r.conversationId]);
    return map;
  },

  /** Chat uploads that were never sent with a message and are older than the given age. */
  async staleUnsentChatFiles(olderThanHours: number, conn: Db = db): Promise<number[]> {
    const rows = await conn.query<{ id: number }>(
      `SELECT f.file_id AS id FROM files f
       WHERE f.scope = 'CHAT' AND f.created_at < (UTC_TIMESTAMP() - INTERVAL ? HOUR)
         AND NOT EXISTS (SELECT 1 FROM message_attachments ma WHERE ma.file_id = f.file_id)
       LIMIT 500`,
      [olderThanHours],
    );
    return rows.map((r) => r.id);
  },

  /** Chat uploads by this user that are not attached to any message yet. */
  async unattachedChatFiles(orgId: number, userId: number, fileIds: number[], conn: Db = db): Promise<number[]> {
    if (fileIds.length === 0) return [];
    const rows = await conn.query<{ id: number }>(
      `SELECT f.file_id AS id FROM files f
       WHERE f.organization_id = ? AND f.uploaded_by = ? AND f.scope = 'CHAT' AND f.file_id IN (?)
         AND NOT EXISTS (SELECT 1 FROM message_attachments ma WHERE ma.file_id = f.file_id)`,
      [orgId, userId, fileIds],
    );
    return rows.map((r) => r.id);
  },

  async delete(fileId: number, conn: Db = db): Promise<void> {
    await conn.execute('DELETE FROM files WHERE file_id = ?', [fileId]);
  },

  async storedNamesForProject(projectId: number, conn: Db = db): Promise<{ organizationId: number; storedName: string }[]> {
    return conn.query('SELECT organization_id AS organizationId, stored_name AS storedName FROM files WHERE project_id = ?', [projectId]);
  },
};

export interface GithubIntegrationRow {
  userId: number;
  githubUserId: number;
  githubLogin: string;
  avatarUrl: string | null;
  accessTokenEnc: string;
  scope: string | null;
  connectedAt: Date;
}

export interface GithubRepoLink {
  id: number;
  organizationId: number;
  projectId: number;
  repoFullName: string;
  repoId: number | null;
  defaultBranch: string | null;
  htmlUrl: string | null;
  isPrivate: boolean;
  linkedBy: number | null;
  linkedByName: string | null;
  linkedAt: Date;
}

export const githubRepo = {
  async getIntegration(userId: number, conn: Db = db): Promise<GithubIntegrationRow | null> {
    return conn.one(
      `SELECT user_id AS userId, github_user_id AS githubUserId, github_login AS githubLogin, avatar_url AS avatarUrl,
              access_token_enc AS accessTokenEnc, scope, connected_at AS connectedAt FROM github_integrations WHERE user_id = ?`,
      [userId],
    );
  },

  async saveIntegration(input: { userId: number; githubUserId: number; githubLogin: string; avatarUrl: string | null; accessTokenEnc: string; scope: string | null }, conn: Db = db) {
    await conn.execute(
      `INSERT INTO github_integrations (user_id, github_user_id, github_login, avatar_url, access_token_enc, scope) VALUES (?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE github_user_id = VALUES(github_user_id), github_login = VALUES(github_login), avatar_url = VALUES(avatar_url),
         access_token_enc = VALUES(access_token_enc), scope = VALUES(scope), connected_at = CURRENT_TIMESTAMP`,
      [input.userId, input.githubUserId, input.githubLogin, input.avatarUrl, input.accessTokenEnc, input.scope],
    );
  },

  async deleteIntegration(userId: number, conn: Db = db): Promise<void> {
    await conn.execute('DELETE FROM github_integrations WHERE user_id = ?', [userId]);
  },

  async getRepoLink(projectId: number, conn: Db = db): Promise<GithubRepoLink | null> {
    const row = await conn.one<any>(
      `SELECT r.repo_link_id AS id, r.organization_id AS organizationId, r.project_id AS projectId, r.repo_full_name AS repoFullName,
              r.repo_id AS repoId, r.default_branch AS defaultBranch, r.html_url AS htmlUrl, r.is_private AS isPrivate,
              r.linked_by AS linkedBy, u.full_name AS linkedByName, r.linked_at AS linkedAt
       FROM github_repositories r LEFT JOIN users u ON u.user_id = r.linked_by WHERE r.project_id = ?`,
      [projectId],
    );
    return row ? { ...row, isPrivate: Boolean(row.isPrivate) } : null;
  },

  async listRepoLinks(projectIds: number[], conn: Db = db): Promise<{ projectId: number; repoFullName: string; htmlUrl: string | null }[]> {
    if (projectIds.length === 0) return [];
    return conn.query('SELECT project_id AS projectId, repo_full_name AS repoFullName, html_url AS htmlUrl FROM github_repositories WHERE project_id IN (?)', [
      projectIds,
    ]);
  },

  async saveRepoLink(
    input: { orgId: number; projectId: number; repoFullName: string; repoId: number | null; defaultBranch: string | null; htmlUrl: string | null; isPrivate: boolean; linkedBy: number },
    conn: Db = db,
  ): Promise<void> {
    await conn.execute(
      `INSERT INTO github_repositories (organization_id, project_id, repo_full_name, repo_id, default_branch, html_url, is_private, linked_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE repo_full_name = VALUES(repo_full_name), repo_id = VALUES(repo_id), default_branch = VALUES(default_branch),
         html_url = VALUES(html_url), is_private = VALUES(is_private), linked_by = VALUES(linked_by), linked_at = CURRENT_TIMESTAMP`,
      [input.orgId, input.projectId, input.repoFullName, input.repoId, input.defaultBranch, input.htmlUrl, input.isPrivate, input.linkedBy],
    );
  },

  async deleteRepoLink(projectId: number, conn: Db = db): Promise<void> {
    await conn.execute('DELETE FROM github_repositories WHERE project_id = ?', [projectId]);
  },

  async addEvent(
    input: {
      orgId: number;
      projectId: number;
      taskId: number;
      repoFullName: string;
      eventType: 'COMMIT' | 'PULL_REQUEST';
      externalId: string;
      title: string;
      url: string;
      author: string | null;
      state: string | null;
      occurredAt: Date | null;
      linkedBy: number;
    },
    conn: Db = db,
  ): Promise<void> {
    await conn.execute(
      `INSERT INTO github_events (organization_id, project_id, task_id, repo_full_name, event_type, external_id, title, url, author, state, occurred_at, linked_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE title = VALUES(title), url = VALUES(url), author = VALUES(author), state = VALUES(state), occurred_at = VALUES(occurred_at)`,
      [
        input.orgId,
        input.projectId,
        input.taskId,
        input.repoFullName,
        input.eventType,
        input.externalId,
        input.title.slice(0, 500),
        input.url,
        input.author,
        input.state,
        input.occurredAt,
        input.linkedBy,
      ],
    );
  },

  async listEvents(filter: { taskId?: number; projectId?: number }, conn: Db = db) {
    const where = filter.taskId ? 'e.task_id = ?' : 'e.project_id = ?';
    return conn.query<{
      id: number;
      taskId: number;
      taskTitle: string;
      repoFullName: string;
      eventType: 'COMMIT' | 'PULL_REQUEST';
      externalId: string;
      title: string;
      url: string;
      author: string | null;
      state: string | null;
      occurredAt: Date | null;
      linkedByName: string | null;
      createdAt: Date;
    }>(
      `SELECT e.event_id AS id, e.task_id AS taskId, t.title AS taskTitle, e.repo_full_name AS repoFullName, e.event_type AS eventType,
              e.external_id AS externalId, e.title, e.url, e.author, e.state, e.occurred_at AS occurredAt, u.full_name AS linkedByName,
              e.created_at AS createdAt
       FROM github_events e JOIN tasks t ON t.task_id = e.task_id LEFT JOIN users u ON u.user_id = e.linked_by
       WHERE ${where} ORDER BY e.event_id DESC LIMIT 200`,
      [filter.taskId ?? filter.projectId],
    );
  },

  async deleteEvent(taskId: number, eventId: number, conn: Db = db): Promise<void> {
    await conn.execute('DELETE FROM github_events WHERE event_id = ? AND task_id = ?', [eventId, taskId]);
  },
};
