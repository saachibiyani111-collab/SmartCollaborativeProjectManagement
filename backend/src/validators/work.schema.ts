import { z } from 'zod';
import { candidatePool, idList, isoDate, optionalText, positiveId, priority, projectRole, projectStatus, queryFlag, taskStatus } from './common';

// ---------------------------------------------------------------- projects
export const projectCreateSchema = z.object({
  name: z.string().trim().min(2, 'Project name must have at least 2 characters.').max(100),
  description: optionalText(5000),
  startDate: isoDate,
  deadline: isoDate,
  status: projectStatus.optional(),
  workspaceId: positiveId,
  managerId: positiveId.optional(),
  memberIds: idList.optional(),
});

export const projectPatchSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  description: optionalText(5000),
  startDate: isoDate.optional(),
  deadline: isoDate.optional(),
  status: projectStatus.optional(),
  workspaceId: positiveId.optional(),
  managerId: positiveId.optional(),
});

export const projectListQuery = z.object({
  workspaceId: positiveId.optional(),
  status: projectStatus.optional(),
  search: z.string().trim().max(100).optional(),
});

export const projectMemberSchema = z.object({ userId: positiveId, role: projectRole.default('CONTRIBUTOR') });
export const labelSchema = z.object({ name: z.string().trim().min(1).max(40), color: z.string().max(20).optional() });

// ---------------------------------------------------------------- tasks
const skillRequirement = z.object({
  name: z.string().trim().min(1).max(50),
  level: z.coerce.number().int().min(1).max(5),
});

export const taskCreateSchema = z.object({
  title: z.string().trim().min(1, 'Task title cannot be empty.').max(150),
  description: optionalText(5000),
  priority: priority.default('MEDIUM'),
  complexity: z.coerce.number().int().min(1, 'Complexity must be between 1 and 5.').max(5, 'Complexity must be between 1 and 5.').default(3),
  estimatedHours: z.coerce.number().int().min(1, 'Estimated hours must be greater than zero.').max(2000),
  deadline: isoDate,
  requiredSkills: z.array(skillRequirement).max(20).optional(),
  prerequisiteIds: idList.optional(),
  labelIds: idList.optional(),
  assignedUserId: positiveId.nullish(),
});

export const taskPatchSchema = z.object({
  title: z.string().trim().min(1, 'Task title cannot be empty.').max(150).optional(),
  description: optionalText(5000),
  priority: priority.optional(),
  complexity: z.coerce.number().int().min(1).max(5).optional(),
  estimatedHours: z.coerce.number().int().min(1, 'Estimated hours must be greater than zero.').max(2000).optional(),
  deadline: isoDate.optional(),
  requiredSkills: z.array(skillRequirement).max(20).optional(),
  labelIds: idList.optional(),
});

export const taskListQuery = z.object({
  projectId: positiveId.optional(),
  assignedToMe: queryFlag,
  status: taskStatus.optional(),
  priority: priority.optional(),
  search: z.string().trim().max(100).optional(),
});

export const progressSchema = z
  .object({
    status: taskStatus.optional(),
    progress: z.coerce.number().int().min(0).max(100).optional(),
    position: z.coerce.number().finite().optional(),
  })
  .refine((v) => v.status !== undefined || v.progress !== undefined || v.position !== undefined, 'Nothing to change.');

export const assigneeSchema = z.object({ userId: positiveId.nullable() });
export const dependencySchema = z.object({ dependsOnTaskId: positiveId });
export const subtaskSchema = z.object({ title: z.string().trim().min(1, 'Please enter a title.').max(200) });
export const subtaskPatchSchema = z.object({ title: z.string().trim().min(1).max(200).optional(), isDone: z.boolean().optional() });
export const commentSchema = z.object({ body: z.string().trim().min(1, 'Please write a comment.').max(4000) });
export const githubLinkSchema = z.object({ type: z.enum(['COMMIT', 'PULL_REQUEST']), ref: z.string().trim().min(1).max(60) });
export const repoLinkSchema = z.object({ repoFullName: z.string().trim().min(3).max(200) });

// ---------------------------------------------------------------- allocation and analytics
export const evaluateSchema = z.object({ pool: candidatePool, triggerReason: z.string().trim().max(255).nullish() });
export const approveSchema = z.object({
  pool: candidatePool,
  userId: positiveId.nullish(),
  note: optionalText(500),
  triggerReason: z.string().trim().max(255).nullish(),
});
export const rejectSchema = z.object({ pool: candidatePool, note: optionalText(500), triggerReason: z.string().trim().max(255).nullish() });

const percentage = z.coerce.number().min(0).max(100);
export const weightsSchema = z.object({ skill: percentage, workload: percentage, availability: percentage, deadline: percentage });

export const analyticsQuery = z.object({ projectId: positiveId.optional(), pool: candidatePool, includeCompleted: queryFlag });
export const skillGapQuery = z.object({ projectId: positiveId, pool: candidatePool });

export const whatIfSchema = z.discriminatedUnion('scenario', [
  z.object({ scenario: z.literal('MEMBER_UNAVAILABLE'), projectId: positiveId, userId: positiveId }),
  z.object({ scenario: z.literal('TASK_DELAY'), projectId: positiveId, taskId: positiveId, delayDays: z.coerce.number().int().min(1).max(365) }),
  z.object({
    scenario: z.literal('NEW_TASK'),
    projectId: positiveId,
    task: z.object({
      title: z.string().trim().min(1, 'Task title cannot be empty.').max(150),
      priority: priority.default('HIGH'),
      complexity: z.coerce.number().int().min(1).max(5).optional(),
      estimatedHours: z.coerce.number().int().min(1).max(2000).optional(),
      deadline: isoDate.optional(),
      requiredSkills: z.array(skillRequirement).max(20).optional(),
    }),
  }),
  z.object({ scenario: z.literal('DEADLINE_EARLIER'), projectId: positiveId, daysEarlier: z.coerce.number().int().min(1).max(365) }),
]);

// ---------------------------------------------------------------- chat and files
export const directSchema = z.object({ userId: positiveId });
export const groupSchema = z.object({
  name: z.string().trim().min(2, 'Group name must have at least 2 characters.').max(120),
  description: optionalText(500),
  memberIds: idList.min(1, 'Please add at least one member.'),
});
export const groupPatchSchema = z.object({ name: z.string().trim().min(2).max(120).optional(), description: optionalText(500) });
export const groupMembersSchema = z.object({ userIds: idList.min(1) });
export const messageSchema = z.object({ body: z.string().max(4000).default(''), attachmentIds: idList.max(10).optional() });
export const messageEditSchema = z.object({ body: z.string().trim().min(1, 'A message cannot be empty.').max(4000) });
export const messagesQuery = z.object({ beforeId: positiveId.optional(), limit: z.coerce.number().int().min(1).max(100).default(40) });
export const readSchema = z.object({ messageId: positiveId.optional() });
export const messageSearchQuery = z.object({ q: z.string().trim().min(2, 'Please type at least 2 characters.').max(100), conversationId: positiveId.optional() });

export const fileListQuery = z.object({
  projectId: positiveId.optional(),
  source: z.enum(['projects', 'chats']).default('projects'),
  search: z.string().trim().max(100).optional(),
});
export const uploadFields = z.object({
  scope: z.enum(['PROJECT', 'TASK', 'CHAT']),
  projectId: positiveId.optional(),
  taskId: positiveId.optional(),
  conversationId: positiveId.optional(),
});
export const searchQuery = z.object({ q: z.string().trim().min(2).max(100) });
export const NOTIFICATION_TYPES = ['ASSIGNMENT', 'DEADLINE', 'ALERT', 'PROJECT', 'CHAT', 'INVITATION', 'ALLOCATION', 'SYSTEM'] as const;
export const notificationQuery = z.object({ unreadOnly: queryFlag, type: z.enum(NOTIFICATION_TYPES).optional() });
