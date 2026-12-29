/**
 * Organizations, organization members, workspaces and invitations.
 */
import { Db, db } from '../config/db';
import type { OrgRole } from '../types';

export interface OrgMembership {
  organizationId: number;
  name: string;
  slug: string;
  role: OrgRole;
}

export interface OrgMemberRow {
  id: number;
  username: string;
  fullName: string;
  email: string;
  jobTitle: string | null;
  avatarColor: string | null;
  isAvailable: boolean;
  role: OrgRole;
  isActive: boolean;
  joinedAt: Date;
  lastSeenAt: Date | null;
  weeklyCapacityHours: number;
}

export interface InvitationRow {
  id: number;
  organizationId: number;
  organizationName: string;
  workspaceId: number | null;
  workspaceName: string | null;
  email: string;
  role: OrgRole;
  status: 'PENDING' | 'ACCEPTED' | 'REVOKED';
  invitedBy: number | null;
  inviterName: string | null;
  expiresAt: Date;
  acceptedAt: Date | null;
  createdAt: Date;
}

const INVITATION_SELECT = `SELECT i.invitation_id AS id, i.organization_id AS organizationId, o.name AS organizationName,
    i.workspace_id AS workspaceId, w.name AS workspaceName, i.email, i.role, i.status, i.invited_by AS invitedBy,
    u.full_name AS inviterName, i.expires_at AS expiresAt, i.accepted_at AS acceptedAt, i.created_at AS createdAt
  FROM invitations i
  JOIN organizations o ON o.organization_id = i.organization_id
  LEFT JOIN workspaces w ON w.workspace_id = i.workspace_id
  LEFT JOIN users u ON u.user_id = i.invited_by`;

export const orgRepo = {
  // ---------------------------------------------------------------- organizations
  async listForUser(userId: number, conn: Db = db): Promise<OrgMembership[]> {
    return conn.query(
      `SELECT o.organization_id AS organizationId, o.name, o.slug, om.role
       FROM organization_members om JOIN organizations o ON o.organization_id = om.organization_id
       WHERE om.user_id = ? AND om.is_active = TRUE ORDER BY o.name`,
      [userId],
    );
  },

  async membership(orgId: number, userId: number, conn: Db = db): Promise<{ name: string; role: OrgRole } | null> {
    return conn.one(
      `SELECT o.name, om.role FROM organization_members om JOIN organizations o ON o.organization_id = om.organization_id
       WHERE om.organization_id = ? AND om.user_id = ? AND om.is_active = TRUE`,
      [orgId, userId],
    );
  },

  async findById(orgId: number, conn: Db = db) {
    return conn.one<{ id: number; name: string; slug: string; description: string | null; website: string | null; createdAt: Date }>(
      `SELECT organization_id AS id, name, slug, description, website, created_at AS createdAt FROM organizations WHERE organization_id = ?`,
      [orgId],
    );
  },

  async slugExists(slug: string, conn: Db = db): Promise<boolean> {
    return (await conn.one('SELECT 1 AS x FROM organizations WHERE slug = ?', [slug])) !== null;
  },

  async create(input: { name: string; slug: string; description: string | null; createdBy: number }, conn: Db = db): Promise<number> {
    const result = await conn.execute('INSERT INTO organizations (name, slug, description, created_by) VALUES (?, ?, ?, ?)', [
      input.name,
      input.slug,
      input.description,
      input.createdBy,
    ]);
    await conn.execute('INSERT IGNORE INTO allocation_settings (organization_id) VALUES (?)', [result.insertId]);
    return result.insertId;
  },

  async update(orgId: number, patch: { name?: string; description?: string | null; website?: string | null }, conn: Db = db): Promise<void> {
    const sets: string[] = [];
    const params: unknown[] = [];
    if (patch.name !== undefined) (sets.push('name = ?'), params.push(patch.name));
    if (patch.description !== undefined) (sets.push('description = ?'), params.push(patch.description));
    if (patch.website !== undefined) (sets.push('website = ?'), params.push(patch.website));
    if (sets.length === 0) return;
    params.push(orgId);
    await conn.execute(`UPDATE organizations SET ${sets.join(', ')} WHERE organization_id = ?`, params);
  },

  // ---------------------------------------------------------------- members
  async addMember(orgId: number, userId: number, role: OrgRole, conn: Db = db): Promise<void> {
    await conn.execute(
      `INSERT INTO organization_members (organization_id, user_id, role) VALUES (?, ?, ?)
       ON DUPLICATE KEY UPDATE role = VALUES(role), is_active = TRUE`,
      [orgId, userId, role],
    );
  },

  async listMembers(orgId: number, opts: { includeInactive?: boolean } = {}, conn: Db = db): Promise<OrgMemberRow[]> {
    const rows = await conn.query(
      `SELECT u.user_id AS id, u.username, u.full_name AS fullName, u.email, u.job_title AS jobTitle, u.avatar_color AS avatarColor,
              u.is_available AS isAvailable, om.role, om.is_active AS isActive, om.joined_at AS joinedAt, u.last_seen_at AS lastSeenAt,
              u.weekly_capacity_hours AS weeklyCapacityHours
       FROM organization_members om JOIN users u ON u.user_id = om.user_id
       WHERE om.organization_id = ? ${opts.includeInactive ? '' : 'AND om.is_active = TRUE AND u.is_active = TRUE'}
       ORDER BY u.full_name`,
      [orgId],
    );
    return rows.map((r: any) => ({ ...r, isAvailable: Boolean(r.isAvailable), isActive: Boolean(r.isActive) }));
  },

  async getMember(orgId: number, userId: number, conn: Db = db): Promise<OrgMemberRow | null> {
    const rows = await conn.query(
      `SELECT u.user_id AS id, u.username, u.full_name AS fullName, u.email, u.job_title AS jobTitle, u.avatar_color AS avatarColor,
              u.is_available AS isAvailable, om.role, om.is_active AS isActive, om.joined_at AS joinedAt, u.last_seen_at AS lastSeenAt,
              u.weekly_capacity_hours AS weeklyCapacityHours
       FROM organization_members om JOIN users u ON u.user_id = om.user_id
       WHERE om.organization_id = ? AND om.user_id = ?`,
      [orgId, userId],
    );
    const r: any = rows[0];
    return r ? { ...r, isAvailable: Boolean(r.isAvailable), isActive: Boolean(r.isActive) } : null;
  },

  async countAdmins(orgId: number, conn: Db = db): Promise<number> {
    const row = await conn.one<{ n: number }>(
      `SELECT COUNT(*) AS n FROM organization_members WHERE organization_id = ? AND role = 'ADMIN' AND is_active = TRUE`,
      [orgId],
    );
    return row?.n ?? 0;
  },

  async setMemberRole(orgId: number, userId: number, role: OrgRole, conn: Db = db): Promise<void> {
    await conn.execute('UPDATE organization_members SET role = ? WHERE organization_id = ? AND user_id = ?', [role, orgId, userId]);
  },

  async setMemberActive(orgId: number, userId: number, active: boolean, conn: Db = db): Promise<void> {
    await conn.execute('UPDATE organization_members SET is_active = ? WHERE organization_id = ? AND user_id = ?', [active, orgId, userId]);
  },

  /** Ids of the given users that are active members of the organization. */
  async filterActiveMemberIds(orgId: number, userIds: number[], conn: Db = db): Promise<number[]> {
    if (userIds.length === 0) return [];
    const rows = await conn.query<{ userId: number }>(
      `SELECT om.user_id AS userId FROM organization_members om JOIN users u ON u.user_id = om.user_id
       WHERE om.organization_id = ? AND om.is_active = TRUE AND u.is_active = TRUE AND om.user_id IN (?)`,
      [orgId, userIds],
    );
    return rows.map((r) => r.userId);
  },

  // ---------------------------------------------------------------- workspaces
  async listWorkspaces(orgId: number, forUserId: number | null, conn: Db = db) {
    const rows = await conn.query(
      `SELECT w.workspace_id AS id, w.name, w.description, w.is_default AS isDefault, w.created_at AS createdAt,
              (SELECT COUNT(*) FROM workspace_members wm WHERE wm.workspace_id = w.workspace_id) AS memberCount,
              (SELECT COUNT(*) FROM projects p WHERE p.workspace_id = w.workspace_id) AS projectCount
       FROM workspaces w
       WHERE w.organization_id = ?
         ${forUserId === null ? '' : 'AND EXISTS (SELECT 1 FROM workspace_members m WHERE m.workspace_id = w.workspace_id AND m.user_id = ?)'}
       ORDER BY w.is_default DESC, w.name`,
      forUserId === null ? [orgId] : [orgId, forUserId],
    );
    return rows.map((r: any) => ({ ...r, isDefault: Boolean(r.isDefault) })) as {
      id: number;
      name: string;
      description: string | null;
      isDefault: boolean;
      createdAt: Date;
      memberCount: number;
      projectCount: number;
    }[];
  },

  async findWorkspace(orgId: number, workspaceId: number, conn: Db = db) {
    const row = await conn.one<any>(
      `SELECT workspace_id AS id, name, description, is_default AS isDefault FROM workspaces WHERE organization_id = ? AND workspace_id = ?`,
      [orgId, workspaceId],
    );
    return row ? { ...row, isDefault: Boolean(row.isDefault) } as { id: number; name: string; description: string | null; isDefault: boolean } : null;
  },

  async workspaceNameExists(orgId: number, name: string, exceptId = 0, conn: Db = db): Promise<boolean> {
    return (await conn.one('SELECT 1 AS x FROM workspaces WHERE organization_id = ? AND name = ? AND workspace_id <> ?', [orgId, name, exceptId])) !== null;
  },

  async createWorkspace(input: { orgId: number; name: string; description: string | null; isDefault: boolean; createdBy: number }, conn: Db = db): Promise<number> {
    const result = await conn.execute('INSERT INTO workspaces (organization_id, name, description, is_default, created_by) VALUES (?, ?, ?, ?, ?)', [
      input.orgId,
      input.name,
      input.description,
      input.isDefault,
      input.createdBy,
    ]);
    return result.insertId;
  },

  async updateWorkspace(workspaceId: number, patch: { name?: string; description?: string | null }, conn: Db = db): Promise<void> {
    const sets: string[] = [];
    const params: unknown[] = [];
    if (patch.name !== undefined) (sets.push('name = ?'), params.push(patch.name));
    if (patch.description !== undefined) (sets.push('description = ?'), params.push(patch.description));
    if (sets.length === 0) return;
    params.push(workspaceId);
    await conn.execute(`UPDATE workspaces SET ${sets.join(', ')} WHERE workspace_id = ?`, params);
  },

  async deleteWorkspace(workspaceId: number, conn: Db = db): Promise<void> {
    await conn.execute('DELETE FROM workspaces WHERE workspace_id = ?', [workspaceId]);
  },

  async workspaceProjectCount(workspaceId: number, conn: Db = db): Promise<number> {
    const row = await conn.one<{ n: number }>('SELECT COUNT(*) AS n FROM projects WHERE workspace_id = ?', [workspaceId]);
    return row?.n ?? 0;
  },

  async defaultWorkspaceId(orgId: number, conn: Db = db): Promise<number | null> {
    const row = await conn.one<{ id: number }>(
      'SELECT workspace_id AS id FROM workspaces WHERE organization_id = ? ORDER BY is_default DESC, workspace_id LIMIT 1',
      [orgId],
    );
    return row?.id ?? null;
  },

  async isWorkspaceMember(workspaceId: number, userId: number, conn: Db = db): Promise<boolean> {
    return (await conn.one('SELECT 1 AS x FROM workspace_members WHERE workspace_id = ? AND user_id = ?', [workspaceId, userId])) !== null;
  },

  async addWorkspaceMember(workspaceId: number, userId: number, conn: Db = db): Promise<void> {
    await conn.execute('INSERT IGNORE INTO workspace_members (workspace_id, user_id) VALUES (?, ?)', [workspaceId, userId]);
  },

  async removeWorkspaceMember(workspaceId: number, userId: number, conn: Db = db): Promise<void> {
    await conn.execute('DELETE FROM workspace_members WHERE workspace_id = ? AND user_id = ?', [workspaceId, userId]);
  },

  async listWorkspaceMemberIds(workspaceId: number, conn: Db = db): Promise<number[]> {
    const rows = await conn.query<{ userId: number }>('SELECT user_id AS userId FROM workspace_members WHERE workspace_id = ?', [workspaceId]);
    return rows.map((r) => r.userId);
  },

  // ---------------------------------------------------------------- invitations
  async createInvitation(
    input: { orgId: number; workspaceId: number | null; email: string; role: OrgRole; tokenHash: string; invitedBy: number; expiresAt: Date },
    conn: Db = db,
  ): Promise<number> {
    const result = await conn.execute(
      `INSERT INTO invitations (organization_id, workspace_id, email, role, token_hash, invited_by, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [input.orgId, input.workspaceId, input.email.toLowerCase(), input.role, input.tokenHash, input.invitedBy, input.expiresAt],
    );
    return result.insertId;
  },

  async findInvitationByToken(tokenHash: string, conn: Db = db): Promise<InvitationRow | null> {
    return conn.one(`${INVITATION_SELECT} WHERE i.token_hash = ?`, [tokenHash]);
  },

  async findInvitationById(id: number, conn: Db = db): Promise<InvitationRow | null> {
    return conn.one(`${INVITATION_SELECT} WHERE i.invitation_id = ?`, [id]);
  },

  async listInvitations(orgId: number, conn: Db = db): Promise<InvitationRow[]> {
    return conn.query(`${INVITATION_SELECT} WHERE i.organization_id = ? ORDER BY i.created_at DESC, i.invitation_id DESC LIMIT 200`, [orgId]);
  },

  async listPendingInvitationsForEmail(email: string, conn: Db = db): Promise<InvitationRow[]> {
    return conn.query(
      `${INVITATION_SELECT} WHERE i.email = ? AND i.status = 'PENDING' AND i.expires_at > UTC_TIMESTAMP() ORDER BY i.created_at DESC`,
      [email.toLowerCase()],
    );
  },

  async revokePendingForEmail(orgId: number, email: string, conn: Db = db): Promise<void> {
    await conn.execute(`UPDATE invitations SET status = 'REVOKED' WHERE organization_id = ? AND email = ? AND status = 'PENDING'`, [
      orgId,
      email.toLowerCase(),
    ]);
  },

  async setInvitationStatus(id: number, status: 'ACCEPTED' | 'REVOKED', acceptedBy: number | null = null, conn: Db = db): Promise<void> {
    await conn.execute(
      `UPDATE invitations SET status = ?, accepted_by = ?, accepted_at = IF(? = 'ACCEPTED', UTC_TIMESTAMP(), accepted_at) WHERE invitation_id = ?`,
      [status, acceptedBy, status, id],
    );
  },

  async countPendingInvitations(orgId: number, conn: Db = db): Promise<number> {
    const row = await conn.one<{ n: number }>(
      `SELECT COUNT(*) AS n FROM invitations WHERE organization_id = ? AND status = 'PENDING' AND expires_at > UTC_TIMESTAMP()`,
      [orgId],
    );
    return row?.n ?? 0;
  },
};
