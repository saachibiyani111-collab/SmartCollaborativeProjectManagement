import { useQuery } from '@tanstack/react-query';
import { ShieldCheck } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bar, BarChart, CartesianGrid, Cell, LabelList, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { AXIS_STROKE, AXIS_TICK, BAR_SIZE, ChartLegend, ChartTooltip, GRID_STROKE, STATUS_FILL } from '@/components/charts';
import { Breakdown, DueText } from '@/components/data';
import { PriorityBadge, RiskBadge } from '@/components/badges';
import { EmptyState, ErrorState, LoadingBlock, PageHeader, Panel, ProgressBar, SegmentedControl, StatTile } from '@/components/ui';
import { useOrg } from '@/contexts/AuthContext';
import { useProjects } from '@/hooks/queries';
import { api, errorMessage } from '@/services/api';
import type { RiskAnalytics, RiskLevel } from '@/types';
import { formatDate } from '@/utils/format';

const LEVEL_FILL: Record<RiskLevel, string> = { HIGH_RISK: STATUS_FILL.danger, MEDIUM_RISK: STATUS_FILL.warn, LOW_RISK: STATUS_FILL.ok };
type Filter = 'ALL' | RiskLevel;

export default function RiskPage() {
  const { orgId, base } = useOrg();
  const [projectId, setProjectId] = useState('');
  const [filter, setFilter] = useState<Filter>('ALL');
  const projects = useProjects();
  const query = useQuery({
    queryKey: ['org', orgId, 'analytics', 'risk', projectId],
    queryFn: () => api.get<RiskAnalytics>(`${base}/analytics/risk`, { projectId: projectId || undefined }),
  });
  const data = query.data;
  const items = useMemo(() => (data?.items ?? []).filter((i) => filter === 'ALL' || i.riskLevel === filter), [data, filter]);
  const chartRows = (data?.items ?? [])
    .filter((i) => i.riskScore > 0)
    .slice(0, 10)
    .map((i) => ({ name: i.title.length > 26 ? `${i.title.slice(0, 25)}…` : i.title, score: i.riskScore, level: i.riskLevel, full: i.title, owner: i.assignedUserName ?? 'Unassigned' }));
  const manageable = (projects.data ?? []).filter((p) => p.canManage);

  return (
    <>
      <PageHeader
        title="Risk monitor"
        description="Open tasks ranked by the risk of missing their deadline. The score combines time left, progress, priority, unfinished prerequisites and missing owners."
        crumbs={[{ label: 'Risk monitor' }]}
        actions={
          <>
            <label htmlFor="risk-project" className="sr-only">
              Project
            </label>
            <select id="risk-project" className="input w-auto max-w-[18rem]" value={projectId} onChange={(e) => setProjectId(e.target.value)}>
              <option value="">All my projects</option>
              {manageable.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            <Link to="/what-if" className="btn-secondary">
              What-if simulation
            </Link>
          </>
        }
      />

      {query.isLoading && <LoadingBlock label="Assessing deadline risk" />}
      {query.isError && (
        <Panel flush>
          <ErrorState message={errorMessage(query.error)} onRetry={() => query.refetch()} />
        </Panel>
      )}

      {data && (
        <div className={query.isFetching ? 'space-y-6 opacity-60 transition-opacity' : 'space-y-6'}>
          <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-6">
            <StatTile label="High risk" value={data.summary.high} tone={data.summary.high > 0 ? 'danger' : undefined} />
            <StatTile label="Medium risk" value={data.summary.medium} tone={data.summary.medium > 0 ? 'warn' : undefined} />
            <StatTile label="Low risk" value={data.summary.low} />
            <StatTile label="Overdue" value={data.summary.overdue} tone={data.summary.overdue > 0 ? 'danger' : undefined} />
            <StatTile label="Waiting on another task" value={data.summary.dependencyRisks} />
            <StatTile label="Unassigned" value={data.summary.unassigned} tone={data.summary.unassigned > 0 ? 'warn' : undefined} to="/allocation" />
          </div>

          {data.summary.total === 0 ? (
            <Panel flush>
              <EmptyState icon={ShieldCheck} title="No open tasks to assess">
                Risk is calculated for tasks that are not done yet.
              </EmptyState>
            </Panel>
          ) : (
            <>
              <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
                <Panel title="Highest risk scores" description={`Up to ten tasks, as of ${formatDate(data.today)}. 60 or more is high risk, 30 or more is medium.`} className="lg:col-span-8">
                  {chartRows.length === 0 ? (
                    <p className="py-8 text-center text-sm text-muted">No task has a risk score above zero.</p>
                  ) : (
                    <>
                      <div style={{ height: chartRows.length * 38 + 50 }} role="img" aria-label={`Bar chart of risk scores: ${chartRows.map((r) => `${r.full} ${r.score}`).join(', ')}`}>
                        <ResponsiveContainer width="100%" height="100%">
                          <BarChart data={chartRows} layout="vertical" margin={{ top: 4, right: 36, bottom: 0, left: 8 }} barCategoryGap={10}>
                            <CartesianGrid horizontal={false} stroke={GRID_STROKE} />
                            <XAxis type="number" domain={[0, 100]} ticks={[0, 30, 60, 100]} tick={AXIS_TICK} stroke={AXIS_STROKE} tickLine={false} />
                            <YAxis type="category" dataKey="name" width={170} tick={{ ...AXIS_TICK, fill: 'rgb(var(--body))' }} stroke={AXIS_STROKE} tickLine={false} />
                            <Tooltip cursor={{ fill: 'rgb(var(--ink) / 0.04)' }} content={<ChartTooltip describe={(row) => `${String(row.full)}, ${String(row.owner)}`} />} />
                            {[30, 60].map((x) => (
                              <ReferenceLine key={x} x={x} stroke={AXIS_STROKE} strokeDasharray="3 3" />
                            ))}
                            <Bar dataKey="score" name="Risk score" barSize={BAR_SIZE} radius={[0, 4, 4, 0]} isAnimationActive={false}>
                              {chartRows.map((row) => (
                                <Cell key={row.full} fill={LEVEL_FILL[row.level]} />
                              ))}
                              <LabelList dataKey="score" position="right" style={{ fill: 'rgb(var(--ink))', fontSize: 12, fontWeight: 600 }} />
                            </Bar>
                          </BarChart>
                        </ResponsiveContainer>
                      </div>
                      <ChartLegend
                        items={[
                          { label: 'High risk, 60 or more', color: STATUS_FILL.danger },
                          { label: 'Medium risk, 30 to 59', color: STATUS_FILL.warn },
                          { label: 'Low risk, below 30', color: STATUS_FILL.ok },
                        ]}
                      />
                    </>
                  )}
                </Panel>
                <Panel title="Open tasks by risk level" className="lg:col-span-4">
                  <Breakdown
                    unit="open tasks"
                    parts={[
                      { key: 'high', label: 'High risk', value: data.summary.high, color: 'bg-danger' },
                      { key: 'medium', label: 'Medium risk', value: data.summary.medium, color: 'bg-warn' },
                      { key: 'low', label: 'Low risk', value: data.summary.low, color: 'bg-ok' },
                    ]}
                  />
                  <p className="mt-4 text-[0.8125rem] text-muted">{data.summary.dueThisWeek} open tasks are due within seven days.</p>
                </Panel>
              </div>

              <Panel
                title="Assessed tasks"
                actions={
                  <SegmentedControl<Filter>
                    label="Risk level"
                    value={filter}
                    onChange={setFilter}
                    options={[
                      { value: 'ALL', label: `All (${data.summary.total})` },
                      { value: 'HIGH_RISK', label: `High (${data.summary.high})` },
                      { value: 'MEDIUM_RISK', label: `Medium (${data.summary.medium})` },
                      { value: 'LOW_RISK', label: `Low (${data.summary.low})` },
                    ]}
                  />
                }
                flush
              >
                {items.length === 0 ? (
                  <p className="px-5 py-10 text-center text-sm text-muted">No task at this risk level.</p>
                ) : (
                  <ul className="divide-y divide-line">
                    {items.map((i) => (
                      <li key={i.taskId} className="grid grid-cols-1 gap-x-6 gap-y-2 px-5 py-4 lg:grid-cols-[minmax(0,4fr)_minmax(0,5fr)_9rem]">
                        <div className="min-w-0">
                          <Link to={`/tasks/${i.taskId}`} className="block truncate text-sm font-semibold text-ink hover:text-brand hover:underline">
                            {i.title}
                          </Link>
                          <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
                            <span className="truncate">{i.projectName}</span>
                            <PriorityBadge priority={i.priority} />
                            <span>{i.assignedUserName ?? 'Unassigned'}</span>
                          </p>
                          <div className="mt-2 flex items-center gap-3">
                            <DueText deadline={i.deadline} daysLeft={i.daysLeft} />
                            <div className="flex w-28 items-center gap-2">
                              <ProgressBar value={i.progress} label={`Progress of ${i.title}`} />
                              <span className="text-xs font-medium text-body">{i.progress}%</span>
                            </div>
                          </div>
                        </div>
                        <div className="min-w-0 text-[0.8125rem] leading-relaxed">
                          <p className="text-body">{i.explanation}</p>
                          {i.blockingPrerequisite && (
                            <p className="mt-1 text-muted">
                              Waiting for{' '}
                              <Link to={`/tasks/${i.blockingPrerequisite.id}`} className="link">
                                {i.blockingPrerequisite.title}
                              </Link>
                            </p>
                          )}
                          <p className="mt-1.5 text-ink">
                            <span className="font-semibold">What to do:</span> {i.recommendedAction}
                          </p>
                        </div>
                        <div className="flex items-start justify-between gap-3 lg:flex-col lg:items-end">
                          <RiskBadge level={i.riskLevel} />
                          <p className="text-sm text-muted">
                            Score <span className="font-semibold text-ink">{i.riskScore.toFixed(0)}</span>
                          </p>
                          {i.unassigned && (
                            <Link to={`/allocation?task=${i.taskId}`} className="btn-secondary btn-sm">
                              Find an owner
                            </Link>
                          )}
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </Panel>
            </>
          )}
        </div>
      )}
    </>
  );
}
