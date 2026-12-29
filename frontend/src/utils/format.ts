import type { OrgRole, Priority, ProjectRole, ProjectStatus, RiskLevel, TaskStatus, WorkloadClass } from '@/types';

export const STATUS_LABEL: Record<TaskStatus, string> = {
  NOT_STARTED: 'To do',
  IN_PROGRESS: 'In progress',
  IN_REVIEW: 'In review',
  COMPLETED: 'Done',
  BLOCKED: 'Blocked',
};

export const PRIORITY_LABEL: Record<Priority, string> = { LOW: 'Low', MEDIUM: 'Medium', HIGH: 'High' };
export const ROLE_LABEL: Record<OrgRole, string> = { ADMIN: 'Administrator', PROJECT_MANAGER: 'Project manager', TEAM_MEMBER: 'Team member' };
export const PROJECT_ROLE_LABEL: Record<ProjectRole | 'ADMIN', string> = { MANAGER: 'Manager', CONTRIBUTOR: 'Contributor', VIEWER: 'Viewer', ADMIN: 'Administrator' };
export const PROJECT_STATUS_LABEL: Record<ProjectStatus, string> = { PLANNING: 'Planning', IN_PROGRESS: 'In progress', COMPLETED: 'Completed', ON_HOLD: 'On hold' };
export const WORKLOAD_LABEL: Record<WorkloadClass, string> = { LOW: 'Low', MODERATE: 'Moderate', HIGH: 'High', CRITICAL: 'Critical' };
export const RISK_LABEL: Record<RiskLevel, string> = { LOW_RISK: 'Low risk', MEDIUM_RISK: 'Medium risk', HIGH_RISK: 'High risk' };

const dateFormat = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const shortDateFormat = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const timeFormat = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' });
const dateTimeFormat = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

/** "2026-11-25" -> "25 Nov 2026" (calendar dates are never shifted by the time zone). */
export function formatDate(iso: string | null | undefined, short = false): string {
  if (!iso) return '';
  const d = new Date(`${iso.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return iso;
  return (short ? shortDateFormat : dateFormat).format(d);
}

export function formatDateTime(value: string | null | undefined): string {
  if (!value) return '';
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? '' : dateTimeFormat.format(d);
}

export function formatTime(value: string): string {
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? '' : timeFormat.format(d);
}

/** "just now", "5 min ago", "3 h ago", "yesterday", or the date. */
export function timeAgo(value: string | null | undefined): string {
  if (!value) return '';
  const then = new Date(value).getTime();
  if (Number.isNaN(then)) return '';
  const seconds = Math.round((Date.now() - then) / 1000);
  if (seconds < 45) return 'just now';
  if (seconds < 3600) return `${Math.max(1, Math.round(seconds / 60))} min ago`;
  if (seconds < 86_400) return `${Math.round(seconds / 3600)} h ago`;
  if (seconds < 172_800) return 'yesterday';
  if (seconds < 604_800) return `${Math.round(seconds / 86_400)} days ago`;
  return dateFormat.format(new Date(then));
}

/** Groups timestamps by calendar day in the person's own time zone. */
export const dayKey = (iso: string) => new Date(iso).toDateString();

/** "Today", "Yesterday" or the written date; used as a separator in chats and notifications. */
export function dayLabel(iso: string): string {
  const date = new Date(iso);
  const today = new Date();
  const yesterday = new Date(today.getTime() - 86_400_000);
  if (date.toDateString() === today.toDateString()) return 'Today';
  if (date.toDateString() === yesterday.toDateString()) return 'Yesterday';
  return new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: date.getFullYear() === today.getFullYear() ? undefined : 'numeric' }).format(date);
}

export function dueLabel(daysLeft: number, completed = false): string {
  if (completed) return 'Completed';
  if (daysLeft < -1) return `Overdue by ${-daysLeft} days`;
  if (daysLeft === -1) return 'Overdue by 1 day';
  if (daysLeft === 0) return 'Due today';
  if (daysLeft === 1) return 'Due tomorrow';
  return `${daysLeft} days left`;
}

export function fileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(bytes < 10 * 1024 ? 1 : 0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  return (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
}

/** One decimal for scores (97.1), no trailing ".0" noise for whole numbers in compact places. */
export const score = (value: number, digits = 1) => value.toFixed(digits);
export const percent = (value: number, digits = 0) => `${value.toFixed(digits)}%`;

export function todayIso(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

export function addDaysIso(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** plural(1, 'task') -> "1 task", plural(3, 'task') -> "3 tasks" */
export function plural(count: number, noun: string, pluralForm = `${noun}s`): string {
  return `${count} ${count === 1 ? noun : pluralForm}`;
}
