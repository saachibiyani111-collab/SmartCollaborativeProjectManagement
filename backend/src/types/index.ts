/** Shared backend types. */
import type { Priority, TaskStatus } from '../domain/types';

export type OrgRole = 'ADMIN' | 'PROJECT_MANAGER' | 'TEAM_MEMBER';
export type ProjectRole = 'MANAGER' | 'CONTRIBUTOR' | 'VIEWER';
export type ProjectStatus = 'PLANNING' | 'IN_PROGRESS' | 'COMPLETED' | 'ON_HOLD';

export const ORG_ROLES: OrgRole[] = ['ADMIN', 'PROJECT_MANAGER', 'TEAM_MEMBER'];
export const PROJECT_ROLES: ProjectRole[] = ['MANAGER', 'CONTRIBUTOR', 'VIEWER'];
export const PROJECT_STATUSES: ProjectStatus[] = ['PLANNING', 'IN_PROGRESS', 'COMPLETED', 'ON_HOLD'];
export const PRIORITIES: Priority[] = ['LOW', 'MEDIUM', 'HIGH'];

export const ROLE_LABEL: Record<OrgRole, string> = {
  ADMIN: 'Administrator',
  PROJECT_MANAGER: 'Project Manager',
  TEAM_MEMBER: 'Team Member',
};

export interface SessionUser {
  id: number;
  username: string;
  fullName: string;
  email: string;
  jobTitle: string | null;
  bio: string | null;
  avatarColor: string | null;
  isAvailable: boolean;
  isPlatformAdmin: boolean;
  weeklyCapacityHours: number;
}

export interface AuthContext {
  sessionId: number;
  user: SessionUser;
}

export interface OrgContext {
  id: number;
  name: string;
  role: OrgRole;
}

export interface ProjectRow {
  id: number;
  organizationId: number;
  workspaceId: number;
  name: string;
  description: string | null;
  startDate: string;
  deadline: string;
  status: ProjectStatus;
  managerId: number;
  managerName: string | null;
  createdAt: Date;
}

export interface ProjectAccess {
  canView: boolean;
  canContribute: boolean;
  canManage: boolean;
  projectRole: ProjectRole | 'ADMIN' | null;
}

export interface ProjectContext {
  project: ProjectRow;
  access: ProjectAccess;
}

export interface TaskRow {
  id: number;
  projectId: number;
  title: string;
  description: string | null;
  priority: Priority;
  complexity: number;
  estimatedHours: number;
  progress: number;
  status: TaskStatus;
  deadline: string;
  assignedUserId: number | null;
  assignedUserName: string | null;
  position: number;
  createdBy: number | null;
  createdAt: Date;
  updatedAt: Date | null;
  completedAt: Date | null;
}
