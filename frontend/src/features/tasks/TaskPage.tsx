/**
 * Task details: progress, checklist, dependencies, comments, files, assignment and history.
 * The server decides what the signed-in user may change (permissions in the response).
 */
import { useMutation, useQueryClient } from '@tanstack/react-query';
import clsx from 'clsx';
import { Check, Link2, Lock, Pencil, Plus, Trash2, UserCheck, X } from 'lucide-react';
import { Suspense, lazy, useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ConfirmDialog } from '@/components/Modal';
import { ActivityFeed, DueText } from '@/components/data';
import { LabelChip, PriorityBadge, SkillChip, StatusBadge } from '@/components/badges';
import { Avatar, ErrorState, InlineAlert, LoadingBlock, PageHeader, Panel, ProgressBar, Spinner } from '@/components/ui';
import { useOrg } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { NotFoundInApp } from '@/pages/StatusPages';
import { ApiError, api, errorMessage } from '@/services/api';
import type { Comment, Subtask, TaskDetail, TaskStatus } from '@/types';
import { STATUS_LABEL, formatDate, formatDateTime, timeAgo } from '@/utils/format';
import { FileList, UploadButton } from '../files/attachments';
import { TaskFormModal } from './TaskFormModal';
import { useProjectTasks, useRefreshTasks, useTaskDetail, useTaskMutations } from './api';

const TaskGithubLinks = lazy(() => import('../github/TaskGithubLinks'));

// ---------------------------------------------------------------- progress
function ProgressPanel({ detail }: { detail: TaskDetail }) {
  const { task, permissions } = detail;
  const { progress: save } = useTaskMutations();
  const [value, setValue] = useState(task.progress);
  useEffect(() => setValue(task.progress), [task.progress]);
  const shown: TaskStatus = task.isCompleted ? 'COMPLETED' : task.status;
  const dirty = value !== task.progress;

  return (
    <Panel title="Progress">
      {task.blocked && (
        <div className="mb-4">
          <InlineAlert tone="warn">
            <span className="flex items-start gap-2">
              <Lock className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
              <span>
                This task cannot be started yet. It is waiting for:{' '}
                {task.blockedBy.map((b, i) => (
                  <span key={b.id}>
                    {i > 0 && ', '}
                    <Link to={`/tasks/${b.id}`} className="underline">
                      {b.title}
                    </Link>
                  </span>
                ))}
                .
              </span>
            </span>
          </InlineAlert>
        </div>
      )}
      <div className="flex items-center gap-3">
        <ProgressBar value={task.progress} tone={task.isCompleted ? 'ok' : 'brand'} label="Task progress" />
        <span className="figure w-12 text-right text-lg">{task.progress}%</span>
      </div>

      {permissions.canUpdateProgress ? (
        <div className="mt-5 grid grid-cols-1 gap-5 sm:grid-cols-2">
          <div>
            <label htmlFor="task-status" className="label">
              Status
            </label>
            <select id="task-status" className="input" value={shown} disabled={save.isPending} onChange={(e) => save.mutate({ taskId: task.id, status: e.target.value as TaskStatus })}>
              {(['NOT_STARTED', 'IN_PROGRESS', 'IN_REVIEW', 'COMPLETED', 'BLOCKED'] as const).map((s) => (
                <option key={s} value={s}>
                  {STATUS_LABEL[s]}
                </option>
              ))}
            </select>
            <p className="mt-1 text-xs text-muted">Moving to Done sets the progress to 100%. Moving back to To do sets it to 0%.</p>
          </div>
          <div>
            <label htmlFor="task-progress" className="label">
              Progress: {value}%
            </label>
            <div className="flex items-center gap-3">
              <input id="task-progress" type="range" min={0} max={100} step={5} value={value} onChange={(e) => setValue(Number(e.target.value))} className="h-9 w-full accent-[rgb(var(--brand))]" />
              <button type="button" className="btn-primary btn-sm shrink-0" disabled={!dirty || save.isPending} onClick={() => save.mutate({ taskId: task.id, progress: value }, { onError: () => setValue(task.progress) })}>
                {save.isPending && <Spinner className="h-4 w-4 text-current" />}
                Save progress
              </button>
            </div>
            <p className="mt-1 text-xs text-muted">Reaching 100% completes the task.</p>
          </div>
        </div>
      ) : (
        <p className="mt-3 text-[0.8125rem] text-muted">Only the assignee or a manager of this project can change the progress.</p>
      )}
    </Panel>
  );
}

// ---------------------------------------------------------------- checklist
function Checklist({ detail, onChanged }: { detail: TaskDetail; onChanged: () => void }) {
  const { orgId, base } = useOrg();
  const toast = useToast();
  const taskId = detail.task.id;
  const canEdit = detail.permissions.canUpdateProgress;
  const [title, setTitle] = useState('');
  const queryClient = useQueryClient();
  const queryKey = ['org', orgId, 'task', taskId];
  /** Ticks that are being saved, shown at once (item id -> new state). */
  const [ticks, setTicks] = useState<Record<number, boolean>>({});
  const isDone = (s: Subtask) => ticks[s.id] ?? s.isDone;
  // The server answers with the whole checklist; it replaces the list straight away. A refetch
  // that was already on its way is dropped so it cannot bring an older list back.
  const options = {
    onMutate: () => queryClient.cancelQueries({ queryKey }),
    onSuccess: (result: { subtasks: Subtask[] }) => {
      queryClient.setQueryData<TaskDetail>(queryKey, (old) => (old ? { ...old, subtasks: result.subtasks } : old));
      onChanged();
    },
    onError: (e: unknown) => toast.error(errorMessage(e)),
  };
  const add = useMutation({ mutationFn: (t: string) => api.post<{ subtasks: Subtask[] }>(`${base}/tasks/${taskId}/subtasks`, { title: t }), ...options });
  const toggle = useMutation({
    mutationFn: (v: { id: number; isDone: boolean }) => api.patch<{ subtasks: Subtask[] }>(`${base}/tasks/${taskId}/subtasks/${v.id}`, { isDone: v.isDone }),
    ...options,
    onSettled: (_result, _error, v) => setTicks(({ [v.id]: _saved, ...rest }) => rest),
  });
  const remove = useMutation({ mutationFn: (s: Subtask) => api.del<{ subtasks: Subtask[] }>(`${base}/tasks/${taskId}/subtasks/${s.id}`), ...options });
  const tick = (s: Subtask) => {
    const next = !isDone(s);
    setTicks((current) => ({ ...current, [s.id]: next }));
    toggle.mutate({ id: s.id, isDone: next });
  };
  const done = detail.subtasks.filter(isDone).length;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const value = title.trim();
    if (!value) return;
    add.mutate(value, { onSuccess: () => setTitle('') });
  };

  return (
    <Panel title="Checklist" description={detail.subtasks.length > 0 ? `${done} of ${detail.subtasks.length} done` : undefined}>
      {detail.subtasks.length === 0 && <p className="text-sm text-muted">{canEdit ? 'Break the task into smaller steps.' : 'No checklist items.'}</p>}
      <ul className="space-y-1">
        {detail.subtasks.map((s) => (
          <li key={s.id} className="group flex items-center gap-2.5 rounded px-1 py-1 hover:bg-ink/[0.03]">
            <input id={`subtask-${s.id}`} type="checkbox" className="h-4 w-4 accent-[rgb(var(--brand))]" checked={isDone(s)} disabled={!canEdit} onChange={() => tick(s)} />
            <label htmlFor={`subtask-${s.id}`} className={clsx('min-w-0 flex-1 text-sm', isDone(s) ? 'text-muted line-through' : 'text-body')}>
              {s.title}
            </label>
            {canEdit && (
              <button type="button" className="flex h-6 w-6 items-center justify-center rounded text-muted opacity-0 hover:text-danger focus:opacity-100 group-hover:opacity-100" onClick={() => remove.mutate(s)} aria-label={`Delete checklist item ${s.title}`}>
                <X className="h-4 w-4" />
              </button>
            )}
          </li>
        ))}
      </ul>
      {canEdit && (
        <form onSubmit={submit} className="mt-3 flex gap-2">
          <input type="text" className="input" placeholder="Add an item" aria-label="New checklist item" maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} />
          <button type="submit" className="btn-secondary shrink-0" disabled={!title.trim() || add.isPending}>
            <Plus className="h-4 w-4" /> Add
          </button>
        </form>
      )}
    </Panel>
  );
}

// ---------------------------------------------------------------- dependencies
function Dependencies({ detail }: { detail: TaskDetail }) {
  const { task, prerequisites, successors, permissions } = detail;
  const { addDependency, removeDependency } = useTaskMutations();
  const projectTasks = useProjectTasks(permissions.canManage ? task.projectId : null);
  const [choice, setChoice] = useState('');
  const taken = new Set([task.id, ...prerequisites.map((p) => p.id)]);
  const options = (projectTasks.data?.tasks ?? []).filter((t) => !taken.has(t.id));

  return (
    <Panel title="Dependencies" description="A task can start only when every task it depends on is done. Circular dependencies are refused.">
      <h3 className="font-sans text-[0.8125rem] font-semibold text-ink">Depends on</h3>
      {prerequisites.length === 0 ? (
        <p className="mt-1 text-sm text-muted">Nothing. This task can start at any time.</p>
      ) : (
        <ul className="mt-2 space-y-1.5">
          {prerequisites.map((p) => (
            <li key={p.id} className="flex items-center gap-2.5 rounded-control border border-line px-3 py-2">
              {p.completed ? <Check className="h-4 w-4 shrink-0 text-ok" aria-hidden /> : <Lock className="h-4 w-4 shrink-0 text-warn" aria-hidden />}
              <Link to={`/tasks/${p.id}`} className="min-w-0 flex-1 truncate text-sm font-medium text-ink hover:text-brand hover:underline">
                {p.title}
              </Link>
              <span className="text-xs text-muted">{p.completed ? 'Done' : `${p.progress}%`}</span>
              <StatusBadge status={p.completed ? 'COMPLETED' : p.status} />
              {permissions.canManage && (
                <button type="button" className="btn-icon h-7 w-7" disabled={removeDependency.isPending} onClick={() => removeDependency.mutate({ taskId: task.id, dependsOnTaskId: p.id })} aria-label={`Remove dependency on ${p.title}`}>
                  <X className="h-4 w-4" />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      {permissions.canManage && (
        <form
          className="mt-3 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (choice) addDependency.mutate({ taskId: task.id, dependsOnTaskId: Number(choice) }, { onSuccess: () => setChoice('') });
          }}
        >
          <select className="input" aria-label="Task this one depends on" value={choice} onChange={(e) => setChoice(e.target.value)}>
            <option value="">Choose a task of this project</option>
            {options.map((t) => (
              <option key={t.id} value={t.id}>
                {t.title}
              </option>
            ))}
          </select>
          <button type="submit" className="btn-secondary shrink-0" disabled={!choice || addDependency.isPending}>
            <Link2 className="h-4 w-4" /> Add dependency
          </button>
        </form>
      )}

      <h3 className="mt-5 font-sans text-[0.8125rem] font-semibold text-ink">Required for</h3>
      {successors.length === 0 ? (
        <p className="mt-1 text-sm text-muted">No other task waits for this one.</p>
      ) : (
        <ul className="mt-2 flex flex-wrap gap-2">
          {successors.map((s) => (
            <li key={s.id}>
              <Link to={`/tasks/${s.id}`} className="chip border border-line-strong text-body hover:border-brand hover:text-brand">
                {s.title}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

// ---------------------------------------------------------------- comments
function Comments({ detail, onChanged }: { detail: TaskDetail; onChanged: () => void }) {
  const { orgId, base, user } = useOrg();
  const toast = useToast();
  const taskId = detail.task.id;
  const [body, setBody] = useState('');
  const [editing, setEditing] = useState<{ id: number; body: string } | null>(null);
  const [deleting, setDeleting] = useState<Comment | null>(null);
  const onError = (e: unknown) => toast.error(errorMessage(e));
  const queryClient = useQueryClient();
  const show = (result: { comments: Comment[] }) => {
    queryClient.setQueryData<TaskDetail>(['org', orgId, 'task', taskId], (old) => (old ? { ...old, comments: result.comments } : old));
    onChanged();
  };
  const add = useMutation({ mutationFn: (text: string) => api.post<{ comments: Comment[] }>(`${base}/tasks/${taskId}/comments`, { body: text }), onSuccess: (r) => { setBody(''); show(r); }, onError });
  const edit = useMutation({ mutationFn: (c: { id: number; body: string }) => api.patch<{ comments: Comment[] }>(`${base}/tasks/${taskId}/comments/${c.id}`, { body: c.body }), onSuccess: (r) => { setEditing(null); show(r); }, onError });
  const remove = useMutation({ mutationFn: (c: Comment) => api.del<{ comments: Comment[] }>(`${base}/tasks/${taskId}/comments/${c.id}`), onSuccess: show, onError });

  return (
    <Panel title={`Comments (${detail.comments.length})`}>
      {detail.comments.length === 0 && <p className="text-sm text-muted">No comments yet.</p>}
      <ul className="space-y-4">
        {detail.comments.map((c) => {
          const mine = c.userId === user.id;
          return (
            <li key={c.id} className="flex gap-3">
              <Avatar name={c.authorName ?? 'Former member'} color={c.avatarColor} />
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-baseline gap-x-2 text-sm">
                  <span className="font-semibold text-ink">{c.authorName ?? 'Former member'}</span>
                  <span className="text-xs text-muted" title={formatDateTime(c.createdAt)}>
                    {timeAgo(c.createdAt)}
                    {c.updatedAt ? ', edited' : ''}
                  </span>
                </p>
                {editing?.id === c.id ? (
                  <form
                    className="mt-1.5 space-y-2"
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (editing.body.trim()) edit.mutate({ id: c.id, body: editing.body.trim() });
                    }}
                  >
                    <textarea className="input" rows={3} aria-label="Edit comment" maxLength={4000} value={editing.body} onChange={(e) => setEditing({ id: c.id, body: e.target.value })} />
                    <div className="flex gap-2">
                      <button type="submit" className="btn-primary btn-sm" disabled={!editing.body.trim() || edit.isPending}>
                        Save comment
                      </button>
                      <button type="button" className="btn-ghost btn-sm" onClick={() => setEditing(null)}>
                        Cancel
                      </button>
                    </div>
                  </form>
                ) : (
                  <p className="mt-0.5 whitespace-pre-line break-words text-sm leading-relaxed text-body">{c.body}</p>
                )}
                {editing?.id !== c.id && (mine || detail.permissions.canManage) && (
                  <div className="mt-1 flex gap-3 text-xs">
                    {mine && (
                      <button type="button" className="text-muted hover:text-ink hover:underline" onClick={() => setEditing({ id: c.id, body: c.body })}>
                        Edit
                      </button>
                    )}
                    <button type="button" className="text-muted hover:text-danger hover:underline" onClick={() => setDeleting(c)}>
                      Delete
                    </button>
                  </div>
                )}
              </div>
            </li>
          );
        })}
      </ul>

      {detail.permissions.canComment ? (
        <form
          className="mt-5 flex gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (body.trim()) add.mutate(body.trim());
          }}
        >
          <Avatar name={user.fullName} color={user.avatarColor} />
          <div className="min-w-0 flex-1 space-y-2">
            <textarea className="input" rows={2} placeholder="Write a comment" aria-label="Write a comment" maxLength={4000} value={body} onChange={(e) => setBody(e.target.value)} />
            <button type="submit" className="btn-primary btn-sm" disabled={!body.trim() || add.isPending}>
              {add.isPending && <Spinner className="h-4 w-4 text-current" />}
              Add comment
            </button>
          </div>
        </form>
      ) : (
        <p className="mt-4 text-[0.8125rem] text-muted">Viewers of this project cannot comment.</p>
      )}

      <ConfirmDialog open={deleting !== null} onClose={() => setDeleting(null)} onConfirm={() => (deleting ? remove.mutateAsync(deleting) : undefined)} title="Delete this comment?" confirmLabel="Delete comment">
        The comment is removed for everyone. This cannot be undone.
      </ConfirmDialog>
    </Panel>
  );
}

// ---------------------------------------------------------------- side column
function AssigneePanel({ detail }: { detail: TaskDetail }) {
  const { task, permissions, projectMembers } = detail;
  const { assign } = useTaskMutations();
  const candidates = projectMembers.filter((m) => m.orgRole === 'TEAM_MEMBER');
  const current = projectMembers.find((m) => m.id === task.assignedUserId);
  return (
    <Panel title="Assignee">
      {task.assignedUserName ? (
        <div className="flex items-center gap-3">
          <Avatar name={task.assignedUserName} color={current?.avatarColor} size="lg" />
          <div className="min-w-0">
            <Link to={`/team/${task.assignedUserId}`} className="block truncate text-sm font-semibold text-ink hover:text-brand hover:underline">
              {task.assignedUserName}
            </Link>
            <p className="truncate text-xs text-muted">{current?.jobTitle ?? 'Team member'}</p>
          </div>
        </div>
      ) : (
        <p className="text-sm text-muted">Nobody is assigned yet.</p>
      )}
      {permissions.canManage && !task.isCompleted && (
        <div className="mt-4 space-y-3">
          <Link to={`/allocation?task=${task.id}`} className="btn-primary w-full">
            <UserCheck className="h-4 w-4" /> {task.assignedUserId ? 'Re-evaluate with smart allocation' : 'Find the best person'}
          </Link>
          <div>
            <label htmlFor="assignee" className="label">
              Or assign by hand
            </label>
            <select id="assignee" className="input" value={task.assignedUserId ?? ''} disabled={assign.isPending} onChange={(e) => assign.mutate({ taskId: task.id, userId: e.target.value ? Number(e.target.value) : null })}>
              <option value="">Unassigned</option>
              {task.assignedUserId && !candidates.some((m) => m.id === task.assignedUserId) && <option value={task.assignedUserId}>{task.assignedUserName}</option>}
              {candidates.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.fullName}
                  {m.isAvailable ? '' : ' (unavailable)'}
                </option>
              ))}
            </select>
            <p className="mt-1 text-xs text-muted">Team members of this project. A person at 90% workload or more cannot receive another task.</p>
          </div>
        </div>
      )}
    </Panel>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 py-2">
      <dt className="shrink-0 text-[0.8125rem] text-muted">{label}</dt>
      <dd className="min-w-0 text-right text-sm font-medium text-ink">{children}</dd>
    </div>
  );
}

// ---------------------------------------------------------------- page
export default function TaskPage() {
  const taskId = Number(useParams().taskId);
  const { orgId, user } = useOrg();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const refreshTasks = useRefreshTasks();
  const query = useTaskDetail(taskId);
  const { remove } = useTaskMutations();
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ['org', orgId, 'task', taskId] });
    refreshTasks();
  };

  if (!Number.isInteger(taskId) || taskId <= 0) return <NotFoundInApp />;
  if (query.isLoading) return <LoadingBlock label="Loading the task" />;
  if (query.isError) {
    if (query.error instanceof ApiError && query.error.status === 404) return <NotFoundInApp />;
    return (
      <Panel flush>
        <ErrorState message={errorMessage(query.error)} onRetry={() => query.refetch()} />
      </Panel>
    );
  }
  const detail = query.data as TaskDetail;
  const { task, project, permissions } = detail;

  return (
    <>
      <PageHeader
        title={task.title}
        description={
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <StatusBadge status={task.isCompleted ? 'COMPLETED' : task.status} />
            <PriorityBadge priority={task.priority} />
            <DueText deadline={task.deadline} daysLeft={task.daysLeft} completed={task.isCompleted} />
            {task.labels.map((l) => (
              <LabelChip key={l.id} name={l.name} color={l.color} />
            ))}
          </span>
        }
        crumbs={[{ label: 'Projects', to: '/projects' }, { label: project.name, to: `/projects/${project.id}` }, { label: task.title }]}
        actions={
          <>
            <Link to={`/projects/${project.id}/board`} className="btn-secondary">
              Open board
            </Link>
            {permissions.canManage && (
              <>
                <button type="button" className="btn-secondary" onClick={() => setEditing(true)}>
                  <Pencil className="h-4 w-4" /> Edit
                </button>
                <button type="button" className="btn-secondary text-danger" onClick={() => setDeleting(true)}>
                  <Trash2 className="h-4 w-4" /> Delete
                </button>
              </>
            )}
          </>
        }
      />

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
        <div className="space-y-6 lg:col-span-8">
          <Panel title="Description">
            <p className="whitespace-pre-line break-words text-sm leading-relaxed text-body">{task.description || 'No description.'}</p>
          </Panel>
          <ProgressPanel detail={detail} />
          <Checklist detail={detail} onChanged={refresh} />
          <Dependencies detail={detail} />
          <Panel title={`Files (${detail.attachments.length})`} actions={permissions.canAttach && <UploadButton target={{ scope: 'TASK', taskId: task.id }} onUploaded={refresh} />}>
            {detail.attachments.length === 0 ? <p className="text-sm text-muted">No files attached to this task.</p> : <FileList files={detail.attachments} compact canDelete={(f) => permissions.canManage || f.uploadedBy === user.id} onChanged={refresh} />}
          </Panel>
          <Comments detail={detail} onChanged={refresh} />
          <Panel title="History" flush>
            <ActivityFeed items={detail.activity} empty="No changes recorded yet." />
          </Panel>
        </div>

        <div className="space-y-6 lg:col-span-4">
          <AssigneePanel detail={detail} />
          <Panel title="Details">
            <dl className="-my-2 divide-y divide-line">
              <Row label="Project">
                <Link to={`/projects/${project.id}`} className="hover:text-brand hover:underline">
                  {project.name}
                </Link>
              </Row>
              <Row label="Deadline">{formatDate(task.deadline)}</Row>
              <Row label="Estimated effort">{task.estimatedHours} hours</Row>
              <Row label="Complexity">{task.complexity} of 5</Row>
              <Row label="Created">{formatDate(String(task.createdAt))}</Row>
              {task.completedAt && <Row label="Completed">{formatDateTime(task.completedAt)}</Row>}
            </dl>
          </Panel>
          <Panel title="Required skills">
            {task.requiredSkills.length === 0 ? (
              <p className="text-sm text-muted">No specific skills. Every candidate gets a skill score of 85.</p>
            ) : (
              <ul className="flex flex-wrap gap-1.5">
                {task.requiredSkills.map((s) => (
                  <li key={s.skillId}>
                    <SkillChip name={s.name} level={s.level} />
                  </li>
                ))}
              </ul>
            )}
          </Panel>
          <Suspense fallback={null}>
            <TaskGithubLinks detail={detail} onChanged={refresh} />
          </Suspense>
          <Panel title="Assignment history">
            {detail.assignments.length === 0 ? (
              <p className="text-sm text-muted">This task has not been assigned yet.</p>
            ) : (
              <ol className="space-y-3">
                {detail.assignments.map((a) => (
                  <li key={a.id} className="text-sm">
                    <p className="font-medium text-ink">
                      {a.userName}
                      {a.isActive && <span className="chip ml-2 bg-ok-soft text-ok">Current</span>}
                    </p>
                    <p className="text-xs text-muted">
                      {a.assignedByName ? `By ${a.assignedByName}, ` : ''}
                      {formatDateTime(a.assignedAt)}
                      {a.score > 0 ? `, score ${a.score.toFixed(1)}` : ''}
                    </p>
                    {a.reason && <p className="mt-1 line-clamp-4 whitespace-pre-line text-xs leading-relaxed text-body">{a.reason}</p>}
                  </li>
                ))}
              </ol>
            )}
          </Panel>
        </div>
      </div>

      <TaskFormModal open={editing} onClose={() => setEditing(false)} projectId={project.id} projectDeadline={project.deadline} task={task} />
      <ConfirmDialog
        open={deleting}
        onClose={() => setDeleting(false)}
        onConfirm={async () => {
          await remove.mutateAsync(task.id);
          navigate(`/projects/${project.id}/tasks`, { replace: true });
        }}
        title={`Delete "${task.title}"?`}
        confirmLabel="Delete task"
      >
        The task is deleted with its checklist, comments and files. Tasks that depend on it lose that dependency. This cannot be undone.
      </ConfirmDialog>
    </>
  );
}
