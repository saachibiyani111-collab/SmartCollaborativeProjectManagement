import type { Candidate, Evaluation, ProjectAccess, Task } from '@/types';

export function makeTask(overrides: Partial<Task> = {}): Task {
  return {
    id: 1,
    projectId: 1,
    projectName: 'Smart Campus Management System',
    title: 'Backend Development',
    description: null,
    priority: 'HIGH',
    complexity: 4,
    estimatedHours: 45,
    progress: 35,
    status: 'IN_PROGRESS',
    deadline: '2026-11-30',
    assignedUserId: 3,
    assignedUserName: 'Aarav Patel',
    position: 1000,
    createdAt: '2026-11-15T10:00:00.000Z',
    updatedAt: null,
    completedAt: null,
    requiredSkills: [{ skillId: 1, name: 'Java', level: 4 }],
    prerequisiteIds: [],
    labels: [],
    subtaskCount: 0,
    subtaskDone: 0,
    commentCount: 0,
    attachmentCount: 0,
    isCompleted: false,
    isOverdue: false,
    daysLeft: 10,
    blocked: false,
    blockedBy: [],
    ...overrides,
  };
}

export const managerAccess: ProjectAccess = { canView: true, canContribute: true, canManage: true, projectRole: 'MANAGER' };
export const contributorAccess: ProjectAccess = { canView: true, canContribute: true, canManage: false, projectRole: 'CONTRIBUTOR' };

export function makeCandidate(overrides: Partial<Candidate> = {}): Candidate {
  return {
    memberId: 6,
    fullName: 'Vikram Singh',
    available: true,
    overallScore: 97,
    skillMatch: 100,
    workloadScore: 100,
    availabilityScore: 100,
    deadlineFit: 80,
    handoffBonus: 0,
    summaryReason: 'Skill: 100%, Workload: 0% (Low), Avail: 100%, Fit: 80%',
    effectiveWorkload: 0,
    workloadClass: 'LOW',
    activeTaskCount: 0,
    inProject: true,
    overloaded: false,
    jobTitle: 'Cloud Engineer',
    avatarColor: 'sky',
    ...overrides,
  };
}

export function makeEvaluation(candidates: Candidate[]): Evaluation {
  const top = candidates[0];
  return {
    task: {
      id: 6,
      title: 'Cloud Deployment Architecture',
      projectId: 1,
      projectName: 'Smart Campus Management System',
      priority: 'HIGH',
      complexity: 5,
      estimatedHours: 25,
      progress: 0,
      status: 'NOT_STARTED',
      deadline: '2026-11-28',
      daysLeft: 8,
      requiredSkills: [{ name: 'Cloud', level: 4 }],
      prerequisiteIds: [],
      assignedUserId: null,
      assignedUserName: null,
      unassigned: true,
    },
    pool: 'ORGANIZATION',
    weights: { skill: 0.4, workload: 0.25, availability: 0.2, deadline: 0.15 },
    recommendation: {
      taskId: 6,
      recommendedMemberId: top.memberId,
      recommendedMemberName: top.fullName,
      overallScore: top.overallScore,
      skillScore: top.skillMatch,
      workloadScore: top.workloadScore,
      availabilityScore: top.availabilityScore,
      deadlineScore: top.deadlineFit,
      handoffBonus: top.handoffBonus,
      detailedReason: `Recommended Member: ${top.fullName}\nOverall Adaptive Score: ${top.overallScore.toFixed(1)} / 100`,
      candidates,
    },
    hints: { topIsUnavailable: !top.available, topIsOverloaded: top.overloaded, topIsCurrentAssignee: false, nextBestAvailable: null },
    evaluatedOn: '2026-11-20',
  };
}
