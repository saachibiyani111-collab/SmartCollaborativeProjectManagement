/**
 * Role-specific dashboards. Every figure comes from GET /orgs/:id/dashboard, which reads MySQL
 * through the same engine as the analytics pages.
 */
import { useQuery } from '@tanstack/react-query';
import { MessageSquare } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ActivityFeed, Breakdown, STATUS_PART_COLOR, TaskLine, WorkloadMeter, WorkloadRow, type TaskLineData } from '@/components/data';
import { ProjectStatusBadge, RiskBadge, RoleBadge, WorkloadBadge } from '@/components/badges';
import { Avatar, EmptyState, ErrorState, PageHeader, Panel, ProgressBar, ScrollX, Skeleton, StatTile, Tabs } from '@/components/ui';
import { useOrg } from '@/contexts/AuthContext';
import { api, errorMessage } from '@/services/api';
import type { Activity, AppNotification, OrgRole, ProjectStatus, TaskStatus, WorkloadClass } from '@/types';
import { PROJECT_STATUS_LABEL, STATUS_LABEL, dueLabel, formatDate, plural, timeAgo } from '@/utils/format';

interface AdminSection {
  totals: { users: number; administrators: number; projectManagers: number; teamMembers: number; workspaces: number; projects: number; tasks: number; pendingInvitations: number };
  projectsByStatus: Record<ProjectStatus, number>;
  workspaces: { id: number; name: string; memberCount: number; projectCount: number }[];
  recentMembers: { id: number; fullName: string; role: OrgRole; joinedAt: string; avatarColor: string | null }[];
  activity: Activity[];
  platform: { users: number; organizations: number; projects: number; tasks: number } | null;
}

interface ManagerSection {
  totals: { projects: number; tasks: number; completed: number; pending: number; overdue: number; highRisk: number; unassigned: number };
  projects: { id: number; name: string; status: ProjectStatus; deadline: string; daysLeft: number; progress: number; totalTasks: number; completedTasks: number }[];
  tasksByStatus: Record<TaskStatus, number>;
  highRiskTasks: (TaskLineData & { riskScore: number; explanation: string })[];
  upcomingDeadlines: TaskLineData[];
  teamWorkload: { memberId: number; fullName: string; avatarColor: string | null; available: boolean; score: number; classification: WorkloadClass; label: string; activeTaskCount: number }[];
  recommendations: { task: TaskLineData; recommendedMemberId: number | null; recommendedMemberName: string | null; recommendedMemberColor: string | null; overallScore: number }[];
  activity: Activity[];
}

interface MemberSection {
  totals: { assigned: number; open: number; completed: number; overdue: number; dueThisWeek: number; averageProgress: number };
  myTasks: TaskLineData[];
  upcomingDeadlines: TaskLineData[];
  workload: { score: number; classification: WorkloadClass; label: string; activeTaskCount: number; volumeScore: number; effortScore: number; remainingHours: number };
  notifications: AppNotification[];
  unreadNotifications: number;
  conversations: { id: number; name: string; type: 'DIRECT' | 'GROUP' | 'PROJECT'; unreadCount: number; lastMessage: { senderName: string | null; body: string; type?: 'TEXT' | 'SYSTEM'; createdAt: string } | null }[];
  activity: Activity[];
}

interface DashboardData {
  role: OrgRole;
  today: string;
  organization: { id: number; name: string };
  admin?: AdminSection;
  manager?: ManagerSection;
  member?: MemberSection;
}

const viewAll = (to: string, label: string) => (
  <Link to={to} className="link text-[0.8125rem]">
    {label}
  </Link>
);

// ---------------------------------------------------------------- administrator
function AdminDashboard({ data }: { data: AdminSection }) {
  const t = data.totals;
  const statusColors: Record<ProjectStatus, string> = { PLANNING: 'bg-line-strong', IN_PROGRESS: 'bg-brand', ON_HOLD: 'bg-warn', COMPLETED: 'bg-ok' };
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-5">
        <StatTile label="Members" value={t.users} hint={`${plural(t.administrators, 'administrator')}, ${plural(t.projectManagers, 'project manager')}`} to="/settings/members" />
        <StatTile label="Projects" value={t.projects} to="/projects" />
        <StatTile label="Workspaces" value={t.workspaces} to="/settings/workspaces" />
        <StatTile label="Tasks" value={t.tasks} />
        <StatTile label="Pending invitations" value={t.pendingInvitations} to="/settings/members" />
      </div>

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-2">
        <Panel title="People by role" actions={viewAll('/settings/members', 'Manage members')}>
          <Breakdown
            unit="members"
            parts={[
              { key: 'admin', label: 'Administrators', value: t.administrators, color: 'bg-ink' },
              { key: 'pm', label: 'Project managers', value: t.projectManagers, color: 'bg-brand' },
              { key: 'member', label: 'Team members', value: t.teamMembers, color: 'bg-brand/40' },
            ]}
          />
        </Panel>
        <Panel title="Projects by status" actions={viewAll('/projects', 'All projects')}>
          <Breakdown
            unit="projects"
            parts={(['PLANNING', 'IN_PROGRESS', 'ON_HOLD', 'COMPLETED'] as ProjectStatus[]).map((s) => ({ key: s, label: PROJECT_STATUS_LABEL[s], value: data.projectsByStatus[s] ?? 0, color: statusColors[s] }))}
          />
        </Panel>
      </div>

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-2">
        <Panel title="Workspaces" actions={viewAll('/settings/workspaces', 'Manage workspaces')} flush>
          <ScrollX label="Workspaces">
            <table className="w-full min-w-[22rem] border-collapse">
              <thead>
                <tr>
                  <th className="table-head">Workspace</th>
                  <th className="table-head text-right">Members</th>
                  <th className="table-head text-right">Projects</th>
                </tr>
              </thead>
              <tbody>
                {data.workspaces.map((w) => (
                  <tr key={w.id}>
                    <td className="table-cell font-medium text-ink">{w.name}</td>
                    <td className="table-cell text-right">{w.memberCount}</td>
                    <td className="table-cell text-right">{w.projectCount}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </ScrollX>
        </Panel>
        <Panel title="Recently joined" flush>
          <ul className="divide-y divide-line">
            {data.recentMembers.map((m) => (
              <li key={m.id} className="flex items-center gap-3 px-5 py-3">
                <Avatar name={m.fullName} color={m.avatarColor} />
                <div className="min-w-0 flex-1">
                  <Link to={`/team/${m.id}`} className="block truncate text-sm font-medium text-ink hover:text-brand hover:underline">
                    {m.fullName}
                  </Link>
                  <p className="text-xs text-muted">Joined {formatDate(String(m.joinedAt))}</p>
                </div>
                <RoleBadge role={m.role} />
              </li>
            ))}
          </ul>
        </Panel>
      </div>

      {data.platform && (
        <Panel title="This installation" description="Totals across every organization. Visible to platform administrators only.">
          <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            {(
              [
                ['Accounts', data.platform.users],
                ['Organizations', data.platform.organizations],
                ['Projects', data.platform.projects],
                ['Tasks', data.platform.tasks],
              ] as const
            ).map(([label, value]) => (
              <div key={label}>
                <dt className="text-[0.8125rem] text-muted">{label}</dt>
                <dd className="figure text-xl">{value}</dd>
              </div>
            ))}
          </dl>
        </Panel>
      )}

      <Panel title="System activity" description="The latest changes anywhere in the organization." flush>
        <ActivityFeed items={data.activity} />
      </Panel>
    </div>
  );
}

// ---------------------------------------------------------------- project manager
function ManagerDashboard({ data }: { data: ManagerSection }) {
  const t = data.totals;
  if (t.projects === 0) {
    return (
      <Panel flush>
        <EmptyState
          title="No projects to manage yet"
          action={
            <Link to="/projects?new=1" className="btn-primary">
              Create a project
            </Link>
          }
        >
          Create a project, add tasks with the skills they need, and the allocation engine will recommend who should take each one.
        </EmptyState>
      </Panel>
    );
  }
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-6">
        <StatTile label="Projects" value={t.projects} to="/projects" />
        <StatTile label="Open tasks" value={t.pending} hint={`${t.tasks} in total`} />
        <StatTile label="Completed tasks" value={t.completed} tone={t.completed > 0 ? 'ok' : undefined} />
        <StatTile label="Overdue" value={t.overdue} tone={t.overdue > 0 ? 'danger' : undefined} to="/risk" />
        <StatTile label="High risk" value={t.highRisk} tone={t.highRisk > 0 ? 'danger' : undefined} to="/risk" />
        <StatTile label="Unassigned" value={t.unassigned} tone={t.unassigned > 0 ? 'warn' : undefined} to="/allocation" />
      </div>

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
        <Panel title="Project progress" className="lg:col-span-7" actions={viewAll('/projects', 'All projects')} flush>
          <ul className="divide-y divide-line">
            {data.projects.map((p) => (
              <li key={p.id} className="px-5 py-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Link to={`/projects/${p.id}`} className="min-w-0 truncate text-sm font-semibold text-ink hover:text-brand hover:underline">
                    {p.name}
                  </Link>
                  <ProjectStatusBadge status={p.status} />
                </div>
                <div className="mt-2 flex items-center gap-3">
                  <ProgressBar value={p.progress} tone={p.status === 'COMPLETED' ? 'ok' : 'brand'} label={`Progress of ${p.name}`} />
                  <span className="w-10 shrink-0 text-right text-sm font-semibold text-ink">{Math.round(p.progress)}%</span>
                </div>
                <p className="mt-1.5 text-xs text-muted">
                  {p.completedTasks} of {p.totalTasks} tasks done, {p.status === 'COMPLETED' ? `deadline was ${formatDate(p.deadline)}` : dueLabel(p.daysLeft).toLowerCase()}
                </p>
              </li>
            ))}
          </ul>
        </Panel>
        <Panel title="Tasks by status" className="lg:col-span-5">
          <Breakdown
            unit="tasks"
            parts={(['NOT_STARTED', 'IN_PROGRESS', 'IN_REVIEW', 'BLOCKED', 'COMPLETED'] as TaskStatus[]).map((s) => ({ key: s, label: STATUS_LABEL[s], value: data.tasksByStatus[s] ?? 0, color: STATUS_PART_COLOR[s] }))}
          />
        </Panel>
      </div>

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
        <Panel title="Team workload" description="Effective workload of the people on your projects." className="lg:col-span-5" actions={viewAll('/workload', 'Workload analytics')}>
          {data.teamWorkload.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted">Add team members to a project to see their workload.</p>
          ) : (
            <div className="-my-2.5 divide-y divide-line">
              {data.teamWorkload.map((m) => (
                <WorkloadRow key={m.memberId} name={m.fullName} color={m.avatarColor} score={m.score} classification={m.classification} activeTaskCount={m.activeTaskCount} available={m.available} to={`/team/${m.memberId}`} />
              ))}
            </div>
          )}
        </Panel>
        <Panel title="High-risk tasks" className="lg:col-span-7" actions={viewAll('/risk', 'Risk monitor')} flush>
          {data.highRiskTasks.length === 0 ? (
            <p className="px-5 py-8 text-center text-sm text-muted">No task is at high risk of missing its deadline.</p>
          ) : (
            <ul className="divide-y divide-line">
              {data.highRiskTasks.map((task) => (
                <li key={task.id} className="px-5 py-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Link to={`/tasks/${task.id}`} className="min-w-0 truncate text-sm font-medium text-ink hover:text-brand hover:underline">
                      {task.title}
                    </Link>
                    <span className="flex items-center gap-2">
                      <span className="text-xs text-muted">Risk score {task.riskScore.toFixed(0)}</span>
                      <RiskBadge level="HIGH_RISK" />
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-muted">
                    {task.projectName}, {task.assignedUserName ?? 'unassigned'}, {dueLabel(task.daysLeft).toLowerCase()}
                  </p>
                  <p className="mt-1 text-[0.8125rem] text-body">{task.explanation}</p>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
        <Panel title="Allocation recommendations" description="Best match for the most urgent unassigned tasks." className="lg:col-span-7" actions={viewAll('/allocation', 'Smart allocation')} flush>
          {data.recommendations.length === 0 ? (
            <p className="px-5 py-8 text-center text-sm text-muted">Every open task has an owner.</p>
          ) : (
            <ul className="divide-y divide-line">
              {data.recommendations.map((r) => (
                <li key={r.task.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3">
                  <div className="min-w-0 flex-1 basis-48">
                    <Link to={`/tasks/${r.task.id}`} className="block truncate text-sm font-medium text-ink hover:text-brand hover:underline">
                      {r.task.title}
                    </Link>
                    <p className="mt-0.5 text-xs text-muted">
                      {r.task.projectName}, {dueLabel(r.task.daysLeft).toLowerCase()}
                    </p>
                  </div>
                  {r.recommendedMemberName ? (
                    <div className="flex items-center gap-2 text-sm">
                      <Avatar name={r.recommendedMemberName} color={r.recommendedMemberColor} size="sm" />
                      <span className="text-ink">{r.recommendedMemberName}</span>
                      <span className="font-semibold text-ink">{r.overallScore.toFixed(1)}</span>
                    </div>
                  ) : (
                    <span className="text-sm text-muted">No candidate</span>
                  )}
                  <Link to={`/allocation?task=${r.task.id}`} className="btn-secondary btn-sm">
                    Review
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Panel>
        <Panel title="Upcoming deadlines" description="Open tasks due within two weeks." className="lg:col-span-5" flush>
          {data.upcomingDeadlines.length === 0 ? (
            <p className="px-5 py-8 text-center text-sm text-muted">Nothing is due in the next two weeks.</p>
          ) : (
            <ul className="divide-y divide-line">
              {data.upcomingDeadlines.map((task) => (
                <TaskLine key={task.id} task={task} showAssignee compact />
              ))}
            </ul>
          )}
        </Panel>
      </div>

      <Panel title="Recent activity" flush>
        <ActivityFeed items={data.activity} />
      </Panel>
    </div>
  );
}

// ---------------------------------------------------------------- team member
function MemberDashboard({ data }: { data: MemberSection }) {
  const t = data.totals;
  const w = data.workload;
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatTile label="Open tasks" value={t.open} hint={t.open > 0 ? `${t.averageProgress}% average progress` : undefined} to="/my-tasks" />
        <StatTile label="Due this week" value={t.dueThisWeek} tone={t.dueThisWeek > 0 ? 'warn' : undefined} to="/my-tasks" />
        <StatTile label="Overdue" value={t.overdue} tone={t.overdue > 0 ? 'danger' : undefined} to="/my-tasks" />
        <StatTile label="Completed" value={t.completed} tone={t.completed > 0 ? 'ok' : undefined} />
      </div>

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
        <Panel title="My tasks" className="lg:col-span-8" actions={viewAll('/my-tasks', 'All my tasks')} flush>
          {data.myTasks.length === 0 ? (
            <EmptyState title="No open tasks">When a project manager assigns a task to you, it appears here.</EmptyState>
          ) : (
            <ul className="divide-y divide-line">
              {data.myTasks.map((task) => (
                <TaskLine key={task.id} task={task} />
              ))}
            </ul>
          )}
        </Panel>
        <Panel title="My workload" className="lg:col-span-4" actions={viewAll('/workload', 'Details')}>
          <div className="flex items-end justify-between gap-3">
            <p className="figure text-[2.5rem] leading-none">{w.score.toFixed(1)}%</p>
            <WorkloadBadge classification={w.classification} />
          </div>
          <div className="mt-3">
            <WorkloadMeter score={w.score} classification={w.classification} />
          </div>
          <dl className="mt-4 space-y-2 text-sm">
            <div className="flex justify-between gap-3">
              <dt className="text-muted">Open tasks</dt>
              <dd className="font-medium text-ink">{w.activeTaskCount}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-muted">Remaining effort</dt>
              <dd className="font-medium text-ink">{w.remainingHours.toFixed(1)} hours</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-muted">From task count</dt>
              <dd className="font-medium text-ink">{w.volumeScore.toFixed(1)} points</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-muted">From effort and urgency</dt>
              <dd className="font-medium text-ink">{w.effortScore.toFixed(1)} points</dd>
            </div>
          </dl>
        </Panel>
      </div>

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-2">
        <Panel title="Upcoming deadlines" description="Your open tasks due within two weeks." flush>
          {data.upcomingDeadlines.length === 0 ? (
            <p className="px-5 py-8 text-center text-sm text-muted">Nothing is due in the next two weeks.</p>
          ) : (
            <ul className="divide-y divide-line">
              {data.upcomingDeadlines.map((task) => (
                <TaskLine key={task.id} task={task} compact />
              ))}
            </ul>
          )}
        </Panel>
        <Panel title="Notifications" description={data.unreadNotifications > 0 ? `${data.unreadNotifications} unread` : undefined} actions={viewAll('/notifications', 'All notifications')} flush>
          {data.notifications.length === 0 ? (
            <p className="px-5 py-8 text-center text-sm text-muted">You have no notifications yet.</p>
          ) : (
            <ul className="divide-y divide-line">
              {data.notifications.map((n) => (
                <li key={n.id} className="flex items-start gap-2.5 px-5 py-3">
                  <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${n.isRead ? 'bg-transparent' : 'bg-brand'}`} aria-hidden />
                  <div className="min-w-0 flex-1">
                    <Link to={n.link ?? '/notifications'} className={`block truncate text-sm hover:text-brand hover:underline ${n.isRead ? 'text-body' : 'font-semibold text-ink'}`}>
                      {n.title}
                    </Link>
                    <p className="line-clamp-2 text-[0.8125rem] text-muted">{n.message}</p>
                    <p className="mt-0.5 text-xs text-muted">{timeAgo(n.createdAt)}</p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-2">
        <Panel title="Recent messages" actions={viewAll('/messages', 'Open messages')} flush>
          {data.conversations.length === 0 ? (
            <EmptyState icon={MessageSquare} title="No conversations yet">
              Start a direct message from the team page, or open a project chat.
            </EmptyState>
          ) : (
            <ul className="divide-y divide-line">
              {data.conversations.map((c) => (
                <li key={c.id}>
                  <Link to={`/messages/${c.id}`} className="flex items-center gap-3 px-5 py-3 hover:bg-ink/[0.03]">
                    <Avatar name={c.name} size="md" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-ink">{c.name}</p>
                      <p className="truncate text-[0.8125rem] text-muted">{c.lastMessage ? `${c.lastMessage.senderName && c.lastMessage.type !== 'SYSTEM' ? `${c.lastMessage.senderName.split(' ')[0]}: ` : ''}${c.lastMessage.body}` : 'No messages yet'}</p>
                    </div>
                    {c.unreadCount > 0 && (
                      <span className="rounded-full bg-brand px-1.5 text-2xs font-semibold leading-5 text-white dark:text-canvas" aria-label={`${c.unreadCount} unread`}>
                        {c.unreadCount}
                      </span>
                    )}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Panel>
        <Panel title="Recent activity" description="In the projects you belong to." flush>
          <ActivityFeed items={data.activity} />
        </Panel>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- page
function DashboardSkeleton() {
  return (
    <div className="space-y-6" aria-hidden>
      <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-6">
        {Array.from({ length: 6 }, (_, i) => (
          <Skeleton key={i} className="h-[5.5rem] rounded-panel" />
        ))}
      </div>
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-2">
        <Skeleton className="h-64 rounded-panel" />
        <Skeleton className="h-64 rounded-panel" />
      </div>
    </div>
  );
}

export default function DashboardPage() {
  const { orgId, base, org, user } = useOrg();
  const [tab, setTab] = useState<'delivery' | 'organization'>('organization');
  const dashboard = useQuery({ queryKey: ['org', orgId, 'dashboard'], queryFn: () => api.get<DashboardData>(`${base}/dashboard`) });
  const data = dashboard.data;

  const subtitle = {
    ADMIN: `Signed in as ${user.fullName}. Members, workspaces and delivery across ${org.name}.`,
    PROJECT_MANAGER: `Signed in as ${user.fullName}. Progress, risk and workload in the projects you manage.`,
    TEAM_MEMBER: `Signed in as ${user.fullName}. Your tasks, deadlines and workload in ${org.name}.`,
  }[org.role];

  return (
    <>
      <PageHeader title="Dashboard" description={data ? `${subtitle} Figures as of ${formatDate(data.today)}.` : subtitle} crumbs={[{ label: 'Dashboard' }]} />
      {dashboard.isLoading && (
        <div role="status" aria-label="Loading the dashboard">
          <DashboardSkeleton />
        </div>
      )}
      {dashboard.isError && (
        <Panel flush>
          <ErrorState message={errorMessage(dashboard.error)} onRetry={() => dashboard.refetch()} />
        </Panel>
      )}
      {data?.admin && data.manager && (
        <>
          <Tabs
            label="Dashboard view"
            value={tab}
            onChange={setTab}
            tabs={[
              { id: 'organization', label: 'Organization' },
              { id: 'delivery', label: 'Delivery' },
            ]}
          />
          {tab === 'organization' ? <AdminDashboard data={data.admin} /> : <ManagerDashboard data={data.manager} />}
        </>
      )}
      {data && !data.admin && data.manager && <ManagerDashboard data={data.manager} />}
      {data?.member && <MemberDashboard data={data.member} />}
    </>
  );
}
