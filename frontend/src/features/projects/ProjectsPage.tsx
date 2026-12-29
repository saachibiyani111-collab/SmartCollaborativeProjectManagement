import { FolderKanban, Plus, Search } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ProjectStatusBadge } from '@/components/badges';
import { EmptyState, ErrorState, LoadingBlock, PageHeader, Panel, ProgressBar } from '@/components/ui';
import { useOrg } from '@/contexts/AuthContext';
import { useDebounce } from '@/hooks/useDebounce';
import { useProjects, useWorkspaces } from '@/hooks/queries';
import { errorMessage } from '@/services/api';
import type { ProjectStatus } from '@/types';
import { PROJECT_STATUS_LABEL, dueLabel, formatDate, plural } from '@/utils/format';
import { ProjectFormModal } from './ProjectFormModal';

export default function ProjectsPage() {
  const { isManager, workspaceId } = useOrg();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<ProjectStatus | ''>('');
  const [creating, setCreating] = useState(false);
  const term = useDebounce(search.trim(), 250);
  const workspaces = useWorkspaces();
  const projects = useProjects({ workspaceId, status, search: term });
  const workspace = workspaces.data?.find((w) => w.id === workspaceId);

  // "/projects?new=1" opens the form directly (used by the dashboard's empty state).
  useEffect(() => {
    if (params.get('new') === '1' && isManager) {
      setCreating(true);
      setParams({}, { replace: true });
    }
  }, [params, setParams, isManager]);

  const list = projects.data ?? [];
  const filtering = term !== '' || status !== '';

  return (
    <>
      <PageHeader
        title="Projects"
        description={workspace ? `Projects in the workspace ${workspace.name}. Switch workspace in the top bar to see others.` : 'Every project you can open, across all workspaces.'}
        crumbs={[{ label: 'Projects' }]}
        actions={
          isManager && (
            <button type="button" className="btn-primary" onClick={() => setCreating(true)}>
              <Plus className="h-4 w-4" /> New project
            </button>
          )
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden />
          <input type="search" className="input pl-9" placeholder="Search by name or description" aria-label="Search projects" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <select className="input w-auto" aria-label="Filter by status" value={status} onChange={(e) => setStatus(e.target.value as ProjectStatus | '')}>
          <option value="">Any status</option>
          {(['PLANNING', 'IN_PROGRESS', 'ON_HOLD', 'COMPLETED'] as const).map((s) => (
            <option key={s} value={s}>
              {PROJECT_STATUS_LABEL[s]}
            </option>
          ))}
        </select>
      </div>

      <Panel flush>
        {projects.isLoading && <LoadingBlock label="Loading projects" />}
        {projects.isError && <ErrorState message={errorMessage(projects.error)} onRetry={() => projects.refetch()} />}
        {projects.data && list.length === 0 && (
          <EmptyState
            icon={FolderKanban}
            title={filtering ? 'No project matches these filters' : 'No projects yet'}
            action={
              !filtering && isManager ? (
                <button type="button" className="btn-primary" onClick={() => setCreating(true)}>
                  <Plus className="h-4 w-4" /> New project
                </button>
              ) : undefined
            }
          >
            {filtering ? 'Clear the search or choose another status.' : isManager ? 'Create the first project, then add tasks and a team.' : 'You will see a project here as soon as a project manager adds you to its team.'}
          </EmptyState>
        )}
        {list.length > 0 && (
          <ul className="divide-y divide-line">
            {list.map((p) => {
              const daysLeft = Math.round((Date.parse(`${p.deadline}T00:00:00Z`) - Date.parse(`${new Date().toISOString().slice(0, 10)}T00:00:00Z`)) / 86_400_000);
              return (
                <li key={p.id} className="grid grid-cols-1 gap-x-6 gap-y-3 px-5 py-4 md:grid-cols-[minmax(0,5fr)_minmax(0,4fr)_minmax(0,3fr)] md:items-center">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link to={`/projects/${p.id}`} className="min-w-0 truncate text-[0.9375rem] font-semibold text-ink hover:text-brand hover:underline">
                        {p.name}
                      </Link>
                      <ProjectStatusBadge status={p.status} />
                    </div>
                    {p.description && <p className="mt-1 line-clamp-2 text-[0.8125rem] text-muted">{p.description}</p>}
                    <p className="mt-1.5 text-xs text-muted">
                      Managed by {p.managerName ?? 'nobody'}, {plural(p.memberCount, 'member')}
                    </p>
                  </div>
                  <div>
                    <div className="flex items-center gap-3">
                      <ProgressBar value={p.stats.progress} tone={p.status === 'COMPLETED' ? 'ok' : 'brand'} label={`Progress of ${p.name}`} />
                      <span className="w-10 shrink-0 text-right text-sm font-semibold text-ink">{Math.round(p.stats.progress)}%</span>
                    </div>
                    <p className="mt-1.5 text-xs text-muted">
                      {p.stats.completedTasks} of {plural(p.stats.totalTasks, 'task')} done
                      {p.stats.overdueTasks > 0 && <span className="font-medium text-danger">, {p.stats.overdueTasks} overdue</span>}
                      {p.stats.unassignedTasks > 0 && <span>, {p.stats.unassignedTasks} unassigned</span>}
                    </p>
                  </div>
                  <div className="flex items-center justify-between gap-3 md:justify-end">
                    <div className="md:text-right">
                      <p className="text-sm text-ink">{formatDate(p.deadline)}</p>
                      <p className={`text-xs ${p.status !== 'COMPLETED' && daysLeft < 0 ? 'font-medium text-danger' : 'text-muted'}`}>{p.status === 'COMPLETED' ? 'Completed' : dueLabel(daysLeft)}</p>
                    </div>
                    <Link to={`/projects/${p.id}/board`} className="btn-secondary btn-sm">
                      Board
                    </Link>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Panel>

      <ProjectFormModal open={creating} onClose={() => setCreating(false)} onSaved={(project) => navigate(`/projects/${project.id}`)} />
    </>
  );
}
