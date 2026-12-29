import { useQuery } from '@tanstack/react-query';
import { ListChecks, Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { DueText } from '@/components/data';
import { BlockedBadge, PriorityBadge, StatusBadge } from '@/components/badges';
import { EmptyState, ErrorState, LoadingBlock, PageHeader, Panel, ProgressBar, SegmentedControl, StatTile } from '@/components/ui';
import { useOrg } from '@/contexts/AuthContext';
import { api, errorMessage } from '@/services/api';
import type { Task, TaskStatus } from '@/types';
import { STATUS_LABEL } from '@/utils/format';
import { useTaskMutations } from './api';

type View = 'open' | 'done' | 'all';

/** Every task assigned to the signed-in user, across the projects they belong to. */
export default function MyTasksPage() {
  const { orgId, base } = useOrg();
  const [view, setView] = useState<View>('open');
  const [search, setSearch] = useState('');
  const { progress } = useTaskMutations();
  const query = useQuery({ queryKey: ['org', orgId, 'tasks', 'mine'], queryFn: async () => (await api.get<{ tasks: Task[] }>(`${base}/tasks`, { assignedToMe: true })).tasks });

  const all = query.data ?? [];
  const open = all.filter((t) => !t.isCompleted);
  const rows = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return (query.data ?? [])
      .filter((t) => (view === 'all' ? true : view === 'done' ? t.isCompleted : !t.isCompleted))
      .filter((t) => !needle || t.title.toLowerCase().includes(needle) || t.projectName.toLowerCase().includes(needle))
      .sort((a, b) => Number(a.isCompleted) - Number(b.isCompleted) || (a.deadline < b.deadline ? -1 : a.deadline > b.deadline ? 1 : a.id - b.id));
  }, [query.data, view, search]);

  return (
    <>
      <PageHeader title="My tasks" description="Tasks assigned to you. Change the status here, or open a task for the checklist, files and comments." crumbs={[{ label: 'My tasks' }]} />

      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatTile label="Open" value={open.length} />
        <StatTile label="Due within 7 days" value={open.filter((t) => t.daysLeft >= 0 && t.daysLeft <= 7).length} tone={open.some((t) => t.daysLeft >= 0 && t.daysLeft <= 7) ? 'warn' : undefined} />
        <StatTile label="Overdue" value={open.filter((t) => t.isOverdue).length} tone={open.some((t) => t.isOverdue) ? 'danger' : undefined} />
        <StatTile label="Waiting on another task" value={open.filter((t) => t.blocked).length} />
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <SegmentedControl<View>
          label="Which tasks to show"
          value={view}
          onChange={setView}
          options={[
            { value: 'open', label: `Open (${open.length})` },
            { value: 'done', label: `Done (${all.length - open.length})` },
            { value: 'all', label: 'All' },
          ]}
        />
        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden />
          <input type="search" className="input pl-9" placeholder="Filter by task or project" aria-label="Filter my tasks" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
      </div>

      <Panel flush>
        {query.isLoading && <LoadingBlock label="Loading your tasks" />}
        {query.isError && <ErrorState message={errorMessage(query.error)} onRetry={() => query.refetch()} />}
        {query.data && all.length === 0 && (
          <EmptyState icon={ListChecks} title="Nothing assigned to you yet">
            When a project manager approves you for a task, it appears here and you get a notification.
          </EmptyState>
        )}
        {query.data && all.length > 0 && rows.length === 0 && <p className="px-5 py-10 text-center text-sm text-muted">No task matches this view.</p>}
        {rows.length > 0 && (
          <ul className="divide-y divide-line">
            {rows.map((t) => (
              <li key={t.id} className="grid grid-cols-1 gap-x-5 gap-y-2 px-5 py-3.5 md:grid-cols-[minmax(0,1fr)_9rem_10rem_11rem] md:items-center">
                <div className="min-w-0">
                  <Link to={`/tasks/${t.id}`} className="block truncate text-sm font-medium text-ink hover:text-brand hover:underline">
                    {t.title}
                  </Link>
                  <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
                    <Link to={`/projects/${t.projectId}`} className="truncate hover:text-ink hover:underline">
                      {t.projectName}
                    </Link>
                    <PriorityBadge priority={t.priority} />
                    <BlockedBadge blockedBy={t.blockedBy} />
                  </p>
                </div>
                <DueText deadline={t.deadline} daysLeft={t.daysLeft} completed={t.isCompleted} />
                <div className="flex items-center gap-2">
                  <ProgressBar value={t.progress} tone={t.isCompleted ? 'ok' : 'brand'} label={`Progress of ${t.title}`} />
                  <span className="w-9 text-right text-xs font-medium text-body">{t.progress}%</span>
                </div>
                <div className="flex items-center gap-2">
                  <select
                    className="input h-8 text-[0.8125rem]"
                    aria-label={`Status of ${t.title}`}
                    value={t.isCompleted ? 'COMPLETED' : t.status}
                    disabled={progress.isPending}
                    onChange={(e) => progress.mutate({ taskId: t.id, status: e.target.value as TaskStatus })}
                  >
                    {(['NOT_STARTED', 'IN_PROGRESS', 'IN_REVIEW', 'COMPLETED', 'BLOCKED'] as const).map((s) => (
                      <option key={s} value={s}>
                        {STATUS_LABEL[s]}
                      </option>
                    ))}
                  </select>
                  <span className="sr-only">
                    <StatusBadge status={t.isCompleted ? 'COMPLETED' : t.status} />
                  </span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </>
  );
}
