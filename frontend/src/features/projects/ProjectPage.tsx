/**
 * One project: overview, board, task list, team and activity.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import clsx from 'clsx';
import { MessageSquare, MoreHorizontal, Pencil, Plus, Search, Trash2, UserMinus, UserPlus } from 'lucide-react';
import { Suspense, lazy, useMemo, useState } from 'react';
import { Link, NavLink, useNavigate, useParams } from 'react-router-dom';
import { Popover, MenuItem } from '@/components/Menu';
import { ConfirmDialog, Modal } from '@/components/Modal';
import { ActivityFeed, Breakdown, DueText, STATUS_PART_COLOR } from '@/components/data';
import { BlockedBadge, Chip, PriorityBadge, ProjectStatusBadge, RoleBadge, SkillChip, StatusBadge } from '@/components/badges';
import { Avatar, EmptyState, ErrorState, Field, LoadingBlock, PageHeader, Panel, ProgressBar, ScrollX, StatTile } from '@/components/ui';
import { useOrg } from '@/contexts/AuthContext';
import { useRealtime } from '@/contexts/RealtimeContext';
import { useToast } from '@/contexts/ToastContext';
import { useOrgMembers } from '@/hooks/queries';
import { ApiError, api, errorMessage } from '@/services/api';
import type { Activity, Priority, ProjectMember, ProjectOverview, ProjectRole, Task, TaskStatus } from '@/types';
import { PRIORITY_LABEL, PROJECT_ROLE_LABEL, STATUS_LABEL, dueLabel, formatDate, plural } from '@/utils/format';
import { NotFoundInApp } from '@/pages/StatusPages';
import { KanbanBoard } from '../kanban/KanbanBoard';
import { TaskFormModal } from '../tasks/TaskFormModal';
import { useProjectTasks } from '../tasks/api';
import { ProjectFormModal } from './ProjectFormModal';

const ProjectFiles = lazy(() => import('../files/ProjectFiles'));
const ProjectGithub = lazy(() => import('../github/ProjectGithub'));

type TabId = 'overview' | 'board' | 'tasks' | 'team' | 'files' | 'activity' | 'github';
const TABS: { id: TabId; label: string }[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'board', label: 'Board' },
  { id: 'tasks', label: 'Tasks' },
  { id: 'team', label: 'Team' },
  { id: 'files', label: 'Files' },
  { id: 'activity', label: 'Activity' },
  { id: 'github', label: 'GitHub' },
];

export function useProjectOverview(projectId: number) {
  const { orgId, base } = useOrg();
  return useQuery({
    queryKey: ['org', orgId, 'project', projectId, 'overview'],
    queryFn: () => api.get<ProjectOverview>(`${base}/projects/${projectId}`),
    enabled: Number.isInteger(projectId) && projectId > 0,
  });
}

// ---------------------------------------------------------------- overview tab
function OverviewTab({ data }: { data: ProjectOverview }) {
  const { project, stats, members, tasksByStatus, tasksByPriority, upcomingTasks, today } = data;
  const daysLeft = Math.round((Date.parse(`${project.deadline}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000);
  const priorityColor: Record<Priority, string> = { HIGH: 'bg-danger', MEDIUM: 'bg-warn', LOW: 'bg-line-strong' };
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatTile label="Progress" value={`${Math.round(stats.progress)}%`} hint={`${stats.completedTasks} of ${plural(stats.totalTasks, 'task')} done`} />
        <StatTile label="Deadline" value={formatDate(project.deadline, true)} hint={project.status === 'COMPLETED' ? 'Project completed' : dueLabel(daysLeft)} tone={project.status !== 'COMPLETED' && daysLeft < 0 ? 'danger' : undefined} />
        <StatTile label="Overdue tasks" value={stats.overdueTasks} tone={stats.overdueTasks > 0 ? 'danger' : undefined} />
        <StatTile label="Unassigned tasks" value={stats.unassignedTasks} tone={stats.unassignedTasks > 0 ? 'warn' : undefined} to={data.access.canManage && stats.unassignedTasks > 0 ? '/allocation' : undefined} />
      </div>

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
        <div className="space-y-6 lg:col-span-7">
          <Panel title="About this project">
            <p className="whitespace-pre-line text-sm leading-relaxed text-body">{project.description || 'No description yet.'}</p>
            <dl className="mt-4 grid grid-cols-2 gap-x-6 gap-y-3 text-sm sm:grid-cols-4">
              <div>
                <dt className="text-xs text-muted">Workspace</dt>
                <dd className="font-medium text-ink">{project.workspaceName ?? 'None'}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted">Manager</dt>
                <dd className="font-medium text-ink">{project.managerName ?? 'None'}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted">Start</dt>
                <dd className="font-medium text-ink">{formatDate(project.startDate)}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted">Deadline</dt>
                <dd className="font-medium text-ink">{formatDate(project.deadline)}</dd>
              </div>
            </dl>
          </Panel>
          <Panel
            title="Next deadlines"
            actions={
              <Link to={`/projects/${project.id}/tasks`} className="link text-[0.8125rem]">
                All tasks
              </Link>
            }
            flush
          >
            {upcomingTasks.length === 0 ? (
              <p className="px-5 py-8 text-center text-sm text-muted">{stats.totalTasks === 0 ? 'This project has no tasks yet.' : 'Every task is done.'}</p>
            ) : (
              <ul className="divide-y divide-line">
                {upcomingTasks.map((t) => {
                  const left = Math.round((Date.parse(`${t.deadline}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000);
                  return (
                    <li key={t.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-5 py-3">
                      <div className="min-w-0">
                        <Link to={`/tasks/${t.id}`} className="block truncate text-sm font-medium text-ink hover:text-brand hover:underline">
                          {t.title}
                        </Link>
                        <p className="mt-0.5 flex items-center gap-3 text-xs text-muted">
                          <PriorityBadge priority={t.priority} />
                          {t.assignedUserName ?? 'Unassigned'}
                        </p>
                      </div>
                      <div className="flex items-center gap-3">
                        <DueText deadline={t.deadline} daysLeft={left} />
                        <span className="w-9 text-right text-xs font-medium text-body">{t.progress}%</span>
                        <StatusBadge status={t.status} />
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </Panel>
        </div>

        <div className="space-y-6 lg:col-span-5">
          <Panel title="Tasks by status">
            <Breakdown unit="tasks" parts={(['NOT_STARTED', 'IN_PROGRESS', 'IN_REVIEW', 'BLOCKED', 'COMPLETED'] as TaskStatus[]).map((s) => ({ key: s, label: STATUS_LABEL[s], value: tasksByStatus[s] ?? 0, color: STATUS_PART_COLOR[s] }))} />
          </Panel>
          <Panel title="Tasks by priority">
            <Breakdown unit="tasks" parts={(['HIGH', 'MEDIUM', 'LOW'] as Priority[]).map((p) => ({ key: p, label: PRIORITY_LABEL[p], value: tasksByPriority[p] ?? 0, color: priorityColor[p] }))} />
          </Panel>
          <Panel
            title="Team"
            actions={
              <Link to={`/projects/${project.id}/team`} className="link text-[0.8125rem]">
                {plural(members.length, 'member')}
              </Link>
            }
          >
            <ul className="flex flex-wrap gap-2">
              {members.slice(0, 12).map((m) => (
                <li key={m.id} title={`${m.fullName}, ${PROJECT_ROLE_LABEL[m.projectRole]}`}>
                  <Avatar name={m.fullName} color={m.avatarColor} />
                  <span className="sr-only">{m.fullName}</span>
                </li>
              ))}
            </ul>
          </Panel>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- tasks tab
function TasksTab({ tasks, canManage, onAdd }: { tasks: Task[]; canManage: boolean; onAdd: () => void }) {
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<TaskStatus | ''>('');
  const [assignee, setAssignee] = useState('');
  const people = useMemo(() => [...new Map(tasks.filter((t) => t.assignedUserId).map((t) => [t.assignedUserId as number, t.assignedUserName as string])).entries()], [tasks]);
  const rows = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return tasks
      .filter((t) => (!needle || t.title.toLowerCase().includes(needle)) && (!status || (status === 'COMPLETED' ? t.isCompleted : !t.isCompleted && t.status === status)))
      .filter((t) => (assignee === '' ? true : assignee === 'none' ? t.assignedUserId === null : t.assignedUserId === Number(assignee)))
      .sort((a, b) => Number(a.isCompleted) - Number(b.isCompleted) || (a.deadline < b.deadline ? -1 : a.deadline > b.deadline ? 1 : a.id - b.id));
  }, [tasks, search, status, assignee]);

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden />
          <input type="search" className="input pl-9" placeholder="Filter by title" aria-label="Filter tasks by title" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <select className="input w-auto" aria-label="Filter by status" value={status} onChange={(e) => setStatus(e.target.value as TaskStatus | '')}>
          <option value="">Any status</option>
          {(['NOT_STARTED', 'IN_PROGRESS', 'IN_REVIEW', 'BLOCKED', 'COMPLETED'] as const).map((s) => (
            <option key={s} value={s}>
              {STATUS_LABEL[s]}
            </option>
          ))}
        </select>
        <select className="input w-auto" aria-label="Filter by assignee" value={assignee} onChange={(e) => setAssignee(e.target.value)}>
          <option value="">Anyone</option>
          <option value="none">Unassigned</option>
          {people.map(([id, name]) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </select>
      </div>
      <Panel flush>
        {tasks.length === 0 ? (
          <EmptyState
            title="No tasks yet"
            action={
              canManage ? (
                <button type="button" className="btn-primary" onClick={onAdd}>
                  <Plus className="h-4 w-4" /> New task
                </button>
              ) : undefined
            }
          >
            {canManage ? 'Add the first task with its required skills, effort and deadline.' : 'The project manager has not added tasks yet.'}
          </EmptyState>
        ) : rows.length === 0 ? (
          <p className="px-5 py-10 text-center text-sm text-muted">No task matches these filters.</p>
        ) : (
          <ScrollX label="Tasks of this project">
            <table className="w-full min-w-[52rem] border-collapse">
              <thead>
                <tr>
                  <th className="table-head">Task</th>
                  <th className="table-head">Status</th>
                  <th className="table-head">Assignee</th>
                  <th className="table-head">Progress</th>
                  <th className="table-head">Deadline</th>
                  <th className="table-head">Required skills</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((t) => (
                  <tr key={t.id} className="hover:bg-ink/[0.02]">
                    <td className="table-cell max-w-[20rem]">
                      <Link to={`/tasks/${t.id}`} className="block truncate text-sm font-medium text-ink hover:text-brand hover:underline">
                        {t.title}
                      </Link>
                      <div className="mt-1 flex flex-wrap items-center gap-2">
                        <PriorityBadge priority={t.priority} />
                        <BlockedBadge blockedBy={t.blockedBy} />
                      </div>
                    </td>
                    <td className="table-cell">
                      <StatusBadge status={t.isCompleted ? 'COMPLETED' : t.status} />
                    </td>
                    <td className="table-cell whitespace-nowrap text-sm">{t.assignedUserName ?? <span className="text-muted">Unassigned</span>}</td>
                    <td className="table-cell">
                      <div className="flex w-28 items-center gap-2">
                        <ProgressBar value={t.progress} tone={t.isCompleted ? 'ok' : 'brand'} label={`Progress of ${t.title}`} />
                        <span className="w-9 text-right text-xs font-medium text-body">{t.progress}%</span>
                      </div>
                    </td>
                    <td className="table-cell">
                      <DueText deadline={t.deadline} daysLeft={t.daysLeft} completed={t.isCompleted} />
                    </td>
                    <td className="table-cell">
                      <div className="flex max-w-[16rem] flex-wrap gap-1">{t.requiredSkills.length === 0 ? <span className="text-xs text-muted">None</span> : t.requiredSkills.map((s) => <SkillChip key={s.skillId} name={s.name} level={s.level} />)}</div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </ScrollX>
        )}
      </Panel>
    </>
  );
}

// ---------------------------------------------------------------- team tab
function TeamTab({ projectId, members, canManage, managerId }: { projectId: number; members: ProjectMember[]; canManage: boolean; managerId: number }) {
  const { orgId, base } = useOrg();
  const { isOnline } = useRealtime();
  const toast = useToast();
  const queryClient = useQueryClient();
  const orgMembers = useOrgMembers();
  const [adding, setAdding] = useState(false);
  const [userId, setUserId] = useState('');
  const [role, setRole] = useState<ProjectRole>('CONTRIBUTOR');
  const [removing, setRemoving] = useState<ProjectMember | null>(null);

  const refresh = () => {
    for (const area of ['project', 'projects', 'tasks', 'analytics', 'allocation', 'conversations']) void queryClient.invalidateQueries({ queryKey: ['org', orgId, area] });
  };
  const add = useMutation({
    mutationFn: () => api.post(`${base}/projects/${projectId}/members`, { userId: Number(userId), role }),
    onSuccess: () => {
      refresh();
      toast.success('Member added to the project.');
      setAdding(false);
      setUserId('');
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const remove = useMutation({
    mutationFn: (member: ProjectMember) => api.del<{ unassignedTasks: number }>(`${base}/projects/${projectId}/members/${member.id}`),
    onSuccess: (result, member) => {
      refresh();
      toast.success(result.unassignedTasks > 0 ? `${member.fullName} was removed. ${plural(result.unassignedTasks, 'open task')} became unassigned.` : `${member.fullName} was removed from the project.`);
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const inProject = new Set(members.map((m) => m.id));
  const available = (orgMembers.data ?? []).filter((m) => m.isActive && !inProject.has(m.id));
  const chosen = available.find((m) => m.id === Number(userId));

  return (
    <>
      <Panel
        title={plural(members.length, 'member')}
        description="Contributors can update their own tasks, comment and upload files. Viewers can only read."
        actions={
          canManage && (
            <button type="button" className="btn-secondary btn-sm" onClick={() => setAdding(true)}>
              <UserPlus className="h-4 w-4" /> Add member
            </button>
          )
        }
        flush
      >
        <ul className="divide-y divide-line">
          {members.map((m) => (
            <li key={m.id} className="flex flex-wrap items-center gap-3 px-5 py-3">
              <Avatar name={m.fullName} color={m.avatarColor} online={isOnline(m.id)} />
              <div className="min-w-0 flex-1">
                <Link to={`/team/${m.id}`} className="block truncate text-sm font-medium text-ink hover:text-brand hover:underline">
                  {m.fullName}
                </Link>
                <p className="truncate text-xs text-muted">
                  {m.jobTitle ?? m.email}
                  {!m.isAvailable && ', unavailable'}
                </p>
              </div>
              <RoleBadge role={m.orgRole} />
              <Chip tone={m.projectRole === 'MANAGER' ? 'brand' : 'neutral'}>{PROJECT_ROLE_LABEL[m.projectRole]} in this project</Chip>
              {canManage && m.id !== managerId && (
                <button type="button" className="btn-icon" onClick={() => setRemoving(m)} aria-label={`Remove ${m.fullName} from the project`}>
                  <UserMinus className="h-4 w-4" />
                </button>
              )}
            </li>
          ))}
        </ul>
      </Panel>

      <Modal
        open={adding}
        onClose={() => setAdding(false)}
        title="Add a member to the project"
        size="sm"
        footer={
          <>
            <button type="button" className="btn-secondary" onClick={() => setAdding(false)}>
              Cancel
            </button>
            <button type="button" className="btn-primary" disabled={!userId || add.isPending} onClick={() => add.mutate()}>
              Add member
            </button>
          </>
        }
      >
        <div className="space-y-4">
          {available.length === 0 && !orgMembers.isLoading ? (
            <p className="text-sm text-muted">Everyone in the organization is already on this project. Invite more people from Settings, Members.</p>
          ) : (
            <>
              <Field label="Person" required>
                {(props) => (
                  <select {...props} className="input" value={userId} onChange={(e) => setUserId(e.target.value)} data-autofocus>
                    <option value="">Choose a person</option>
                    {available.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.fullName} ({m.role === 'TEAM_MEMBER' ? 'team member' : m.role === 'ADMIN' ? 'administrator' : 'project manager'})
                      </option>
                    ))}
                  </select>
                )}
              </Field>
              <Field label="Role in this project" hint={role === 'MANAGER' ? 'Managers can edit the project, its tasks and its team.' : role === 'VIEWER' ? 'Viewers can read everything but cannot change anything.' : 'Contributors update their own tasks, comment and upload files.'} required>
                {(props) => (
                  <select {...props} className="input" value={role} onChange={(e) => setRole(e.target.value as ProjectRole)}>
                    <option value="CONTRIBUTOR">Contributor</option>
                    <option value="VIEWER">Viewer</option>
                    {chosen && chosen.role !== 'TEAM_MEMBER' && <option value="MANAGER">Manager</option>}
                  </select>
                )}
              </Field>
            </>
          )}
        </div>
      </Modal>

      <ConfirmDialog open={removing !== null} onClose={() => setRemoving(null)} onConfirm={() => (removing ? remove.mutateAsync(removing) : undefined)} title={`Remove ${removing?.fullName ?? ''}?`} confirmLabel="Remove from project">
        They lose access to this project and its chat. Their open tasks in this project become unassigned so you can allocate them again.
      </ConfirmDialog>
    </>
  );
}

// ---------------------------------------------------------------- activity tab
function ActivityTab({ projectId }: { projectId: number }) {
  const { orgId, base } = useOrg();
  const [older, setOlder] = useState<Activity[]>([]);
  const [exhausted, setExhausted] = useState(false);
  const latest = useQuery({ queryKey: ['org', orgId, 'activity', 'project', projectId], queryFn: async () => (await api.get<{ items: Activity[] }>(`${base}/projects/${projectId}/activity`)).items });
  const loadMore = useMutation({
    mutationFn: (beforeId: number) => api.get<{ items: Activity[] }>(`${base}/projects/${projectId}/activity`, { beforeId }),
    onSuccess: ({ items }) => {
      setOlder((list) => [...list, ...items.filter((i) => !list.some((o) => o.id === i.id))]);
      if (items.length < 40) setExhausted(true);
    },
  });
  if (latest.isLoading) return <LoadingBlock label="Loading activity" />;
  if (latest.isError) return <ErrorState message={errorMessage(latest.error)} onRetry={() => latest.refetch()} />;
  const first = latest.data ?? [];
  const items = [...first, ...older.filter((o) => !first.some((f) => f.id === o.id))];
  const last = items.at(-1);
  return (
    <Panel title="Activity history" description="Who changed what in this project, newest first." flush>
      <ActivityFeed items={items} empty="Nothing has happened in this project yet." />
      {last && first.length >= 40 && !exhausted && (
        <div className="border-t border-line p-3 text-center">
          <button type="button" className="btn-secondary btn-sm" disabled={loadMore.isPending} onClick={() => loadMore.mutate(last.id)}>
            Show older activity
          </button>
        </div>
      )}
    </Panel>
  );
}

// ---------------------------------------------------------------- page
export default function ProjectPage() {
  const params = useParams();
  const projectId = Number(params.projectId);
  const tab = (TABS.some((t) => t.id === params.tab) ? params.tab : 'overview') as TabId;
  const { orgId, base } = useOrg();
  const navigate = useNavigate();
  const toast = useToast();
  const queryClient = useQueryClient();
  const overview = useProjectOverview(projectId);
  const tasks = useProjectTasks(overview.data ? projectId : null);
  const [editing, setEditing] = useState(false);
  const [addingTask, setAddingTask] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const openChat = useMutation({
    mutationFn: () => api.get<{ conversation: { id: number } }>(`${base}/projects/${projectId}/conversation`),
    onSuccess: ({ conversation }) => {
      void queryClient.invalidateQueries({ queryKey: ['org', orgId, 'conversations'] });
      navigate(`/messages/${conversation.id}`);
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const remove = useMutation({
    mutationFn: () => api.del(`${base}/projects/${projectId}`),
    onSuccess: () => {
      for (const area of ['projects', 'project', 'tasks', 'dashboard', 'analytics', 'allocation', 'conversations', 'files']) void queryClient.invalidateQueries({ queryKey: ['org', orgId, area] });
      toast.success('Project deleted.');
      navigate('/projects', { replace: true });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  if (!Number.isInteger(projectId) || projectId <= 0) return <NotFoundInApp />;
  if (overview.isLoading) return <LoadingBlock label="Loading the project" />;
  if (overview.isError) {
    if (overview.error instanceof ApiError && overview.error.status === 404) return <NotFoundInApp />;
    return (
      <Panel flush>
        <ErrorState message={errorMessage(overview.error)} onRetry={() => overview.refetch()} />
      </Panel>
    );
  }
  const data = overview.data as ProjectOverview;
  const { project, access } = data;
  const taskList = tasks.data?.tasks ?? [];

  return (
    <>
      <PageHeader
        title={project.name}
        description={
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <ProjectStatusBadge status={project.status} />
            <span>{project.workspaceName}</span>
            <span>Managed by {project.managerName ?? 'nobody'}</span>
            <span>Deadline {formatDate(project.deadline)}</span>
            {access.projectRole && access.projectRole !== 'ADMIN' && <span>You are a {PROJECT_ROLE_LABEL[access.projectRole].toLowerCase()} here</span>}
          </span>
        }
        crumbs={[{ label: 'Projects', to: '/projects' }, { label: project.name, to: tab === 'overview' ? undefined : `/projects/${project.id}` }, ...(tab === 'overview' ? [] : [{ label: TABS.find((t) => t.id === tab)?.label ?? '' }])]}
        actions={
          <>
            <button type="button" className="btn-secondary" onClick={() => openChat.mutate()} disabled={openChat.isPending}>
              <MessageSquare className="h-4 w-4" /> Project chat
            </button>
            {access.canManage && (
              <>
                <button type="button" className="btn-primary" onClick={() => setAddingTask(true)}>
                  <Plus className="h-4 w-4" /> New task
                </button>
                <Popover
                  label="Project actions"
                  trigger={({ open, toggle }) => (
                    <button type="button" className="btn-secondary w-9 px-0" onClick={toggle} aria-haspopup="menu" aria-expanded={open} aria-label="More project actions">
                      <MoreHorizontal className="h-4 w-4" />
                    </button>
                  )}
                >
                  {(close) => (
                    <>
                      <MenuItem
                        icon={<Pencil className="h-4 w-4" />}
                        onClick={() => {
                          close();
                          setEditing(true);
                        }}
                      >
                        Edit project
                      </MenuItem>
                      <MenuItem
                        icon={<Trash2 className="h-4 w-4" />}
                        danger
                        onClick={() => {
                          close();
                          setDeleting(true);
                        }}
                      >
                        Delete project
                      </MenuItem>
                    </>
                  )}
                </Popover>
              </>
            )}
          </>
        }
      />

      <nav aria-label="Project sections" className="mb-5 flex gap-1 overflow-x-auto border-b border-line">
        {TABS.map((t) => (
          <NavLink
            key={t.id}
            to={t.id === 'overview' ? `/projects/${project.id}` : `/projects/${project.id}/${t.id}`}
            end
            className={() => clsx('-mb-px whitespace-nowrap border-b-2 px-3 py-2.5 text-sm font-medium transition-colors', tab === t.id ? 'border-brand text-ink' : 'border-transparent text-muted hover:text-ink')}
            aria-current={tab === t.id ? 'page' : undefined}
          >
            {t.label}
          </NavLink>
        ))}
      </nav>

      {tab === 'overview' && <OverviewTab data={data} />}
      {(tab === 'board' || tab === 'tasks') && tasks.isLoading && <LoadingBlock label="Loading tasks" />}
      {(tab === 'board' || tab === 'tasks') && tasks.isError && (
        <Panel flush>
          <ErrorState message={errorMessage(tasks.error)} onRetry={() => tasks.refetch()} />
        </Panel>
      )}
      {tab === 'board' && tasks.data && <KanbanBoard projectId={project.id} tasks={taskList} access={access} onAddTask={() => setAddingTask(true)} />}
      {tab === 'tasks' && tasks.data && <TasksTab tasks={taskList} canManage={access.canManage} onAdd={() => setAddingTask(true)} />}
      {tab === 'team' && <TeamTab projectId={project.id} members={data.members} canManage={access.canManage} managerId={project.managerId} />}
      {tab === 'activity' && <ActivityTab projectId={project.id} />}
      {tab === 'files' && (
        <Suspense fallback={<LoadingBlock label="Loading files" />}>
          <ProjectFiles projectId={project.id} canUpload={access.canContribute} />
        </Suspense>
      )}
      {tab === 'github' && (
        <Suspense fallback={<LoadingBlock label="Reading from GitHub" />}>
          <ProjectGithub projectId={project.id} canManage={access.canManage} />
        </Suspense>
      )}

      <ProjectFormModal open={editing} onClose={() => setEditing(false)} project={project} />
      <TaskFormModal open={addingTask} onClose={() => setAddingTask(false)} projectId={project.id} projectDeadline={project.deadline} projectTasks={taskList} />
      <ConfirmDialog open={deleting} onClose={() => setDeleting(false)} onConfirm={() => remove.mutateAsync()} title={`Delete "${project.name}"?`} confirmLabel="Delete project">
        This permanently deletes the project with its {plural(data.stats.totalTasks, 'task')}, comments, files and chat. This cannot be undone.
      </ConfirmDialog>
    </>
  );
}
