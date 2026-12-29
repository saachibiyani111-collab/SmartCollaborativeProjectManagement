/**
 * Messages: direct, group and project conversations in one place.
 * The list on the left is kept current by Socket.IO; the open conversation on the right is live.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import clsx from 'clsx';
import { FolderKanban, MessageSquare, MessageSquarePlus, Search, UserMinus, UserPlus, Users, UsersRound } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ConfirmDialog, Modal } from '@/components/Modal';
import { Avatar, EmptyState, ErrorState, Field, InlineAlert, LoadingBlock, SegmentedControl, Spinner } from '@/components/ui';
import { useOrg } from '@/contexts/AuthContext';
import { useRegisterCrumbs } from '@/contexts/CrumbsContext';
import { useRealtime } from '@/contexts/RealtimeContext';
import { useToast } from '@/contexts/ToastContext';
import { useDebounce } from '@/hooks/useDebounce';
import { useConversations, useOrgMembers } from '@/hooks/queries';
import { api, errorMessage } from '@/services/api';
import type { Conversation, Message, OrgMember } from '@/types';
import { ROLE_LABEL, formatDate, formatTime, timeAgo } from '@/utils/format';
import { Thread } from './Thread';

type Filter = 'ALL' | 'DIRECT' | 'GROUP' | 'PROJECT';

function listTime(iso: string | null): string {
  if (!iso) return '';
  const date = new Date(iso);
  return date.toDateString() === new Date().toDateString() ? formatTime(iso) : formatDate(iso.slice(0, 10), true);
}

function ConversationIcon({ conversation }: { conversation: Conversation }) {
  const { isOnline } = useRealtime();
  if (conversation.type === 'DIRECT') {
    const other = conversation.members.find((m) => m.userId === conversation.otherUserId);
    return <Avatar name={conversation.name} color={other?.avatarColor} size="lg" online={isOnline(conversation.otherUserId)} />;
  }
  return <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-sunken text-muted">{conversation.type === 'PROJECT' ? <FolderKanban className="h-5 w-5" /> : <UsersRound className="h-5 w-5" />}</span>;
}

/** Tick list of people, used for a new group and for adding members. */
function PeoplePicker({ people, selected, onChange, label }: { people: OrgMember[]; selected: number[]; onChange: (ids: number[]) => void; label: string }) {
  const [search, setSearch] = useState('');
  const shown = people.filter((p) => p.fullName.toLowerCase().includes(search.trim().toLowerCase()));
  return (
    <fieldset>
      <legend className="label">
        {label} ({selected.length} selected)
      </legend>
      <input type="search" className="input mb-2" placeholder="Filter by name" aria-label="Filter people by name" value={search} onChange={(e) => setSearch(e.target.value)} />
      <div className="max-h-56 space-y-0.5 overflow-y-auto rounded-control border border-line p-1.5">
        {shown.length === 0 && <p className="px-2 py-3 text-sm text-muted">Nobody matches.</p>}
        {shown.map((m) => (
          <label key={m.id} className="flex cursor-pointer items-center gap-2.5 rounded px-2 py-1.5 text-sm hover:bg-ink/5">
            <input type="checkbox" className="h-4 w-4 accent-[rgb(var(--brand))]" checked={selected.includes(m.id)} onChange={() => onChange(selected.includes(m.id) ? selected.filter((x) => x !== m.id) : [...selected, m.id])} />
            <Avatar name={m.fullName} color={m.avatarColor} size="sm" />
            <span className="min-w-0 flex-1 truncate text-ink">{m.fullName}</span>
            <span className="text-xs text-muted">{ROLE_LABEL[m.role]}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function NewDirectModal({ open, onClose, onOpened }: { open: boolean; onClose: () => void; onOpened: (id: number) => void }) {
  const { base, user } = useOrg();
  const { isOnline } = useRealtime();
  const members = useOrgMembers();
  const [search, setSearch] = useState('');
  const start = useMutation({ mutationFn: (userId: number) => api.post<{ conversation: Conversation }>(`${base}/conversations/direct`, { userId }), onSuccess: ({ conversation }) => onOpened(conversation.id) });
  const people = (members.data ?? []).filter((m) => m.isActive && m.id !== user.id && m.fullName.toLowerCase().includes(search.trim().toLowerCase()));
  return (
    <Modal open={open} onClose={onClose} title="New message" description="Choose a person. If you have talked before, that conversation opens." size="sm">
      {start.isError && (
        <div className="mb-3">
          <InlineAlert>{errorMessage(start.error)}</InlineAlert>
        </div>
      )}
      <input type="search" className="input mb-2" placeholder="Filter by name" aria-label="Filter people by name" value={search} onChange={(e) => setSearch(e.target.value)} data-autofocus />
      {members.isLoading && <LoadingBlock />}
      <ul className="max-h-72 space-y-0.5 overflow-y-auto">
        {people.map((m) => (
          <li key={m.id}>
            <button type="button" className="flex w-full items-center gap-3 rounded-control px-2 py-2 text-left hover:bg-ink/5" disabled={start.isPending} onClick={() => start.mutate(m.id)}>
              <Avatar name={m.fullName} color={m.avatarColor} online={isOnline(m.id) || m.online} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium text-ink">{m.fullName}</span>
                <span className="block truncate text-xs text-muted">{m.jobTitle ?? ROLE_LABEL[m.role]}</span>
              </span>
            </button>
          </li>
        ))}
        {members.data && people.length === 0 && <li className="px-2 py-4 text-sm text-muted">Nobody matches.</li>}
      </ul>
    </Modal>
  );
}

function NewGroupModal({ open, onClose, onOpened }: { open: boolean; onClose: () => void; onOpened: (id: number) => void }) {
  const { base, user } = useOrg();
  const members = useOrgMembers();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [memberIds, setMemberIds] = useState<number[]>([]);
  useEffect(() => {
    if (open) {
      setName('');
      setDescription('');
      setMemberIds([]);
    }
  }, [open]);
  const create = useMutation({
    mutationFn: () => api.post<{ conversation: Conversation }>(`${base}/conversations/group`, { name: name.trim(), description: description.trim() || null, memberIds }),
    onSuccess: ({ conversation }) => onOpened(conversation.id),
  });
  const people = (members.data ?? []).filter((m) => m.isActive && m.id !== user.id);
  const valid = name.trim().length >= 2 && memberIds.length > 0;
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="New group"
      footer={
        <>
          <button type="button" className="btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="btn-primary" disabled={!valid || create.isPending} onClick={() => create.mutate()}>
            {create.isPending && <Spinner className="h-4 w-4 text-current" />}
            Create group
          </button>
        </>
      }
    >
      <div className="space-y-4">
        {create.isError && <InlineAlert>{errorMessage(create.error)}</InlineAlert>}
        <Field label="Group name" hint="At least 2 characters." required>
          {(props) => <input {...props} type="text" className="input" maxLength={120} value={name} onChange={(e) => setName(e.target.value)} data-autofocus />}
        </Field>
        <Field label="What is it for?" hint="Optional.">
          {(props) => <input {...props} type="text" className="input" maxLength={500} value={description} onChange={(e) => setDescription(e.target.value)} />}
        </Field>
        <PeoplePicker people={people} selected={memberIds} onChange={setMemberIds} label="Members" />
      </div>
    </Modal>
  );
}

function DetailsModal({ conversation, onClose, onLeft }: { conversation: Conversation | null; onClose: () => void; onLeft: () => void }) {
  const { orgId, base, user, isAdmin } = useOrg();
  const { isOnline } = useRealtime();
  const toast = useToast();
  const queryClient = useQueryClient();
  const members = useOrgMembers();
  const [name, setName] = useState('');
  const [adding, setAdding] = useState<number[]>([]);
  const [leaving, setLeaving] = useState(false);
  useEffect(() => {
    setName(conversation?.name ?? '');
    setAdding([]);
  }, [conversation?.id, conversation?.name]);
  const refresh = () => void queryClient.invalidateQueries({ queryKey: ['org', orgId, 'conversations'] });
  const onError = (e: unknown) => toast.error(errorMessage(e));
  const url = `${base}/conversations/${conversation?.id}`;
  const rename = useMutation({ mutationFn: () => api.patch(url, { name: name.trim() }), onSuccess: () => { refresh(); toast.success('Group renamed.'); }, onError });
  const add = useMutation({ mutationFn: () => api.post(`${url}/members`, { userIds: adding }), onSuccess: () => { refresh(); setAdding([]); toast.success('Members added.'); }, onError });
  const remove = useMutation({ mutationFn: (userId: number) => api.del(`${url}/members/${userId}`), onSuccess: refresh, onError });
  const leave = useMutation({
    mutationFn: () => api.del(`${url}/members/${user.id}`),
    onSuccess: () => {
      refresh();
      toast.success('You left the group.');
      onLeft();
    },
    onError,
  });

  if (!conversation) return null;
  const isGroup = conversation.type === 'GROUP';
  const canManage = isGroup && (conversation.memberRole === 'OWNER' || isAdmin);
  const inGroup = new Set(conversation.members.map((m) => m.userId));
  const candidates = (members.data ?? []).filter((m) => m.isActive && !inGroup.has(m.id));

  return (
    <>
      <Modal open onClose={onClose} title={conversation.name} description={isGroup ? (conversation.description ?? 'Group conversation') : 'Members of a project chat are the members of the project.'}>
        <div className="space-y-5">
          {canManage && (
            <form
              className="flex items-end gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                if (name.trim().length >= 2 && name.trim() !== conversation.name) rename.mutate();
              }}
            >
              <div className="min-w-0 flex-1">
                <Field label="Group name">{(props) => <input {...props} type="text" className="input" maxLength={120} value={name} onChange={(e) => setName(e.target.value)} />}</Field>
              </div>
              <button type="submit" className="btn-secondary" disabled={name.trim().length < 2 || name.trim() === conversation.name || rename.isPending}>
                Rename
              </button>
            </form>
          )}

          <div>
            <p className="label">Members ({conversation.members.length})</p>
            <ul className="max-h-60 divide-y divide-line overflow-y-auto rounded-control border border-line">
              {conversation.members.map((m) => (
                <li key={m.userId} className="flex items-center gap-3 px-3 py-2">
                  <Avatar name={m.fullName} color={m.avatarColor} size="sm" online={isOnline(m.userId)} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-ink">
                      {m.fullName}
                      {m.userId === user.id && <span className="ml-1.5 text-xs font-normal text-muted">(you)</span>}
                    </p>
                    <p className="truncate text-xs text-muted">
                      {m.memberRole === 'OWNER' ? 'Owner, ' : ''}
                      {isOnline(m.userId) ? 'online' : m.lastSeenAt ? `last seen ${timeAgo(m.lastSeenAt)}` : 'offline'}
                    </p>
                  </div>
                  {canManage && m.userId !== user.id && (
                    <button type="button" className="btn-icon h-8 w-8" disabled={remove.isPending} onClick={() => remove.mutate(m.userId)} aria-label={`Remove ${m.fullName} from the group`}>
                      <UserMinus className="h-4 w-4" />
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </div>

          {canManage && candidates.length > 0 && (
            <div>
              <PeoplePicker people={candidates} selected={adding} onChange={setAdding} label="Add members" />
              <button type="button" className="btn-secondary mt-2" disabled={adding.length === 0 || add.isPending} onClick={() => add.mutate()}>
                <UserPlus className="h-4 w-4" /> Add to group
              </button>
            </div>
          )}

          {isGroup && (
            <div className="border-t border-line pt-4">
              <button type="button" className="btn-secondary text-danger" onClick={() => setLeaving(true)}>
                Leave group
              </button>
            </div>
          )}
        </div>
      </Modal>
      <ConfirmDialog open={leaving} onClose={() => setLeaving(false)} onConfirm={() => leave.mutateAsync()} title={`Leave "${conversation.name}"?`} confirmLabel="Leave group">
        You will no longer see this conversation or its messages. {conversation.memberRole === 'OWNER' ? 'Another member becomes the owner.' : ''}
      </ConfirmDialog>
    </>
  );
}

export default function MessagesPage() {
  const params = useParams();
  const activeId = Number(params.conversationId) || null;
  const { orgId, base, user } = useOrg();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const conversations = useConversations();
  const [filter, setFilter] = useState<Filter>('ALL');
  const [search, setSearch] = useState('');
  const [newDirect, setNewDirect] = useState(false);
  const [newGroup, setNewGroup] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const term = useDebounce(search.trim(), 300);
  const list = useMemo(() => conversations.data ?? [], [conversations.data]);
  const active = list.find((c) => c.id === activeId) ?? null;

  useRegisterCrumbs(active ? [{ label: 'Messages', to: '/messages' }, { label: active.name }] : [{ label: 'Messages' }]);
  useEffect(() => {
    document.title = `${active ? `${active.name} | ` : ''}Messages | SmartCollab`;
  }, [active]);

  const found = useQuery({
    queryKey: ['org', orgId, 'messages', 'search', term],
    queryFn: async () => (await api.get<{ messages: Message[] }>(`${base}/messages/search`, { q: term })).messages,
    enabled: term.length >= 2,
  });

  const shown = list.filter((c) => filter === 'ALL' || c.type === filter);
  const open = (id: number) => {
    setNewDirect(false);
    setNewGroup(false);
    setSearch('');
    void queryClient.invalidateQueries({ queryKey: ['org', orgId, 'conversations'] });
    navigate(`/messages/${id}`);
  };
  const nameOf = (id: number) => list.find((c) => c.id === id)?.name ?? 'Conversation';
  const gone = activeId !== null && conversations.data !== undefined && !active;

  return (
    <div className="-mx-4 -mb-16 -mt-6 flex h-[calc(100dvh-3.5rem)] sm:-mx-6 lg:-mx-8">
      <h1 className="sr-only">Messages</h1>

      {/* ---- conversation list ---- */}
      <aside className={clsx('w-full shrink-0 flex-col border-r border-line bg-surface lg:flex lg:w-[21rem]', activeId ? 'hidden' : 'flex')} aria-label="Conversations">
        <div className="shrink-0 space-y-3 border-b border-line p-3">
          <div className="flex items-center justify-between gap-2">
            <p className="font-display text-lg font-semibold text-ink">Messages</p>
            <div className="flex gap-1.5">
              <button type="button" className="btn-secondary btn-sm w-8 px-0" onClick={() => setNewGroup(true)} aria-label="New group" title="New group">
                <Users className="h-4 w-4" />
              </button>
              <button type="button" className="btn-primary btn-sm" onClick={() => setNewDirect(true)}>
                <MessageSquarePlus className="h-4 w-4" /> New message
              </button>
            </div>
          </div>
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden />
            <input type="search" className="input pl-9" placeholder="Search in messages" aria-label="Search in messages" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          {term.length < 2 && (
            <SegmentedControl<Filter>
              label="Kind of conversation"
              value={filter}
              onChange={setFilter}
              options={[
                { value: 'ALL', label: 'All' },
                { value: 'DIRECT', label: 'Direct' },
                { value: 'GROUP', label: 'Groups' },
                { value: 'PROJECT', label: 'Projects' },
              ]}
            />
          )}
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto">
          {term.length >= 2 ? (
            <>
              {found.isLoading && <LoadingBlock label="Searching" />}
              {found.isError && <ErrorState message={errorMessage(found.error)} onRetry={() => found.refetch()} />}
              {found.data && found.data.length === 0 && <p className="px-4 py-8 text-center text-sm text-muted">No message contains “{term}”.</p>}
              {found.data && found.data.length > 0 && (
                <ul className="divide-y divide-line" aria-label="Messages found">
                  {found.data.map((m) => (
                    <li key={m.id}>
                      <button type="button" className="block w-full px-4 py-3 text-left hover:bg-ink/[0.03]" onClick={() => open(m.conversationId)}>
                        <span className="flex items-baseline justify-between gap-2">
                          <span className="truncate text-sm font-medium text-ink">{nameOf(m.conversationId)}</span>
                          <span className="shrink-0 text-xs text-muted">{listTime(m.createdAt)}</span>
                        </span>
                        <span className="mt-0.5 line-clamp-2 text-[0.8125rem] text-muted">
                          {m.senderId === user.id ? 'You' : (m.senderName?.split(' ')[0] ?? 'Former member')}: {m.body}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </>
          ) : (
            <>
              {conversations.isLoading && <LoadingBlock label="Loading conversations" />}
              {conversations.isError && <ErrorState message={errorMessage(conversations.error)} onRetry={() => conversations.refetch()} />}
              {conversations.data && shown.length === 0 && (
                <EmptyState icon={MessageSquare} title={filter === 'ALL' ? 'No conversations yet' : 'Nothing in this view'}>
                  {filter === 'ALL' ? 'Write to a colleague with New message, or open the chat of a project from its page.' : 'Choose another kind of conversation above.'}
                </EmptyState>
              )}
              {shown.length > 0 && (
                <ul aria-label="Conversation list">
                  {shown.map((c) => {
                    const last = c.lastMessage;
                    const prefix = !last || last.type === 'SYSTEM' ? '' : last.senderId === user.id ? 'You: ' : c.type === 'DIRECT' || !last.senderName ? '' : `${last.senderName.split(' ')[0]}: `;
                    const preview = last ? `${prefix}${last.body || 'Sent a file'}` : 'No messages yet';
                    return (
                      <li key={c.id}>
                        <button type="button" onClick={() => open(c.id)} aria-current={c.id === activeId ? 'true' : undefined} className={clsx('flex w-full items-center gap-3 px-3 py-3 text-left transition-colors', c.id === activeId ? 'bg-brand-soft' : 'hover:bg-ink/[0.03]')}>
                          <ConversationIcon conversation={c} />
                          <span className="min-w-0 flex-1">
                            <span className="flex items-baseline justify-between gap-2">
                              <span className={clsx('truncate text-sm text-ink', c.unreadCount > 0 ? 'font-semibold' : 'font-medium')}>{c.name}</span>
                              <span className="shrink-0 text-xs text-muted">{listTime(c.lastMessageAt)}</span>
                            </span>
                            <span className="flex items-center justify-between gap-2">
                              <span className={clsx('truncate text-[0.8125rem]', c.unreadCount > 0 ? 'text-ink' : 'text-muted')}>{preview}</span>
                              {c.unreadCount > 0 && (
                                <span className="shrink-0 rounded-full bg-brand px-1.5 text-2xs font-semibold leading-5 text-white dark:text-canvas" aria-label={`${c.unreadCount} unread`}>
                                  {c.unreadCount > 99 ? '99+' : c.unreadCount}
                                </span>
                              )}
                            </span>
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </>
          )}
        </div>
      </aside>

      {/* ---- open conversation ---- */}
      <div className={clsx('min-w-0 flex-1 bg-surface lg:block', activeId ? 'block' : 'hidden')}>
        {active ? (
          <Thread key={active.id} conversation={active} onBack={() => navigate('/messages')} onOpenDetails={() => setDetailsOpen(true)} />
        ) : gone ? (
          <div className="flex h-full items-center justify-center">
            <EmptyState
              icon={MessageSquare}
              title="This conversation is not available"
              action={
                <button type="button" className="btn-secondary" onClick={() => navigate('/messages')}>
                  Back to conversations
                </button>
              }
            >
              It may have been deleted, or you are no longer a member.
            </EmptyState>
          </div>
        ) : activeId ? (
          <LoadingBlock label="Opening the conversation" />
        ) : (
          <div className="flex h-full items-center justify-center">
            <EmptyState icon={MessageSquare} title="Choose a conversation">
              Messages are delivered instantly. You can see who is online, who is typing and when your message was read.
            </EmptyState>
          </div>
        )}
      </div>

      <NewDirectModal open={newDirect} onClose={() => setNewDirect(false)} onOpened={open} />
      <NewGroupModal open={newGroup} onClose={() => setNewGroup(false)} onOpened={open} />
      <DetailsModal
        conversation={detailsOpen ? active : null}
        onClose={() => setDetailsOpen(false)}
        onLeft={() => {
          setDetailsOpen(false);
          navigate('/messages');
        }}
      />
    </div>
  );
}
