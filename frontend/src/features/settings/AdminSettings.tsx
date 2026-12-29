/**
 * Organization administration: members and roles, invitations, workspaces, and the
 * installation-wide overview for platform administrators.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Copy, Pencil, Plus, Trash2, UserPlus, Users } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { ConfirmDialog, Modal } from '@/components/Modal';
import { Chip, RoleBadge } from '@/components/badges';
import { Avatar, EmptyState, ErrorState, Field, InlineAlert, LoadingBlock, Panel, ScrollX, Spinner, StatTile } from '@/components/ui';
import { useOrg } from '@/contexts/AuthContext';
import { useRealtime } from '@/contexts/RealtimeContext';
import { useToast } from '@/contexts/ToastContext';
import { useOrgMembers, useWorkspaces } from '@/hooks/queries';
import { api, errorMessage } from '@/services/api';
import type { Invitation, OrgMember, OrgRole, Workspace } from '@/types';
import { ROLE_LABEL, formatDate, formatDateTime, plural, timeAgo } from '@/utils/format';

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------- members and invitations
export function MembersSettings() {
  const { orgId, base, isAdmin, user, features } = useOrg();
  const { isOnline } = useRealtime();
  const toast = useToast();
  const queryClient = useQueryClient();
  const members = useOrgMembers();
  const workspaces = useWorkspaces();
  const invitations = useQuery({ queryKey: ['org', orgId, 'invitations'], queryFn: async () => (await api.get<{ invitations: Invitation[] }>(`${base}/invitations`)).invitations });

  const [email, setEmail] = useState('');
  const [role, setRole] = useState<OrgRole>('TEAM_MEMBER');
  const [workspaceId, setWorkspaceId] = useState('');
  const [lastLink, setLastLink] = useState<{ email: string; url: string; delivered: boolean } | null>(null);
  const [deactivating, setDeactivating] = useState<OrgMember | null>(null);

  const refresh = () => {
    for (const area of ['members', 'team', 'invitations', 'dashboard', 'analytics', 'allocation']) void queryClient.invalidateQueries({ queryKey: ['org', orgId, area] });
  };
  const invite = useMutation({
    mutationFn: () => api.post<{ inviteUrl: string; emailDelivered: boolean }>(`${base}/invitations`, { email: email.trim(), role, workspaceId: workspaceId ? Number(workspaceId) : null }),
    onSuccess: (result) => {
      setLastLink({ email: email.trim(), url: result.inviteUrl, delivered: result.emailDelivered });
      setEmail('');
      refresh();
      toast.success(result.emailDelivered ? 'Invitation sent by e-mail.' : 'Invitation created. Copy the link and send it to the person.');
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const revoke = useMutation({
    mutationFn: (id: number) => api.del(`${base}/invitations/${id}`),
    onSuccess: () => {
      refresh();
      toast.success('Invitation revoked.');
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const patch = useMutation({
    mutationFn: (v: { userId: number; role?: OrgRole; isActive?: boolean }) => api.patch(`${base}/members/${v.userId}`, { role: v.role, isActive: v.isActive }),
    onSuccess: (_r, v) => {
      refresh();
      toast.success(v.role ? `Role changed to ${ROLE_LABEL[v.role].toLowerCase()}.` : v.isActive ? 'Member reactivated.' : 'Member deactivated.');
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (email.trim()) invite.mutate();
  };
  const pending = (invitations.data ?? []).filter((i) => i.state === 'PENDING');
  const past = (invitations.data ?? []).filter((i) => i.state !== 'PENDING').slice(0, 8);

  return (
    <div className="space-y-6">
      <Panel title="Invite a person" description="The person receives a link that is valid for a limited time. They create an account with this e-mail address, or sign in if they already have one.">
        <form onSubmit={submit} className="grid grid-cols-1 items-end gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)_auto]">
          <Field label="E-mail address" required>
            {(props) => <input {...props} type="email" className="input" placeholder="name@example.com" value={email} onChange={(e) => setEmail(e.target.value)} />}
          </Field>
          <Field label="Role">
            {(props) => (
              <select {...props} className="input" value={role} onChange={(e) => setRole(e.target.value as OrgRole)} disabled={!isAdmin}>
                <option value="TEAM_MEMBER">Team member</option>
                {isAdmin && <option value="PROJECT_MANAGER">Project manager</option>}
                {isAdmin && <option value="ADMIN">Administrator</option>}
              </select>
            )}
          </Field>
          <Field label="Workspace">
            {(props) => (
              <select {...props} className="input" value={workspaceId} onChange={(e) => setWorkspaceId(e.target.value)}>
                <option value="">Default workspace</option>
                {(workspaces.data ?? []).map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <button type="submit" className="btn-primary" disabled={!email.trim() || invite.isPending}>
            {invite.isPending ? <Spinner className="h-4 w-4 text-current" /> : <UserPlus className="h-4 w-4" />}
            Send invitation
          </button>
        </form>
        {!isAdmin && <p className="mt-2 text-xs text-muted">Project managers can invite team members. Only an administrator can invite project managers or administrators.</p>}
        {!features.email && <p className="mt-2 text-xs text-muted">No mail server is configured on this installation, so invitations are not e-mailed. Copy the link that appears after creating one.</p>}
        {lastLink && (
          <div className="mt-4 rounded-card border border-line bg-sunken p-3.5">
            <p className="text-[0.8125rem] font-medium text-ink">
              Invitation link for {lastLink.email}
              {lastLink.delivered ? ' (also sent by e-mail)' : ''}
            </p>
            <p className="mt-0.5 text-xs text-muted">The link is shown only now. If it gets lost, create a new invitation for the same address; the old one stops working.</p>
            <div className="mt-2 flex gap-2">
              <input className="input font-mono text-xs" readOnly value={lastLink.url} aria-label="Invitation link" onFocus={(e) => e.currentTarget.select()} />
              <button type="button" className="btn-secondary shrink-0" onClick={async () => ((await copyText(lastLink.url)) ? toast.success('Link copied.') : toast.error('Copying is blocked by the browser. Select the link and copy it by hand.'))}>
                <Copy className="h-4 w-4" /> Copy link
              </button>
            </div>
          </div>
        )}
      </Panel>

      <Panel title={`Pending invitations (${pending.length})`} flush>
        {invitations.isLoading && <LoadingBlock />}
        {invitations.isError && <ErrorState message={errorMessage(invitations.error)} onRetry={() => invitations.refetch()} />}
        {invitations.data && pending.length === 0 && <p className="px-5 py-6 text-sm text-muted">No invitation is waiting for an answer.</p>}
        {pending.length > 0 && (
          <ul className="divide-y divide-line">
            {pending.map((i) => (
              <li key={i.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-ink">{i.email}</p>
                  <p className="text-xs text-muted">
                    {ROLE_LABEL[i.role]}
                    {i.workspaceName ? `, ${i.workspaceName}` : ''}, invited by {i.inviterName ?? 'a former member'}, valid until {formatDateTime(i.expiresAt)}
                  </p>
                </div>
                <button type="button" className="btn-secondary btn-sm" disabled={revoke.isPending} onClick={() => revoke.mutate(i.id)}>
                  Revoke
                </button>
              </li>
            ))}
          </ul>
        )}
        {past.length > 0 && (
          <details className="border-t border-line px-5 py-3 text-[0.8125rem]">
            <summary className="cursor-pointer font-medium text-brand hover:underline">Earlier invitations</summary>
            <ul className="mt-2 space-y-1.5 text-muted">
              {past.map((i) => (
                <li key={i.id}>
                  {i.email}, {i.state === 'ACCEPTED' ? 'accepted' : i.state === 'REVOKED' ? 'revoked' : 'expired'}, created {formatDate(i.createdAt)}
                </li>
              ))}
            </ul>
          </details>
        )}
      </Panel>

      <Panel title={`Members (${members.data?.length ?? 0})`} description={isAdmin ? 'Change a role or deactivate a membership. A deactivated person can no longer open this organization.' : 'Only an administrator can change roles.'} flush>
        {members.isLoading && <LoadingBlock />}
        {members.isError && <ErrorState message={errorMessage(members.error)} onRetry={() => members.refetch()} />}
        {members.data && (
          <ul className="divide-y divide-line">
            {members.data.map((m) => (
              <li key={m.id} className="flex flex-wrap items-center gap-3 px-5 py-3">
                <Avatar name={m.fullName} color={m.avatarColor} online={isOnline(m.id) || m.online} />
                <div className="min-w-0 flex-1">
                  <Link to={`/team/${m.id}`} className="block truncate text-sm font-medium text-ink hover:text-brand hover:underline">
                    {m.fullName}
                    {m.id === user.id && <span className="ml-1.5 text-xs font-normal text-muted">(you)</span>}
                  </Link>
                  <p className="truncate text-xs text-muted">
                    {m.email}, joined {formatDate(String(m.joinedAt))}
                    {m.lastSeenAt ? `, last seen ${timeAgo(m.lastSeenAt)}` : ''}
                  </p>
                </div>
                {!m.isActive && <Chip tone="warn">Deactivated</Chip>}
                {isAdmin ? (
                  <>
                    <label className="sr-only" htmlFor={`role-${m.id}`}>
                      Role of {m.fullName}
                    </label>
                    <select id={`role-${m.id}`} className="input h-8 w-44 text-[0.8125rem]" value={m.role} disabled={patch.isPending || !m.isActive} onChange={(e) => patch.mutate({ userId: m.id, role: e.target.value as OrgRole })}>
                      <option value="TEAM_MEMBER">Team member</option>
                      <option value="PROJECT_MANAGER">Project manager</option>
                      <option value="ADMIN">Administrator</option>
                    </select>
                    {m.id !== user.id &&
                      (m.isActive ? (
                        <button type="button" className="btn-secondary btn-sm" disabled={patch.isPending} onClick={() => setDeactivating(m)}>
                          Deactivate
                        </button>
                      ) : (
                        <button type="button" className="btn-secondary btn-sm" disabled={patch.isPending} onClick={() => patch.mutate({ userId: m.id, isActive: true })}>
                          Reactivate
                        </button>
                      ))}
                  </>
                ) : (
                  <RoleBadge role={m.role} />
                )}
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <ConfirmDialog open={deactivating !== null} onClose={() => setDeactivating(null)} onConfirm={() => (deactivating ? patch.mutateAsync({ userId: deactivating.id, isActive: false }) : undefined)} title={`Deactivate ${deactivating?.fullName ?? ''}?`} confirmLabel="Deactivate member">
        They can no longer open this organization, its projects or its chats. Their tasks, comments and files stay. You can reactivate them at any time.
      </ConfirmDialog>
    </div>
  );
}

// ---------------------------------------------------------------- workspaces
export function WorkspacesSettings() {
  const { orgId, base } = useOrg();
  const toast = useToast();
  const queryClient = useQueryClient();
  const workspaces = useWorkspaces();
  const members = useOrgMembers();
  const [editing, setEditing] = useState<Workspace | 'new' | null>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [memberIds, setMemberIds] = useState<number[]>([]);
  const [deleting, setDeleting] = useState<Workspace | null>(null);
  const editingId = editing && editing !== 'new' ? editing.id : null;

  const current = useQuery({
    queryKey: ['org', orgId, 'workspaces', editingId, 'members'],
    queryFn: () => api.get<{ memberIds: number[] }>(`${base}/workspaces/${editingId}/members`),
    enabled: editingId !== null,
  });
  useEffect(() => {
    if (editing === 'new') {
      setName('');
      setDescription('');
      setMemberIds([]);
    } else if (editing) {
      setName(editing.name);
      setDescription(editing.description ?? '');
    }
  }, [editing]);
  useEffect(() => {
    if (current.data) setMemberIds(current.data.memberIds);
  }, [current.data]);

  const refresh = () => {
    for (const area of ['workspaces', 'projects', 'dashboard']) void queryClient.invalidateQueries({ queryKey: ['org', orgId, area] });
  };
  const save = useMutation({
    mutationFn: async () => {
      if (editing === 'new') return api.post(`${base}/workspaces`, { name: name.trim(), description: description.trim() || null, memberIds });
      await api.patch(`${base}/workspaces/${editingId}`, { name: name.trim(), description: description.trim() || null });
      return api.put(`${base}/workspaces/${editingId}/members`, { userIds: memberIds });
    },
    onSuccess: () => {
      refresh();
      toast.success(editing === 'new' ? 'Workspace created.' : 'Workspace saved.');
      setEditing(null);
    },
  });
  const remove = useMutation({
    mutationFn: (w: Workspace) => api.del(`${base}/workspaces/${w.id}`),
    onSuccess: () => {
      refresh();
      toast.success('Workspace deleted.');
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const people = (members.data ?? []).filter((m) => m.isActive);

  return (
    <>
      <Panel
        title="Workspaces"
        description="A workspace groups projects and the people who may see them, for example a department. Administrators see every workspace."
        actions={
          <button type="button" className="btn-primary btn-sm" onClick={() => setEditing('new')}>
            <Plus className="h-4 w-4" /> New workspace
          </button>
        }
        flush
      >
        {workspaces.isLoading && <LoadingBlock />}
        {workspaces.isError && <ErrorState message={errorMessage(workspaces.error)} onRetry={() => workspaces.refetch()} />}
        {workspaces.data && (
          <ul className="divide-y divide-line">
            {workspaces.data.map((w) => (
              <li key={w.id} className="flex flex-wrap items-center gap-3 px-5 py-3.5">
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-2 text-sm font-semibold text-ink">
                    {w.name} {w.isDefault && <Chip>Default</Chip>}
                  </p>
                  <p className="mt-0.5 text-xs text-muted">
                    {w.description ? `${w.description} ` : ''}
                    {plural(w.memberCount, 'member')}, {plural(w.projectCount, 'project')}
                  </p>
                </div>
                <button type="button" className="btn-secondary btn-sm" onClick={() => setEditing(w)}>
                  <Pencil className="h-4 w-4" /> Edit
                </button>
                {!w.isDefault && (
                  <button type="button" className="btn-icon" onClick={() => setDeleting(w)} aria-label={`Delete the workspace ${w.name}`}>
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <Modal
        open={editing !== null}
        onClose={() => setEditing(null)}
        title={editing === 'new' ? 'New workspace' : 'Edit workspace'}
        footer={
          <>
            <button type="button" className="btn-secondary" onClick={() => setEditing(null)}>
              Cancel
            </button>
            <button type="button" className="btn-primary" disabled={name.trim().length < 2 || save.isPending} onClick={() => save.mutate()}>
              {save.isPending && <Spinner className="h-4 w-4 text-current" />}
              {editing === 'new' ? 'Create workspace' : 'Save workspace'}
            </button>
          </>
        }
      >
        <div className="space-y-4">
          {save.isError && <InlineAlert>{errorMessage(save.error)}</InlineAlert>}
          <Field label="Name" required>
            {(props) => <input {...props} type="text" className="input" maxLength={100} value={name} onChange={(e) => setName(e.target.value)} data-autofocus />}
          </Field>
          <Field label="Description">
            {(props) => <input {...props} type="text" className="input" maxLength={500} value={description} onChange={(e) => setDescription(e.target.value)} />}
          </Field>
          <fieldset>
            <legend className="label">Members ({memberIds.length})</legend>
            {editingId !== null && current.isLoading ? (
              <LoadingBlock />
            ) : (
              <div className="max-h-56 space-y-0.5 overflow-y-auto rounded-control border border-line p-1.5">
                {people.map((m) => (
                  <label key={m.id} className="flex cursor-pointer items-center gap-2.5 rounded px-2 py-1.5 text-sm hover:bg-ink/5">
                    <input type="checkbox" className="h-4 w-4 accent-[rgb(var(--brand))]" checked={memberIds.includes(m.id)} onChange={() => setMemberIds((list) => (list.includes(m.id) ? list.filter((x) => x !== m.id) : [...list, m.id]))} />
                    <Avatar name={m.fullName} color={m.avatarColor} size="sm" />
                    <span className="min-w-0 flex-1 truncate text-ink">{m.fullName}</span>
                    <span className="text-xs text-muted">{ROLE_LABEL[m.role]}</span>
                  </label>
                ))}
              </div>
            )}
          </fieldset>
        </div>
      </Modal>

      <ConfirmDialog open={deleting !== null} onClose={() => setDeleting(null)} onConfirm={() => (deleting ? remove.mutateAsync(deleting) : undefined)} title={`Delete the workspace "${deleting?.name ?? ''}"?`} confirmLabel="Delete workspace">
        A workspace can only be deleted when it contains no projects. Its members stay in the organization.
      </ConfirmDialog>
    </>
  );
}

// ---------------------------------------------------------------- platform
interface PlatformOverview {
  totals: { users: number; activeUsers: number; organizations: number; projects: number; tasks: number; messages: number };
  organizations: { id: number; name: string; createdAt: string; members: number; projects: number }[];
  users: { id: number; fullName: string; email: string; username: string; isActive: boolean; isPlatformAdmin: boolean; createdAt: string; lastSeenAt: string | null; organizations: number }[];
}

export function PlatformSettings() {
  const { user } = useOrg();
  const toast = useToast();
  const queryClient = useQueryClient();
  const overview = useQuery({ queryKey: ['platform', 'overview'], queryFn: () => api.get<PlatformOverview>('/platform/overview') });
  const setActive = useMutation({
    mutationFn: (v: { userId: number; isActive: boolean }) => api.patch(`/platform/users/${v.userId}`, { isActive: v.isActive }),
    onSuccess: (_r, v) => {
      void queryClient.invalidateQueries({ queryKey: ['platform'] });
      toast.success(v.isActive ? 'Account reactivated.' : 'Account deactivated and signed out everywhere.');
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  if (overview.isLoading) return <LoadingBlock label="Loading the platform overview" />;
  if (overview.isError) return <ErrorState message={errorMessage(overview.error)} onRetry={() => overview.refetch()} />;
  const data = overview.data as PlatformOverview;

  return (
    <div className="space-y-6">
      <InlineAlert tone="info">You are a platform administrator of this installation. This page shows totals and accounts across all organizations, never project content.</InlineAlert>
      <div className="grid grid-cols-2 gap-4 md:grid-cols-3">
        <StatTile label="Accounts" value={data.totals.users} hint={`${data.totals.activeUsers} active`} />
        <StatTile label="Organizations" value={data.totals.organizations} />
        <StatTile label="Projects" value={data.totals.projects} />
        <StatTile label="Tasks" value={data.totals.tasks} />
        <StatTile label="Chat messages" value={data.totals.messages} />
      </div>

      <Panel title="Organizations" flush>
        <ScrollX label="Organizations">
          <table className="w-full min-w-[28rem] border-collapse">
            <thead>
              <tr>
                <th className="table-head">Organization</th>
                <th className="table-head text-right">Members</th>
                <th className="table-head text-right">Projects</th>
                <th className="table-head">Created</th>
              </tr>
            </thead>
            <tbody>
              {data.organizations.map((o) => (
                <tr key={o.id}>
                  <td className="table-cell text-sm font-medium text-ink">{o.name}</td>
                  <td className="table-cell text-right text-sm">{o.members}</td>
                  <td className="table-cell text-right text-sm">{o.projects}</td>
                  <td className="table-cell text-sm">{formatDate(String(o.createdAt))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </ScrollX>
      </Panel>

      <Panel title="Accounts" description="Deactivating an account signs the person out everywhere and blocks sign-in." flush>
        {data.users.length === 0 ? (
          <EmptyState icon={Users} title="No accounts" />
        ) : (
          <ul className="divide-y divide-line">
            {data.users.map((u) => (
              <li key={u.id} className="flex flex-wrap items-center gap-3 px-5 py-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-ink">
                    {u.fullName}
                    {u.isPlatformAdmin && <Chip className="ml-2">Platform administrator</Chip>}
                  </p>
                  <p className="truncate text-xs text-muted">
                    {u.email}, {plural(u.organizations, 'organization')}, {u.lastSeenAt ? `last seen ${timeAgo(u.lastSeenAt)}` : 'never signed in'}
                  </p>
                </div>
                {!u.isActive && <Chip tone="warn">Deactivated</Chip>}
                {u.id !== user.id && (
                  <button type="button" className="btn-secondary btn-sm" disabled={setActive.isPending} onClick={() => setActive.mutate({ userId: u.id, isActive: !u.isActive })}>
                    {u.isActive ? 'Deactivate' : 'Reactivate'}
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}
