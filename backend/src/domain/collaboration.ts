/**
 * Handoff synergy — port of service/CollaborationService.java, model/CollaborationRecord.java
 * and the pair lookup of repository/CollaborationRepository.java.
 */
import { CollaborationRecord, DomainTask, TaskIndex, sortedPrerequisites } from './types';

/** CollaborationRepository.makePairKey(): the pair is unordered. */
export function pairKey(userA: number, userB: number): string {
  return `${Math.min(userA, userB)}-${Math.max(userA, userB)}`;
}

/** Lookup of collaboration history by unordered user pair. */
export class CollaborationIndex {
  private readonly byPair = new Map<string, CollaborationRecord>();

  constructor(records: CollaborationRecord[] = []) {
    for (const r of records) this.byPair.set(pairKey(r.user1Id, r.user2Id), r);
  }

  findPair(userA: number, userB: number): CollaborationRecord | undefined {
    return this.byPair.get(pairKey(userA, userB));
  }
}

/** CollaborationRecord.getHandoffSuccessRate(): 0.85 neutral baseline without history. */
export function handoffSuccessRate(record: Pick<CollaborationRecord, 'successfulHandoffs' | 'delayedHandoffs'>): number {
  const total = record.successfulHandoffs + record.delayedHandoffs;
  if (total === 0) return 0.85;
  return record.successfulHandoffs / total;
}

/**
 * CollaborationService.calculateHandoffBonus(): 0.0 .. 10.0 points for a candidate, based on who
 * holds the prerequisite tasks.
 *  - same person holds the prerequisite: +8 (work continuity)
 *  - another person with recorded history: +successRate x 5
 *  - result is the mean over the prerequisites that could be evaluated, capped at 10
 */
export function calculateHandoffBonus(
  candidateUserId: number,
  task: DomainTask,
  tasks: TaskIndex,
  collaboration: CollaborationIndex,
): number {
  if (task.prerequisiteIds.length === 0) return 0.0;

  let totalBonus = 0.0;
  let evaluatedPrereqs = 0;

  for (const prereqTaskId of sortedPrerequisites(task)) {
    const prereqTask = tasks.findById(prereqTaskId);
    if (!prereqTask) continue;
    const prereqAssignee = prereqTask.assignedUserId;
    if (prereqAssignee != null && prereqAssignee > 0) {
      if (prereqAssignee === candidateUserId) {
        totalBonus += 8.0;
        evaluatedPrereqs++;
      } else {
        const record = collaboration.findPair(candidateUserId, prereqAssignee);
        if (record) {
          totalBonus += handoffSuccessRate(record) * 5.0;
          evaluatedPrereqs++;
        }
      }
    }
  }

  if (evaluatedPrereqs === 0) return 0.0;
  return Math.min(10.0, totalBonus / evaluatedPrereqs);
}

/** CollaborationRecord.recordHandoff(): returns the updated counters. */
export function recordHandoff(record: CollaborationRecord, onTime: boolean): CollaborationRecord {
  return {
    ...record,
    successfulHandoffs: record.successfulHandoffs + (onTime ? 1 : 0),
    delayedHandoffs: record.delayedHandoffs + (onTime ? 0 : 1),
    sharedTasksCount: record.sharedTasksCount + 1,
  };
}
