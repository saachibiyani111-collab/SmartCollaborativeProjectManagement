import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Bar, BarChart, CartesianGrid, Cell, LabelList, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { AXIS_STROKE, AXIS_TICK, BAR_SIZE, ChartLegend, ChartTooltip, DataTableToggle, GRID_STROKE, STATUS_FILL } from '@/components/charts';
import { Breakdown, WorkloadRow } from '@/components/data';
import { WorkloadBadge } from '@/components/badges';
import { EmptyState, ErrorState, LoadingBlock, PageHeader, Panel, StatTile } from '@/components/ui';
import { useOrg } from '@/contexts/AuthContext';
import { useProjects } from '@/hooks/queries';
import { api, errorMessage } from '@/services/api';
import type { WorkloadAnalytics, WorkloadClass } from '@/types';
import { formatDate, plural } from '@/utils/format';
import { WorkloadDetail } from '../team/TeamPages';

const CLASS_FILL: Record<WorkloadClass, string> = { LOW: STATUS_FILL.ok, MODERATE: STATUS_FILL.warn, HIGH: STATUS_FILL.danger, CRITICAL: STATUS_FILL.critical };
const CLASS_RANGE: { key: WorkloadClass; label: string; color: string; bg: string }[] = [
  { key: 'LOW', label: 'Low, up to 35%', color: STATUS_FILL.ok, bg: 'bg-ok' },
  { key: 'MODERATE', label: 'Moderate, up to 70%', color: STATUS_FILL.warn, bg: 'bg-warn' },
  { key: 'HIGH', label: 'High, up to 85%', color: STATUS_FILL.danger, bg: 'bg-danger' },
  { key: 'CRITICAL', label: 'Critical, above 85%', color: STATUS_FILL.critical, bg: 'bg-critical' },
];

export default function WorkloadPage() {
  const { orgId, base, isManager } = useOrg();
  const [projectId, setProjectId] = useState('');
  const [openMember, setOpenMember] = useState<number | null>(null);
  const projects = useProjects();
  const query = useQuery({
    queryKey: ['org', orgId, 'analytics', 'workload', projectId],
    queryFn: () => api.get<WorkloadAnalytics>(`${base}/analytics/workload`, { projectId: projectId || undefined }),
  });
  const data = query.data;
  const self = data?.scope === 'SELF';
  const members = data?.members ?? [];
  const chartRows = members.map((m) => ({ name: m.fullName, score: Math.round(m.score * 10) / 10, classification: m.classification, tasks: m.activeTaskCount, available: m.available }));
  const selected = members.find((m) => m.memberId === openMember) ?? members[0] ?? null;

  return (
    <>
      <PageHeader
        title={self ? 'My workload' : 'Workload analytics'}
        description={
          self
            ? 'Your effective workload and the tasks behind it. Managers see the same numbers when they assign work.'
            : 'Effective workload of each team member, calculated from open tasks, remaining effort, deadline pressure and dependencies.'
        }
        crumbs={[{ label: self ? 'My workload' : 'Workload analytics' }]}
        actions={
          isManager && (
            <>
              <label htmlFor="workload-project" className="sr-only">
                Project
              </label>
              <select id="workload-project" className="input w-auto max-w-[18rem]" value={projectId} onChange={(e) => setProjectId(e.target.value)}>
                <option value="">Whole organization</option>
                {(projects.data ?? []).map((p) => (
                  <option key={p.id} value={p.id}>
                    Team of {p.name}
                  </option>
                ))}
              </select>
              <Link to="/what-if" className="btn-secondary">
                What-if simulation
              </Link>
            </>
          )
        }
      />

      {query.isLoading && <LoadingBlock label="Calculating workload" />}
      {query.isError && (
        <Panel flush>
          <ErrorState message={errorMessage(query.error)} onRetry={() => query.refetch()} />
        </Panel>
      )}

      {data && self && (members[0] ? <WorkloadDetail workload={members[0]} /> : <Panel flush><EmptyState title="No workload to show">Workload is calculated for team members who can receive tasks.</EmptyState></Panel>)}

      {data && !self && (
        <div className={query.isFetching ? 'space-y-6 opacity-60 transition-opacity' : 'space-y-6'}>
          <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-6">
            <StatTile label="Team members" value={data.summary.members} />
            <StatTile label="Average workload" value={`${data.summary.averageWorkload.toFixed(1)}%`} />
            <StatTile label="High or critical" value={data.summary.overloaded} tone={data.summary.overloaded > 0 ? 'danger' : undefined} />
            <StatTile label="Unavailable" value={data.summary.unavailable} tone={data.summary.unavailable > 0 ? 'warn' : undefined} />
            <StatTile label="Open tasks" value={data.summary.activeTasks} />
            <StatTile label="Remaining hours" value={Math.round(data.summary.remainingHours)} />
          </div>

          {members.length === 0 ? (
            <Panel flush>
              <EmptyState title="No team members here">{projectId ? 'This project has no team members yet.' : 'Invite team members from Settings, Members.'}</EmptyState>
            </Panel>
          ) : (
            <>
              <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
                <Panel title="Effective workload by person" description={`As of ${formatDate(data.today)}. The dashed lines are the limits of the four classes.`} className="lg:col-span-8">
                  <div style={{ height: Math.max(180, chartRows.length * 40 + 50) }} role="img" aria-label={`Bar chart of effective workload: ${chartRows.map((r) => `${r.name} ${r.score}%`).join(', ')}`}>
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={chartRows} layout="vertical" margin={{ top: 4, right: 44, bottom: 0, left: 8 }} barCategoryGap={10}>
                        <CartesianGrid horizontal={false} stroke={GRID_STROKE} />
                        <XAxis type="number" domain={[0, 100]} ticks={[0, 35, 70, 85, 100]} tick={AXIS_TICK} tickFormatter={(v: number) => `${v}%`} stroke={AXIS_STROKE} tickLine={false} />
                        <YAxis type="category" dataKey="name" width={120} tick={{ ...AXIS_TICK, fill: 'rgb(var(--body))' }} stroke={AXIS_STROKE} tickLine={false} />
                        <Tooltip cursor={{ fill: 'rgb(var(--ink) / 0.04)' }} content={<ChartTooltip unit="%" describe={(row) => `${plural(Number(row.tasks), 'open task')}${row.available ? '' : ', unavailable'}`} />} />
                        {[35, 70, 85].map((x) => (
                          <ReferenceLine key={x} x={x} stroke={AXIS_STROKE} strokeDasharray="3 3" />
                        ))}
                        <Bar dataKey="score" name="Effective workload" barSize={BAR_SIZE} radius={[0, 4, 4, 0]} isAnimationActive={false}>
                          {chartRows.map((row) => (
                            <Cell key={row.name} fill={CLASS_FILL[row.classification]} />
                          ))}
                          <LabelList dataKey="score" position="right" formatter={(v: unknown) => `${v}%`} style={{ fill: 'rgb(var(--ink))', fontSize: 12, fontWeight: 600 }} />
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                  <ChartLegend items={CLASS_RANGE.map((c) => ({ label: c.label, color: c.color }))} />
                  <DataTableToggle caption="Effective workload by person">
                    <thead>
                      <tr>
                        <th className="table-head">Person</th>
                        <th className="table-head text-right">Workload</th>
                        <th className="table-head">Class</th>
                        <th className="table-head text-right">Open tasks</th>
                        <th className="table-head text-right">Capacity left</th>
                      </tr>
                    </thead>
                    <tbody>
                      {members.map((m) => (
                        <tr key={m.memberId}>
                          <td className="table-cell">{m.fullName}</td>
                          <td className="table-cell text-right">{m.score.toFixed(1)}%</td>
                          <td className="table-cell">
                            <WorkloadBadge classification={m.classification} />
                          </td>
                          <td className="table-cell text-right">{m.activeTaskCount}</td>
                          <td className="table-cell text-right">{m.availableCapacity.toFixed(1)} points</td>
                        </tr>
                      ))}
                    </tbody>
                  </DataTableToggle>
                </Panel>

                <Panel title="People by workload class" className="lg:col-span-4">
                  <Breakdown
                    unit="people"
                    parts={CLASS_RANGE.map((c) => ({ key: c.key, label: c.label, value: data.summary[c.key.toLowerCase() as 'low' | 'moderate' | 'high' | 'critical'], color: c.bg }))}
                  />
                  <p className="mt-4 text-[0.8125rem] leading-relaxed text-muted">Nobody at 90% or more can receive another task. Above 80% the workload score in smart allocation loses a further 25 points.</p>
                </Panel>
              </div>

              <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
                <Panel title="Team members" description="Select a person to see the tasks behind the number." className="min-w-0 lg:col-span-5">
                  <div className="-my-2.5 divide-y divide-line">
                    {members.map((m) => (
                      <button key={m.memberId} type="button" onClick={() => setOpenMember(m.memberId)} aria-pressed={selected?.memberId === m.memberId} className={`-mx-2 block w-[calc(100%+1rem)] rounded-control px-2 text-left ${selected?.memberId === m.memberId ? 'bg-brand-soft' : 'hover:bg-ink/5'}`}>
                        <WorkloadRow name={m.fullName} color={m.avatarColor} score={m.score} classification={m.classification} activeTaskCount={m.activeTaskCount} available={m.available} />
                      </button>
                    ))}
                  </div>
                </Panel>
                <div className="min-w-0 lg:col-span-7">
                  {selected ? (
                    <div className="space-y-3">
                      <div className="flex items-center justify-between gap-3">
                        <h2 className="font-sans text-[0.9375rem] font-semibold">{selected.fullName}</h2>
                        <Link to={`/team/${selected.memberId}`} className="link text-[0.8125rem]">
                          Open profile
                        </Link>
                      </div>
                      <WorkloadDetail workload={selected} />
                      <p className="text-[0.8125rem] text-muted">{selected.explanation}</p>
                    </div>
                  ) : (
                    <Panel flush>
                      <EmptyState title="Select a person">The tasks, effort points and deadline pressure behind their workload appear here.</EmptyState>
                    </Panel>
                  )}
                </div>
              </div>
            </>
          )}
        </div>
      )}
    </>
  );
}
