/**
 * Projects and project membership.
 * (Replaces repository/ProjectRepository.java.)
 */
import { Db, db } from '../config/db';
import type { ProjectRole, ProjectRow, ProjectStatus } from '../types';

const PROJECT_SELECT = `SELECT p.project_id AS id, p.organization_id AS organizationId, p.workspace_id AS workspaceId, p.name, p.description,
    p.start_date AS startDate, p.deadline, p.status, p.manager_id AS managerId, m.full_name AS managerName, p.created_at AS createdAt
  FROM projects p LEFT JOIN users m ON m.user_id = p.manager_id`;

export interface ProjectMemberRow {
  id: number;
  fullName: string;
  email: string;
  jobTitle: string | null;
  avatarColor: string | null;
  isAvailable: boolean;
  orgRole: string;
  projectRole: ProjectRole;
  joinedAt: Date;
}

export const projectRepo = {
  async findById(projectId: number, conn: Db = db): Promise<ProjectRow | null> {
    return conn.one(`${PROJECT_SELECT} WHERE p.project_id = ?`, [projectId]);
  },

  async findInOrg(orgId: number, projectId: number, conn: Db = db): Promise<ProjectRow | null> {
    return conn.one(`${PROJECT_SELECT} WHERE p.organization_id = ? AND p.project_id = ?`, [orgId, projectId]);
  },

  /** Projects of an organization. `visibleToUserId` limits the list to projects the user manages or belongs to. */
  async list(orgId: number, opts: { visibleToUserId?: number | null; workspaceId?: number | null } = {}, conn: Db = db): Promise<ProjectRow[]> {
    const where = ['p.organization_id = ?'];
    const params: unknown[] = [orgId];
    if (opts.workspaceId) {
      where.push('p.workspace_id = ?');
      params.push(opts.workspaceId);
    }
    if (opts.visibleToUserId) {
      where.push('(p.manager_id = ? OR EXISTS (SELECT 1 FROM project_members pm WHERE pm.project_id = p.project_id AND pm.user_id = ?))');
      params.push(opts.visibleToUserId, opts.visibleToUserId);
    }
    return conn.query(`${PROJECT_SELECT} WHERE ${where.join(' AND ')} ORDER BY p.deadline, p.name`, params);
  },

  async nameExists(orgId: number, name: string, exceptProjectId = 0, conn: Db = db): Promise<boolean> {
    return (
      (await conn.one('SELECT 1 AS x FROM projects WHERE organization_id = ? AND LOWER(name) = LOWER(?) AND project_id <> ?', [orgId, name, exceptProjectId])) !==
      null
    );
  },

  async create(
    input: {
      orgId: number;
      workspaceId: number;
      name: string;
      description: string | null;
      startDate: string;
      deadline: string;
      status: ProjectStatus;
      managerId: number;
      createdBy: number;
    },
    conn: Db = db,
  ): Promise<number> {
    const result = await conn.execute(
      `INSERT INTO projects (organization_id, workspace_id, name, description, start_date, deadline, status, manager_id, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [input.orgId, input.workspaceId, input.name, input.description, input.startDate, input.deadline, input.status, input.managerId, input.createdBy],
    );
    return result.insertId;
  },

  async update(
    projectId: number,
    patch: Partial<{ name: string; description: string | null; startDate: string; deadline: string; status: ProjectStatus; managerId: number; workspaceId: number }>,
    conn: Db = db,
  ): Promise<void> {
    const map: Record<string, string> = {
      name: 'name',
      description: 'description',
      startDate: 'start_date',
      deadline: 'deadline',
      status: 'status',
      managerId: 'manager_id',
      workspaceId: 'workspace_id',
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
    params.push(projectId);
    await conn.execute(`UPDATE projects SET ${sets.join(', ')} WHERE project_id = ?`, params);
  },

  async delete(projectId: number, conn: Db = db): Promise<void> {
    await conn.execute('DELETE FROM projects WHERE project_id = ?', [projectId]);
  },

  // ---------------------------------------------------------------- members
  async memberRole(projectId: number, userId: number, conn: Db = db): Promise<ProjectRole | null> {
    const row = await conn.one<{ role: ProjectRole }>('SELECT role FROM project_members WHERE project_id = ? AND user_id = ?', [projectId, userId]);
    return row?.role ?? null;
  },

  async listMembers(projectId: number, conn: Db = db): Promise<ProjectMemberRow[]> {
    const rows = await conn.query(
      `SELECT u.user_id AS id, u.full_name AS fullName, u.email, u.job_title AS jobTitle, u.avatar_color AS avatarColor,
              u.is_available AS isAvailable, om.role AS orgRole, pm.role AS projectRole, pm.joined_at AS joinedAt
       FROM project_members pm
       JOIN users u ON u.user_id = pm.user_id
       JOIN projects p ON p.project_id = pm.project_id
       LEFT JOIN organization_members om ON om.organization_id = p.organization_id AND om.user_id = pm.user_id
       WHERE pm.project_id = ? ORDER BY (pm.role = 'MANAGER') DESC, u.full_name`,
      [projectId],
    );
    return rows.map((r: any) => ({ ...r, isAvailable: Boolean(r.isAvailable) }));
  },

  async listMemberIds(projectId: number, conn: Db = db): Promise<number[]> {
    const rows = await conn.query<{ userId: number }>('SELECT user_id AS userId FROM project_members WHERE project_id = ?', [projectId]);
    return rows.map((r) => r.userId);
  },

  async upsertMember(projectId: number, userId: number, role: ProjectRole, conn: Db = db): Promise<void> {
    await conn.execute('INSERT INTO project_members (project_id, user_id, role) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE role = VALUES(role)', [
      projectId,
      userId,
      role,
    ]);
  },

  /** Adds the user as CONTRIBUTOR unless they already are a member. Returns true when a row was added. */
  async addMemberIfMissing(projectId: number, userId: number, conn: Db = db): Promise<boolean> {
    const result = await conn.execute("INSERT IGNORE INTO project_members (project_id, user_id, role) VALUES (?, ?, 'CONTRIBUTOR')", [projectId, userId]);
    return result.affectedRows > 0;
  },

  async removeMember(projectId: number, userId: number, conn: Db = db): Promise<void> {
    await conn.execute('DELETE FROM project_members WHERE project_id = ? AND user_id = ?', [projectId, userId]);
  },

  /** Ids of all projects in the organization the user may see (managed or member). */
  async visibleProjectIds(orgId: number, userId: number, conn: Db = db): Promise<number[]> {
    const rows = await conn.query<{ id: number }>(
      `SELECT p.project_id AS id FROM projects p
       WHERE p.organization_id = ? AND (p.manager_id = ? OR EXISTS (SELECT 1 FROM project_members pm WHERE pm.project_id = p.project_id AND pm.user_id = ?))`,
      [orgId, userId, userId],
    );
    return rows.map((r) => r.id);
  },

  /** Ids of projects the user manages (project manager or MANAGER role). */
  async managedProjectIds(orgId: number, userId: number, conn: Db = db): Promise<number[]> {
    const rows = await conn.query<{ id: number }>(
      `SELECT p.project_id AS id FROM projects p
       WHERE p.organization_id = ? AND (p.manager_id = ?
         OR EXISTS (SELECT 1 FROM project_members pm WHERE pm.project_id = p.project_id AND pm.user_id = ? AND pm.role = 'MANAGER'))`,
      [orgId, userId, userId],
    );
    return rows.map((r) => r.id);
  },

  /** Ids of projects the user may add to (manager, MANAGER or CONTRIBUTOR; viewers are left out). */
  async contributableProjectIds(orgId: number, userId: number, conn: Db = db): Promise<number[]> {
    const rows = await conn.query<{ id: number }>(
      `SELECT p.project_id AS id FROM projects p
       WHERE p.organization_id = ? AND (p.manager_id = ?
         OR EXISTS (SELECT 1 FROM project_members pm WHERE pm.project_id = p.project_id AND pm.user_id = ? AND pm.role IN ('MANAGER', 'CONTRIBUTOR')))`,
      [orgId, userId, userId],
    );
    return rows.map((r) => r.id);
  },

  async namesOf(projectIds: number[], conn: Db = db): Promise<{ id: number; name: string }[]> {
    if (projectIds.length === 0) return [];
    return conn.query('SELECT project_id AS id, name FROM projects WHERE project_id IN (?) ORDER BY name', [projectIds]);
  },

  async allProjectIds(orgId: number, conn: Db = db): Promise<number[]> {
    const rows = await conn.query<{ id: number }>('SELECT project_id AS id FROM projects WHERE organization_id = ?', [orgId]);
    return rows.map((r) => r.id);
  },

  /** Per-project task statistics for list and overview screens. */
  async stats(projectIds: number[], today: string, conn: Db = db) {
    if (projectIds.length === 0) return new Map<number, ProjectStats>();
    const rows = await conn.query<ProjectStats & { projectId: number }>(
      `SELECT t.project_id AS projectId, COUNT(*) AS totalTasks,
              SUM(t.status = 'COMPLETED' OR t.progress = 100) AS completedTasks,
              SUM(NOT (t.status = 'COMPLETED' OR t.progress = 100) AND t.deadline < ?) AS overdueTasks,
              SUM(t.assigned_to_user_id IS NULL AND NOT (t.status = 'COMPLETED' OR t.progress = 100)) AS unassignedTasks,
              AVG(t.progress) AS progress
       FROM tasks t WHERE t.project_id IN (?) GROUP BY t.project_id`,
      [today, projectIds],
    );
    const map = new Map<number, ProjectStats>();
    for (const r of rows) {
      map.set(r.projectId, {
        totalTasks: Number(r.totalTasks),
        completedTasks: Number(r.completedTasks),
        overdueTasks: Number(r.overdueTasks),
        unassignedTasks: Number(r.unassignedTasks),
        progress: Number(r.progress ?? 0),
      });
    }
    return map;
  },

  async memberCounts(projectIds: number[], conn: Db = db): Promise<Map<number, number>> {
    const map = new Map<number, number>();
    if (projectIds.length === 0) return map;
    const rows = await conn.query<{ projectId: number; n: number }>(
      'SELECT project_id AS projectId, COUNT(*) AS n FROM project_members WHERE project_id IN (?) GROUP BY project_id',
      [projectIds],
    );
    for (const r of rows) map.set(r.projectId, Number(r.n));
    return map;
  },
};

export interface ProjectStats {
  totalTasks: number;
  completedTasks: number;
  overdueTasks: number;
  unassignedTasks: number;
  /** Project.calculateOverallProgress(): mean task progress, 0 without tasks. */
  progress: number;
}

export const EMPTY_STATS: ProjectStats = { totalTasks: 0, completedTasks: 0, overdueTasks: 0, unassignedTasks: 0, progress: 0 };
