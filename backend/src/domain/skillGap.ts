/**
 * Skill gap and capacity analysis — port of service/SkillGapService.java.
 * Builds the member x skill competency matrix and flags missing / bottleneck skills.
 */
import { DomainMember, DomainTask, compareTasks, findMemberSkill, sortedMembers } from './types';

export interface SkillGapReport {
  skillNames: string[];
  memberIds: number[];
  memberNames: string[];
  /** rows = members, columns = skills; value = member level (0 when the member lacks the skill) */
  skillMatrix: number[][];
  missingSkills: string[];
  underCapacitySkills: string[];
  requiredSkillCounts: Record<string, number>;
  availableSkillProficientCounts: Record<string, number>;
  hasGaps: boolean;
}

/** Level 3 or higher counts as proficient. */
export const PROFICIENT_LEVEL = 3.0;

/** SkillGapService.analyzeSkillGaps(). */
export function analyzeSkillGaps(projectTasks: DomainTask[], members: DomainMember[]): SkillGapReport {
  const tasks = [...projectTasks].sort(compareTasks);
  const allMembers = sortedMembers(members);

  // 1. Unique required skills across tasks, in order of first appearance
  const demand = new Map<string, number>();
  for (const t of tasks) {
    for (const s of t.requiredSkills) {
      const name = s.name.trim();
      demand.set(name, (demand.get(name) ?? 0) + 1);
    }
  }

  const skillNames = [...demand.keys()];
  const skillMatrix = allMembers.map((m) =>
    skillNames.map((name) => {
      const skill = findMemberSkill(m, name);
      return skill ? skill.level : 0.0;
    }),
  );

  const report: SkillGapReport = {
    skillNames,
    memberIds: allMembers.map((m) => m.id),
    memberNames: allMembers.map((m) => m.fullName),
    skillMatrix,
    missingSkills: [],
    underCapacitySkills: [],
    requiredSkillCounts: {},
    availableSkillProficientCounts: {},
    hasGaps: false,
  };

  // 2. Missing skills and insufficient capacity
  skillNames.forEach((skill, j) => {
    const requiredTaskCount = demand.get(skill) as number;
    report.requiredSkillCounts[skill] = requiredTaskCount;

    let proficientMembersCount = 0;
    for (let i = 0; i < allMembers.length; i++) {
      if (skillMatrix[i][j] >= PROFICIENT_LEVEL) proficientMembersCount++;
    }
    report.availableSkillProficientCounts[skill] = proficientMembersCount;

    if (proficientMembersCount === 0) {
      report.missingSkills.push(`${skill} (Required by ${requiredTaskCount} task(s), but no team member possesses this skill)`);
    } else if (proficientMembersCount === 1 && requiredTaskCount >= 3) {
      report.underCapacitySkills.push(
        `${skill} (High bottleneck risk: only 1 member possesses this skill, but ${requiredTaskCount} tasks demand it)`,
      );
    }
  });

  report.hasGaps = report.missingSkills.length > 0 || report.underCapacitySkills.length > 0;
  return report;
}
