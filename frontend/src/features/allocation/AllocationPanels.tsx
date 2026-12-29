/**
 * The other three sections of smart allocation: reallocation checks, decision history and weights.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import clsx from 'clsx';
import { ChevronDown, ChevronRight, RotateCcw } from 'lucide-react';
import { Fragment, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { FACTORS, FactorLegend, ScoreBar, TallScoreBar } from '@/components/ScoreBar';
import { DueText } from '@/components/data';
import { Chip } from '@/components/badges';
import { Avatar, EmptyState, ErrorState, InlineAlert, LoadingBlock, Pagination, Panel, ScrollX, SegmentedControl, Spinner } from '@/components/ui';
import { useOrg } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { useWeights } from '@/hooks/queries';
import { api, errorMessage } from '@/services/api';
import type { CandidatePool, Decision, ReallocationSuggestion, Weights } from '@/types';
import { formatDateTime } from '@/utils/format';

const DEFAULT_WEIGHTS: Weights = { skill: 0.4, workload: 0.25, availability: 0.2, deadline: 0.15 };

// ---------------------------------------------------------------- reallocation checks
export function ReallocationPanel({ pool, setPool, onReview }: { pool: CandidatePool; setPool: (p: CandidatePool) => void; onReview: (taskId: number, reason: string) => void }) {
  const { orgId, base } = useOrg();
  const query = useQuery({
    queryKey: ['org', orgId, 'allocation', 'reallocation', pool],
    queryFn: () => api.get<{ suggestions: ReallocationSuggestion[]; evaluatedOn: string }>(`${base}/allocation/reallocation`, { pool }),
  });
  const suggestions = query.data?.suggestions ?? [];

  return (
    <Panel
      title="Assigned tasks that may need a new owner"
      description="A task appears here when its assignee is unavailable or above 85% workload, when the deadline is within 2 days with less than 50% progress, or when a task it depends on is late."
      actions={
        <SegmentedControl<CandidatePool>
          label="Candidates"
          value={pool}
          onChange={setPool}
          options={[
            { value: 'ORGANIZATION', label: 'Whole organization' },
            { value: 'PROJECT', label: 'Project team' },
          ]}
        />
      }
      flush
    >
      {query.isLoading && <LoadingBlock label="Checking assigned tasks" />}
      {query.isError && <ErrorState message={errorMessage(query.error)} onRetry={() => query.refetch()} />}
      {query.data && suggestions.length === 0 && <EmptyState title="No task needs a new owner">None of the reallocation triggers applies to the open tasks you manage.</EmptyState>}
      {suggestions.length > 0 && (
        <ul className="divide-y divide-line">
          {suggestions.map((s) => {
            const best = s.hints.topIsCurrentAssignee || s.hints.topIsUnavailable || s.hints.topIsOverloaded ? s.hints.nextBestAvailable : s.recommendation.recommendedMemberId ? { fullName: s.recommendation.recommendedMemberName as string, overallScore: s.recommendation.overallScore } : null;
            return (
              <li key={s.task.id} className="grid grid-cols-1 gap-x-6 gap-y-3 px-5 py-4 lg:grid-cols-[minmax(0,5fr)_minmax(0,4fr)_auto] lg:items-center">
                <div className="min-w-0">
                  <Link to={`/tasks/${s.task.id}`} className="block truncate text-sm font-semibold text-ink hover:text-brand hover:underline">
                    {s.task.title}
                  </Link>
                  <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
                    <span>{s.task.projectName}</span>
                    <DueText deadline={s.task.deadline} daysLeft={s.task.daysLeft} />
                    <span>{s.task.progress}% done</span>
                  </p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {s.triggers.map((t) => (
                      <Chip key={t} tone="warn">
                        {t}
                      </Chip>
                    ))}
                  </div>
                </div>
                <div className="text-sm">
                  <p className="text-xs text-muted">Now with</p>
                  <p className="font-medium text-ink">
                    {s.task.assignedUserName} <span className="font-normal text-muted">at {s.assigneeWorkload.toFixed(1)}% workload</span>
                  </p>
                  <p className="mt-1.5 text-xs text-muted">Suggested</p>
                  {best ? (
                    <p className="flex items-center gap-2 font-medium text-ink">
                      <Avatar name={best.fullName} size="sm" /> {best.fullName} <span className="font-semibold">{best.overallScore.toFixed(1)}</span>
                    </p>
                  ) : (
                    <p className="text-muted">Nobody else is available</p>
                  )}
                </div>
                <button type="button" className="btn-secondary btn-sm" onClick={() => onReview(s.task.id, s.triggerReason)}>
                  Review candidates
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}

// ---------------------------------------------------------------- decision history
export function DecisionsPanel() {
  const { orgId, base } = useOrg();
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<number | null>(null);
  const query = useQuery({
    queryKey: ['org', orgId, 'allocation', 'decisions', page],
    queryFn: () => api.get<{ items: Decision[]; total: number; pageSize: number }>(`${base}/allocation/decisions`, { page, pageSize: 15 }),
  });
  const items = query.data?.items ?? [];

  return (
    <Panel title="Decision history" description="Every approval and rejection with the scores and weights that applied at that moment." flush>
      {query.isLoading && <LoadingBlock label="Loading decisions" />}
      {query.isError && <ErrorState message={errorMessage(query.error)} onRetry={() => query.refetch()} />}
      {query.data && items.length === 0 && <EmptyState title="No decisions yet">Approve or reject a recommendation and it is recorded here.</EmptyState>}
      {items.length > 0 && (
        <ScrollX label="Decision history">
          <table className="w-full min-w-[56rem] border-collapse">
            <thead>
              <tr>
                <th className="table-head w-10" aria-label="Details" />
                <th className="table-head">Task</th>
                <th className="table-head">Decision</th>
                <th className="table-head">Assigned to</th>
                <th className="table-head w-[11rem]">Score</th>
                <th className="table-head">Decided by</th>
              </tr>
            </thead>
            <tbody>
              {items.map((d) => {
                const weights = d.weights ?? DEFAULT_WEIGHTS;
                const expanded = open === d.id;
                const overridden = d.decision === 'APPROVED' && d.chosenUserName !== d.recommendedUserName;
                return (
                  <Fragment key={d.id}>
                    <tr>
                      <td className="table-cell">
                        <button type="button" className="btn-icon h-7 w-7" onClick={() => setOpen(expanded ? null : d.id)} aria-expanded={expanded} aria-label={`${expanded ? 'Hide' : 'Show'} details of the decision for ${d.taskTitle}`}>
                          {expanded ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                        </button>
                      </td>
                      <td className="table-cell max-w-[18rem]">
                        <Link to={`/tasks/${d.taskId}`} className="block truncate text-sm font-medium text-ink hover:text-brand hover:underline">
                          {d.taskTitle}
                        </Link>
                        <span className="block truncate text-xs text-muted">{d.projectName}</span>
                      </td>
                      <td className="table-cell">
                        <Chip tone={d.decision === 'APPROVED' ? 'ok' : 'danger'}>{d.decision === 'APPROVED' ? 'Approved' : 'Rejected'}</Chip>
                        {overridden && <span className="mt-1 block text-xs text-muted">Manager's own choice</span>}
                      </td>
                      <td className="table-cell text-sm">
                        {d.decision === 'APPROVED' ? d.chosenUserName : <span className="text-muted">Unchanged</span>}
                        {(overridden || d.decision === 'REJECTED') && d.recommendedUserName && <span className="block text-xs text-muted">Recommended: {d.recommendedUserName}</span>}
                      </td>
                      <td className="table-cell">
                        <div className="flex items-center gap-2">
                          <span className="w-10 text-sm font-semibold text-ink">{d.overallScore.toFixed(1)}</span>
                          <ScoreBar dense scores={{ skill: d.skillScore, workload: d.workloadScore, availability: d.availabilityScore, deadline: d.deadlineScore, handoff: d.handoffBonus, overall: d.overallScore }} weights={weights} />
                        </div>
                      </td>
                      <td className="table-cell text-sm">
                        {d.decidedByName ?? 'Former member'}
                        <span className="block whitespace-nowrap text-xs text-muted">{formatDateTime(d.createdAt)}</span>
                      </td>
                    </tr>
                    {expanded && (
                      <tr>
                        <td className="border-b border-line bg-sunken/60 px-5 py-4" colSpan={6}>
                          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
                            <div>
                              <p className="text-xs font-medium text-muted">Explanation</p>
                              <p className="mt-1 whitespace-pre-line text-[0.8125rem] leading-relaxed text-body">{d.explanation ?? 'No explanation stored.'}</p>
                              {d.triggerReason && <p className="mt-2 text-[0.8125rem] text-body">Triggered by: {d.triggerReason}</p>}
                              {d.note && <p className="mt-2 text-[0.8125rem] text-body">Note: {d.note}</p>}
                              <FactorLegend weights={weights} className="mt-3" />
                            </div>
                            <div>
                              <p className="text-xs font-medium text-muted">Candidates at that moment</p>
                              <ol className="mt-2 space-y-2">
                                {(d.candidates ?? []).map((c, i) => (
                                  <li key={c.memberId} className="flex items-center gap-2.5 text-sm">
                                    <span className="w-4 text-center text-xs text-muted">{i + 1}</span>
                                    <span className="w-32 shrink-0 truncate text-ink">{c.fullName}</span>
                                    <span className="min-w-0 flex-1">
                                      <ScoreBar dense scores={{ skill: c.skillMatch, workload: c.workloadScore, availability: c.availabilityScore, deadline: c.deadlineFit, handoff: c.handoffBonus, overall: c.overallScore }} weights={weights} />
                                    </span>
                                    <span className="w-10 text-right font-semibold text-ink">{c.overallScore.toFixed(1)}</span>
                                  </li>
                                ))}
                              </ol>
                            </div>
                          </div>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </ScrollX>
      )}
      {query.data && <Pagination page={page} pageSize={query.data.pageSize} total={query.data.total} onChange={setPage} />}
    </Panel>
  );
}

// ---------------------------------------------------------------- weights
export function WeightsPanel({ canEdit }: { canEdit: boolean }) {
  const { orgId, base } = useOrg();
  const toast = useToast();
  const queryClient = useQueryClient();
  const current = useWeights();
  const [values, setValues] = useState<Record<keyof Weights, string>>({ skill: '40', workload: '25', availability: '20', deadline: '15' });

  useEffect(() => {
    const p = current.data?.percentages;
    if (p) setValues({ skill: String(p.skill), workload: String(p.workload), availability: String(p.availability), deadline: String(p.deadline) });
  }, [current.data]);

  const numbers = { skill: Number(values.skill), workload: Number(values.workload), availability: Number(values.availability), deadline: Number(values.deadline) };
  const valid = Object.values(values).every((v) => v.trim() !== '') && Object.values(numbers).every((n) => Number.isFinite(n) && n >= 0 && n <= 100);
  const sum = Math.round((numbers.skill + numbers.workload + numbers.availability + numbers.deadline) * 100) / 100;
  const sumOk = valid && Math.abs(sum - 100) < 0.001;
  const saved = current.data?.percentages;
  const dirty = saved ? (Object.keys(numbers) as (keyof Weights)[]).some((k) => numbers[k] !== saved[k]) : false;
  const preview: Weights = sumOk ? { skill: numbers.skill / 100, workload: numbers.workload / 100, availability: numbers.availability / 100, deadline: numbers.deadline / 100 } : (current.data?.weights ?? DEFAULT_WEIGHTS);

  const save = useMutation({
    mutationFn: () => api.put(`${base}/allocation/weights`, numbers),
    onSuccess: () => {
      toast.success('Weights saved. New evaluations use them from now on.');
      for (const area of ['allocation', 'dashboard']) void queryClient.invalidateQueries({ queryKey: ['org', orgId, area] });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  if (current.isLoading) return <LoadingBlock label="Loading the weights" />;
  if (current.isError) return <ErrorState message={errorMessage(current.error)} onRetry={() => current.refetch()} />;

  const example = { skill: 100, workload: 82, availability: 90, deadline: 95, handoff: 0 };
  const exampleOverall = example.skill * preview.skill + example.workload * preview.workload + example.availability * preview.availability + example.deadline * preview.deadline;

  return (
    <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
      <Panel title="Allocation weights" description="How much each factor counts in the overall score. The four percentages must add up to exactly 100." className="lg:col-span-7">
        {!canEdit && (
          <div className="mb-4">
            <InlineAlert tone="info">Only an administrator can change the weights. You can see the values that are in use.</InlineAlert>
          </div>
        )}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (sumOk && canEdit) save.mutate();
          }}
        >
          <div className="space-y-4">
            {FACTORS.map((f) => (
              <div key={f.key} className="grid grid-cols-[minmax(0,1fr)_7rem] items-start gap-4">
                <div>
                  <label htmlFor={`weight-${f.key}`} className="flex items-center gap-2 text-sm font-medium text-ink">
                    <span className={clsx('h-2.5 w-2.5 rounded-sm', f.bar)} aria-hidden />
                    {f.long}
                  </label>
                  <p className="mt-0.5 text-xs leading-relaxed text-muted">{f.help}</p>
                </div>
                <div className="relative">
                  <input
                    id={`weight-${f.key}`}
                    type="number"
                    min={0}
                    max={100}
                    step="any"
                    inputMode="decimal"
                    className="input pr-7 text-right"
                    value={values[f.key]}
                    disabled={!canEdit}
                    onChange={(e) => setValues((v) => ({ ...v, [f.key]: e.target.value }))}
                  />
                  <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-muted">%</span>
                </div>
              </div>
            ))}
          </div>

          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
            <p className={clsx('text-sm font-medium', sumOk ? 'text-ok' : 'text-danger')} role="status">
              {valid ? `Total: ${sum}%${sumOk ? '' : `. ${sum < 100 ? `Add ${Math.round((100 - sum) * 100) / 100}` : `Remove ${Math.round((sum - 100) * 100) / 100}`} to reach 100.`}` : 'Enter a number from 0 to 100 in every field.'}
            </p>
            {canEdit && (
              <div className="flex gap-2">
                <button type="button" className="btn-ghost" onClick={() => setValues({ skill: '40', workload: '25', availability: '20', deadline: '15' })}>
                  <RotateCcw className="h-4 w-4" /> Use the defaults
                </button>
                <button type="submit" className="btn-primary" disabled={!sumOk || !dirty || save.isPending}>
                  {save.isPending && <Spinner className="h-4 w-4 text-current" />}
                  Save weights
                </button>
              </div>
            )}
          </div>
        </form>
      </Panel>

      <Panel title="What the weights do" description="The same candidate scored with the values on the left." className="lg:col-span-5">
        <div className="flex items-baseline justify-between">
          <span className="text-sm text-body">Skill 100, workload 82, availability 90, deadline 95</span>
          <span className="figure text-2xl">{exampleOverall.toFixed(1)}</span>
        </div>
        <div className="mt-3">
          <TallScoreBar scores={{ ...example, overall: exampleOverall }} weights={preview} />
        </div>
        <FactorLegend weights={preview} showBonus={false} className="mt-3" />
        <p className="mt-4 text-[0.8125rem] leading-relaxed text-muted">A handoff bonus of up to 10 points is added after the weighted sum. It is not affected by the weights.</p>
      </Panel>
    </div>
  );
}
