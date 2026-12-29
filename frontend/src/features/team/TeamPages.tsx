/**
 * Team directory and member profile: skills (level and confidence), availability, workload and
 * handoff history. Team members edit their own profile; managers and administrators can edit anyone's.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import clsx from 'clsx';
import { MessageSquare, Plus, Search, Trash2, UserPlus, Users } from 'lucide-react';
import { useId, useMemo, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { WorkloadMeter } from '@/components/data';
import { Chip, RoleBadge, WorkloadBadge } from '@/components/badges';
import { Avatar, EmptyState, ErrorState, Hint, LoadingBlock, PageHeader, Panel, ScrollX, Toggle } from '@/components/ui';
import { useOrg } from '@/contexts/AuthContext';
import { useRealtime } from '@/contexts/RealtimeContext';
import { useToast } from '@/contexts/ToastContext';
import { useTeam } from '@/hooks/queries';
import { NotFoundInApp } from '@/pages/StatusPages';
import { ApiError, api, errorMessage } from '@/services/api';
import type { MemberSkill, OrgMember, OrgRole, WorkloadMember } from '@/types';
import { ROLE_LABEL, formatDate, plural, timeAgo } from '@/utils/format';

/** Opens (or creates) the direct conversation with a person and goes to it. */
export function useMessagePerson() {
  const { orgId, base } = useOrg();
  const navigate = useNavigate();
  const toast = useToast();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (userId: number) => api.post<{ conversation: { id: number } }>(`${base}/conversations/direct`, { userId }),
    onSuccess: ({ conversation }) => {
      void queryClient.invalidateQueries({ queryKey: ['org', orgId, 'conversations'] });
      navigate(`/messages/${conversation.id}`);
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
}

export function SkillLevel({ level }: { level: number }) {
  return (
    <span className="inline-flex items-center gap-0.5" role="img" aria-label={`Level ${level} of 5`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <span key={i} className={clsx('h-2 w-2 rounded-sm', i <= level ? 'bg-brand' : 'bg-ink/15')} />
      ))}
    </span>
  );
}

// ---------------------------------------------------------------- directory
export function TeamPage() {
  const { isManager, user } = useOrg();
  const { isOnline } = useRealtime();
  const team = useTeam();
  const message = useMessagePerson();
  const [search, setSearch] = useState('');
  const [role, setRole] = useState<OrgRole | ''>('');
  const [availableOnly, setAvailableOnly] = useState(false);

  const rows = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return (team.data ?? []).filter(
      (m) =>
        (!role || m.role === role) &&
        (!availableOnly || m.isAvailable) &&
        (!needle || m.fullName.toLowerCase().includes(needle) || (m.jobTitle ?? '').toLowerCase().includes(needle) || m.skills.some((s) => s.name.toLowerCase().includes(needle))),
    );
  }, [team.data, search, role, availableOnly]);

  return (
    <>
      <PageHeader
        title="Team"
        description="Everyone in the organization with their skills and availability. The allocation engine reads exactly these profiles."
        crumbs={[{ label: 'Team' }]}
        actions={
          isManager && (
            <Link to="/settings/members" className="btn-primary">
              <UserPlus className="h-4 w-4" /> Invite people
            </Link>
          )
        }
      />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden />
          <input type="search" className="input pl-9" placeholder="Search by name, title or skill" aria-label="Search the team" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <select className="input w-auto" aria-label="Filter by role" value={role} onChange={(e) => setRole(e.target.value as OrgRole | '')}>
          <option value="">Any role</option>
          <option value="TEAM_MEMBER">Team members</option>
          <option value="PROJECT_MANAGER">Project managers</option>
          <option value="ADMIN">Administrators</option>
        </select>
        <label className="flex h-9 cursor-pointer items-center gap-2 rounded-control border border-line-strong bg-surface px-3 text-sm text-body">
          <input type="checkbox" className="h-4 w-4 accent-[rgb(var(--brand))]" checked={availableOnly} onChange={(e) => setAvailableOnly(e.target.checked)} />
          Available only
        </label>
      </div>

      <Panel flush>
        {team.isLoading && <LoadingBlock label="Loading the team" />}
        {team.isError && <ErrorState message={errorMessage(team.error)} onRetry={() => team.refetch()} />}
        {team.data && rows.length === 0 && (
          <EmptyState icon={Users} title="Nobody matches these filters">
            Clear the search or choose another role.
          </EmptyState>
        )}
        {rows.length > 0 && (
          <ul className="divide-y divide-line">
            {rows.map((m) => (
              <li key={m.id} className="grid grid-cols-1 gap-x-5 gap-y-3 px-5 py-4 lg:grid-cols-[minmax(0,4fr)_minmax(0,5fr)_minmax(0,3fr)_auto] lg:items-center">
                <div className="flex min-w-0 items-center gap-3">
                  <Avatar name={m.fullName} color={m.avatarColor} size="lg" online={isOnline(m.id) || m.online} />
                  <div className="min-w-0">
                    <Link to={`/team/${m.id}`} className="block truncate text-[0.9375rem] font-semibold text-ink hover:text-brand hover:underline">
                      {m.fullName}
                      {m.id === user.id && <span className="ml-1.5 text-xs font-normal text-muted">(you)</span>}
                    </Link>
                    <p className="truncate text-xs text-muted">{m.jobTitle ?? m.email}</p>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5">
                      <RoleBadge role={m.role} />
                      {!m.isAvailable && <Chip tone="warn">Unavailable</Chip>}
                    </div>
                  </div>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {m.skills.length === 0 ? (
                    <span className="text-xs text-muted">No skills recorded</span>
                  ) : (
                    <>
                      {m.skills.slice(0, 5).map((s) => (
                        <span key={s.skillId} className="chip border border-line-strong text-body">
                          {s.name} <span className="text-muted">L{s.level}</span>
                        </span>
                      ))}
                      {m.skills.length > 5 && <span className="chip text-muted">+{m.skills.length - 5} more</span>}
                    </>
                  )}
                </div>
                <div>
                  {m.workload ? (
                    <>
                      <div className="flex items-center justify-between gap-2 text-sm">
                        <span className="font-semibold text-ink">{m.workload.score.toFixed(1)}%</span>
                        <WorkloadBadge classification={m.workload.classification} />
                      </div>
                      <div className="mt-1.5">
                        <WorkloadMeter score={m.workload.score} classification={m.workload.classification} size="sm" />
                      </div>
                      <p className="mt-1 text-xs text-muted">{plural(m.workload.activeTaskCount, 'open task')}</p>
                    </>
                  ) : (
                    <span className="text-xs text-muted">{m.role === 'TEAM_MEMBER' ? '' : 'Does not take tasks'}</span>
                  )}
                </div>
                <div className="flex gap-2">
                  {m.id !== user.id && (
                    <button type="button" className="btn-secondary btn-sm" disabled={message.isPending} onClick={() => message.mutate(m.id)}>
                      <MessageSquare className="h-4 w-4" /> Message
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </>
  );
}

// ---------------------------------------------------------------- profile
interface MemberProfile {
  member: OrgMember;
  skills: MemberSkill[];
  workload: WorkloadMember | null;
  collaboration: { withUserId: number; withUserName: string; sharedTasksCount: number; successfulHandoffs: number; delayedHandoffs: number; successRate: number | null; lastCollaboration: string | null }[];
  canEdit: boolean;
}

export function SkillsEditor({ userId, skills, canEdit, onChanged }: { userId: number; skills: MemberSkill[]; canEdit: boolean; onChanged: () => void }) {
  const { orgId, base } = useOrg();
  const toast = useToast();
  const listId = useId();
  const [name, setName] = useState('');
  const [category, setCategory] = useState('');
  const [level, setLevel] = useState(3);
  const known = useQuery({
    queryKey: ['org', orgId, 'skills'],
    queryFn: async () => (await api.get<{ skills: { id: number; name: string; category: string | null }[] }>(`${base}/skills`)).skills,
    enabled: canEdit,
    staleTime: 60_000,
  });
  const onError = (e: unknown) => toast.error(errorMessage(e));
  const save = useMutation({
    mutationFn: (input: { name: string; category?: string | null; level: number }) => api.put(`${base}/team/${userId}/skills`, input),
    onSuccess: (_r, input) => {
      toast.success(`${input.name} saved at level ${input.level}.`);
      onChanged();
    },
    onError,
  });
  const remove = useMutation({ mutationFn: (skill: MemberSkill) => api.del(`${base}/team/${userId}/skills/${skill.skillId}`), onSuccess: onChanged, onError });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const value = name.trim();
    if (!value) return;
    save.mutate({ name: value, category: category.trim() || null, level }, { onSuccess: () => { setName(''); setCategory(''); } });
  };

  return (
    <Panel
      title="Skills"
      description={
        <span className="inline-flex items-center gap-1.5">
          Level is the proficiency from 1 to 5. Confidence grows with every completed task that needed the skill.
          <Hint text="Saving a skill sets its confidence to 1.0 + level x 0.7. Each completed task that required the skill adds 0.1, up to 5.0. Confidence is part of the skill score when the level meets the requirement." />
        </span>
      }
      flush
    >
      {skills.length === 0 ? (
        <p className="px-5 py-6 text-sm text-muted">{canEdit ? 'No skills yet. Add the first one below so tasks can be matched.' : 'No skills recorded.'}</p>
      ) : (
        <ScrollX label="Skills">
          <table className="w-full min-w-[30rem] border-collapse">
            <thead>
              <tr>
                <th className="table-head">Skill</th>
                <th className="table-head">Level</th>
                <th className="table-head text-right">Confidence</th>
                {canEdit && <th className="table-head w-12" aria-label="Actions" />}
              </tr>
            </thead>
            <tbody>
              {skills.map((s) => (
                <tr key={s.skillId}>
                  <td className="table-cell">
                    <span className="text-sm font-medium text-ink">{s.name}</span>
                    {s.category && <span className="ml-2 text-xs text-muted">{s.category}</span>}
                  </td>
                  <td className="table-cell">
                    {canEdit ? (
                      <select className="input h-8 w-28 text-[0.8125rem]" aria-label={`Level of ${s.name}`} value={s.level} disabled={save.isPending} onChange={(e) => save.mutate({ name: s.name, category: s.category, level: Number(e.target.value) })}>
                        {[1, 2, 3, 4, 5].map((l) => (
                          <option key={l} value={l}>
                            Level {l}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <span className="flex items-center gap-2 text-sm">
                        <SkillLevel level={s.level} /> {s.level}
                      </span>
                    )}
                  </td>
                  <td className="table-cell text-right text-sm">{s.confidence.toFixed(1)}</td>
                  {canEdit && (
                    <td className="table-cell">
                      <button type="button" className="btn-icon h-8 w-8" disabled={remove.isPending} onClick={() => remove.mutate(s)} aria-label={`Remove ${s.name}`}>
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </ScrollX>
      )}
      {canEdit && (
        <form onSubmit={submit} className="flex flex-wrap items-end gap-2 border-t border-line p-4">
          <datalist id={listId}>
            {(known.data ?? []).map((s) => (
              <option key={s.id} value={s.name} />
            ))}
          </datalist>
          <div className="min-w-[10rem] flex-1">
            <label htmlFor={`${listId}-name`} className="label">
              Skill
            </label>
            <input id={`${listId}-name`} className="input" list={listId} maxLength={50} placeholder="For example React" value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="w-36">
            <label htmlFor={`${listId}-category`} className="label">
              Category
            </label>
            <input id={`${listId}-category`} className="input" maxLength={50} placeholder="Optional" value={category} onChange={(e) => setCategory(e.target.value)} />
          </div>
          <div className="w-28">
            <label htmlFor={`${listId}-level`} className="label">
              Level
            </label>
            <select id={`${listId}-level`} className="input" value={level} onChange={(e) => setLevel(Number(e.target.value))}>
              {[1, 2, 3, 4, 5].map((l) => (
                <option key={l} value={l}>
                  Level {l}
                </option>
              ))}
            </select>
          </div>
          <button type="submit" className="btn-primary" disabled={!name.trim() || save.isPending}>
            <Plus className="h-4 w-4" /> Add skill
          </button>
        </form>
      )}
    </Panel>
  );
}

export function WorkloadDetail({ workload }: { workload: WorkloadMember }) {
  return (
    <Panel
      title="Workload"
      description={
        <span className="inline-flex items-center gap-1.5">
          Effective workload from open tasks.
          <Hint text="10 points per open task (at most 40) plus effort points (at most 60). Per task: priority weight (1.0, 1.5 or 2.2) x complexity / 5 x share of work left x 12, plus 6 when the deadline is within 3 days or 10 when it is due or overdue, plus 3 when the task depends on another task." />
        </span>
      }
    >
      <div className="flex items-end justify-between gap-3">
        <p className="figure text-[2.25rem] leading-none">{workload.score.toFixed(1)}%</p>
        <WorkloadBadge classification={workload.classification} />
      </div>
      <div className="mt-3">
        <WorkloadMeter score={workload.score} classification={workload.classification} />
      </div>
      <dl className="mt-4 grid grid-cols-2 gap-x-6 gap-y-2 text-sm sm:grid-cols-4">
        <div>
          <dt className="text-xs text-muted">Open tasks</dt>
          <dd className="font-medium text-ink">{workload.activeTaskCount}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted">From task count</dt>
          <dd className="font-medium text-ink">{workload.volumeScore.toFixed(1)}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted">From effort</dt>
          <dd className="font-medium text-ink">{workload.effortScore.toFixed(1)}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted">Remaining hours</dt>
          <dd className="font-medium text-ink">{workload.remainingHours.toFixed(1)}</dd>
        </div>
      </dl>
      {workload.tasks.length > 0 && (
        <ScrollX label="Open tasks" className="-mx-5 mt-4 border-t border-line">
          <table className="w-full min-w-[34rem] border-collapse">
            <thead>
              <tr>
                <th className="table-head">Open task</th>
                <th className="table-head text-right">Days left</th>
                <th className="table-head text-right">Effort</th>
                <th className="table-head text-right">Urgency</th>
                <th className="table-head text-right">Dependency</th>
                <th className="table-head text-right">Points</th>
              </tr>
            </thead>
            <tbody>
              {workload.tasks.map((t, i) => (
                <tr key={t.taskId ?? `hidden-${i}`}>
                  <td className="table-cell max-w-[16rem]">
                    {t.taskId ? (
                      <Link to={`/tasks/${t.taskId}`} className="block truncate text-sm font-medium text-ink hover:text-brand hover:underline">
                        {t.title}
                      </Link>
                    ) : (
                      <span className="text-sm text-muted">{t.title}</span>
                    )}
                    {t.projectName && <span className="block truncate text-xs text-muted">{t.projectName}</span>}
                  </td>
                  <td className={clsx('table-cell text-right text-sm', t.daysLeft < 0 && 'font-medium text-danger')}>{t.daysLeft}</td>
                  <td className="table-cell text-right text-sm">{t.effort.toFixed(1)}</td>
                  <td className="table-cell text-right text-sm">+{t.urgency.toFixed(1)}</td>
                  <td className="table-cell text-right text-sm">+{t.dependencyOverhead.toFixed(1)}</td>
                  <td className="table-cell text-right text-sm font-semibold text-ink">{t.total.toFixed(1)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </ScrollX>
      )}
    </Panel>
  );
}

export function TeamMemberPage() {
  const userId = Number(useParams().userId);
  const { orgId, base, user } = useOrg();
  const { isOnline } = useRealtime();
  const toast = useToast();
  const queryClient = useQueryClient();
  const message = useMessagePerson();
  const profile = useQuery({ queryKey: ['org', orgId, 'team', 'member', userId], queryFn: () => api.get<MemberProfile>(`${base}/team/${userId}`), enabled: Number.isInteger(userId) && userId > 0 });
  const refresh = () => {
    for (const area of ['team', 'analytics', 'allocation', 'dashboard']) void queryClient.invalidateQueries({ queryKey: ['org', orgId, area] });
  };
  const availability = useMutation({
    mutationFn: (isAvailable: boolean) => api.put(`${base}/team/${userId}/availability`, { isAvailable }),
    onSuccess: (_r, isAvailable) => {
      toast.success(isAvailable ? 'Marked as available.' : 'Marked as unavailable.');
      refresh();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  if (!Number.isInteger(userId) || userId <= 0) return <NotFoundInApp />;
  if (profile.isLoading) return <LoadingBlock label="Loading the profile" />;
  if (profile.isError) {
    if (profile.error instanceof ApiError && profile.error.status === 404) return <NotFoundInApp />;
    return (
      <Panel flush>
        <ErrorState message={errorMessage(profile.error)} onRetry={() => profile.refetch()} />
      </Panel>
    );
  }
  const data = profile.data as MemberProfile;
  const m = data.member;
  const online = isOnline(m.id) || Boolean(m.online);
  const isSelf = m.id === user.id;

  return (
    <>
      <PageHeader
        title={m.fullName}
        description={
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <RoleBadge role={m.role} />
            {m.jobTitle && <span>{m.jobTitle}</span>}
            <span>{m.email}</span>
            <span>{online ? 'Online now' : m.lastSeenAt ? `Last seen ${timeAgo(m.lastSeenAt)}` : 'Not seen yet'}</span>
          </span>
        }
        crumbs={[{ label: 'Team', to: '/team' }, { label: m.fullName }]}
        actions={
          <>
            {isSelf && (
              <Link to="/settings/profile" className="btn-secondary">
                Edit my profile
              </Link>
            )}
            {!isSelf && (
              <button type="button" className="btn-primary" disabled={message.isPending} onClick={() => message.mutate(m.id)}>
                <MessageSquare className="h-4 w-4" /> Message
              </button>
            )}
          </>
        }
      />

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
        <div className="space-y-6 lg:col-span-8">
          <SkillsEditor userId={m.id} skills={data.skills} canEdit={data.canEdit} onChanged={refresh} />
          {data.workload && <WorkloadDetail workload={data.workload} />}
        </div>
        <div className="space-y-6 lg:col-span-4">
          <Panel title="Availability">
            <div className="flex items-center gap-3">
              <Avatar name={m.fullName} color={m.avatarColor} size="lg" online={online} />
              <div>
                <p className="text-sm font-semibold text-ink">{m.isAvailable ? 'Available for new tasks' : 'Unavailable'}</p>
                <p className="text-xs text-muted">Member since {formatDate(String(m.joinedAt))}</p>
              </div>
            </div>
            {data.canEdit && m.role === 'TEAM_MEMBER' ? (
              <div className="mt-2 border-t border-line">
                <Toggle
                  label="Available for new tasks"
                  description="When this is off, the availability score in smart allocation is 0 and managers are told to consider someone else."
                  checked={m.isAvailable}
                  disabled={availability.isPending}
                  onChange={(next) => availability.mutate(next)}
                />
              </div>
            ) : (
              <p className="mt-3 text-[0.8125rem] text-muted">{m.role === 'TEAM_MEMBER' ? 'Only the person or a manager can change this.' : `${ROLE_LABEL[m.role]}s plan work and do not receive tasks from smart allocation.`}</p>
            )}
          </Panel>

          <Panel title="Handoff history" description="How often work passed between this person and a colleague arrived on time. It feeds the handoff bonus.">
            {data.collaboration.length === 0 ? (
              <p className="text-sm text-muted">No handoffs recorded yet. They are recorded when a task is completed and another person's task was waiting for it.</p>
            ) : (
              <ul className="-my-2 divide-y divide-line">
                {data.collaboration.map((c) => (
                  <li key={c.withUserId} className="py-2.5">
                    <div className="flex items-center justify-between gap-3">
                      <Link to={`/team/${c.withUserId}`} className="truncate text-sm font-medium text-ink hover:text-brand hover:underline">
                        {c.withUserName}
                      </Link>
                      <span className="text-sm font-semibold text-ink">{c.successRate === null ? 'No data' : `${Math.round(c.successRate * 100)}% on time`}</span>
                    </div>
                    <p className="mt-0.5 text-xs text-muted">
                      {plural(c.successfulHandoffs, 'handoff')} on time, {c.delayedHandoffs} late{c.lastCollaboration ? `, last on ${formatDate(String(c.lastCollaboration))}` : ''}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
      </div>
    </>
  );
}
