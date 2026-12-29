/**
 * Notifications, notification preferences, alert de-duplication and activity history.
 * (Replaces repository/NotificationRepository.java.)
 */
import { Db, db } from '../config/db';

export interface NotificationRow {
  id: number;
  userId: number;
  organizationId: number | null;
  title: string;
  message: string;
  type: string;
  isRead: boolean;
  link: string | null;
  createdAt: Date;
}

export interface NotificationPreferences {
  taskAssignments: boolean;
  deadlineReminders: boolean;
  riskAlerts: boolean;
  projectUpdates: boolean;
  chatMessages: boolean;
  invitations: boolean;
  allocationDecisions: boolean;
}

export const DEFAULT_PREFERENCES: NotificationPreferences = {
  taskAssignments: true,
  deadlineReminders: true,
  riskAlerts: true,
  projectUpdates: true,
  chatMessages: true,
  invitations: true,
  allocationDecisions: true,
};

const PREF_COLUMNS: Record<keyof NotificationPreferences, string> = {
  taskAssignments: 'task_assignments',
  deadlineReminders: 'deadline_reminders',
  riskAlerts: 'risk_alerts',
  projectUpdates: 'project_updates',
  chatMessages: 'chat_messages',
  invitations: 'invitations',
  allocationDecisions: 'allocation_decisions',
};

const SELECT = `SELECT notification_id AS id, user_id AS userId, organization_id AS organizationId, title, message, type,
  is_read AS isRead, link, created_at AS createdAt FROM notifications`;

const toRow = (r: any): NotificationRow => ({ ...r, isRead: Boolean(r.isRead) });

export const notificationRepo = {
  async create(input: { userId: number; orgId: number | null; title: string; message: string; type: string; link: string | null }, conn: Db = db): Promise<NotificationRow> {
    const result = await conn.execute('INSERT INTO notifications (user_id, organization_id, title, message, type, link) VALUES (?, ?, ?, ?, ?, ?)', [
      input.userId,
      input.orgId,
      input.title.slice(0, 150),
      input.message,
      input.type,
      input.link,
    ]);
    return toRow(await conn.one(`${SELECT} WHERE notification_id = ?`, [result.insertId]));
  },

  async list(
    userId: number,
    opts: { unreadOnly?: boolean; type?: string; limit: number; offset: number },
    conn: Db = db,
  ): Promise<{ rows: NotificationRow[]; total: number; unread: number }> {
    const conditions = ['user_id = ?'];
    const params: unknown[] = [userId];
    if (opts.unreadOnly) conditions.push('is_read = FALSE');
    if (opts.type) {
      conditions.push('type = ?');
      params.push(opts.type);
    }
    const where = conditions.join(' AND ');
    const rows = await conn.query(`${SELECT} WHERE ${where} ORDER BY created_at DESC, notification_id DESC LIMIT ? OFFSET ?`, [...params, opts.limit, opts.offset]);
    const total = await conn.one<{ n: number }>(`SELECT COUNT(*) AS n FROM notifications WHERE ${where}`, params);
    return { rows: rows.map(toRow), total: total?.n ?? 0, unread: await this.unreadCount(userId, conn) };
  },

  async unreadCount(userId: number, conn: Db = db): Promise<number> {
    const row = await conn.one<{ n: number }>('SELECT COUNT(*) AS n FROM notifications WHERE user_id = ? AND is_read = FALSE', [userId]);
    return row?.n ?? 0;
  },

  async markRead(userId: number, notificationId: number, conn: Db = db): Promise<boolean> {
    const result = await conn.execute(
      'UPDATE notifications SET is_read = TRUE, read_at = UTC_TIMESTAMP() WHERE notification_id = ? AND user_id = ?',
      [notificationId, userId],
    );
    return result.affectedRows > 0;
  },

  async markAllRead(userId: number, conn: Db = db): Promise<number> {
    const result = await conn.execute('UPDATE notifications SET is_read = TRUE, read_at = UTC_TIMESTAMP() WHERE user_id = ? AND is_read = FALSE', [userId]);
    return result.affectedRows;
  },

  async hasUnreadWithLink(userId: number, type: string, link: string, conn: Db = db): Promise<boolean> {
    return (
      (await conn.one('SELECT 1 AS x FROM notifications WHERE user_id = ? AND type = ? AND link = ? AND is_read = FALSE LIMIT 1', [userId, type, link])) !== null
    );
  },

  async delete(userId: number, notificationId: number, conn: Db = db): Promise<void> {
    await conn.execute('DELETE FROM notifications WHERE notification_id = ? AND user_id = ?', [notificationId, userId]);
  },

  // ---------------------------------------------------------------- preferences
  async getPreferences(userId: number, conn: Db = db): Promise<NotificationPreferences> {
    const row = await conn.one<any>('SELECT * FROM notification_preferences WHERE user_id = ?', [userId]);
    if (!row) return { ...DEFAULT_PREFERENCES };
    const prefs = {} as NotificationPreferences;
    for (const [key, column] of Object.entries(PREF_COLUMNS)) prefs[key as keyof NotificationPreferences] = Boolean(row[column]);
    return prefs;
  },

  async getPreferencesFor(userIds: number[], conn: Db = db): Promise<Map<number, NotificationPreferences>> {
    const map = new Map<number, NotificationPreferences>();
    if (userIds.length === 0) return map;
    const rows = await conn.query<any>('SELECT * FROM notification_preferences WHERE user_id IN (?)', [userIds]);
    for (const row of rows) {
      const prefs = {} as NotificationPreferences;
      for (const [key, column] of Object.entries(PREF_COLUMNS)) prefs[key as keyof NotificationPreferences] = Boolean(row[column]);
      map.set(row.user_id, prefs);
    }
    return map;
  },

  async setPreferences(userId: number, prefs: NotificationPreferences, conn: Db = db): Promise<void> {
    const columns = Object.values(PREF_COLUMNS);
    const values = (Object.keys(PREF_COLUMNS) as (keyof NotificationPreferences)[]).map((k) => prefs[k]);
    await conn.execute(
      `INSERT INTO notification_preferences (user_id, ${columns.join(', ')}) VALUES (?, ${columns.map(() => '?').join(', ')})
       ON DUPLICATE KEY UPDATE ${columns.map((c) => `${c} = VALUES(${c})`).join(', ')}`,
      [userId, ...values],
    );
  },

  // ---------------------------------------------------------------- alert de-duplication (one alert per task, kind and day)
  async claimAlert(taskId: number, alertDate: string, kind: string, conn: Db = db): Promise<boolean> {
    const result = await conn.execute('INSERT IGNORE INTO risk_alerts (task_id, alert_date, alert_kind) VALUES (?, ?, ?)', [taskId, alertDate, kind]);
    return result.affectedRows > 0;
  },
};

export interface ActivityRow {
  id: number;
  organizationId: number;
  projectId: number | null;
  projectName: string | null;
  taskId: number | null;
  actorId: number | null;
  actorName: string | null;
  actorColor: string | null;
  action: string;
  summary: string;
  createdAt: Date;
}

const ACTIVITY_SELECT = `SELECT a.activity_id AS id, a.organization_id AS organizationId, a.project_id AS projectId, p.name AS projectName,
    a.task_id AS taskId, a.actor_id AS actorId, u.full_name AS actorName, u.avatar_color AS actorColor, a.action, a.summary, a.created_at AS createdAt
  FROM activity_logs a LEFT JOIN users u ON u.user_id = a.actor_id LEFT JOIN projects p ON p.project_id = a.project_id`;

export const activityRepo = {
  async create(
    input: { orgId: number; projectId: number | null; taskId: number | null; actorId: number | null; action: string; summary: string; metadata?: unknown },
    conn: Db = db,
  ): Promise<ActivityRow> {
    const result = await conn.execute(
      'INSERT INTO activity_logs (organization_id, project_id, task_id, actor_id, action, summary, metadata) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [input.orgId, input.projectId, input.taskId, input.actorId, input.action, input.summary.slice(0, 500), input.metadata ? JSON.stringify(input.metadata) : null],
    );
    return (await conn.one<ActivityRow>(`${ACTIVITY_SELECT} WHERE a.activity_id = ?`, [result.insertId])) as ActivityRow;
  },

  /** Organization-wide activity; `projectIds` (when given) restricts it to visible projects. */
  async listForOrg(orgId: number, projectIds: number[] | null, limit: number, conn: Db = db): Promise<ActivityRow[]> {
    if (projectIds !== null) {
      if (projectIds.length === 0) return [];
      return conn.query(`${ACTIVITY_SELECT} WHERE a.organization_id = ? AND a.project_id IN (?) ORDER BY a.activity_id DESC LIMIT ?`, [orgId, projectIds, limit]);
    }
    return conn.query(`${ACTIVITY_SELECT} WHERE a.organization_id = ? ORDER BY a.activity_id DESC LIMIT ?`, [orgId, limit]);
  },

  async listForProject(projectId: number, limit: number, beforeId: number | null = null, conn: Db = db): Promise<ActivityRow[]> {
    return conn.query(
      `${ACTIVITY_SELECT} WHERE a.project_id = ? ${beforeId ? 'AND a.activity_id < ?' : ''} ORDER BY a.activity_id DESC LIMIT ?`,
      beforeId ? [projectId, beforeId, limit] : [projectId, limit],
    );
  },

  async listForTask(taskId: number, limit: number, conn: Db = db): Promise<ActivityRow[]> {
    return conn.query(`${ACTIVITY_SELECT} WHERE a.task_id = ? ORDER BY a.activity_id DESC LIMIT ?`, [taskId, limit]);
  },
};
