/**
 * Builds the in-memory picture of an organization that the domain engine works on:
 * candidates with skills, every task with required skills and prerequisites, handoff
 * history and the scoring weights. One snapshot = a handful of queries.
 */
import { env } from '../config/env';
import { AllocationContext } from '../domain/allocation';
import { CollaborationIndex } from '../domain/collaboration';
import { todayInTimeZone } from '../domain/dates';
import { AllocationWeights, DomainMember, DomainTask, TaskIndex } from '../domain/types';
import { OrgMemberRow, orgRepo } from '../repositories/org.repo';
import { projectRepo } from '../repositories/project.repo';
import { skillRepo } from '../repositories/skill.repo';
import { taskRepo } from '../repositories/task.repo';
import type { ProjectRow } from '../types';

/** LocalDate.now() in the configured time zone. */
export function today(): string {
  return todayInTimeZone(env.APP_TIMEZONE);
}

export interface OrgSnapshot {
  orgId: number;
  today: string;
  weights: AllocationWeights;
  /** Allocation candidates: active members with the Team Member role. */
  members: DomainMember[];
  /** Every active member of the organization, by id. */
  people: Map<number, OrgMemberRow>;
  tasks: DomainTask[];
  index: TaskIndex;
  collaboration: CollaborationIndex;
  projects: Map<number, ProjectRow>;
  /** Allocation context; pass a narrower candidate list to restrict the pool. */
  context(members?: DomainMember[]): AllocationContext;
}

export async function loadOrgSnapshot(orgId: number): Promise<OrgSnapshot> {
  const [people, memberSkills, tasks, collaboration, weights, projects] = await Promise.all([
    orgRepo.listMembers(orgId),
    skillRepo.listMemberSkills(orgId, null),
    taskRepo.loadDomainTasks(orgId),
    skillRepo.listCollaboration(orgId),
    skillRepo.getWeights(orgId),
    projectRepo.list(orgId),
  ]);

  const skillsByUser = new Map<number, DomainMember['skills']>();
  for (const s of memberSkills) {
    const list = skillsByUser.get(s.userId) ?? [];
    list.push({ name: s.name, level: s.level, confidence: Number(s.confidence), category: s.category });
    skillsByUser.set(s.userId, list);
  }

  const members: DomainMember[] = people
    .filter((p) => p.role === 'TEAM_MEMBER')
    .map((p) => ({ id: p.id, fullName: p.fullName, available: p.isAvailable, skills: skillsByUser.get(p.id) ?? [] }));

  const index = new TaskIndex(tasks);
  const collab = new CollaborationIndex(collaboration);
  const todayIso = today();

  return {
    orgId,
    today: todayIso,
    weights,
    members,
    people: new Map(people.map((p) => [p.id, p])),
    tasks,
    index,
    collaboration: collab,
    projects: new Map(projects.map((p) => [p.id, p])),
    context(candidates: DomainMember[] = members): AllocationContext {
      return { today: todayIso, members: candidates, tasks: index, collaboration: collab, weights };
    },
  };
}
