/**
 * Hand-checked unit tests for the ported business rules (independent of the Java golden files).
 * They also cover what the web version adds on top: the IN_REVIEW status and helper texts.
 */
import { describe, expect, it } from 'vitest';
import {
  OVERLOAD_THRESHOLD,
  calculateSkillCompatibility,
  evaluateAllocation,
  overloadedMessage,
  validateWeightPercentages,
  workloadSuitabilityFromLoad,
} from '../../src/domain/allocation';
import { CollaborationIndex, handoffSuccessRate, recordHandoff } from '../../src/domain/collaboration';
import { addDays, daysBetween, isIsoDate, todayInTimeZone } from '../../src/domain/dates';
import {
  applyProgressAndStatus,
  applyProgressOnly,
  detectCycle,
  incrementConfidence,
  initialConfidence,
  validateAddDependency,
  validateNewTask,
  validateProgressUpdate,
} from '../../src/domain/dependencies';
import { clamp, javaFixed } from '../../src/domain/format';
import { assessTaskRisk, recommendedAction } from '../../src/domain/risk';
import { analyzeSkillGaps } from '../../src/domain/skillGap';
import { DEFAULT_WEIGHTS, DomainMember, DomainTask, TaskIndex, isCompleted } from '../../src/domain/types';
import { simulateTaskDelay } from '../../src/domain/whatIf';
import { calculateEffectiveWorkload, classifyWorkload, workloadBreakdown } from '../../src/domain/workload';

const TODAY = '2026-11-20';

function task(partial: Partial<DomainTask> & { id: number }): DomainTask {
  return {
    projectId: 1,
    title: `Task ${partial.id}`,
    priority: 'MEDIUM',
    complexity: 3,
    estimatedHours: 10,
    progress: 0,
    status: 'NOT_STARTED',
    deadline: addDays(TODAY, 7),
    assignedUserId: null,
    requiredSkills: [],
    prerequisiteIds: [],
    ...partial,
  };
}

function member(id: number, fullName: string, skills: DomainMember['skills'] = [], available = true): DomainMember {
  return { id, fullName, available, skills };
}

describe('default weights', () => {
  it('are 40 / 25 / 20 / 15 and sum to 1', () => {
    expect(DEFAULT_WEIGHTS).toEqual({ skill: 0.4, workload: 0.25, availability: 0.2, deadline: 0.15 });
    expect(DEFAULT_WEIGHTS.skill + DEFAULT_WEIGHTS.workload + DEFAULT_WEIGHTS.availability + DEFAULT_WEIGHTS.deadline).toBeCloseTo(1, 12);
  });

  it('weight percentages must sum to exactly 100', () => {
    expect(validateWeightPercentages(40, 25, 20, 15)).toBeNull();
    expect(validateWeightPercentages(40, 25, 20, 10)).toBe('Weights must sum exactly to 100%. Current sum: 95%');
    expect(validateWeightPercentages(-10, 60, 30, 20)).toBe('Please enter valid numeric percentages.');
  });
});

describe('effective workload (worked example from the original seed data)', () => {
  // Rohan: ML Grade Predictor (HIGH, complexity 5, 20 %, due in 2 days, has a prerequisite)
  //        Python Data Pipeline (MEDIUM, complexity 4, 10 %, due in 4 days)
  const tasks = new TaskIndex([
    task({ id: 7, priority: 'HIGH', complexity: 5, progress: 20, status: 'IN_PROGRESS', deadline: addDays(TODAY, 2), assignedUserId: 5, prerequisiteIds: [1] }),
    task({ id: 8, priority: 'MEDIUM', complexity: 4, progress: 10, status: 'IN_PROGRESS', deadline: addDays(TODAY, 4), assignedUserId: 5 }),
    task({ id: 1, progress: 100, status: 'COMPLETED', assignedUserId: 3 }),
  ]);

  it('volume 20 + effort 43.08 = 63.08 (Moderate)', () => {
    const b = workloadBreakdown(5, tasks, TODAY);
    expect(b.volumeScore).toBe(20);
    expect(b.effortScore).toBeCloseTo(43.08, 10); // (2.2*1*0.8*12 + 6 + 3) + (1.5*0.8*0.9*12)
    expect(b.score).toBeCloseTo(63.08, 10);
    expect(b.classification).toBe('MODERATE');
    expect(b.activeTaskCount).toBe(2);
  });

  it('completed tasks do not count; nobody assigned means 0', () => {
    expect(calculateEffectiveWorkload(3, tasks, TODAY)).toBe(0);
    expect(calculateEffectiveWorkload(99, tasks, TODAY)).toBe(0);
  });

  it('classification thresholds 35 / 70 / 85', () => {
    expect([0, 35, 35.1, 70, 70.1, 85, 85.1, 100].map(classifyWorkload)).toEqual([
      'LOW', 'LOW', 'MODERATE', 'MODERATE', 'HIGH', 'HIGH', 'CRITICAL', 'CRITICAL',
    ]);
  });

  it('volume is capped at 40 and effort at 60', () => {
    const many = new TaskIndex(
      [1, 2, 3, 4, 5, 6].map((id) => task({ id, priority: 'HIGH', complexity: 5, deadline: addDays(TODAY, -1), assignedUserId: 9, status: 'IN_PROGRESS', progress: 1 })),
    );
    const b = workloadBreakdown(9, many, TODAY);
    expect(b.volumeScore).toBe(40);
    expect(b.effortScore).toBe(60);
    expect(b.score).toBe(100);
    expect(b.effortScoreUncapped).toBeGreaterThan(60);
  });

  it('an IN_REVIEW task is still active work (web addition)', () => {
    const t = new TaskIndex([task({ id: 1, status: 'IN_REVIEW', progress: 90, assignedUserId: 4 })]);
    expect(isCompleted(t.findById(1)!)).toBe(false);
    expect(workloadBreakdown(4, t, TODAY).activeTaskCount).toBe(1);
  });
});

describe('skill compatibility', () => {
  const dev = member(1, 'Dev', [
    { name: 'Java', level: 5, confidence: 4.8 },
    { name: 'MySQL', level: 2, confidence: 2.0 },
  ]);

  it('no required skills gives 85', () => {
    expect(calculateSkillCompatibility(dev, task({ id: 1 }))).toBe(85);
  });

  it('met level = 100, missing = 0, below level = ratio x 70, then the mean', () => {
    expect(calculateSkillCompatibility(dev, task({ id: 1, requiredSkills: [{ name: 'java', level: 4 }] }))).toBe(100);
    expect(calculateSkillCompatibility(dev, task({ id: 1, requiredSkills: [{ name: 'Cloud', level: 3 }] }))).toBe(0);
    expect(calculateSkillCompatibility(dev, task({ id: 1, requiredSkills: [{ name: 'MySQL', level: 4 }] }))).toBe(35);
    expect(
      calculateSkillCompatibility(dev, task({ id: 1, requiredSkills: [{ name: 'Java', level: 4 }, { name: 'MySQL', level: 4 }, { name: 'Cloud', level: 1 }] })),
    ).toBe(45);
  });

  it('documented limitation L1: confidence cannot raise a score above the 100 cap', () => {
    const low = member(1, 'A', [{ name: 'Java', level: 4, confidence: 0 }]);
    const high = member(2, 'B', [{ name: 'Java', level: 4, confidence: 5 }]);
    const t = task({ id: 1, requiredSkills: [{ name: 'Java', level: 4 }] });
    expect(calculateSkillCompatibility(low, t)).toBe(calculateSkillCompatibility(high, t));
  });
});

describe('allocation ranking', () => {
  it('suitability drops an extra 25 points above 80 % workload', () => {
    expect(workloadSuitabilityFromLoad(80)).toBe(20);
    expect(workloadSuitabilityFromLoad(80.5)).toBe(0);
    expect(workloadSuitabilityFromLoad(60)).toBe(40);
  });

  it('ranks by overall score and explains the winner', () => {
    const members = [
      member(1, 'Expert', [{ name: 'Cloud', level: 4, confidence: 4 }]),
      member(2, 'Novice', [{ name: 'Cloud', level: 1, confidence: 1 }]),
      member(3, 'Away', [{ name: 'Cloud', level: 5, confidence: 5 }], false),
    ];
    const t = task({ id: 6, title: 'Cloud Deployment', priority: 'HIGH', complexity: 5, estimatedHours: 25, deadline: addDays(TODAY, 8), requiredSkills: [{ name: 'Cloud', level: 4 }] });
    const rec = evaluateAllocation(t, {
      today: TODAY,
      members,
      tasks: new TaskIndex([t]),
      collaboration: new CollaborationIndex(),
      weights: DEFAULT_WEIGHTS,
    });
    // Expert: 100*0.40 + 100*0.25 + 100*0.20 + 80*0.15 = 97
    expect(rec.recommendedMemberId).toBe(1);
    expect(rec.overallScore).toBe(97);
    expect(rec.candidates.map((c) => c.memberId)).toEqual([1, 3, 2]);
    // Documented limitation L2: the unavailable member is penalised (availability 0), not excluded
    expect(rec.candidates[1].availabilityScore).toBe(0);
    expect(rec.candidates[1].overallScore).toBe(77);
    expect(rec.detailedReason).toContain('Recommended Member: Expert');
    expect(rec.detailedReason).toContain(' - Skill Compatibility (40% weight): 100.0% match for required skills.');
    expect(rec.candidates[0].summaryReason).toBe('Skill: 100%, Workload: 0% (Low), Avail: 100%, Fit: 80%');
  });

  it('returns an empty recommendation when there are no candidates', () => {
    const t = task({ id: 1 });
    const rec = evaluateAllocation(t, { today: TODAY, members: [], tasks: new TaskIndex([t]), collaboration: new CollaborationIndex(), weights: DEFAULT_WEIGHTS });
    expect(rec.recommendedMemberId).toBeNull();
    expect(rec.detailedReason).toBe('No team members registered in the system.');
  });

  it('overload guard text and threshold', () => {
    expect(OVERLOAD_THRESHOLD).toBe(90);
    expect(overloadedMessage(5, 93.456)).toBe('Member ID 5 is overloaded with workload of 93.5% (exceeds safety threshold).');
  });
});

describe('handoff history', () => {
  it('success rate: 0.85 without history, otherwise successful / total', () => {
    expect(handoffSuccessRate({ successfulHandoffs: 0, delayedHandoffs: 0 })).toBe(0.85);
    expect(handoffSuccessRate({ successfulHandoffs: 3, delayedHandoffs: 1 })).toBe(0.75);
  });

  it('recordHandoff counts on-time and delayed handoffs', () => {
    const base = { user1Id: 1, user2Id: 2, sharedTasksCount: 2, successfulHandoffs: 1, delayedHandoffs: 1 };
    expect(recordHandoff(base, true)).toMatchObject({ sharedTasksCount: 3, successfulHandoffs: 2, delayedHandoffs: 1 });
    expect(recordHandoff(base, false)).toMatchObject({ sharedTasksCount: 3, successfulHandoffs: 1, delayedHandoffs: 2 });
  });
});

describe('deadline risk', () => {
  const index = (tasks: DomainTask[]) => new TaskIndex(tasks);

  it('overdue is always high risk with score 100', () => {
    const t = task({ id: 1, deadline: addDays(TODAY, -3), progress: 40, status: 'IN_PROGRESS', assignedUserId: 2 });
    const a = assessTaskRisk(t, index([t]), TODAY);
    expect(a).toMatchObject({ riskLevel: 'HIGH_RISK', riskScore: 100, overdue: true });
    expect(a.explanation).toBe('Overdue by 3 day(s) with 60% work unfinished.');
    expect(recommendedAction(a)).toContain('new deadline');
  });

  it('critical window + high priority + open prerequisite + unassigned is clamped at 100', () => {
    const pre = task({ id: 1, title: 'Design' });
    const t = task({ id: 2, priority: 'HIGH', deadline: addDays(TODAY, 1), prerequisiteIds: [1] });
    const a = assessTaskRisk(t, index([pre, t]), TODAY);
    expect(a.riskScore).toBe(100);
    expect(a.blockingPrerequisiteId).toBe(1);
    expect(a.explanation).toBe(
      "Critical deadline window (1 day(s) left) with only 0% progress completed. High priority elevates deliverable criticality. Prerequisite task #1 ('Design') is not yet completed. Task is unassigned.",
    );
  });

  it('a healthy task is low risk with the on-track sentence', () => {
    const t = task({ id: 1, priority: 'LOW', deadline: addDays(TODAY, 20), progress: 30, status: 'IN_PROGRESS', assignedUserId: 2 });
    const a = assessTaskRisk(t, index([t]), TODAY);
    expect(a).toMatchObject({ riskLevel: 'LOW_RISK', riskScore: 0 });
    expect(a.explanation).toBe('Progress (30%) is on track for deadline in 20 day(s).');
    expect(recommendedAction(a)).toBe('No action needed. Keep monitoring.');
  });

  it('completed tasks carry no risk', () => {
    const t = task({ id: 1, status: 'COMPLETED', progress: 100, deadline: addDays(TODAY, -9) });
    expect(assessTaskRisk(t, index([t]), TODAY)).toMatchObject({ riskLevel: 'LOW_RISK', riskScore: 0, explanation: 'Task is completed.' });
  });
});

describe('skill gap', () => {
  it('flags missing skills and single-person bottlenecks', () => {
    const members = [member(1, 'A', [{ name: 'Java', level: 4, confidence: 4 }]), member(2, 'B', [{ name: 'Java', level: 2, confidence: 2 }])];
    const tasks = [1, 2, 3].map((id) => task({ id, requiredSkills: [{ name: 'Java', level: 3 }, ...(id === 1 ? [{ name: 'Cloud', level: 2 }] : [])] }));
    const report = analyzeSkillGaps(tasks, members);
    expect(report.skillNames).toEqual(['Java', 'Cloud']);
    expect(report.skillMatrix).toEqual([[4, 0], [2, 0]]);
    expect(report.missingSkills).toEqual(['Cloud (Required by 1 task(s), but no team member possesses this skill)']);
    expect(report.underCapacitySkills).toEqual(['Java (High bottleneck risk: only 1 member possesses this skill, but 3 tasks demand it)']);
    expect(report.hasGaps).toBe(true);
  });
});

describe('dependencies and progress rules', () => {
  const chain = () => new TaskIndex([task({ id: 1 }), task({ id: 2, prerequisiteIds: [1] }), task({ id: 3, prerequisiteIds: [2] })]);

  it('rejects self-dependency and cycles of any length', () => {
    expect(validateAddDependency(1, 1, chain())).toBe('A task cannot depend on itself.');
    expect(validateAddDependency(1, 2, chain())).toBe(
      'Dependency violation between Task #1 and Prerequisite Task #2: Adding this dependency would introduce a cyclical dependency loop.',
    );
    expect(validateAddDependency(1, 3, chain())).toContain('cyclical dependency loop');
    expect(validateAddDependency(3, 1, chain())).toBeNull();
    expect(detectCycle(3, 1, chain())).toBe(true);
    expect(detectCycle(1, 3, chain())).toBe(false);
  });

  it('blocked tasks cannot start, be reviewed or be completed', () => {
    const tasks = chain();
    const blocked = tasks.findById(2)!;
    for (const status of ['IN_PROGRESS', 'IN_REVIEW', 'COMPLETED'] as const) {
      const v = validateProgressUpdate(blocked, 0, status, tasks);
      expect(v.ok).toBe(false);
      expect(v.blockingPrerequisiteId).toBe(1);
      expect(v.message).toBe(
        "Dependency violation between Task #2 and Prerequisite Task #1: Cannot advance progress because prerequisite task #1 ('Task 1') is not completed.",
      );
    }
    expect(validateProgressUpdate(blocked, 10, 'NOT_STARTED', tasks).ok).toBe(false);
    expect(validateProgressUpdate(blocked, 0, 'NOT_STARTED', tasks).ok).toBe(true);
    expect(validateProgressUpdate(blocked, 0, 'BLOCKED', tasks).ok).toBe(true);
  });

  it('once the prerequisite is completed the task may advance', () => {
    const tasks = new TaskIndex([task({ id: 1, status: 'COMPLETED', progress: 100 }), task({ id: 2, prerequisiteIds: [1] })]);
    expect(validateProgressUpdate(tasks.findById(2)!, 50, 'IN_PROGRESS', tasks).ok).toBe(true);
  });

  it('progress and status rules of Task.updateProgress', () => {
    expect(applyProgressAndStatus(40, 'COMPLETED')).toEqual({ progress: 100, status: 'COMPLETED' });
    expect(applyProgressAndStatus(140, 'IN_PROGRESS')).toEqual({ progress: 100, status: 'IN_PROGRESS' });
    expect(applyProgressOnly({ status: 'NOT_STARTED' }, 10)).toEqual({ progress: 10, status: 'IN_PROGRESS' });
    expect(applyProgressOnly({ status: 'IN_REVIEW' }, 100)).toEqual({ progress: 100, status: 'COMPLETED' });
    expect(applyProgressOnly({ status: 'BLOCKED' }, 0)).toEqual({ progress: 0, status: 'BLOCKED' });
  });

  it('skill confidence: starts at 1 + level x 0.7, grows by 0.1, never above 5', () => {
    expect(initialConfidence(5)).toBe(4.5);
    expect(incrementConfidence(3)).toBeCloseTo(3.1, 12);
    expect(incrementConfidence(4.95)).toBe(5);
  });

  it('new task validation messages', () => {
    expect(validateNewTask({ title: ' ', estimatedHours: 5, deadline: TODAY })).toBe('Task title cannot be empty.');
    expect(validateNewTask({ title: 'A', estimatedHours: 0, deadline: TODAY })).toBe('Estimated hours must be greater than zero.');
    expect(validateNewTask({ title: 'A', estimatedHours: 5, deadline: null })).toBe('Task deadline must be specified.');
    expect(validateNewTask({ title: 'A', estimatedHours: 5, deadline: TODAY })).toBeNull();
  });
});

describe('what-if cascade', () => {
  it('pushes dependants and reports a milestone breach; a diamond is shifted once per path (L7)', () => {
    const tasks = [
      task({ id: 1, title: 'A', deadline: '2026-12-01' }),
      task({ id: 2, title: 'B', deadline: '2026-12-05', prerequisiteIds: [1] }),
      task({ id: 3, title: 'C', deadline: '2026-12-06', prerequisiteIds: [1] }),
      task({ id: 4, title: 'D', deadline: '2026-12-10', prerequisiteIds: [2, 3] }),
    ];
    const r = simulateTaskDelay({ id: 1, name: 'P', deadline: '2026-12-14' }, tasks, [], 1, 3);
    expect(r.scenarioDescription).toBe('Task Delayed by 3 day(s): A');
    expect(r.affectedTasks).toEqual(["Task #1 ('A') deadline postponed from 2026-12-01 to 2026-12-04."]);
    expect(r.simulatedTaskDeadlines).toEqual({ '1': '2026-12-04', '2': '2026-12-08', '3': '2026-12-09', '4': '2026-12-16' });
    expect(r.dependencyImpacts).toHaveLength(4);
    expect(r.newRisks).toEqual(['Critical Milestone Breach: Task #4 deadline (2026-12-16) exceeds Project Deadline (2026-12-14)!']);
    // the inputs were not modified
    expect(tasks.map((t) => t.deadline)).toEqual(['2026-12-01', '2026-12-05', '2026-12-06', '2026-12-10']);
  });
});

describe('helpers', () => {
  it('clamp', () => {
    expect([clamp(-1), clamp(50), clamp(101)]).toEqual([0, 50, 100]);
  });

  it('javaFixed rounds half up on the decimal digits, like Java', () => {
    expect(javaFixed(1.005, 2)).toBe('1.01');
    expect(javaFixed(0.5, 0)).toBe('1');
    expect(javaFixed(69.47999999999999, 1)).toBe('69.5');
    expect(javaFixed(40.00000000000001, 0)).toBe('40');
    expect(javaFixed(0, 1)).toBe('0.0');
  });

  it('dates', () => {
    expect(daysBetween('2026-11-20', '2026-11-22')).toBe(2);
    expect(daysBetween('2026-11-20', '2026-11-18')).toBe(-2);
    expect(addDays('2026-12-30', 3)).toBe('2027-01-02');
    expect(isIsoDate('2026-02-30')).toBe(false);
    expect(isIsoDate('2026-02-28')).toBe(true);
    expect(todayInTimeZone('Asia/Kolkata', new Date('2026-11-20T20:00:00Z'))).toBe('2026-11-21');
    expect(todayInTimeZone('UTC', new Date('2026-11-20T20:00:00Z'))).toBe('2026-11-20');
  });
});
