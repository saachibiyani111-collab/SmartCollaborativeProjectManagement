/**
 * Skills, member skill profiles, collaboration (handoff) history, allocation weights and decisions.
 * (Replaces TeamMemberRepository.java, CollaborationRepository.java and the weight part of ConfigLoader.java.)
 */
import { Db, db } from '../config/db';
import type { AllocationWeights, CollaborationRecord, MemberSkill } from '../domain/types';
import { DEFAULT_WEIGHTS } from '../domain/types';

export interface SkillRow {
  id: number;
  name: string;
  category: string;
}

export interface MemberSkillRow extends MemberSkill {
  userId: number;
  skillId: number;
  category: string;
}

export const skillRepo = {
  async list(orgId: number, conn: Db = db): Promise<SkillRow[]> {
    return conn.query('SELECT skill_id AS id, name, category FROM skills WHERE organization_id = ? ORDER BY name', [orgId]);
  },

  async findByName(orgId: number, name: string, conn: Db = db): Promise<SkillRow | null> {
    return conn.one('SELECT skill_id AS id, name, category FROM skills WHERE organization_id = ? AND LOWER(name) = LOWER(?)', [orgId, name]);
  },

  async findById(orgId: number, skillId: number, conn: Db = db): Promise<SkillRow | null> {
    return conn.one('SELECT skill_id AS id, name, category FROM skills WHERE organization_id = ? AND skill_id = ?', [orgId, skillId]);
  },

  /** Returns the id of the organization's skill with this name, creating it when new (case-insensitive). */
  async ensure(orgId: number, name: string, category: string | null, conn: Db = db): Promise<number> {
    const existing = await this.findByName(orgId, name, conn);
    if (existing) return existing.id;
    const result = await conn.execute('INSERT INTO skills (organization_id, name, category) VALUES (?, ?, ?)', [orgId, name, category || 'General']);
    return result.insertId;
  },

  /** Skill profiles of the given users, restricted to skills of this organization. */
  async listMemberSkills(orgId: number, userIds: number[] | null, conn: Db = db): Promise<MemberSkillRow[]> {
    if (userIds !== null && userIds.length === 0) return [];
    return conn.query(
      `SELECT ms.user_id AS userId, s.skill_id AS skillId, s.name, s.category, ms.level, ms.confidence
       FROM member_skills ms JOIN skills s ON s.skill_id = ms.skill_id
       WHERE s.organization_id = ? ${userIds === null ? '' : 'AND ms.user_id IN (?)'} ORDER BY ms.user_id, s.name`,
      userIds === null ? [orgId] : [orgId, userIds],
    );
  },

  async upsertMemberSkill(userId: number, skillId: number, level: number, confidence: number, conn: Db = db): Promise<void> {
    await conn.execute(
      `INSERT INTO member_skills (user_id, skill_id, level, confidence) VALUES (?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE level = VALUES(level), confidence = VALUES(confidence)`,
      [userId, skillId, level, confidence],
    );
  },

  async removeMemberSkill(userId: number, skillId: number, conn: Db = db): Promise<void> {
    await conn.execute('DELETE FROM member_skills WHERE user_id = ? AND skill_id = ?', [userId, skillId]);
  },

  /** Skill.incrementConfidence(): add `delta`, never above 5.0. */
  async incrementConfidence(userId: number, skillIds: number[], delta: number, conn: Db = db): Promise<void> {
    if (skillIds.length === 0) return;
    await conn.execute('UPDATE member_skills SET confidence = LEAST(5.0, GREATEST(0.0, confidence + ?)) WHERE user_id = ? AND skill_id IN (?)', [
      delta,
      userId,
      skillIds,
    ]);
  },

  // ---------------------------------------------------------------- collaboration history
  async listCollaboration(orgId: number, conn: Db = db): Promise<CollaborationRecord[]> {
    return conn.query(
      `SELECT user1_id AS user1Id, user2_id AS user2Id, shared_tasks_count AS sharedTasksCount,
              successful_handoffs AS successfulHandoffs, delayed_handoffs AS delayedHandoffs
       FROM collaboration_history WHERE organization_id = ?`,
      [orgId],
    );
  },

  async listCollaborationDetailed(orgId: number, conn: Db = db) {
    return conn.query<{
      user1Id: number;
      user1Name: string;
      user2Id: number;
      user2Name: string;
      sharedTasksCount: number;
      successfulHandoffs: number;
      delayedHandoffs: number;
      lastCollaboration: string | null;
    }>(
      `SELECT c.user1_id AS user1Id, a.full_name AS user1Name, c.user2_id AS user2Id, b.full_name AS user2Name,
              c.shared_tasks_count AS sharedTasksCount, c.successful_handoffs AS successfulHandoffs,
              c.delayed_handoffs AS delayedHandoffs, c.last_collaboration AS lastCollaboration
       FROM collaboration_history c JOIN users a ON a.user_id = c.user1_id JOIN users b ON b.user_id = c.user2_id
       WHERE c.organization_id = ? ORDER BY c.last_collaboration DESC`,
      [orgId],
    );
  },

  /** CollaborationService.recordCompletedHandoff(): one more handoff for the (unordered) pair. */
  async recordHandoff(orgId: number, userA: number, userB: number, onTime: boolean, today: string, conn: Db = db): Promise<void> {
    if (userA <= 0 || userB <= 0 || userA === userB) return;
    const low = Math.min(userA, userB);
    const high = Math.max(userA, userB);
    await conn.execute(
      `INSERT INTO collaboration_history (organization_id, user1_id, user2_id, shared_tasks_count, successful_handoffs, delayed_handoffs, last_collaboration)
       VALUES (?, ?, ?, 1, ?, ?, ?)
       ON DUPLICATE KEY UPDATE shared_tasks_count = shared_tasks_count + 1,
         successful_handoffs = successful_handoffs + VALUES(successful_handoffs),
         delayed_handoffs = delayed_handoffs + VALUES(delayed_handoffs),
         last_collaboration = VALUES(last_collaboration)`,
      [orgId, low, high, onTime ? 1 : 0, onTime ? 0 : 1, today],
    );
  },

  // ---------------------------------------------------------------- allocation weights
  async getWeights(orgId: number, conn: Db = db): Promise<AllocationWeights> {
    const row = await conn.one<{ skill: number; workload: number; availability: number; deadline: number }>(
      `SELECT weight_skill AS skill, weight_workload AS workload, weight_availability AS availability, weight_deadline AS deadline
       FROM allocation_settings WHERE organization_id = ?`,
      [orgId],
    );
    if (!row) return { ...DEFAULT_WEIGHTS };
    return { skill: Number(row.skill), workload: Number(row.workload), availability: Number(row.availability), deadline: Number(row.deadline) };
  },

  async setWeights(orgId: number, weights: AllocationWeights, updatedBy: number, conn: Db = db): Promise<void> {
    await conn.execute(
      `INSERT INTO allocation_settings (organization_id, weight_skill, weight_workload, weight_availability, weight_deadline, updated_by)
       VALUES (?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE weight_skill = VALUES(weight_skill), weight_workload = VALUES(weight_workload),
         weight_availability = VALUES(weight_availability), weight_deadline = VALUES(weight_deadline), updated_by = VALUES(updated_by)`,
      [orgId, weights.skill, weights.workload, weights.availability, weights.deadline, updatedBy],
    );
  },

  // ---------------------------------------------------------------- allocation decisions
  async recordDecision(
    input: {
      orgId: number;
      projectId: number;
      taskId: number;
      decision: 'APPROVED' | 'REJECTED';
      recommendedUserId: number | null;
      chosenUserId: number | null;
      decidedBy: number;
      overallScore: number;
      skillScore: number;
      workloadScore: number;
      availabilityScore: number;
      deadlineScore: number;
      handoffBonus: number;
      weights: AllocationWeights;
      candidates: unknown;
      explanation: string;
      triggerReason: string | null;
      note: string | null;
    },
    conn: Db = db,
  ): Promise<number> {
    const result = await conn.execute(
      `INSERT INTO allocation_decisions (organization_id, project_id, task_id, decision, recommended_user_id, chosen_user_id, decided_by,
         overall_score, skill_score, workload_score, availability_score, deadline_score, handoff_bonus, weights, candidates, explanation, trigger_reason, note)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        input.orgId,
        input.projectId,
        input.taskId,
        input.decision,
        input.recommendedUserId,
        input.chosenUserId,
        input.decidedBy,
        input.overallScore,
        input.skillScore,
        input.workloadScore,
        input.availabilityScore,
        input.deadlineScore,
        input.handoffBonus,
        JSON.stringify(input.weights),
        JSON.stringify(input.candidates),
        input.explanation,
        input.triggerReason,
        input.note,
      ],
    );
    return result.insertId;
  },

  async listDecisions(orgId: number, projectIds: number[] | null, limit: number, offset: number, conn: Db = db) {
    if (projectIds !== null && projectIds.length === 0) return { rows: [], total: 0 };
    const where = `d.organization_id = ? ${projectIds === null ? '' : 'AND d.project_id IN (?)'}`;
    const params: unknown[] = projectIds === null ? [orgId] : [orgId, projectIds];
    const total = await conn.one<{ n: number }>(`SELECT COUNT(*) AS n FROM allocation_decisions d WHERE ${where}`, params);
    const rows = await conn.query<any>(
      `SELECT d.decision_id AS id, d.project_id AS projectId, p.name AS projectName, d.task_id AS taskId, t.title AS taskTitle,
              d.decision, d.recommended_user_id AS recommendedUserId, r.full_name AS recommendedUserName,
              d.chosen_user_id AS chosenUserId, c.full_name AS chosenUserName, d.decided_by AS decidedBy, b.full_name AS decidedByName,
              d.overall_score AS overallScore, d.skill_score AS skillScore, d.workload_score AS workloadScore,
              d.availability_score AS availabilityScore, d.deadline_score AS deadlineScore, d.handoff_bonus AS handoffBonus,
              d.weights, d.candidates, d.explanation, d.trigger_reason AS triggerReason, d.note, d.created_at AS createdAt
       FROM allocation_decisions d
       JOIN projects p ON p.project_id = d.project_id
       JOIN tasks t ON t.task_id = d.task_id
       LEFT JOIN users r ON r.user_id = d.recommended_user_id
       LEFT JOIN users c ON c.user_id = d.chosen_user_id
       LEFT JOIN users b ON b.user_id = d.decided_by
       WHERE ${where} ORDER BY d.decision_id DESC LIMIT ? OFFSET ?`,
      [...params, limit, offset],
    );
    const parse = (v: unknown) => (typeof v === 'string' ? JSON.parse(v) : v);
    return { rows: rows.map((r) => ({ ...r, weights: parse(r.weights), candidates: parse(r.candidates) })), total: total?.n ?? 0 };
  },
};
