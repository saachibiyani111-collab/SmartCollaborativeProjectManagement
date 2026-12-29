/**
 * Smart allocation: run the engine for a task, compare the candidates, then approve the
 * recommendation, choose somebody else or reject it. Nothing is assigned without that decision.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import clsx from 'clsx';
import { Check, RefreshCw, UserCheck, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { FACTORS, FactorLegend, ScoreBar, TallScoreBar, type FactorScores } from '@/components/ScoreBar';
import { DueText } from '@/components/data';
import { Chip, PriorityBadge, SkillChip } from '@/components/badges';
import { Avatar, EmptyState, ErrorState, Hint, InlineAlert, LoadingBlock, PageHeader, Panel, ScrollX, SegmentedControl, Spinner, Tabs } from '@/components/ui';
import { useOrg } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { useProjects } from '@/hooks/queries';
import { api, errorMessage } from '@/services/api';
import type { AllocatableTask, Candidate, CandidatePool, Evaluation } from '@/types';
import { plural } from '@/utils/format';
import { DecisionsPanel, ReallocationPanel, WeightsPanel } from './AllocationPanels';

export const scoresOf = (c: Pick<Candidate, 'skillMatch' | 'workloadScore' | 'availabilityScore' | 'deadlineFit' | 'handoffBonus' | 'overallScore'>): FactorScores => ({
  skill: c.skillMatch,
  workload: c.workloadScore,
  availability: c.availabilityScore,
  deadline: c.deadlineFit,
  handoff: c.handoffBonus,
  overall: c.overallScore,
});

type TabId = 'recommend' | 'reallocate' | 'decisions' | 'weights';

/* Compact cells: the comparison has nine columns and must fit beside the task list. */
const HEAD = 'border-b border-line bg-sunken px-2.5 py-2.5 text-left text-xs font-semibold text-muted first:pl-5 last:pr-5';
const CELL = 'border-b border-line px-2.5 py-3 align-middle first:pl-5 last:pr-5';

function TaskPicker({ tasks, selectedId, onSelect }: { tasks: AllocatableTask[]; selectedId: number | null; onSelect: (id: number) => void }) {
  return (
    <ul className="max-h-[70vh] divide-y divide-line overflow-y-auto" aria-label="Open tasks">
      {tasks.map((t) => (
        <li key={t.id}>
          <button
            type="button"
            onClick={() => onSelect(t.id)}
            aria-current={selectedId === t.id}
            className={clsx('block w-full px-4 py-3 text-left transition-colors', selectedId === t.id ? 'bg-brand-soft' : 'hover:bg-ink/[0.03]')}
          >
            <span className="flex items-start justify-between gap-2">
              <span className="min-w-0 text-sm font-medium text-ink">{t.title}</span>
              {t.unassigned ? <Chip tone="warn">Unassigned</Chip> : <span className="shrink-0 text-xs text-muted">{t.assignedUserName}</span>}
            </span>
            <span className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
              <span className="truncate">{t.projectName}</span>
              <PriorityBadge priority={t.priority} />
              <DueText deadline={t.deadline} daysLeft={t.daysLeft} />
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}

function CandidateTags({ c }: { c: Candidate }) {
  return (
    <>
      {!c.available && <Chip tone="warn">Unavailable</Chip>}
      {c.overloaded && <Chip tone="danger">Workload 90% or more</Chip>}
      {!c.inProject && <Chip>Not on this project yet</Chip>}
    </>
  );
}

function EvaluationView({ taskId, pool, setPool, triggerReason, onDecided }: { taskId: number; pool: CandidatePool; setPool: (p: CandidatePool) => void; triggerReason: string | null; onDecided: () => void }) {
  const { orgId, base } = useOrg();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [chosenId, setChosenId] = useState<number | null>(null);
  const [note, setNote] = useState('');
  const evaluation = useQuery({
    queryKey: ['org', orgId, 'allocation', 'evaluate', taskId, pool, triggerReason],
    queryFn: () => api.post<Evaluation>(`${base}/allocation/tasks/${taskId}/evaluate`, { pool, triggerReason }),
  });
  useEffect(() => {
    setChosenId(null);
    setNote('');
  }, [taskId, pool]);

  const refresh = () => {
    for (const area of ['allocation', 'tasks', 'task', 'projects', 'project', 'dashboard', 'analytics', 'team']) void queryClient.invalidateQueries({ queryKey: ['org', orgId, area] });
  };
  const approve = useMutation({
    mutationFn: (userId: number) => api.post<{ chosen: { fullName: string; overallScore: number }; overridden: boolean }>(`${base}/allocation/tasks/${taskId}/approve`, { pool, userId, note: note.trim() || null, triggerReason }),
    onSuccess: (result) => {
      toast.success(`Assigned to ${result.chosen.fullName}${result.overridden ? ' (your choice, not the top recommendation)' : ''}.`);
      refresh();
      onDecided();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const reject = useMutation({
    mutationFn: () => api.post(`${base}/allocation/tasks/${taskId}/reject`, { pool, note: note.trim() || null, triggerReason }),
    onSuccess: () => {
      toast.success('Recommendation rejected. The assignment was not changed.');
      refresh();
      onDecided();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  if (evaluation.isLoading) return <LoadingBlock label="Scoring the candidates" />;
  if (evaluation.isError) return <ErrorState message={errorMessage(evaluation.error)} onRetry={() => evaluation.refetch()} />;
  const data = evaluation.data as Evaluation;
  const { task, recommendation: rec, weights, hints } = data;
  const candidates = rec.candidates;
  const top = candidates[0];
  const chosen = candidates.find((c) => c.memberId === (chosenId ?? rec.recommendedMemberId)) ?? top;
  const busy = approve.isPending || reject.isPending;

  return (
    <div className="space-y-5 p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <Link to={`/tasks/${task.id}`} className="text-base font-semibold text-ink hover:text-brand hover:underline">
            {task.title}
          </Link>
          <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
            <span>{task.projectName}</span>
            <PriorityBadge priority={task.priority} />
            <DueText deadline={task.deadline} daysLeft={task.daysLeft} />
            <span>
              {task.estimatedHours} hours, complexity {task.complexity} of 5
            </span>
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            {task.requiredSkills.length === 0 ? <span className="text-xs text-muted">No specific skills required</span> : task.requiredSkills.map((s) => <SkillChip key={s.name} name={s.name} level={s.level} />)}
          </div>
        </div>
        <div className="flex items-center gap-2">
          <SegmentedControl<CandidatePool>
            label="Candidates"
            value={pool}
            onChange={setPool}
            options={[
              { value: 'ORGANIZATION', label: 'Whole organization' },
              { value: 'PROJECT', label: 'Project team' },
            ]}
          />
          <button type="button" className="btn-icon" onClick={() => evaluation.refetch()} disabled={evaluation.isFetching} aria-label="Run the evaluation again">
            <RefreshCw className={clsx('h-4 w-4', evaluation.isFetching && 'animate-spin')} />
          </button>
        </div>
      </div>

      {triggerReason && <InlineAlert tone="info">Reallocation check, triggered by: {triggerReason}</InlineAlert>}
      {task.assignedUserName && !triggerReason && <InlineAlert tone="info">Currently assigned to {task.assignedUserName}. Approving a candidate reassigns the task.</InlineAlert>}

      {!top ? (
        <EmptyState icon={UserCheck} title="No candidates">
          {pool === 'PROJECT' ? 'This project has no team members yet. Add people on the project team tab or evaluate the whole organization.' : 'The organization has no team members yet. Invite people from Settings, Members.'}
        </EmptyState>
      ) : (
        <>
          <section className="rounded-card border border-line bg-sunken p-4" aria-label="Recommended candidate">
            <div className="flex flex-wrap items-center gap-3">
              <Avatar name={top.fullName} color={top.avatarColor} size="lg" />
              <div className="min-w-0 flex-1">
                <p className="text-xs font-medium text-muted">Recommended</p>
                <p className="truncate text-[0.9375rem] font-semibold text-ink">{top.fullName}</p>
                <p className="truncate text-xs text-muted">{top.jobTitle ?? 'Team member'}</p>
              </div>
              <p className="figure text-[2.25rem] leading-none" aria-label={`Overall score ${top.overallScore.toFixed(1)} of 100`}>
                {top.overallScore.toFixed(1)}
              </p>
            </div>
            <div className="mt-3">
              <TallScoreBar scores={scoresOf(top)} weights={weights} animate />
            </div>
            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
              <FactorLegend weights={weights} />
              <span className="flex flex-wrap gap-1.5">
                <CandidateTags c={top} />
              </span>
            </div>
            <p className="mt-3 whitespace-pre-line text-[0.8125rem] leading-relaxed text-body">{rec.detailedReason}</p>
          </section>

          {hints.topIsUnavailable && (
            <InlineAlert tone="warn">
              {top.fullName} is marked unavailable. The engine lowers the score of unavailable people but still ranks them.
              {hints.nextBestAvailable ? ` Next best available person: ${hints.nextBestAvailable.fullName} (${hints.nextBestAvailable.overallScore.toFixed(1)}).` : ''}
            </InlineAlert>
          )}
          {hints.topIsOverloaded && (
            <InlineAlert tone="warn">
              {top.fullName} is at 90% workload or more and cannot receive another task.
              {hints.nextBestAvailable ? ` Next best available person: ${hints.nextBestAvailable.fullName} (${hints.nextBestAvailable.overallScore.toFixed(1)}).` : ''}
            </InlineAlert>
          )}

          <section aria-label="All candidates">
            <h3 className="mb-2 flex items-center gap-1.5 font-sans text-[0.8125rem] font-semibold text-ink">
              Compare {plural(candidates.length, 'candidate')}
              <Hint text="Each column is the factor's score from 0 to 100. The bar shows what the factor contributes after its weight is applied. Tick a row to assign somebody other than the recommendation." />
            </h3>
            <ScrollX label="Comparison of all candidates" className="-mx-5 border-y border-line">
              <table className="w-full min-w-[45rem] table-fixed border-collapse">
                <thead>
                  <tr>
                    <th className={clsx(HEAD, 'w-9')} aria-label="Choose" />
                    <th className={HEAD}>Candidate</th>
                    <th className={clsx(HEAD, 'w-[7rem]')}>Contribution</th>
                    <th className={clsx(HEAD, 'w-[4rem] text-right')}>Overall</th>
                    {FACTORS.map((f) => (
                      <th key={f.key} className={clsx(HEAD, 'w-[3.9rem] text-right')} title={f.long}>
                        <span className="inline-flex items-center gap-1">
                          <span className={clsx('h-2 w-2 shrink-0 rounded-sm', f.bar)} aria-hidden />
                          {f.key === 'availability' ? 'Avail.' : f.key === 'workload' ? 'Load' : f.key === 'deadline' ? 'Due' : f.label}
                        </span>
                      </th>
                    ))}
                    <th className={clsx(HEAD, 'w-[4rem] text-right')}>Bonus</th>
                  </tr>
                </thead>
                <tbody>
                  {candidates.map((c, index) => {
                    const selected = chosen?.memberId === c.memberId;
                    return (
                      <tr key={c.memberId} className={clsx(selected && 'bg-brand-soft/60')}>
                        <td className={CELL}>
                          <input type="radio" name="candidate" className="h-4 w-4 accent-[rgb(var(--brand))]" checked={selected} disabled={c.overloaded && c.memberId !== task.assignedUserId} onChange={() => setChosenId(c.memberId)} aria-label={`Choose ${c.fullName}`} />
                        </td>
                        <td className={CELL}>
                          <div className="flex items-center gap-2.5">
                            <span className="w-3 text-center text-xs font-medium text-muted">{index + 1}</span>
                            <Avatar name={c.fullName} color={c.avatarColor} size="sm" />
                            <div className="min-w-0">
                              <Link to={`/team/${c.memberId}`} className="block truncate text-sm font-medium text-ink hover:text-brand hover:underline">
                                {c.fullName}
                              </Link>
                              <p className="text-xs text-muted">
                                {c.effectiveWorkload.toFixed(1)}% workload now, {plural(c.activeTaskCount, 'open task')}
                              </p>
                              <div className="mt-1 flex flex-wrap gap-1 empty:hidden">
                                {c.memberId === rec.recommendedMemberId && <Chip tone="brand">Recommended</Chip>}
                                {c.memberId === task.assignedUserId && <Chip>Current assignee</Chip>}
                                <CandidateTags c={c} />
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className={CELL}>
                          <ScoreBar scores={scoresOf(c)} weights={weights} />
                        </td>
                        <td className={clsx(CELL, 'text-right text-sm font-semibold text-ink')}>{c.overallScore.toFixed(1)}</td>
                        <td className={clsx(CELL, 'text-right text-sm')}>{c.skillMatch.toFixed(0)}</td>
                        <td className={clsx(CELL, 'text-right text-sm')}>{c.workloadScore.toFixed(0)}</td>
                        <td className={clsx(CELL, 'text-right text-sm')}>{c.availabilityScore.toFixed(0)}</td>
                        <td className={clsx(CELL, 'text-right text-sm')}>{c.deadlineFit.toFixed(0)}</td>
                        <td className={clsx(CELL, 'text-right text-sm')}>{c.handoffBonus > 0 ? `+${c.handoffBonus.toFixed(1)}` : '0'}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </ScrollX>
          </section>

          <section className="rounded-card border border-line p-4" aria-label="Decision">
            <label htmlFor="decision-note" className="label">
              Note for the decision record
            </label>
            <textarea id="decision-note" className="input" rows={2} maxLength={500} placeholder="Optional, for example why you chose somebody else" value={note} onChange={(e) => setNote(e.target.value)} />
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <button type="button" className="btn-primary" disabled={busy || !chosen || (chosen.overloaded && chosen.memberId !== task.assignedUserId)} onClick={() => chosen && approve.mutate(chosen.memberId)}>
                {approve.isPending ? <Spinner className="h-4 w-4 text-current" /> : <Check className="h-4 w-4" />}
                Approve and assign to {chosen?.fullName}
              </button>
              <button type="button" className="btn-secondary" disabled={busy} onClick={() => reject.mutate()}>
                <X className="h-4 w-4" /> Reject recommendation
              </button>
              {chosen && chosen.memberId !== rec.recommendedMemberId && <Chip tone="warn">Your choice differs from the recommendation</Chip>}
            </div>
            <p className="mt-2 text-xs text-muted">The server repeats the evaluation when you approve, so the stored scores are the ones valid at that moment.</p>
          </section>
        </>
      )}
    </div>
  );
}

export default function AllocationPage() {
  const { orgId, base, isAdmin } = useOrg();
  const [params, setParams] = useSearchParams();
  const [tab, setTab] = useState<TabId>('recommend');
  const [projectId, setProjectId] = useState('');
  const [unassignedOnly, setUnassignedOnly] = useState(false);
  const [pool, setPool] = useState<CandidatePool>('ORGANIZATION');
  const [trigger, setTrigger] = useState<{ taskId: number; reason: string } | null>(null);
  const projects = useProjects();
  const selectedId = Number(params.get('task')) || null;

  const tasks = useQuery({
    queryKey: ['org', orgId, 'allocation', 'tasks', projectId],
    queryFn: async () => (await api.get<{ tasks: AllocatableTask[] }>(`${base}/allocation/tasks`, { projectId: projectId || undefined })).tasks,
  });
  const list = useMemo(() => (tasks.data ?? []).filter((t) => !unassignedOnly || t.unassigned), [tasks.data, unassignedOnly]);
  const select = (id: number | null, reason: string | null = null) => {
    setTrigger(id && reason ? { taskId: id, reason } : null);
    setParams(id ? { task: String(id) } : {}, { replace: true });
  };
  const manageable = (projects.data ?? []).filter((p) => p.canManage);
  const unassigned = (tasks.data ?? []).filter((t) => t.unassigned).length;

  return (
    <>
      <PageHeader
        title="Smart allocation"
        description="The engine scores every candidate for a task on skill, workload, availability and deadline fit. You see the ranking and the reasons, then decide."
        crumbs={[{ label: 'Smart allocation' }]}
      />
      <Tabs<TabId>
        label="Smart allocation sections"
        value={tab}
        onChange={setTab}
        tabs={[
          { id: 'recommend', label: 'Recommendations', count: unassigned },
          { id: 'reallocate', label: 'Reallocation checks' },
          { id: 'decisions', label: 'Decision history' },
          { id: 'weights', label: 'Weights' },
        ]}
      />

      {/* On laptop screens (1280 to 1535 px) the task list keeps a fixed width, so that the comparison table has room for the names. */}
      {tab === 'recommend' && (
        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12 xl:grid-cols-[19rem_minmax(0,1fr)] 2xl:grid-cols-12">
          <Panel title="Open tasks" description="Unassigned tasks first, then by deadline." className="lg:col-span-4 xl:col-span-1 2xl:col-span-4" flush>
            <div className="flex flex-wrap items-center gap-2 border-b border-line p-3">
              <select className="input w-auto min-w-0 flex-1" aria-label="Project" value={projectId} onChange={(e) => setProjectId(e.target.value)}>
                <option value="">All my projects</option>
                {manageable.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
              <label className="flex h-9 cursor-pointer items-center gap-2 text-sm text-body">
                <input type="checkbox" className="h-4 w-4 accent-[rgb(var(--brand))]" checked={unassignedOnly} onChange={(e) => setUnassignedOnly(e.target.checked)} />
                Unassigned only
              </label>
            </div>
            {tasks.isLoading && <LoadingBlock label="Loading tasks" />}
            {tasks.isError && <ErrorState message={errorMessage(tasks.error)} onRetry={() => tasks.refetch()} />}
            {tasks.data && list.length === 0 && <p className="px-5 py-10 text-center text-sm text-muted">{unassignedOnly ? 'Every open task has an owner.' : 'There are no open tasks in the projects you manage.'}</p>}
            {list.length > 0 && <TaskPicker tasks={list} selectedId={selectedId} onSelect={(id) => select(id)} />}
          </Panel>

          <Panel className="lg:col-span-8 xl:col-span-1 2xl:col-span-8" flush>
            {selectedId ? (
              <EvaluationView key={selectedId} taskId={selectedId} pool={pool} setPool={setPool} triggerReason={trigger?.taskId === selectedId ? trigger.reason : null} onDecided={() => setTrigger(null)} />
            ) : (
              <EmptyState icon={UserCheck} title="Choose a task to evaluate">
                Pick a task on the left. The engine scores every candidate and shows the ranking with the reasons. Nothing is assigned until you approve.
              </EmptyState>
            )}
          </Panel>
        </div>
      )}

      {tab === 'reallocate' && (
        <ReallocationPanel
          pool={pool}
          setPool={setPool}
          onReview={(taskId, reason) => {
            select(taskId, reason);
            setTab('recommend');
          }}
        />
      )}
      {tab === 'decisions' && <DecisionsPanel />}
      {tab === 'weights' && <WeightsPanel canEdit={isAdmin} />}
    </>
  );
}
