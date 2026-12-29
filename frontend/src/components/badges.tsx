import clsx from 'clsx';
import { AlertTriangle, ArrowDown, ArrowUp, Lock, Minus } from 'lucide-react';
import type { OrgRole, Priority, ProjectStatus, RiskLevel, TaskStatus, WorkloadClass } from '@/types';
import { PRIORITY_LABEL, PROJECT_STATUS_LABEL, RISK_LABEL, ROLE_LABEL, STATUS_LABEL, WORKLOAD_LABEL } from '@/utils/format';

const NEUTRAL = 'bg-ink/[0.07] text-body';
const BRAND = 'bg-brand-soft text-brand';
const OK = 'bg-ok-soft text-ok';
const WARN = 'bg-warn-soft text-warn';
const DANGER = 'bg-danger-soft text-danger';

export function Chip({ children, tone = 'neutral', className }: { children: React.ReactNode; tone?: 'neutral' | 'brand' | 'ok' | 'warn' | 'danger'; className?: string }) {
  const tones = { neutral: NEUTRAL, brand: BRAND, ok: OK, warn: WARN, danger: DANGER };
  return <span className={clsx('chip', tones[tone], className)}>{children}</span>;
}

const STATUS_TONE: Record<TaskStatus, string> = { NOT_STARTED: NEUTRAL, IN_PROGRESS: BRAND, IN_REVIEW: 'border border-brand/40 text-brand', COMPLETED: OK, BLOCKED: DANGER };

export function StatusBadge({ status }: { status: TaskStatus }) {
  return <span className={clsx('chip', STATUS_TONE[status])}>{STATUS_LABEL[status]}</span>;
}

export function PriorityBadge({ priority }: { priority: Priority }) {
  const Icon = priority === 'HIGH' ? ArrowUp : priority === 'LOW' ? ArrowDown : Minus;
  const tone = priority === 'HIGH' ? 'text-danger' : priority === 'LOW' ? 'text-muted' : 'text-warn';
  return (
    <span className={clsx('inline-flex items-center gap-1 text-xs font-medium', tone)} title={`${PRIORITY_LABEL[priority]} priority`}>
      <Icon className="h-3.5 w-3.5" aria-hidden />
      {PRIORITY_LABEL[priority]}
    </span>
  );
}

export function BlockedBadge({ blockedBy }: { blockedBy: { id: number; title: string }[] }) {
  if (blockedBy.length === 0) return null;
  return (
    <span className={clsx('chip', WARN)} title={`Waiting for: ${blockedBy.map((b) => b.title).join(', ')}`}>
      <Lock className="h-3 w-3" aria-hidden />
      Waiting on {blockedBy.length === 1 ? '1 task' : `${blockedBy.length} tasks`}
    </span>
  );
}

const WORKLOAD_TONE: Record<WorkloadClass, string> = { LOW: OK, MODERATE: WARN, HIGH: DANGER, CRITICAL: 'bg-critical text-white dark:text-canvas' };

export function WorkloadBadge({ classification }: { classification: WorkloadClass }) {
  return <span className={clsx('chip', WORKLOAD_TONE[classification])}>{WORKLOAD_LABEL[classification]}</span>;
}

export const WORKLOAD_BAR: Record<WorkloadClass, string> = { LOW: 'rgb(var(--ok))', MODERATE: 'rgb(var(--warn))', HIGH: 'rgb(var(--danger))', CRITICAL: 'rgb(var(--critical))' };

const RISK_TONE: Record<RiskLevel, string> = { LOW_RISK: OK, MEDIUM_RISK: WARN, HIGH_RISK: DANGER };

export function RiskBadge({ level }: { level: RiskLevel }) {
  return (
    <span className={clsx('chip', RISK_TONE[level])}>
      {level === 'HIGH_RISK' && <AlertTriangle className="h-3 w-3" aria-hidden />}
      {RISK_LABEL[level]}
    </span>
  );
}

export function RoleBadge({ role }: { role: OrgRole }) {
  return <span className={clsx('chip', role === 'ADMIN' ? 'bg-ink text-surface' : role === 'PROJECT_MANAGER' ? BRAND : NEUTRAL)}>{ROLE_LABEL[role]}</span>;
}

const PROJECT_TONE: Record<ProjectStatus, string> = { PLANNING: NEUTRAL, IN_PROGRESS: BRAND, COMPLETED: OK, ON_HOLD: WARN };

export function ProjectStatusBadge({ status }: { status: ProjectStatus }) {
  return <span className={clsx('chip', PROJECT_TONE[status])}>{PROJECT_STATUS_LABEL[status]}</span>;
}

const LABEL_TONES: Record<string, string> = {
  slate: 'bg-slate-100 text-slate-700 dark:bg-slate-700/60 dark:text-slate-100',
  blue: 'bg-blue-100 text-blue-700 dark:bg-blue-900/60 dark:text-blue-100',
  violet: 'bg-violet-100 text-violet-700 dark:bg-violet-900/60 dark:text-violet-100',
  emerald: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/60 dark:text-emerald-100',
  amber: 'bg-amber-100 text-amber-800 dark:bg-amber-900/60 dark:text-amber-100',
  rose: 'bg-rose-100 text-rose-700 dark:bg-rose-900/60 dark:text-rose-100',
  sky: 'bg-sky-100 text-sky-700 dark:bg-sky-900/60 dark:text-sky-100',
  teal: 'bg-teal-100 text-teal-700 dark:bg-teal-900/60 dark:text-teal-100',
  orange: 'bg-orange-100 text-orange-700 dark:bg-orange-900/60 dark:text-orange-100',
  pink: 'bg-pink-100 text-pink-700 dark:bg-pink-900/60 dark:text-pink-100',
};
export const LABEL_COLORS = Object.keys(LABEL_TONES);

export function LabelChip({ name, color }: { name: string; color: string }) {
  return <span className={clsx('chip', LABEL_TONES[color] ?? LABEL_TONES.slate)}>{name}</span>;
}

export function SkillChip({ name, level, met }: { name: string; level?: number; met?: boolean }) {
  return (
    <span className={clsx('chip border', met === false ? 'border-danger/40 text-danger' : 'border-line-strong text-body')}>
      {name}
      {level !== undefined && <span className="text-muted">L{level}</span>}
    </span>
  );
}
