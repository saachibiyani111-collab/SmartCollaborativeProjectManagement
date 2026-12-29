/**
 * Team directory, dynamic skill profiles and availability
 * (the web version of TeamManagementPanel / TeamMemberRepository).
 */
import { withTransaction } from '../config/db';
import { initialConfidence } from '../domain/dependencies';
import { workloadBreakdown } from '../domain/workload';
import { orgRepo } from '../repositories/org.repo';
import { skillRepo } from '../repositories/skill.repo';
import { userRepo } from '../repositories/user.repo';
import { presence, realtime } from '../sockets/realtime';
import type { OrgContext, SessionUser } from '../types';
import { badRequest, forbidden, notFound } from '../utils/errors';
import { accessibleProjectIds } from './access.service';
import { logActivity } from './activity.service';
import { memberWorkload } from './analytics.service';
import { notify } from './notification.service';
import { loadOrgSnapshot } from './snapshot.service';

/** Managers and administrators may edit anybody's profile data; everyone may edit their own. */
function assertCanEdit(org: OrgContext, actor: SessionUser, targetUserId: number) {
  if (org.role === 'TEAM_MEMBER' && actor.id !== targetUserId) throw forbidden('You can only change your own profile.');
}

export async function listTeam(org: OrgContext, viewer: SessionUser) {
  const snapshot = await loadOrgSnapshot(org.id);
  // Workload figures of other people are for managers and administrators; a team member sees their own.
  const maySeeWorkload = (userId: number) => org.role !== 'TEAM_MEMBER' || userId === viewer.id;
  const skills = await skillRepo.listMemberSkills(org.id, null);
  const skillsByUser = new Map<number, typeof skills>();
  for (const s of skills) {
    const list = skillsByUser.get(s.userId) ?? [];
    list.push(s);
    skillsByUser.set(s.userId, list);
  }
  return [...snapshot.people.values()].map((p) => {
    const load = p.role === 'TEAM_MEMBER' && maySeeWorkload(p.id) ? workloadBreakdown(p.id, snapshot.index, snapshot.today) : null;
    return {
      id: p.id,
      fullName: p.fullName,
      email: p.email,
      username: p.username,
      jobTitle: p.jobTitle,
      avatarColor: p.avatarColor,
      role: p.role,
      isAvailable: p.isAvailable,
      joinedAt: p.joinedAt,
      lastSeenAt: p.lastSeenAt,
      online: presence.isOnline(p.id),
      weeklyCapacityHours: p.weeklyCapacityHours,
      skills: (skillsByUser.get(p.id) ?? []).map((s) => ({ skillId: s.skillId, name: s.name, category: s.category, level: s.level, confidence: Number(s.confidence) })),
      workload: load ? { score: load.score, classification: load.classification, label: load.label, activeTaskCount: load.activeTaskCount } : null,
    };
  });
}

export async function getMemberProfile(org: OrgContext, viewer: SessionUser, userId: number) {
  const snapshot = await loadOrgSnapshot(org.id);
  const person = snapshot.people.get(userId);
  if (!person) throw notFound('Member');
  const visible = new Set(await accessibleProjectIds(org.id, viewer.id, org.role, 'view'));
  const domainMember = snapshot.members.find((m) => m.id === userId);
  const skills = await skillRepo.listMemberSkills(org.id, [userId]);
  const collaboration = (await skillRepo.listCollaborationDetailed(org.id)).filter((c) => c.user1Id === userId || c.user2Id === userId);
  return {
    member: { ...person, online: presence.isOnline(userId) },
    skills: skills.map((s) => ({ skillId: s.skillId, name: s.name, category: s.category, level: s.level, confidence: Number(s.confidence) })),
    workload: domainMember && (org.role !== 'TEAM_MEMBER' || viewer.id === userId) ? memberWorkload(snapshot, domainMember, visible) : null,
    collaboration: collaboration.map((c) => {
      const total = c.successfulHandoffs + c.delayedHandoffs;
      return {
        withUserId: c.user1Id === userId ? c.user2Id : c.user1Id,
        withUserName: c.user1Id === userId ? c.user2Name : c.user1Name,
        sharedTasksCount: c.sharedTasksCount,
        successfulHandoffs: c.successfulHandoffs,
        delayedHandoffs: c.delayedHandoffs,
        successRate: total === 0 ? null : c.successfulHandoffs / total,
        lastCollaboration: c.lastCollaboration,
      };
    }),
    canEdit: org.role !== 'TEAM_MEMBER' || viewer.id === userId,
  };
}

/**
 * Add or update a skill of a member. As in the desktop dialog, saving a skill sets its
 * confidence to 1.0 + level x 0.7; confidence then grows by 0.1 per completed task.
 */
export async function saveMemberSkill(org: OrgContext, actor: SessionUser, userId: number, input: { name: string; category?: string | null; level: number }) {
  assertCanEdit(org, actor, userId);
  const member = await orgRepo.getMember(org.id, userId);
  if (!member || !member.isActive) throw notFound('Member');
  const name = input.name.trim();
  if (name.length === 0) throw badRequest('Skill name cannot be empty.');
  const level = Math.max(1, Math.min(5, Math.trunc(input.level)));
  await withTransaction(async (tx) => {
    const skillId = await skillRepo.ensure(org.id, name, input.category?.trim() || null, tx);
    await skillRepo.upsertMemberSkill(userId, skillId, level, initialConfidence(level), tx);
  });
  realtime.toOrg(org.id, 'member:updated', { userId });
  await logActivity({ orgId: org.id, actorId: actor.id, action: 'member.skill_saved', summary: `${actor.fullName} set ${member.fullName}'s ${name} skill to level ${level}` });
  return skillRepo.listMemberSkills(org.id, [userId]);
}

export async function removeMemberSkill(org: OrgContext, actor: SessionUser, userId: number, skillId: number) {
  assertCanEdit(org, actor, userId);
  const skill = await skillRepo.findById(org.id, skillId);
  if (!skill) throw notFound('Skill');
  await skillRepo.removeMemberSkill(userId, skillId);
  realtime.toOrg(org.id, 'member:updated', { userId });
  return skillRepo.listMemberSkills(org.id, [userId]);
}

/** Toggle availability ("on leave"). Unavailable members score 0 on the availability component. */
export async function setAvailability(org: OrgContext, actor: SessionUser, userId: number, available: boolean) {
  assertCanEdit(org, actor, userId);
  const member = await orgRepo.getMember(org.id, userId);
  if (!member || !member.isActive) throw notFound('Member');
  await userRepo.setAvailability(userId, available);
  realtime.toOrg(org.id, 'member:updated', { userId });
  await logActivity({
    orgId: org.id,
    actorId: actor.id,
    action: 'member.availability',
    summary: `${actor.fullName} marked ${actor.id === userId ? 'themselves' : member.fullName} as ${available ? 'available' : 'unavailable'}`,
  });
  await notify([userId], {
    orgId: org.id,
    category: 'SYSTEM',
    title: 'Availability changed',
    message: `${actor.fullName} marked you as ${available ? 'available' : 'unavailable'}.`,
    link: '/settings/profile',
    excludeUserId: actor.id,
  });
  return { userId, isAvailable: available };
}
