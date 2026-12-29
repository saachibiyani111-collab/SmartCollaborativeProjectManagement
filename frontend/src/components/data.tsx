/**
 * Small data displays shared by dashboards and detail pages: a part-to-whole bar with its list,
 * workload meters, task lines, due dates and the activity feed.
 */
import clsx from 'clsx';
import { CalendarClock } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { Activity, Priority, TaskStatus, WorkloadClass } from '@/types';
import { dueLabel, formatDate, timeAgo } from '@/utils/format';
import { PriorityBadge, StatusBadge, WorkloadBadge } from './badges';
import { Avatar, ProgressBar } from './ui';

// ---------------------------------------------------------------- part-to-whole
export interface Part {
  key: string;
  label: string;
  value: number;
  /** Tailwind background class of the block and its swatch. */
  color: string;
  to?: string;
}

/** A thin segmented bar above the list that carries the names and figures. */
export function Breakdown({ parts, total, unit }: { parts: Part[]; total?: number; unit: string }) {
  const sum = total ?? parts.reduce((s, p) => s + p.value, 0);
  const summary = parts.map((p) => `${p.label} ${p.value}`).join(', ');
  return (
    <div>
      <div className="flex h-2 w-full gap-[2px] overflow-hidden rounded-full" role="img" aria-label={`${sum} ${unit}: ${summary}`}>
        {sum === 0 ? <div className="h-full flex-1 bg-ink/10" /> : parts.map((p) => (p.value > 0 ? <div key={p.key} className={clsx('h-full', p.color)} style={{ width: `${(p.value / sum) * 100}%` }} title={`${p.label}: ${p.value}`} /> : null))}
      </div>
      <ul className="mt-3 divide-y divide-line">
        {parts.map((p) => {
          const row = (
            <>
              <span className={clsx('h-2.5 w-2.5 shrink-0 rounded-sm', p.color)} aria-hidden />
              <span className="min-w-0 flex-1 truncate text-sm text-body">{p.label}</span>
              <span className="text-sm font-semibold text-ink">{p.value}</span>
              <span className="w-10 text-right text-xs text-muted">{sum > 0 ? `${Math.round((p.value / sum) * 100)}%` : '0%'}</span>
            </>
          );
          return (
            <li key={p.key}>
              {p.to ? (
                <Link to={p.to} className="-mx-2 flex items-center gap-2.5 rounded px-2 py-2 hover:bg-ink/5">
                  {row}
                </Link>
              ) : (
                <div className="flex items-center gap-2.5 py-2">{row}</div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export const STATUS_PART_COLOR: Record<TaskStatus, string> = {
  NOT_STARTED: 'bg-line-strong',
  IN_PROGRESS: 'bg-brand',
  IN_REVIEW: 'bg-brand/50',
  BLOCKED: 'bg-danger',
  COMPLETED: 'bg-ok',
};

// ---------------------------------------------------------------- workload meter
const METER_FILL: Record<WorkloadClass, string> = { LOW: 'bg-ok', MODERATE: 'bg-warn', HIGH: 'bg-danger', CRITICAL: 'bg-critical' };
const METER_TRACK: Record<WorkloadClass, string> = { LOW: 'bg-ok/15', MODERATE: 'bg-warn/15', HIGH: 'bg-danger/15', CRITICAL: 'bg-critical/15' };

/** Effective workload against 100%. The fill colour and the badge both carry the classification. */
export function WorkloadMeter({ score, classification, size = 'md' }: { score: number; classification: WorkloadClass; size?: 'sm' | 'md' }) {
  return (
    <div
      className={clsx('w-full overflow-hidden rounded-full', size === 'sm' ? 'h-1.5' : 'h-2', METER_TRACK[classification])}
      role="meter"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(score)}
      aria-label={`Effective workload ${score.toFixed(1)}%`}
    >
      <div className={clsx('h-full rounded-full', METER_FILL[classification])} style={{ width: `${Math.min(100, Math.max(0, score))}%` }} />
    </div>
  );
}

export function WorkloadRow({ name, color, score, classification, activeTaskCount, available, to }: { name: string; color?: string | null; score: number; classification: WorkloadClass; activeTaskCount: number; available: boolean; to?: string }) {
  const body = (
    <>
      <Avatar name={name} color={color} size="sm" />
      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between gap-3">
          <span className="truncate text-sm font-medium text-ink">
            {name}
            {!available && <span className="ml-2 text-xs font-normal text-muted">Unavailable</span>}
          </span>
          <span className="flex shrink-0 items-center gap-2">
            <span className="text-sm font-semibold text-ink">{score.toFixed(1)}%</span>
            <WorkloadBadge classification={classification} />
          </span>
        </div>
        <div className="mt-1.5 flex items-center gap-3">
          <WorkloadMeter score={score} classification={classification} size="sm" />
          <span className="w-16 shrink-0 text-right text-xs text-muted">{activeTaskCount === 1 ? '1 task' : `${activeTaskCount} tasks`}</span>
        </div>
      </div>
    </>
  );
  return to ? (
    <Link to={to} className="-mx-2 flex items-center gap-3 rounded-control px-2 py-2.5 hover:bg-ink/5">
      {body}
    </Link>
  ) : (
    <div className="flex items-center gap-3 py-2.5">{body}</div>
  );
}

// ---------------------------------------------------------------- tasks
export function DueText({ deadline, daysLeft, completed = false, className }: { deadline: string; daysLeft: number; completed?: boolean; className?: string }) {
  const tone = completed ? 'text-muted' : daysLeft < 0 ? 'text-danger' : daysLeft <= 2 ? 'text-warn' : 'text-muted';
  return (
    <span className={clsx('inline-flex items-center gap-1 whitespace-nowrap text-xs font-medium', tone, className)} title={`Deadline ${formatDate(deadline)}`}>
      <CalendarClock className="h-3.5 w-3.5" aria-hidden />
      {completed ? formatDate(deadline, true) : dueLabel(daysLeft)}
    </span>
  );
}

export interface TaskLineData {
  id: number;
  title: string;
  projectName: string;
  priority: Priority;
  status: TaskStatus;
  progress: number;
  deadline: string;
  daysLeft: number;
  assignedUserName: string | null;
}

/** One task in a list: title and status on the first row, context, due date and progress on the second. */
export function TaskLine({ task, showAssignee = false, compact = false }: { task: TaskLineData; showAssignee?: boolean; compact?: boolean }) {
  const done = task.status === 'COMPLETED';
  return (
    <li className="px-5 py-3">
      <div className="flex items-center justify-between gap-3">
        <Link to={`/tasks/${task.id}`} className="min-w-0 truncate text-sm font-medium text-ink hover:text-brand hover:underline">
          {task.title}
        </Link>
        <StatusBadge status={task.status} />
      </div>
      <div className="mt-1.5 flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5">
        <p className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
          <span className="truncate">{task.projectName}</span>
          <PriorityBadge priority={task.priority} />
          {showAssignee && <span>{task.assignedUserName ?? 'Unassigned'}</span>}
        </p>
        <div className="flex items-center gap-3">
          <DueText deadline={task.deadline} daysLeft={task.daysLeft} completed={done} />
          {compact ? (
            <span className="w-9 text-right text-xs font-medium text-body">{task.progress}%</span>
          ) : (
            <div className="flex w-32 items-center gap-2">
              <ProgressBar value={task.progress} tone={done ? 'ok' : 'brand'} label={`Progress of ${task.title}`} />
              <span className="w-9 text-right text-xs font-medium text-body">{task.progress}%</span>
            </div>
          )}
        </div>
      </div>
    </li>
  );
}

// ---------------------------------------------------------------- activity
export function ActivityFeed({ items, empty = 'Nothing has happened here yet.' }: { items: Activity[]; empty?: string }) {
  if (items.length === 0) return <p className="px-5 py-8 text-center text-sm text-muted">{empty}</p>;
  return (
    <ol className="divide-y divide-line">
      {items.map((a) => (
        <li key={a.id} className="flex items-start gap-3 px-5 py-3">
          <Avatar name={a.actorName ?? 'System'} color={a.actorColor} size="sm" />
          <div className="min-w-0 flex-1">
            <p className="text-sm text-body">
              {a.taskId ? (
                <Link to={`/tasks/${a.taskId}`} className="hover:text-brand hover:underline">
                  {a.summary}
                </Link>
              ) : a.projectId ? (
                <Link to={`/projects/${a.projectId}`} className="hover:text-brand hover:underline">
                  {a.summary}
                </Link>
              ) : (
                a.summary
              )}
            </p>
            <p className="mt-0.5 text-xs text-muted">
              {a.projectName ? `${a.projectName}, ` : ''}
              {timeAgo(a.createdAt)}
            </p>
          </div>
        </li>
      ))}
    </ol>
  );
}
