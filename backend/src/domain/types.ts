/**
 * Domain types for the ported business logic.
 * These mirror the original Java model classes (Task, TeamMember, Skill, CollaborationRecord, enums).
 * The domain layer is pure: no database, no HTTP. Everything it needs is passed in.
 */

export type Priority = 'LOW' | 'MEDIUM' | 'HIGH';
export type TaskStatus = 'NOT_STARTED' | 'IN_PROGRESS' | 'IN_REVIEW' | 'COMPLETED' | 'BLOCKED';
export type WorkloadClass = 'LOW' | 'MODERATE' | 'HIGH' | 'CRITICAL';
export type RiskLevel = 'LOW_RISK' | 'MEDIUM_RISK' | 'HIGH_RISK';

/** TaskPriority.java: level, workload weight multiplier and display label. */
export const PRIORITY: Record<Priority, { level: number; weight: number; label: string }> = {
  LOW: { level: 1, weight: 1.0, label: 'Low' },
  MEDIUM: { level: 2, weight: 1.5, label: 'Medium' },
  HIGH: { level: 3, weight: 2.2, label: 'High' },
};

/** TaskStatus.java display names. IN_REVIEW is new in the web version (Kanban column). */
export const STATUS_LABEL: Record<TaskStatus, string> = {
  NOT_STARTED: 'Not Started',
  IN_PROGRESS: 'In Progress',
  IN_REVIEW: 'In Review',
  COMPLETED: 'Completed',
  BLOCKED: 'Blocked',
};

export const TASK_STATUSES: TaskStatus[] = ['NOT_STARTED', 'IN_PROGRESS', 'IN_REVIEW', 'COMPLETED', 'BLOCKED'];

/** WorkloadClassification.java labels. */
export const WORKLOAD_LABEL: Record<WorkloadClass, string> = {
  LOW: 'Low',
  MODERATE: 'Moderate',
  HIGH: 'High',
  CRITICAL: 'Critical',
};

/** RiskLevel.java descriptions. */
export const RISK_LABEL: Record<RiskLevel, string> = {
  LOW_RISK: 'Low Risk',
  MEDIUM_RISK: 'Medium Risk',
  HIGH_RISK: 'High Risk',
};

export interface SkillRequirement {
  name: string;
  level: number; // 1..5
}

export interface MemberSkill {
  name: string;
  level: number; // 1..5
  confidence: number; // 0.0..5.0
  category?: string;
}

export interface DomainTask {
  id: number;
  projectId: number;
  title: string;
  priority: Priority;
  complexity: number; // 1..5
  estimatedHours: number;
  progress: number; // 0..100
  status: TaskStatus;
  deadline: string; // ISO date YYYY-MM-DD
  assignedUserId: number | null;
  requiredSkills: SkillRequirement[];
  prerequisiteIds: number[];
}

export interface DomainMember {
  id: number;
  fullName: string;
  available: boolean;
  skills: MemberSkill[];
}

export interface CollaborationRecord {
  user1Id: number;
  user2Id: number;
  sharedTasksCount: number;
  successfulHandoffs: number;
  delayedHandoffs: number;
}

export interface AllocationWeights {
  skill: number;
  workload: number;
  availability: number;
  deadline: number;
}

/** Original defaults from db.properties / ConfigLoader: 40 / 25 / 20 / 15. */
export const DEFAULT_WEIGHTS: AllocationWeights = {
  skill: 0.4,
  workload: 0.25,
  availability: 0.2,
  deadline: 0.15,
};

/** Task.isCompleted(): status COMPLETED or progress 100. */
export function isCompleted(task: Pick<DomainTask, 'status' | 'progress'>): boolean {
  return task.status === 'COMPLETED' || task.progress === 100;
}

/** Task.isAssigned(): a positive assignee id. */
export function isAssigned(task: Pick<DomainTask, 'assignedUserId'>): boolean {
  return task.assignedUserId != null && task.assignedUserId > 0;
}

/**
 * Task.compareTo(): deadline ascending, then priority descending.
 * Java kept hash-map order for full ties; the port uses ascending id, which is the
 * same order for the original data (see docs/MIGRATION_MAP.md, D9).
 */
export function compareTasks(a: DomainTask, b: DomainTask): number {
  if (a.deadline !== b.deadline) return a.deadline < b.deadline ? -1 : 1;
  const byPriority = PRIORITY[b.priority].level - PRIORITY[a.priority].level;
  if (byPriority !== 0) return byPriority;
  return a.id - b.id;
}

/**
 * Read-only lookup over a set of tasks. Replaces TaskRepository's findById / findByAssignee /
 * findByProject / findAll for the pure domain functions.
 */
export class TaskIndex {
  private readonly sorted: DomainTask[];
  private readonly byId = new Map<number, DomainTask>();
  private readonly byAssignee = new Map<number, DomainTask[]>();

  constructor(tasks: DomainTask[]) {
    this.sorted = [...tasks].sort(compareTasks);
    for (const t of this.sorted) {
      this.byId.set(t.id, t);
      if (t.assignedUserId != null) {
        const list = this.byAssignee.get(t.assignedUserId);
        if (list) list.push(t);
        else this.byAssignee.set(t.assignedUserId, [t]);
      }
    }
  }

  findAll(): DomainTask[] {
    return this.sorted;
  }

  findById(id: number): DomainTask | undefined {
    return this.byId.get(id);
  }

  findByAssignee(userId: number): DomainTask[] {
    return this.byAssignee.get(userId) ?? [];
  }

  findByProject(projectId: number): DomainTask[] {
    return this.sorted.filter((t) => t.projectId === projectId);
  }
}

/** Prerequisite ids in the canonical (ascending) order used everywhere in the port. */
export function sortedPrerequisites(task: Pick<DomainTask, 'prerequisiteIds'>): number[] {
  return [...task.prerequisiteIds].sort((a, b) => a - b);
}

/** TeamMember.getSkill(): case-insensitive lookup; a later duplicate name replaces an earlier one. */
export function findMemberSkill(member: DomainMember, skillName: string): MemberSkill | undefined {
  const wanted = skillName.toLowerCase();
  let found: MemberSkill | undefined;
  for (const s of member.skills) {
    if (s.name.toLowerCase() === wanted) found = s;
  }
  return found;
}

/** Candidate order: ascending user id (see D9). */
export function sortedMembers(members: DomainMember[]): DomainMember[] {
  return [...members].sort((a, b) => a.id - b.id);
}
