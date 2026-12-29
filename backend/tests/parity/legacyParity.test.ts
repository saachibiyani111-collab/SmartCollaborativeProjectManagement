/**
 * Java -> TypeScript parity.
 * The expected values in golden/legacy-golden.json were produced by the ORIGINAL Java services.
 * Every comparison is exact (toBe / toEqual), not approximate.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  AllocationContext,
  AllocationRecommendation,
  calculateAvailabilityScore,
  calculateDeadlineSuitability,
  calculateSkillCompatibility,
  calculateWorkloadSuitability,
  evaluateAllocation,
  recommendReallocation,
} from '../../src/domain/allocation';
import { CollaborationIndex, calculateHandoffBonus } from '../../src/domain/collaboration';
import { applyProgressAndStatus, incrementConfidence, validateAddDependency, validateProgressUpdate } from '../../src/domain/dependencies';
import { javaFixed } from '../../src/domain/format';
import { assessTasks } from '../../src/domain/risk';
import { analyzeSkillGaps } from '../../src/domain/skillGap';
import { DomainMember, DomainTask, TaskIndex, TaskStatus, findMemberSkill, isCompleted } from '../../src/domain/types';
import {
  SimulationResult,
  simulateMemberUnavailable,
  simulateNewTask,
  simulateProjectDeadlineMoved,
  simulateTaskDelay,
} from '../../src/domain/whatIf';
import { activeTasksOf, calculateEffectiveWorkload, classifyWorkload, workloadExplanation } from '../../src/domain/workload';
import { WORKLOAD_LABEL } from '../../src/domain/types';

const golden = JSON.parse(readFileSync(path.join(__dirname, 'golden', 'legacy-golden.json'), 'utf8'));
const fixedClone = JSON.parse(readFileSync(path.join(__dirname, 'golden', 'legacy-golden-fixed-clone.json'), 'utf8'));

function contextOf(sc: any, tasks: DomainTask[] = sc.tasks, members: DomainMember[] = sc.members) {
  const index = new TaskIndex(tasks);
  const ctx: AllocationContext = {
    today: sc.today,
    members,
    tasks: index,
    collaboration: new CollaborationIndex(sc.collaboration),
    weights: sc.weights,
  };
  return { index, ctx };
}

function recToGolden(rec: AllocationRecommendation) {
  return {
    taskId: rec.taskId,
    recommendedMemberId: rec.recommendedMemberId,
    overallScore: rec.overallScore,
    skillScore: rec.skillScore,
    workloadScore: rec.workloadScore,
    availabilityScore: rec.availabilityScore,
    deadlineScore: rec.deadlineScore,
    handoffBonus: rec.handoffBonus,
    detailedReason: rec.detailedReason,
    candidates: rec.candidates.map((c) => ({
      memberId: c.memberId,
      overallScore: c.overallScore,
      skillMatch: c.skillMatch,
      workloadScore: c.workloadScore,
      availabilityScore: c.availabilityScore,
      deadlineFit: c.deadlineFit,
      handoffBonus: c.handoffBonus,
      summaryReason: c.summaryReason,
    })),
  };
}

function simToGolden(sim: SimulationResult) {
  return { ...sim, suggestedReallocations: sim.suggestedReallocations.map(recToGolden) };
}


function runWhatIfChecks(sc: any, whatIf: any, projectTasks: DomainTask[], ctx: AllocationContext) {
  it('what-if: member becomes unavailable', () => {
    for (const c of whatIf.memberUnavailable) {
      expect(simToGolden(simulateMemberUnavailable(sc.project, projectTasks, c.userId, ctx))).toEqual(c.result);
    }
  });

  it('what-if: task delayed with cascade', () => {
    for (const c of whatIf.taskDelay) {
      expect(simToGolden(simulateTaskDelay(sc.project, projectTasks, sc.members, c.taskId, c.delayDays))).toEqual(c.result);
    }
  });

  it('what-if: new task injected', () => {
    for (const c of whatIf.newTask) {
      expect(simToGolden(simulateNewTask(sc.project, projectTasks, c.task, ctx))).toEqual(c.result);
    }
  });

  it('what-if: project deadline moved earlier', () => {
    for (const c of whatIf.deadlineMoved) {
      expect(simToGolden(simulateProjectDeadlineMoved(sc.project, projectTasks, sc.members, c.daysEarlier))).toEqual(c.result);
    }
  });
}

describe('Java String.format("%.Nf") parity', () => {
  it(`matches Java for ${golden.formatCases.length} values`, () => {
    for (const c of golden.formatCases) {
      expect(javaFixed(c.value, 0), `%.0f of ${c.value}`).toBe(c.f0);
      expect(javaFixed(c.value, 1), `%.1f of ${c.value}`).toBe(c.f1);
      expect(javaFixed(c.value, 2), `%.2f of ${c.value}`).toBe(c.f2);
    }
  });
});

describe(`Parity with original Java services (${golden.scenarios.length} scenarios, Java ${golden.javaVersion})`, () => {
  for (const sc of golden.scenarios) {
    describe(sc.name, () => {
      const { index, ctx } = contextOf(sc);
      const projectTasks = index.findByProject(sc.projectId);
      const ex = sc.expected;

      it('fixture order equals the canonical order used by the port', () => {
        const memberIds = sc.members.map((m: DomainMember) => m.id);
        expect(memberIds).toEqual([...memberIds].sort((a: number, b: number) => a - b));
        for (const t of sc.tasks as DomainTask[]) {
          expect(t.prerequisiteIds).toEqual([...t.prerequisiteIds].sort((a, b) => a - b));
        }
        // Java's sorted findAll() order must equal the port's TaskIndex order
        expect(index.findAll().map((t) => t.id)).toEqual(sc.tasks.map((t: DomainTask) => t.id));
      });

      it('effective workload, classification and explanation', () => {
        for (const w of ex.workload) {
          const member = sc.members.find((m: DomainMember) => m.id === w.memberId) as DomainMember;
          const score = calculateEffectiveWorkload(member.id, index, sc.today);
          expect(score, `workload of member ${member.id}`).toBe(w.score);
          expect(classifyWorkload(score)).toBe(w.classification);
          expect(WORKLOAD_LABEL[classifyWorkload(score)]).toBe(w.label);
          expect(workloadExplanation(member, index, sc.today)).toBe(w.explanation);
          expect(activeTasksOf(member.id, index).length).toBe(w.activeCount);
          expect(calculateAvailabilityScore(member, ctx)).toBe(w.availabilityScore);
          expect(calculateWorkloadSuitability(member, ctx)).toBe(w.workloadSuitability);
        }
      });

      it('deadline risk levels, scores, explanations and order', () => {
        const actual = assessTasks(projectTasks, index, sc.today).map((a) => ({
          taskId: a.taskId,
          level: a.riskLevel,
          score: a.riskScore,
          explanation: a.explanation,
        }));
        expect(actual).toEqual(ex.risk);
      });

      it('skill gap matrix and messages', () => {
        const report = analyzeSkillGaps(projectTasks, sc.members);
        expect(report.skillNames).toEqual(ex.skillGap.skillNames);
        expect(report.memberNames).toEqual(ex.skillGap.memberNames);
        expect(report.skillMatrix).toEqual(ex.skillGap.matrix);
        expect(report.missingSkills).toEqual(ex.skillGap.missingSkills);
        expect(report.underCapacitySkills).toEqual(ex.skillGap.underCapacitySkills);
        expect(report.requiredSkillCounts).toEqual(ex.skillGap.requiredSkillCounts);
        expect(Object.keys(report.requiredSkillCounts)).toEqual(Object.keys(ex.skillGap.requiredSkillCounts));
        expect(report.availableSkillProficientCounts).toEqual(ex.skillGap.availableSkillProficientCounts);
        expect(report.hasGaps).toBe(ex.skillGap.hasGaps);
      });

      it('component scores for every member/task pair', () => {
        for (const c of ex.components) {
          const member = sc.members.find((m: DomainMember) => m.id === c.memberId) as DomainMember;
          const task = index.findById(c.taskId) as DomainTask;
          expect(calculateSkillCompatibility(member, task), `skill m${c.memberId} t${c.taskId}`).toBe(c.skill);
          expect(calculateDeadlineSuitability(member, task, ctx), `deadline m${c.memberId} t${c.taskId}`).toBe(c.deadline);
          expect(calculateHandoffBonus(member.id, task, index, ctx.collaboration), `handoff m${c.memberId} t${c.taskId}`).toBe(c.handoff);
        }
      });

      it('smart allocation: scores, ranking and explanation text', () => {
        expect(ex.allocation.length).toBe(projectTasks.length);
        for (const expected of ex.allocation) {
          const task = index.findById(expected.taskId) as DomainTask;
          expect(recToGolden(evaluateAllocation(task, ctx))).toEqual(expected);
        }
      });

      it('predictive reallocation text', () => {
        for (const r of ex.reallocation) {
          const task = index.findById(r.taskId) as DomainTask;
          expect(recommendReallocation(task, r.trigger, ctx).detailedReason).toBe(r.detailedReason);
        }
      });

      if (ex.whatIf) {
        // The original Task.clone() emptied the required skills and prerequisites of the live tasks
        // the moment a simulation cloned them (MIGRATION_MAP.md, D11). To compare with what the Java
        // code really computed, the same effective input is used here: the project's tasks without
        // skills and prerequisites. The intended behaviour is covered by the fixed-clone suite below.
        const wiped: DomainTask[] = (sc.tasks as DomainTask[]).map((t) =>
          t.projectId === sc.projectId ? { ...t, requiredSkills: [], prerequisiteIds: [] } : t,
        );
        const w = contextOf(sc, wiped);
        runWhatIfChecks(sc, ex.whatIf, w.index.findByProject(sc.projectId), w.ctx);
      }

      if (ex.dependencyAttempts) {
        it('dependency cycle detection, prerequisite rules and confidence growth (replayed sequence)', () => {
          // Mutable copies: the Java run changed its state on every successful attempt.
          const tasks: DomainTask[] = JSON.parse(JSON.stringify(sc.tasks));
          const members: DomainMember[] = JSON.parse(JSON.stringify(sc.members));
          const byId = new Map(tasks.map((t) => [t.id, t]));

          for (const d of ex.dependencyAttempts) {
            const message = validateAddDependency(d.taskId, d.dependsOnTaskId, new TaskIndex(tasks));
            expect(message === null, `dependency ${d.taskId} -> ${d.dependsOnTaskId}`).toBe(d.ok);
            expect(message).toBe(d.message);
            if (message === null) {
              const t = byId.get(d.taskId) as DomainTask;
              if (!t.prerequisiteIds.includes(d.dependsOnTaskId)) t.prerequisiteIds.push(d.dependsOnTaskId);
            }
          }

          for (const p of ex.progressAttempts) {
            const task = byId.get(p.taskId) as DomainTask;
            const check = validateProgressUpdate(task, p.progress, p.status as TaskStatus, new TaskIndex(tasks));
            expect(check.ok, `progress task ${p.taskId} -> ${p.progress}/${p.status}`).toBe(p.ok);
            expect(check.message).toBe(p.message);
            if (check.ok) {
              const next = applyProgressAndStatus(p.progress, p.status as TaskStatus);
              task.progress = next.progress;
              task.status = next.status;
              // Original rule: +0.1 confidence on each required skill whenever the status is COMPLETED
              if (next.status === 'COMPLETED' && task.assignedUserId != null) {
                const assignee = members.find((m) => m.id === task.assignedUserId);
                if (assignee) {
                  for (const req of task.requiredSkills) {
                    const skill = findMemberSkill(assignee, req.name);
                    if (skill) skill.confidence = incrementConfidence(skill.confidence);
                  }
                }
              }
            }
            expect(task.progress).toBe(p.resultProgress);
            expect(task.status).toBe(p.resultStatus);
            expect(isCompleted(task)).toBe(p.resultCompleted);
            const confidence: { skill: string; confidence: number }[] = [];
            if (task.assignedUserId != null) {
              const assignee = members.find((m) => m.id === task.assignedUserId);
              if (assignee) {
                for (const req of task.requiredSkills) {
                  const skill = findMemberSkill(assignee, req.name);
                  if (skill) confidence.push({ skill: req.name, confidence: skill.confidence });
                }
              }
            }
            expect(confidence).toEqual(p.assigneeConfidence);
          }
        });
      }
    });
  }
});

describe(`What-if parity with the original simulator after repairing Task.clone() (${fixedClone.scenarios.length} scenarios)`, () => {
  // Same WhatIfSimulator.java; only Task.clone() uses the deep copy from its own catch block.
  // Here the simulations see the real skills and prerequisites, so cascades actually happen.
  let cascadeLines = 0;
  for (const sc of fixedClone.scenarios) {
    for (const c of sc.expected.whatIf.taskDelay) cascadeLines += c.result.dependencyImpacts.length;
    describe(sc.name, () => {
      const { index, ctx } = contextOf(sc);
      runWhatIfChecks(sc, sc.expected.whatIf, index.findByProject(sc.projectId), ctx);
    });
  }
  it('the fixture really exercises cascade delays', () => {
    expect(cascadeLines).toBeGreaterThan(20);
  });
});
