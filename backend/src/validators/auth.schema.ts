import { z } from 'zod';
import { emailField, optionalText, orgRole, positiveId, idList } from './common';

export const registerSchema = z.object({
  fullName: z.string().trim().min(2, 'Please enter your full name.').max(100),
  email: emailField,
  password: z.string().min(8, 'Password must be at least 8 characters long.').max(72),
  organizationName: z.string().trim().min(2, 'Organization name must have at least 2 characters.').max(120).optional().or(z.literal('').transform(() => undefined)),
  inviteToken: z.string().min(20).max(200).optional(),
});

export const loginSchema = z.object({
  identifier: z.string().trim().min(1, 'Please enter your e-mail address or username.').max(100),
  password: z.string().min(1, 'Please enter your password.').max(200),
});

export const forgotPasswordSchema = z.object({ email: emailField });

export const resetPasswordSchema = z.object({
  token: z.string().min(20).max(200),
  password: z.string().min(8, 'Password must be at least 8 characters long.').max(72),
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Please enter your current password.').max(200),
  newPassword: z.string().min(8, 'Password must be at least 8 characters long.').max(72),
});

export const profileSchema = z.object({
  fullName: z.string().trim().min(2).max(100).optional(),
  jobTitle: optionalText(100),
  bio: optionalText(500),
  avatarColor: z.enum(['slate', 'indigo', 'emerald', 'rose', 'amber', 'sky', 'violet', 'teal', 'orange', 'pink', 'cyan']).optional(),
  isAvailable: z.boolean().optional(),
  weeklyCapacityHours: z.coerce.number().min(10).max(80).optional(),
});

export const preferencesSchema = z.object({
  taskAssignments: z.boolean(),
  deadlineReminders: z.boolean(),
  riskAlerts: z.boolean(),
  projectUpdates: z.boolean(),
  chatMessages: z.boolean(),
  invitations: z.boolean(),
  allocationDecisions: z.boolean(),
});

export const organizationSchema = z.object({
  name: z.string().trim().min(2, 'Organization name must have at least 2 characters.').max(120),
  description: optionalText(2000),
});

export const organizationPatchSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  description: optionalText(2000),
  website: z.string().trim().max(255).url('Please enter a valid web address (https://...).').nullish().or(z.literal('').transform(() => null)),
});

export const memberPatchSchema = z
  .object({ role: orgRole.optional(), isActive: z.boolean().optional() })
  .refine((v) => v.role !== undefined || v.isActive !== undefined, 'Nothing to change.');

export const workspaceSchema = z.object({
  name: z.string().trim().min(2, 'Workspace name must have at least 2 characters.').max(100),
  description: optionalText(500),
  memberIds: idList.optional(),
});

export const workspacePatchSchema = z.object({ name: z.string().trim().min(2).max(100).optional(), description: optionalText(500) });
export const workspaceMembersSchema = z.object({ userIds: idList });

export const invitationSchema = z.object({ email: emailField, role: orgRole.default('TEAM_MEMBER'), workspaceId: positiveId.nullish() });

export const memberSkillSchema = z.object({
  name: z.string().trim().min(1, 'Please enter a skill name.').max(50),
  category: optionalText(50),
  level: z.coerce.number().int().min(1, 'Level must be between 1 and 5.').max(5, 'Level must be between 1 and 5.'),
});

export const availabilitySchema = z.object({ isAvailable: z.boolean() });
export const platformUserSchema = z.object({ isActive: z.boolean() });
