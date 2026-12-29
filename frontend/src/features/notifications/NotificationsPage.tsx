/**
 * Notification centre: everything addressed to the signed-in person, newest first. New
 * notifications arrive through Socket.IO (see RealtimeContext), which refreshes this list.
 */
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import clsx from 'clsx';
import { Bell, CalendarClock, Check, CheckCheck, FolderKanban, Info, type LucideIcon, MailPlus, MessageSquare, Scale, Settings, Trash2, TriangleAlert, UserCheck } from 'lucide-react';
import { Fragment, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { EmptyState, ErrorState, LoadingBlock, PageHeader, Pagination, Panel, SegmentedControl } from '@/components/ui';
import { useToast } from '@/contexts/ToastContext';
import { api, errorMessage } from '@/services/api';
import type { AppNotification } from '@/types';
import { dayKey, dayLabel, formatTime, plural } from '@/utils/format';

const PAGE_SIZE = 20;

/** The stored `type` values and how they are named for people (same names as in the settings). */
export const NOTIFICATION_KINDS: { value: string; label: string; icon: LucideIcon }[] = [
  { value: 'ASSIGNMENT', label: 'Task assignments', icon: UserCheck },
  { value: 'DEADLINE', label: 'Deadline reminders', icon: CalendarClock },
  { value: 'ALERT', label: 'Risk alerts', icon: TriangleAlert },
  { value: 'PROJECT', label: 'Project updates', icon: FolderKanban },
  { value: 'CHAT', label: 'Chat messages', icon: MessageSquare },
  { value: 'INVITATION', label: 'Invitations', icon: MailPlus },
  { value: 'ALLOCATION', label: 'Allocation decisions', icon: Scale },
  { value: 'SYSTEM', label: 'System', icon: Info },
];
const kindOf = (type: string) => NOTIFICATION_KINDS.find((k) => k.value === type) ?? NOTIFICATION_KINDS[NOTIFICATION_KINDS.length - 1];

interface NotificationPage {
  items: AppNotification[];
  total: number;
  unread: number;
  page: number;
  pageSize: number;
}

export default function NotificationsPage() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const toast = useToast();
  const [show, setShow] = useState<'all' | 'unread'>('all');
  const [kind, setKind] = useState('');
  const [page, setPage] = useState(1);
  useEffect(() => setPage(1), [show, kind]);

  const params = { page, pageSize: PAGE_SIZE, unreadOnly: show === 'unread' ? true : undefined, type: kind || undefined };
  const list = useQuery({
    queryKey: ['notifications', 'list', params],
    queryFn: () => api.get<NotificationPage>('/notifications', params),
    placeholderData: keepPreviousData,
  });
  const items = list.data?.items ?? [];
  const total = list.data?.total ?? 0;
  const unread = list.data?.unread ?? 0;

  // Deleting the last row of a page must not leave an empty page behind.
  useEffect(() => {
    if (list.data && items.length === 0 && page > 1 && !list.isPlaceholderData) setPage((p) => p - 1);
  }, [list.data, list.isPlaceholderData, items.length, page]);

  const refresh = () => queryClient.invalidateQueries({ queryKey: ['notifications'] });
  const onError = (e: unknown) => toast.error(errorMessage(e));
  const markOne = useMutation({ mutationFn: (id: number) => api.post(`/notifications/${id}/read`), onSuccess: refresh, onError });
  const markAll = useMutation({
    mutationFn: () => api.post('/notifications/read-all'),
    onSuccess: () => {
      void refresh();
      toast.success('All notifications marked as read.');
    },
    onError,
  });
  const remove = useMutation({ mutationFn: (id: number) => api.del(`/notifications/${id}`), onSuccess: refresh, onError });

  const open = (n: AppNotification) => {
    if (!n.isRead) markOne.mutate(n.id);
    if (n.link) navigate(n.link);
  };

  return (
    <>
      <PageHeader
        title="Notifications"
        description="Assignments, deadlines, risk alerts and messages that are addressed to you."
        crumbs={[{ label: 'Notifications' }]}
        actions={
          <>
            <Link to="/settings/notifications" className="btn-secondary">
              <Settings className="h-4 w-4" /> Notification settings
            </Link>
            <button type="button" className="btn-primary" disabled={unread === 0 || markAll.isPending} onClick={() => markAll.mutate()}>
              <CheckCheck className="h-4 w-4" /> Mark all as read
            </button>
          </>
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <SegmentedControl
          label="Which notifications to show"
          value={show}
          onChange={setShow}
          options={[
            { value: 'all', label: 'All' },
            { value: 'unread', label: unread > 0 ? `Unread (${unread})` : 'Unread' },
          ]}
        />
        <select className="input w-auto min-w-[12rem]" aria-label="Kind of notification" value={kind} onChange={(e) => setKind(e.target.value)}>
          <option value="">All kinds</option>
          {NOTIFICATION_KINDS.map((k) => (
            <option key={k.value} value={k.value}>
              {k.label}
            </option>
          ))}
        </select>
      </div>

      <Panel flush>
        {list.isLoading ? (
          <LoadingBlock label="Loading notifications" />
        ) : list.isError ? (
          <ErrorState message={errorMessage(list.error)} onRetry={() => list.refetch()} />
        ) : items.length === 0 ? (
          <EmptyState icon={Bell} title={show === 'unread' ? 'Nothing unread' : kind ? 'No notifications of this kind' : 'No notifications yet'}>
            {show === 'unread' ? 'You have read everything that was sent to you.' : kind ? 'Choose another kind above to see the rest.' : 'When a task is assigned to you, a deadline is close or somebody writes to you, it appears here.'}
          </EmptyState>
        ) : (
          <>
            <p className="border-b border-line px-5 py-2.5 text-[0.8125rem] text-muted" aria-live="polite">
              {plural(total, 'notification')}
              {unread > 0 ? `, ${unread} unread` : ''}
            </p>
            <ul aria-label="Notifications">
              {items.map((n, index) => {
                const previous = items[index - 1];
                const newDay = !previous || dayKey(previous.createdAt) !== dayKey(n.createdAt);
                const Icon = kindOf(n.type).icon;
                return (
                  <Fragment key={n.id}>
                    {newDay && (
                      <li className="border-b border-line bg-sunken/60 px-5 py-1.5 text-xs font-medium text-muted" role="presentation">
                        {dayLabel(n.createdAt)}
                      </li>
                    )}
                    <li className={clsx('flex items-start gap-1 border-b border-line last:border-b-0', !n.isRead && 'bg-brand-soft/40')} data-unread={!n.isRead}>
                      <button type="button" className="flex min-w-0 flex-1 items-start gap-3 px-5 py-3 text-left hover:bg-ink/[0.03]" onClick={() => open(n)}>
                        <span className={clsx('mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full', n.type === 'ALERT' ? 'bg-danger-soft text-danger' : 'bg-sunken text-muted')}>
                          <Icon className="h-4 w-4" aria-hidden />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="flex items-baseline gap-2">
                            <span className={clsx('min-w-0 truncate text-sm', n.isRead ? 'font-medium text-body' : 'font-semibold text-ink')}>{n.title}</span>
                            {!n.isRead && (
                              <span className="h-2 w-2 shrink-0 self-center rounded-full bg-brand">
                                <span className="sr-only">Unread</span>
                              </span>
                            )}
                          </span>
                          <span className="mt-0.5 block text-[0.8125rem] text-muted">{n.message}</span>
                          <span className="mt-1 block text-xs text-muted">
                            {kindOf(n.type).label}, {formatTime(n.createdAt)}
                          </span>
                        </span>
                      </button>
                      <div className="flex shrink-0 items-center gap-0.5 py-3 pr-3">
                        {!n.isRead && (
                          <button type="button" className="btn-icon h-8 w-8" onClick={() => markOne.mutate(n.id)} disabled={markOne.isPending} aria-label={`Mark "${n.title}" as read`} title="Mark as read">
                            <Check className="h-4 w-4" />
                          </button>
                        )}
                        <button type="button" className="btn-icon h-8 w-8" onClick={() => remove.mutate(n.id)} disabled={remove.isPending} aria-label={`Delete "${n.title}"`} title="Delete">
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </li>
                  </Fragment>
                );
              })}
            </ul>
            <div className="border-t border-line empty:hidden">
              <Pagination page={page} pageSize={PAGE_SIZE} total={total} onChange={setPage} />
            </div>
          </>
        )}
      </Panel>
    </>
  );
}
