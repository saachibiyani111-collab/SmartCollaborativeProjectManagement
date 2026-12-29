/**
 * Tasks with their required skills, prerequisites, subtasks, comments, labels and assignment history.
 * (Replaces repository/TaskRepository.java.)
 */
import { Db, db } from '../config/db';
import type { DomainTask, Priority, TaskStatus } from '../domain/types';
import type { TaskRow } from '../types';

const TASK_SELECT = `SELECT t.task_id AS id, t.project_id AS projectId, t.title, t.description, t.priority, t.complexity,
    t.estimated_hours AS estimatedHours, t.progress, t.status, t.deadline, t.assigned_to_user_id AS assignedUserId,
    a.full_name AS assignedUserName, t.position, t.created_by AS createdBy, t.created_at AS createdAt,
    t.updated_at AS updatedAt, t.completed_at AS completedAt
  FROM tasks t LEFT JOIN users a ON a.user_id = t.assigned_to_user_id`;

export interface TaskSkill {
  skillId: number;
  name: string;
  level: number;
}

export interface TaskLabel {
  id: number;
  name: string;
  color: string;
}

export interface TaskExtras {
  requiredSkills: TaskSkill[];
  prerequisiteIds: number[];
  labels: TaskLabel[];
  subtaskCount: number;
  subtaskDone: number;
  commentCount: number;
  attachmentCount: number;
}

function group<T, K>(rows: T[], key: (row: T) => K): Map<K, T[]> {
  const map = new Map<K, T[]>();
  for (const row of rows) {
    const k = key(row);
    const list = map.get(k);
    if (list) list.push(row);
    else map.set(k, [row]);
  }
  return map;
}

export const taskRepo = {
  async findById(taskId: number, conn: Db = db): Promise<TaskRow | null> {
    return conn.one(`${TASK_SELECT} WHERE t.task_id = ?`, [taskId]);
  },

  /** Task together with the organization it belongs to (for tenant checks). */
  async findWithOrg(taskId: number, conn: Db = db): Promise<(TaskRow & { organizationId: number }) | null> {
    return conn.one(
      `${TASK_SELECT.replace('FROM tasks t', ', p.organization_id AS organizationId FROM tasks t JOIN projects p ON p.project_id = t.project_id')} WHERE t.task_id = ?`,
      [taskId],
    );
  },

  async listByProjects(projectIds: number[], conn: Db = db): Promise<TaskRow[]> {
    if (projectIds.length === 0) return [];
    return conn.query(`${TASK_SELECT} WHERE t.project_id IN (?) ORDER BY t.position, t.task_id`, [projectIds]);
  },

  async listAssignedTo(userId: number, projectIds: number[], conn: Db = db): Promise<TaskRow[]> {
    if (projectIds.length === 0) return [];
    return conn.query(`${TASK_SELECT} WHERE t.assigned_to_user_id = ? AND t.project_id IN (?) ORDER BY t.deadline, t.task_id`, [userId, projectIds]);
  },

  /** Skills, prerequisites, labels and counters for a set of tasks, loaded in a few queries. */
  async loadExtras(taskIds: number[], conn: Db = db): Promise<Map<number, TaskExtras>> {
    const result = new Map<number, TaskExtras>();
    if (taskIds.length === 0) return result;
    for (const id of taskIds) {
      result.set(id, { requiredSkills: [], prerequisiteIds: [], labels: [], subtaskCount: 0, subtaskDone: 0, commentCount: 0, attachmentCount: 0 });
    }
    const [skills, deps, labels, subtasks, comments, attachments] = await Promise.all([
      conn.query<{ taskId: number; skillId: number; name: string; level: number }>(
        `SELECT ts.task_id AS taskId, s.skill_id AS skillId, s.name, ts.required_level AS level
         FROM task_skills ts JOIN skills s ON s.skill_id = ts.skill_id WHERE ts.task_id IN (?) ORDER BY ts.task_id, s.skill_id`,
        [taskIds],
      ),
      conn.query<{ taskId: number; dependsOn: number }>(
        `SELECT task_id AS taskId, depends_on_task_id AS dependsOn FROM task_dependencies WHERE task_id IN (?) ORDER BY task_id, depends_on_task_id`,
        [taskIds],
      ),
      conn.query<{ taskId: number; id: number; name: string; color: string }>(
        `SELECT tl.task_id AS taskId, l.label_id AS id, l.name, l.color FROM task_labels tl JOIN labels l ON l.label_id = tl.label_id
         WHERE tl.task_id IN (?) ORDER BY l.name`,
        [taskIds],
      ),
      conn.query<{ taskId: number; total: number; done: number }>(
        `SELECT task_id AS taskId, COUNT(*) AS total, SUM(is_done) AS done FROM task_subtasks WHERE task_id IN (?) GROUP BY task_id`,
        [taskIds],
      ),
      conn.query<{ taskId: number; n: number }>(`SELECT task_id AS taskId, COUNT(*) AS n FROM task_comments WHERE task_id IN (?) GROUP BY task_id`, [taskIds]),
      conn.query<{ taskId: number; n: number }>(`SELECT task_id AS taskId, COUNT(*) AS n FROM task_attachments WHERE task_id IN (?) GROUP BY task_id`, [taskIds]),
    ]);
    for (const [taskId, rows] of group(skills, (r) => r.taskId)) {
      result.get(taskId)!.requiredSkills = rows.map((r) => ({ skillId: r.skillId, name: r.name, level: r.level }));
    }
    for (const [taskId, rows] of group(deps, (r) => r.taskId)) result.get(taskId)!.prerequisiteIds = rows.map((r) => r.dependsOn);
    for (const [taskId, rows] of group(labels, (r) => r.taskId)) result.get(taskId)!.labels = rows.map((r) => ({ id: r.id, name: r.name, color: r.color }));
    for (const r of subtasks) Object.assign(result.get(r.taskId)!, { subtaskCount: Number(r.total), subtaskDone: Number(r.done) });
    for (const r of comments) result.get(r.taskId)!.commentCount = Number(r.n);
    for (const r of attachments) result.get(r.taskId)!.attachmentCount = Number(r.n);
    return result;
  },

  /** Id, title and completion state of some tasks (to describe prerequisites). */
  async briefs(taskIds: number[], conn: Db = db): Promise<{ id: number; projectId: number; title: string; status: TaskStatus; progress: number }[]> {
    if (taskIds.length === 0) return [];
    return conn.query('SELECT task_id AS id, project_id AS projectId, title, status, progress FROM tasks WHERE task_id IN (?)', [taskIds]);
  },

  /** Tasks of an organization (or of one project) in the shape the domain engine needs. */
  async loadDomainTasks(orgId: number, conn: Db = db, projectId: number | null = null): Promise<DomainTask[]> {
    const tasks = await conn.query<any>(
      `SELECT t.task_id AS id, t.project_id AS projectId, t.title, t.priority, t.complexity, t.estimated_hours AS estimatedHours,
              t.progress, t.status, t.deadline, t.assigned_to_user_id AS assignedUserId
       FROM tasks t JOIN projects p ON p.project_id = t.project_id WHERE p.organization_id = ? ${projectId ? 'AND t.project_id = ?' : ''}`,
      projectId ? [orgId, projectId] : [orgId],
    );
    if (tasks.length === 0) return [];
    const ids = tasks.map((t) => t.id);
    const [skills, deps] = await Promise.all([
      conn.query<{ taskId: number; name: string; level: number }>(
        `SELECT ts.task_id AS taskId, s.name, ts.required_level AS level FROM task_skills ts JOIN skills s ON s.skill_id = ts.skill_id
         WHERE ts.task_id IN (?) ORDER BY ts.task_id, s.skill_id`,
        [ids],
      ),
      conn.query<{ taskId: number; dependsOn: number }>(
        'SELECT task_id AS taskId, depends_on_task_id AS dependsOn FROM task_dependencies WHERE task_id IN (?) ORDER BY task_id, depends_on_task_id',
        [ids],
      ),
    ]);
    const skillsByTask = group(skills, (r) => r.taskId);
    const depsByTask = group(deps, (r) => r.taskId);
    return tasks.map((t) => ({
      ...t,
      requiredSkills: (skillsByTask.get(t.id) ?? []).map((s) => ({ name: s.name, level: s.level })),
      prerequisiteIds: (depsByTask.get(t.id) ?? []).map((d) => d.dependsOn),
    }));
  },

  async create(
    input: {
      projectId: number;
      title: string;
      description: string | null;
      priority: Priority;
      complexity: number;
      estimatedHours: number;
      deadline: string;
      status?: TaskStatus;
      progress?: number;
      assignedUserId?: number | null;
      createdBy: number | null;
    },
    conn: Db = db,
  ): Promise<number> {
    const pos = await conn.one<{ next: number }>('SELECT COALESCE(MAX(position), 0) + 1000 AS next FROM tasks WHERE project_id = ?', [input.projectId]);
    const result = await conn.execute(
      `INSERT INTO tasks (project_id, title, description, priority, complexity, estimated_hours, progress, status, deadline, assigned_to_user_id, position, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        input.projectId,
        input.title,
        input.description,
        input.priority,
        input.complexity,
        input.estimatedHours,
        input.progress ?? 0,
        input.status ?? 'NOT_STARTED',
        input.deadline,
        input.assignedUserId ?? null,
        pos?.next ?? 1000,
        input.createdBy,
      ],
    );
    return result.insertId;
  },

  async update(
    taskId: number,
    patch: Partial<{
      title: string;
      description: string | null;
      priority: Priority;
      complexity: number;
      estimatedHours: number;
      deadline: string;
      progress: number;
      status: TaskStatus;
      position: number;
      assignedUserId: number | null;
      completedAt: Date | null;
    }>,
    conn: Db = db,
  ): Promise<void> {
    const map: Record<string, string> = {
      title: 'title',
      description: 'description',
      priority: 'priority',
      complexity: 'complexity',
      estimatedHours: 'estimated_hours',
      deadline: 'deadline',
      progress: 'progress',
      status: 'status',
      position: 'position',
      assignedUserId: 'assigned_to_user_id',
      completedAt: 'completed_at',
    };
    const sets: string[] = [];
    const params: unknown[] = [];
    for (const [key, column] of Object.entries(map)) {
      const value = (patch as Record<string, unknown>)[key];
      if (value !== undefined) {
        sets.push(`${column} = ?`);
        params.push(value);
      }
    }
    if (sets.length === 0) return;
    params.push(taskId);
    await conn.execute(`UPDATE tasks SET ${sets.join(', ')} WHERE task_id = ?`, params);
  },

  async delete(taskId: number, conn: Db = db): Promise<void> {
    await conn.execute('DELETE FROM tasks WHERE task_id = ?', [taskId]);
  },

  // ---------------------------------------------------------------- required skills
  async replaceSkills(taskId: number, skills: { skillId: number; level: number }[], conn: Db = db): Promise<void> {
    await conn.execute('DELETE FROM task_skills WHERE task_id = ?', [taskId]);
    for (const s of skills) {
      await conn.execute('INSERT INTO task_skills (task_id, skill_id, required_level) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE required_level = VALUES(required_level)', [
        taskId,
        s.skillId,
        s.level,
      ]);
    }
  },

  // ---------------------------------------------------------------- dependencies
  async addDependency(taskId: number, dependsOnTaskId: number, conn: Db = db): Promise<void> {
    await conn.execute("INSERT IGNORE INTO task_dependencies (task_id, depends_on_task_id, dependency_type) VALUES (?, ?, 'FINISH_TO_START')", [
      taskId,
      dependsOnTaskId,
    ]);
  },

  async removeDependency(taskId: number, dependsOnTaskId: number, conn: Db = db): Promise<void> {
    await conn.execute('DELETE FROM task_dependencies WHERE task_id = ? AND depends_on_task_id = ?', [taskId, dependsOnTaskId]);
  },

  /** Tasks that list `taskId` as a prerequisite (its successors). */
  async successors(taskId: number, conn: Db = db): Promise<{ id: number; title: string; assignedUserId: number | null }[]> {
    return conn.query(
      `SELECT t.task_id AS id, t.title, t.assigned_to_user_id AS assignedUserId
       FROM task_dependencies d JOIN tasks t ON t.task_id = d.task_id WHERE d.depends_on_task_id = ?`,
      [taskId],
    );
  },

  // ---------------------------------------------------------------- subtasks
  async listSubtasks(taskId: number, conn: Db = db) {
    const rows = await conn.query<any>(
      'SELECT subtask_id AS id, title, is_done AS isDone, position FROM task_subtasks WHERE task_id = ? ORDER BY position, subtask_id',
      [taskId],
    );
    return rows.map((r) => ({ ...r, isDone: Boolean(r.isDone) })) as { id: number; title: string; isDone: boolean; position: number }[];
  },

  async addSubtask(taskId: number, title: string, conn: Db = db): Promise<number> {
    const pos = await conn.one<{ next: number }>('SELECT COALESCE(MAX(position), 0) + 1 AS next FROM task_subtasks WHERE task_id = ?', [taskId]);
    const result = await conn.execute('INSERT INTO task_subtasks (task_id, title, position) VALUES (?, ?, ?)', [taskId, title, pos?.next ?? 1]);
    return result.insertId;
  },

  async updateSubtask(taskId: number, subtaskId: number, patch: { title?: string; isDone?: boolean }, conn: Db = db): Promise<boolean> {
    const sets: string[] = [];
    const params: unknown[] = [];
    if (patch.title !== undefined) (sets.push('title = ?'), params.push(patch.title));
    if (patch.isDone !== undefined) (sets.push('is_done = ?'), params.push(patch.isDone));
    if (sets.length === 0) return true;
    params.push(subtaskId, taskId);
    const result = await conn.execute(`UPDATE task_subtasks SET ${sets.join(', ')} WHERE subtask_id = ? AND task_id = ?`, params);
    return result.affectedRows > 0;
  },

  async deleteSubtask(taskId: number, subtaskId: number, conn: Db = db): Promise<void> {
    await conn.execute('DELETE FROM task_subtasks WHERE subtask_id = ? AND task_id = ?', [subtaskId, taskId]);
  },

  // ---------------------------------------------------------------- comments
  async listComments(taskId: number, conn: Db = db) {
    return conn.query<{ id: number; userId: number | null; authorName: string | null; avatarColor: string | null; body: string; createdAt: Date; updatedAt: Date | null }>(
      `SELECT c.comment_id AS id, c.user_id AS userId, u.full_name AS authorName, u.avatar_color AS avatarColor, c.body,
              c.created_at AS createdAt, c.updated_at AS updatedAt
       FROM task_comments c LEFT JOIN users u ON u.user_id = c.user_id WHERE c.task_id = ? ORDER BY c.created_at, c.comment_id`,
      [taskId],
    );
  },

  async addComment(taskId: number, userId: number, body: string, conn: Db = db): Promise<number> {
    const result = await conn.execute('INSERT INTO task_comments (task_id, user_id, body) VALUES (?, ?, ?)', [taskId, userId, body]);
    return result.insertId;
  },

  async findComment(commentId: number, conn: Db = db) {
    return conn.one<{ id: number; taskId: number; userId: number | null }>(
      'SELECT comment_id AS id, task_id AS taskId, user_id AS userId FROM task_comments WHERE comment_id = ?',
      [commentId],
    );
  },

  async updateComment(commentId: number, body: string, conn: Db = db): Promise<void> {
    await conn.execute('UPDATE task_comments SET body = ?, updated_at = UTC_TIMESTAMP() WHERE comment_id = ?', [body, commentId]);
  },

  async deleteComment(commentId: number, conn: Db = db): Promise<void> {
    await conn.execute('DELETE FROM task_comments WHERE comment_id = ?', [commentId]);
  },

  // ---------------------------------------------------------------- labels
  async listLabels(projectId: number, conn: Db = db): Promise<TaskLabel[]> {
    return conn.query('SELECT label_id AS id, name, color FROM labels WHERE project_id = ? ORDER BY name', [projectId]);
  },

  async ensureLabel(projectId: number, name: string, color: string, conn: Db = db): Promise<number> {
    const existing = await conn.one<{ id: number }>('SELECT label_id AS id FROM labels WHERE project_id = ? AND name = ?', [projectId, name]);
    if (existing) return existing.id;
    const result = await conn.execute('INSERT INTO labels (project_id, name, color) VALUES (?, ?, ?)', [projectId, name, color]);
    return result.insertId;
  },

  async replaceLabels(taskId: number, labelIds: number[], conn: Db = db): Promise<void> {
    await conn.execute('DELETE FROM task_labels WHERE task_id = ?', [taskId]);
    for (const id of labelIds) await conn.execute('INSERT IGNORE INTO task_labels (task_id, label_id) VALUES (?, ?)', [taskId, id]);
  },

  async deleteLabel(projectId: number, labelId: number, conn: Db = db): Promise<void> {
    await conn.execute('DELETE FROM labels WHERE label_id = ? AND project_id = ?', [labelId, projectId]);
  },

  // ---------------------------------------------------------------- assignment history (task_assignments)
  async recordAssignment(input: { taskId: number; userId: number; assignedBy: number; score: number; reason: string }, conn: Db = db): Promise<void> {
    await conn.execute('UPDATE task_assignments SET is_active = FALSE WHERE task_id = ? AND is_active = TRUE', [input.taskId]);
    await conn.execute('INSERT INTO task_assignments (task_id, user_id, assigned_by_user_id, score, reason, is_active) VALUES (?, ?, ?, ?, ?, TRUE)', [
      input.taskId,
      input.userId,
      input.assignedBy,
      input.score,
      input.reason,
    ]);
  },

  async deactivateAssignments(taskId: number, conn: Db = db): Promise<void> {
    await conn.execute('UPDATE task_assignments SET is_active = FALSE WHERE task_id = ? AND is_active = TRUE', [taskId]);
  },

  async listAssignments(taskId: number, conn: Db = db) {
    const rows = await conn.query<any>(
      `SELECT ta.assignment_id AS id, ta.user_id AS userId, u.full_name AS userName, ta.assigned_by_user_id AS assignedBy,
              b.full_name AS assignedByName, ta.assigned_at AS assignedAt, ta.score, ta.reason, ta.is_active AS isActive
       FROM task_assignments ta JOIN users u ON u.user_id = ta.user_id LEFT JOIN users b ON b.user_id = ta.assigned_by_user_id
       WHERE ta.task_id = ? ORDER BY ta.assigned_at DESC, ta.assignment_id DESC`,
      [taskId],
    );
    return rows.map((r) => ({ ...r, isActive: Boolean(r.isActive) }));
  },
};
