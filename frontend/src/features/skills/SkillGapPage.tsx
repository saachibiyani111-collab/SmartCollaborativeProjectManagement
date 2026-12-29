import { useQuery } from '@tanstack/react-query';
import clsx from 'clsx';
import { Puzzle } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Bar, BarChart, CartesianGrid, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { AXIS_STROKE, AXIS_TICK, ChartLegend, ChartTooltip, DataTableToggle, GRID_STROKE, SERIES } from '@/components/charts';
import { Chip } from '@/components/badges';
import { EmptyState, ErrorState, Hint, InlineAlert, LoadingBlock, PageHeader, Panel, ScrollX, SegmentedControl, StatTile } from '@/components/ui';
import { useOrg } from '@/contexts/AuthContext';
import { useProjects } from '@/hooks/queries';
import { api, errorMessage } from '@/services/api';
import type { CandidatePool, SkillGapAnalytics } from '@/types';

/** One hue, darker with a higher level (0 is empty). */
const LEVEL_CELL = ['bg-transparent text-muted', 'bg-brand/10 text-ink', 'bg-brand/25 text-ink', 'bg-brand/45 text-ink', 'bg-brand/80 text-white dark:text-canvas', 'bg-brand text-white dark:text-canvas'];

export default function SkillGapPage() {
  const { orgId, base } = useOrg();
  const projects = useProjects();
  const manageable = (projects.data ?? []).filter((p) => p.canManage);
  const [projectId, setProjectId] = useState<number | null>(null);
  const [pool, setPool] = useState<CandidatePool>('ORGANIZATION');
  useEffect(() => {
    if (projectId === null && manageable.length > 0) setProjectId(manageable[0].id);
  }, [projectId, manageable]);

  const query = useQuery({
    queryKey: ['org', orgId, 'analytics', 'skill-gap', projectId, pool],
    queryFn: () => api.get<SkillGapAnalytics>(`${base}/analytics/skill-gap`, { projectId, pool }),
    enabled: projectId !== null,
  });
  const data = query.data;
  const chartRows = (data?.skills ?? []).map((s) => ({ name: s.name, demand: s.demand, supply: s.proficientMembers }));

  return (
    <>
      <PageHeader
        title="Skill gap analysis"
        description="Compares the skills a project's tasks need with the skills the team has. A person counts as proficient from level 3."
        crumbs={[{ label: 'Skill gap analysis' }]}
        actions={
          manageable.length > 0 && (
            <>
              <label htmlFor="gap-project" className="sr-only">
                Project
              </label>
              <select id="gap-project" className="input w-auto max-w-[18rem]" value={projectId ?? ''} onChange={(e) => setProjectId(Number(e.target.value))}>
                {manageable.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
              <SegmentedControl<CandidatePool>
                label="Whose skills to count"
                value={pool}
                onChange={setPool}
                options={[
                  { value: 'ORGANIZATION', label: 'Whole organization' },
                  { value: 'PROJECT', label: 'Project team' },
                ]}
              />
            </>
          )
        }
      />

      {(projects.isLoading || query.isLoading) && <LoadingBlock label="Analysing skills" />}
      {query.isError && (
        <Panel flush>
          <ErrorState message={errorMessage(query.error)} onRetry={() => query.refetch()} />
        </Panel>
      )}
      {projects.data && manageable.length === 0 && (
        <Panel flush>
          <EmptyState icon={Puzzle} title="No project to analyse">
            Skill gaps are analysed per project. Create a project and add tasks with required skills.
          </EmptyState>
        </Panel>
      )}

      {data && (
        <div className={query.isFetching ? 'space-y-6 opacity-60 transition-opacity' : 'space-y-6'}>
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <StatTile label="Skills the tasks need" value={data.summary.requiredSkills} />
            <StatTile label="Covered" value={data.summary.covered} tone={data.summary.covered > 0 ? 'ok' : undefined} />
            <StatTile label="Only one proficient person" value={data.summary.underCapacity} tone={data.summary.underCapacity > 0 ? 'warn' : undefined} />
            <StatTile label="Nobody proficient" value={data.summary.missing} tone={data.summary.missing > 0 ? 'danger' : undefined} />
          </div>

          {data.summary.requiredSkills === 0 ? (
            <Panel flush>
              <EmptyState icon={Puzzle} title="The tasks of this project list no skills">
                Add required skills to the tasks. They are also what smart allocation matches people against.
              </EmptyState>
            </Panel>
          ) : (
            <>
              {data.report.missingSkills.length > 0 && (
                <InlineAlert tone="danger">
                  Nobody is proficient in: {data.report.missingSkills.join(', ')}. Train someone, invite a person with the skill, or widen the pool to the whole organization.
                </InlineAlert>
              )}
              {data.report.underCapacitySkills.length > 0 && (
                <InlineAlert tone="warn">Three or more tasks need a skill that only one person has at level 3 or higher: {data.report.underCapacitySkills.join(', ')}. That person is a bottleneck.</InlineAlert>
              )}

              <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
                <Panel title="Demand and supply by skill" description="How many tasks need each skill, next to how many people are proficient in it." className="lg:col-span-7">
                  <div style={{ height: Math.max(220, chartRows.length * 52 + 50) }} role="img" aria-label={`Bar chart: ${chartRows.map((r) => `${r.name}: ${r.demand} tasks, ${r.supply} proficient people`).join('; ')}`}>
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={chartRows} layout="vertical" margin={{ top: 4, right: 28, bottom: 0, left: 8 }} barCategoryGap={12} barGap={2}>
                        <CartesianGrid horizontal={false} stroke={GRID_STROKE} />
                        <XAxis type="number" allowDecimals={false} tick={AXIS_TICK} stroke={AXIS_STROKE} tickLine={false} />
                        <YAxis type="category" dataKey="name" width={130} tick={{ ...AXIS_TICK, fill: 'rgb(var(--body))' }} stroke={AXIS_STROKE} tickLine={false} />
                        <Tooltip cursor={{ fill: 'rgb(var(--ink) / 0.04)' }} content={<ChartTooltip />} />
                        <Bar dataKey="demand" name="Tasks that need it" fill={SERIES.context} barSize={12} radius={[0, 4, 4, 0]} isAnimationActive={false}>
                          <LabelList dataKey="demand" position="right" style={{ fill: 'rgb(var(--muted))', fontSize: 11 }} />
                        </Bar>
                        <Bar dataKey="supply" name="Proficient people" fill={SERIES.primary} barSize={12} radius={[0, 4, 4, 0]} isAnimationActive={false}>
                          <LabelList dataKey="supply" position="right" style={{ fill: 'rgb(var(--ink))', fontSize: 11, fontWeight: 600 }} />
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                  <ChartLegend
                    items={[
                      { label: 'Tasks that need the skill', color: SERIES.context },
                      { label: 'People at level 3 or higher', color: SERIES.primary },
                    ]}
                  />
                  <DataTableToggle caption="Demand and supply by skill">
                    <thead>
                      <tr>
                        <th className="table-head">Skill</th>
                        <th className="table-head text-right">Tasks</th>
                        <th className="table-head text-right">Proficient people</th>
                        <th className="table-head text-right">Highest level needed</th>
                        <th className="table-head text-right">Highest level in team</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.skills.map((s) => (
                        <tr key={s.name}>
                          <td className="table-cell">{s.name}</td>
                          <td className="table-cell text-right">{s.demand}</td>
                          <td className="table-cell text-right">{s.proficientMembers}</td>
                          <td className="table-cell text-right">{s.highestRequiredLevel}</td>
                          <td className="table-cell text-right">{s.highestLevel}</td>
                        </tr>
                      ))}
                    </tbody>
                  </DataTableToggle>
                </Panel>

                <Panel title="Coverage" className="lg:col-span-5" flush>
                  <ul className="divide-y divide-line">
                    {data.skills.map((s) => (
                      <li key={s.name} className="flex items-center justify-between gap-3 px-5 py-3">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-ink">{s.name}</p>
                          <p className="text-xs text-muted">
                            Needed by {s.demand === 1 ? '1 task' : `${s.demand} tasks`} up to level {s.highestRequiredLevel}. Team best: {s.highestLevel === 0 ? 'nobody has it' : `level ${s.highestLevel}`}
                          </p>
                        </div>
                        <Chip tone={s.status === 'MISSING' ? 'danger' : s.status === 'UNDER_CAPACITY' ? 'warn' : 'ok'}>{s.status === 'MISSING' ? 'Nobody proficient' : s.status === 'UNDER_CAPACITY' ? 'One person only' : 'Covered'}</Chip>
                      </li>
                    ))}
                  </ul>
                </Panel>
              </div>

              <Panel
                title={
                  <span className="inline-flex items-center gap-1.5">
                    Skill matrix <Hint text="Each cell is a person's level in the skill, from 1 to 5. An empty cell means the person does not have the skill. Darker means a higher level." />
                  </span>
                }
                description={`${data.summary.members} ${pool === 'PROJECT' ? 'members of the project team' : 'team members of the organization'} against the skills this project needs.`}
                flush
              >
                {data.report.memberNames.length === 0 ? (
                  <p className="px-5 py-8 text-center text-sm text-muted">There are no team members in this pool.</p>
                ) : (
                  <ScrollX label="Skill levels of each person">
                    <table className="w-full border-collapse">
                      <thead>
                        <tr>
                          <th className="table-head sticky left-0 z-10 min-w-[10rem]">Person</th>
                          {data.report.skillNames.map((name) => (
                            <th key={name} className="table-head min-w-[5.5rem] text-center">
                              {name}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {data.report.memberNames.map((member, row) => (
                          <tr key={data.report.memberIds[row]}>
                            <th scope="row" className="table-cell sticky left-0 z-10 bg-surface text-left text-sm font-medium text-ink">
                              {member}
                            </th>
                            {data.report.skillNames.map((skill, column) => {
                              const level = data.report.skillMatrix[row][column];
                              return (
                                <td key={skill} className="border-b border-line p-1.5 text-center">
                                  <span className={clsx('mx-auto flex h-8 w-full max-w-[4.5rem] items-center justify-center rounded text-[0.8125rem] font-semibold', LEVEL_CELL[Math.max(0, Math.min(5, level))])} title={level > 0 ? `${member}: ${skill} level ${level}` : `${member} does not have ${skill}`}>
                                    {level > 0 ? level : <span aria-label="Does not have this skill">–</span>}
                                  </span>
                                </td>
                              );
                            })}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </ScrollX>
                )}
              </Panel>
            </>
          )}
        </div>
      )}
    </>
  );
}
