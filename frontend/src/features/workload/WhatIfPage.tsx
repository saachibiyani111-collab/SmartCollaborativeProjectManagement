/**
 * What-if simulation: try a change on a copy of the project, read the consequences, and only
 * then decide whether to apply it to the live project.
 */
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { FlaskConical, Play } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { ConfirmDialog } from '@/components/Modal';
import { EmptyState, Field, InlineAlert, LoadingBlock, PageHeader, Panel, SegmentedControl, Spinner } from '@/components/ui';
import { useOrg } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { useProjects, useTeam } from '@/hooks/queries';
import { api, errorMessage } from '@/services/api';
import type { Priority, Recommendation } from '@/types';
import { addDaysIso, formatDate, plural, todayIso } from '@/utils/format';
import { useProjectTasks } from '../tasks/api';

type Scenario = 'MEMBER_UNAVAILABLE' | 'TASK_DELAY' | 'NEW_TASK' | 'DEADLINE_EARLIER';

interface WhatIfResponse {
  scenario: Scenario;
  project: { id: number; name: string; deadline: string; startDate: string };
  today: string;
  result: {
    scenarioDescription: string;
    affectedTasks: string[];
    workloadChanges: [string, string][];
    newRisks: string[];
    dependencyImpacts: string[];
    suggestedReallocations: Recommendation[];
  };
  changes: {
    taskDeadlines: { taskId: number; title: string; from: string; to: string }[];
    projectDeadline: { from: string; to: string } | null;
    availability: { userId: number; fullName: string; available: boolean }[];
    newTask: { title: string; priority: Priority; complexity: number; estimatedHours: number; deadline: string; requiredSkills: { name: string; level: number }[] } | null;
  };
  alternatives: { taskId: number; memberId: number; fullName: string; overallScore: number }[];
  applicable: boolean;
}

const SCENARIOS: { value: Scenario; label: string; help: string }[] = [
  { value: 'MEMBER_UNAVAILABLE', label: 'Person unavailable', help: 'Somebody goes on leave. See which tasks lose their owner and who could take them.' },
  { value: 'TASK_DELAY', label: 'Task delayed', help: 'A task slips by some days. See which tasks that depend on it move as well.' },
  { value: 'NEW_TASK', label: 'Urgent new task', help: 'An unplanned task arrives. See who would take it and what it does to their workload.' },
  { value: 'DEADLINE_EARLIER', label: 'Deadline moved earlier', help: 'The project must finish sooner. See which tasks no longer fit.' },
];

function List({ items, empty }: { items: string[]; empty: string }) {
  if (items.length === 0) return <p className="text-sm text-muted">{empty}</p>;
  return (
    <ul className="space-y-1.5 text-sm text-body">
      {items.map((item, i) => (
        <li key={`${item}-${i}`} className="flex gap-2.5">
          <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-muted" aria-hidden />
          <span className="min-w-0 break-words">{item}</span>
        </li>
      ))}
    </ul>
  );
}

export default function WhatIfPage() {
  const { orgId, base } = useOrg();
  const toast = useToast();
  const queryClient = useQueryClient();
  const projects = useProjects();
  const team = useTeam();
  const manageable = (projects.data ?? []).filter((p) => p.canManage);

  const [projectId, setProjectId] = useState<number | null>(null);
  const [scenario, setScenario] = useState<Scenario>('MEMBER_UNAVAILABLE');
  const [userId, setUserId] = useState('');
  const [taskId, setTaskId] = useState('');
  const [delayDays, setDelayDays] = useState('3');
  const [daysEarlier, setDaysEarlier] = useState('7');
  const [newTask, setNewTask] = useState({ title: '', priority: 'HIGH' as Priority, complexity: '3', estimatedHours: '8', deadline: addDaysIso(todayIso(), 3), skills: '' });
  const [confirming, setConfirming] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (projectId === null && manageable.length > 0) setProjectId(manageable[0].id);
  }, [projectId, manageable]);
  const tasks = useProjectTasks(projectId);
  const openTasks = (tasks.data?.tasks ?? []).filter((t) => !t.isCompleted);
  const members = (team.data ?? []).filter((m) => m.role === 'TEAM_MEMBER');
  const taskTitle = (id: number) => tasks.data?.tasks.find((t) => t.id === id)?.title ?? `Task ${id}`;

  /** The request body for the chosen scenario, or a message saying what is still missing. */
  const build = (): { body?: Record<string, unknown>; problem?: string } => {
    if (!projectId) return { problem: 'Choose a project.' };
    if (scenario === 'MEMBER_UNAVAILABLE') return userId ? { body: { scenario, projectId, userId: Number(userId) } } : { problem: 'Choose the person who becomes unavailable.' };
    if (scenario === 'TASK_DELAY') {
      const days = Number(delayDays);
      if (!taskId) return { problem: 'Choose the task that is delayed.' };
      if (!Number.isInteger(days) || days < 1 || days > 365) return { problem: 'Enter a delay from 1 to 365 days.' };
      return { body: { scenario, projectId, taskId: Number(taskId), delayDays: days } };
    }
    if (scenario === 'DEADLINE_EARLIER') {
      const days = Number(daysEarlier);
      if (!Number.isInteger(days) || days < 1 || days > 365) return { problem: 'Enter a number of days from 1 to 365.' };
      return { body: { scenario, projectId, daysEarlier: days } };
    }
    const title = newTask.title.trim();
    if (!title) return { problem: 'Enter a title for the new task.' };
    const hours = Number(newTask.estimatedHours);
    if (!Number.isInteger(hours) || hours < 1) return { problem: 'Estimated hours must be a whole number greater than zero.' };
    const requiredSkills = newTask.skills
      .split(',')
      .map((part) => part.trim())
      .filter(Boolean)
      .map((part) => {
        const match = /^(.*?)(?:\s*[:\s]\s*([1-5]))?$/.exec(part);
        return { name: (match?.[1] ?? part).trim(), level: match?.[2] ? Number(match[2]) : 3 };
      });
    return { body: { scenario, projectId, task: { title, priority: newTask.priority, complexity: Number(newTask.complexity), estimatedHours: hours, deadline: newTask.deadline, requiredSkills } } };
  };

  const run = useMutation({ mutationFn: (body: Record<string, unknown>) => api.post<WhatIfResponse>(`${base}/analytics/what-if/run`, body) });
  const apply = useMutation({
    mutationFn: (body: Record<string, unknown>) => api.post<{ description: string; createdTaskId: number | null }>(`${base}/analytics/what-if/apply`, body),
    onSuccess: (result) => {
      toast.success('The changes were applied to the live project.');
      for (const area of ['tasks', 'task', 'projects', 'project', 'dashboard', 'analytics', 'allocation', 'team', 'activity']) void queryClient.invalidateQueries({ queryKey: ['org', orgId, area] });
      run.reset();
      if (result.createdTaskId) toast.info('The new task was created without an owner.', undefined);
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const { body, problem } = build();
    setFormError(problem ?? null);
    if (body) run.mutate(body);
  };
  // A result belongs to the inputs it was made from: changing them clears it.
  useEffect(() => {
    run.reset();
    setFormError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId, scenario, userId, taskId, delayDays, daysEarlier, newTask]);

  const data = run.data;
  const help = SCENARIOS.find((s) => s.value === scenario)?.help;

  return (
    <>
      <PageHeader
        title="What-if simulation"
        description="Test a change on a copy of the project. Nothing changes in the live project until you apply the result."
        crumbs={[{ label: 'Workload analytics', to: '/workload' }, { label: 'What-if simulation' }]}
      />

      {projects.isLoading && <LoadingBlock />}
      {projects.data && manageable.length === 0 && (
        <Panel flush>
          <EmptyState icon={FlaskConical} title="No project to simulate">
            Simulations run on a project you manage. Create a project first.
          </EmptyState>
        </Panel>
      )}

      {manageable.length > 0 && (
        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
          <Panel title="Scenario" className="lg:col-span-5">
            <form onSubmit={submit} className="space-y-4" noValidate>
              <Field label="Project" required>
                {(props) => (
                  <select {...props} className="input" value={projectId ?? ''} onChange={(e) => setProjectId(Number(e.target.value))}>
                    {manageable.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                )}
              </Field>
              <div>
                <p className="label">What changes?</p>
                <div className="overflow-x-auto pb-1">
                  <SegmentedControl<Scenario> label="Scenario" value={scenario} onChange={setScenario} options={SCENARIOS.map((s) => ({ value: s.value, label: s.label }))} />
                </div>
                <p className="mt-1.5 text-xs text-muted">{help}</p>
              </div>

              {scenario === 'MEMBER_UNAVAILABLE' && (
                <Field label="Person" required>
                  {(props) => (
                    <select {...props} className="input" value={userId} onChange={(e) => setUserId(e.target.value)}>
                      <option value="">Choose a team member</option>
                      {members.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.fullName}
                          {m.isAvailable ? '' : ' (already unavailable)'}
                        </option>
                      ))}
                    </select>
                  )}
                </Field>
              )}

              {scenario === 'TASK_DELAY' && (
                <>
                  <Field label="Task" required>
                    {(props) => (
                      <select {...props} className="input" value={taskId} onChange={(e) => setTaskId(e.target.value)}>
                        <option value="">Choose an open task</option>
                        {openTasks.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.title} (due {formatDate(t.deadline, true)})
                          </option>
                        ))}
                      </select>
                    )}
                  </Field>
                  <Field label="Delay in days" required>
                    {(props) => <input {...props} type="number" min={1} max={365} step={1} className="input" value={delayDays} onChange={(e) => setDelayDays(e.target.value)} />}
                  </Field>
                </>
              )}

              {scenario === 'DEADLINE_EARLIER' && (
                <Field label="Days earlier" hint="The project deadline moves forward by this many days." required>
                  {(props) => <input {...props} type="number" min={1} max={365} step={1} className="input" value={daysEarlier} onChange={(e) => setDaysEarlier(e.target.value)} />}
                </Field>
              )}

              {scenario === 'NEW_TASK' && (
                <>
                  <Field label="Task title" required>
                    {(props) => <input {...props} type="text" maxLength={150} className="input" value={newTask.title} onChange={(e) => setNewTask((v) => ({ ...v, title: e.target.value }))} />}
                  </Field>
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <Field label="Priority" required>
                      {(props) => (
                        <select {...props} className="input" value={newTask.priority} onChange={(e) => setNewTask((v) => ({ ...v, priority: e.target.value as Priority }))}>
                          <option value="HIGH">High</option>
                          <option value="MEDIUM">Medium</option>
                          <option value="LOW">Low</option>
                        </select>
                      )}
                    </Field>
                    <Field label="Complexity" required>
                      {(props) => (
                        <select {...props} className="input" value={newTask.complexity} onChange={(e) => setNewTask((v) => ({ ...v, complexity: e.target.value }))}>
                          {[1, 2, 3, 4, 5].map((c) => (
                            <option key={c} value={c}>
                              {c} of 5
                            </option>
                          ))}
                        </select>
                      )}
                    </Field>
                    <Field label="Estimated hours" required>
                      {(props) => <input {...props} type="number" min={1} step={1} className="input" value={newTask.estimatedHours} onChange={(e) => setNewTask((v) => ({ ...v, estimatedHours: e.target.value }))} />}
                    </Field>
                    <Field label="Deadline" required>
                      {(props) => <input {...props} type="date" className="input" value={newTask.deadline} onChange={(e) => setNewTask((v) => ({ ...v, deadline: e.target.value }))} />}
                    </Field>
                  </div>
                  <Field label="Required skills" hint="Separate skills with commas. Add a level from 1 to 5 after a colon, for example Java:4, SQL:3. Without a level, 3 is used.">
                    {(props) => <input {...props} type="text" className="input" placeholder="Java:4, SQL:3" value={newTask.skills} onChange={(e) => setNewTask((v) => ({ ...v, skills: e.target.value }))} />}
                  </Field>
                </>
              )}

              {formError && <InlineAlert>{formError}</InlineAlert>}
              {run.isError && <InlineAlert>{errorMessage(run.error)}</InlineAlert>}
              <button type="submit" className="btn-primary" disabled={run.isPending}>
                {run.isPending ? <Spinner className="h-4 w-4 text-current" /> : <Play className="h-4 w-4" />}
                Run simulation
              </button>
            </form>
          </Panel>

          <div className="space-y-6 lg:col-span-7">
            {!data && !run.isPending && (
              <Panel flush>
                <EmptyState icon={FlaskConical} title="No simulation yet">
                  Choose a scenario and run it. The consequences for tasks, workload, risks and dependencies appear here.
                </EmptyState>
              </Panel>
            )}
            {run.isPending && <LoadingBlock label="Running the simulation" />}
            {data && (
              <>
                <Panel title="Result" description={`Simulated on ${formatDate(data.today)} for ${data.project.name}. The live project is unchanged.`}>
                  <p className="text-sm font-medium text-ink">{data.result.scenarioDescription}</p>
                  <div className="mt-5 grid grid-cols-1 gap-6 sm:grid-cols-2">
                    <section>
                      <h3 className="mb-2 font-sans text-[0.8125rem] font-semibold text-ink">Affected tasks ({data.result.affectedTasks.length})</h3>
                      <List items={data.result.affectedTasks} empty="No task is affected." />
                    </section>
                    <section>
                      <h3 className="mb-2 font-sans text-[0.8125rem] font-semibold text-ink">Workload changes</h3>
                      {data.result.workloadChanges.length === 0 ? (
                        <p className="text-sm text-muted">Nobody's workload changes.</p>
                      ) : (
                        <dl className="space-y-2 text-sm">
                          {data.result.workloadChanges.map(([name, change]) => (
                            <div key={name}>
                              <dt className="font-medium text-ink">{name}</dt>
                              <dd className="text-body">{change}</dd>
                            </div>
                          ))}
                        </dl>
                      )}
                    </section>
                    <section>
                      <h3 className="mb-2 font-sans text-[0.8125rem] font-semibold text-ink">New risks ({data.result.newRisks.length})</h3>
                      <List items={data.result.newRisks} empty="No new deadline risk." />
                    </section>
                    <section>
                      <h3 className="mb-2 font-sans text-[0.8125rem] font-semibold text-ink">Dependency effects ({data.result.dependencyImpacts.length})</h3>
                      <List items={data.result.dependencyImpacts} empty="No dependent task moves." />
                    </section>
                  </div>
                </Panel>

                {data.result.suggestedReallocations.length > 0 && (
                  <Panel title="Suggested owners" description="Who the engine would recommend for the affected tasks. Assignments still need your approval in smart allocation." flush>
                    <ul className="divide-y divide-line">
                      {data.result.suggestedReallocations.map((rec, i) => {
                        const alternative = data.alternatives.find((a) => a.taskId === rec.taskId);
                        const isNewTask = data.scenario === 'NEW_TASK';
                        return (
                          <li key={`${rec.taskId}-${i}`} className="px-5 py-3">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="text-sm font-medium text-ink">{isNewTask ? (data.changes.newTask?.title ?? 'New task') : taskTitle(rec.taskId)}</span>
                              <span className="text-sm text-body">
                                {rec.recommendedMemberName ?? 'No candidate'} <span className="font-semibold text-ink">{rec.overallScore.toFixed(1)}</span>
                              </span>
                            </div>
                            {alternative && alternative.memberId !== rec.recommendedMemberId && (
                              <p className="mt-1 text-xs text-muted">
                                The simulation scores people on today's data, so the absent person can still rank first. Next best available: {alternative.fullName} ({alternative.overallScore.toFixed(1)}).
                              </p>
                            )}
                            {!isNewTask && (
                              <Link to={`/allocation?task=${rec.taskId}`} className="link mt-1 inline-block text-xs">
                                Open in smart allocation
                              </Link>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  </Panel>
                )}

                <Panel title="Apply to the live project" description="Applying repeats the same scenario on the server and saves its effect.">
                  {data.applicable ? (
                    <>
                      <ul className="space-y-1.5 text-sm text-body">
                        {data.changes.availability.map((a) => (
                          <li key={a.userId}>
                            {a.fullName} is marked as {a.available ? 'available' : 'unavailable'}.
                          </li>
                        ))}
                        {data.changes.projectDeadline && (
                          <li>
                            The project deadline moves from {formatDate(data.changes.projectDeadline.from)} to {formatDate(data.changes.projectDeadline.to)}.
                          </li>
                        )}
                        {data.changes.taskDeadlines.map((c) => (
                          <li key={c.taskId}>
                            “{c.title}” moves from {formatDate(c.from)} to {formatDate(c.to)}.
                          </li>
                        ))}
                        {data.changes.newTask && (
                          <li>
                            A new task “{data.changes.newTask.title}” is created, due {formatDate(data.changes.newTask.deadline)}, {data.changes.newTask.estimatedHours} hours, without an owner.
                          </li>
                        )}
                      </ul>
                      <button type="button" className="btn-primary mt-4" disabled={apply.isPending} onClick={() => setConfirming(true)}>
                        {apply.isPending && <Spinner className="h-4 w-4 text-current" />}
                        Apply these changes
                      </button>
                    </>
                  ) : (
                    <p className="text-sm text-muted">This scenario changes nothing that could be saved.</p>
                  )}
                </Panel>
              </>
            )}
          </div>
        </div>
      )}

      <ConfirmDialog
        open={confirming}
        onClose={() => setConfirming(false)}
        destructive={false}
        title="Apply the simulation to the live project?"
        confirmLabel="Apply changes"
        onConfirm={async () => {
          const { body } = build();
          if (body) await apply.mutateAsync(body);
        }}
      >
        {data && (
          <>
            This saves {plural(data.changes.taskDeadlines.length, 'task deadline change')}
            {data.changes.projectDeadline ? ', the new project deadline' : ''}
            {data.changes.availability.length > 0 ? `, ${plural(data.changes.availability.length, 'availability change')}` : ''}
            {data.changes.newTask ? ' and one new task' : ''}. The people affected are notified.
          </>
        )}
      </ConfirmDialog>
    </>
  );
}
