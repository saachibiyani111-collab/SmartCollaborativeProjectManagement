import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '@/services/api';
import { renderApp } from '@/test/utils';
import type { AppNotification } from '@/types';
import NotificationsPage from './NotificationsPage';

const hoursAgo = (h: number) => new Date(Date.now() - h * 3_600_000).toISOString();
/** Noon of the day before today: "30 hours ago" is two days ago when the test runs shortly after midnight. */
const yesterdayNoon = () => {
  const day = new Date();
  day.setDate(day.getDate() - 1);
  day.setHours(12, 0, 0, 0);
  return day.toISOString();
};
const note = (id: number, overrides: Partial<AppNotification> = {}): AppNotification => ({
  id,
  title: 'Task Assigned',
  message: 'You have been assigned to "Backend Development".',
  type: 'ASSIGNMENT',
  isRead: false,
  link: '/tasks/2',
  createdAt: hoursAgo(0),
  ...overrides,
});
const notes: AppNotification[] = [
  note(5),
  note(4, { title: 'Critical Deadline Risk', message: "High Risk Alert: Task #6 'Cloud Deployment' deadline is critical!", type: 'ALERT', link: '/tasks/6' }),
  note(3, { title: 'New message from Priya Sharma', message: 'Priya Sharma: standup moved', type: 'CHAT', link: '/messages/3', isRead: true, createdAt: yesterdayNoon() }),
  note(2, { title: 'Password changed', message: 'Your password was changed.', type: 'SYSTEM', link: null, isRead: true, createdAt: hoursAgo(24 * 9) }),
];

const getSpy = vi.spyOn(api, 'get');
const postSpy = vi.spyOn(api, 'post');
const delSpy = vi.spyOn(api, 'del');

function Where() {
  const location = useLocation();
  return <p data-testid="where">{location.pathname}</p>;
}
const page = () =>
  renderApp(
    <>
      <Where />
      <Routes>
        <Route path="/notifications" element={<NotificationsPage />} />
        <Route path="*" element={<p>Another page</p>} />
      </Routes>
    </>,
    '/notifications',
  );

let stored: AppNotification[] = [];
beforeEach(() => {
  stored = notes.map((n) => ({ ...n }));
  getSpy.mockReset();
  postSpy.mockReset();
  delSpy.mockReset();
  getSpy.mockImplementation(async (url: string, params?: unknown) => {
    if (url !== '/notifications') throw new Error(`unexpected GET ${url}`);
    const p = (params ?? {}) as { unreadOnly?: boolean; type?: string };
    const items = stored.filter((n) => (!p.unreadOnly || !n.isRead) && (!p.type || n.type === p.type));
    return { items, total: items.length, unread: stored.filter((n) => !n.isRead).length, page: 1, pageSize: 20 };
  });
  postSpy.mockImplementation(async (url: string) => {
    const one = /^\/notifications\/(\d+)\/read$/.exec(url);
    if (one) stored = stored.map((n) => (n.id === Number(one[1]) ? { ...n, isRead: true } : n));
    if (url === '/notifications/read-all') stored = stored.map((n) => ({ ...n, isRead: true }));
    return { unread: stored.filter((n) => !n.isRead).length };
  });
  delSpy.mockImplementation(async (url: string) => {
    stored = stored.filter((n) => `/notifications/${n.id}` !== url);
    return { unread: stored.filter((n) => !n.isRead).length };
  });
});

describe('NotificationsPage', () => {
  it('lists notifications by day with their kind, and marks the unread ones', async () => {
    page();
    const list = await screen.findByRole('list', { name: 'Notifications' });
    expect(screen.getByText('4 notifications, 2 unread')).toBeInTheDocument();
    expect(within(list).getByText('Today')).toBeInTheDocument();
    expect(within(list).getByText('Yesterday')).toBeInTheDocument();
    const rows = within(list).getAllByRole('listitem').filter((li) => li.hasAttribute('data-unread'));
    expect(rows).toHaveLength(4);
    expect(rows.map((r) => r.getAttribute('data-unread'))).toEqual(['true', 'true', 'false', 'false']);
    expect(within(rows[0]).getByText('Unread')).toBeInTheDocument();
    expect(within(rows[2]).queryByText('Unread')).not.toBeInTheDocument();
    expect(within(rows[1]).getByText(/^Risk alerts,/)).toBeInTheDocument();
    expect(within(rows[2]).getByText(/^Chat messages,/)).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Unread (2)' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Notification settings' })).toHaveAttribute('href', '/settings/notifications');
    expect(getSpy).toHaveBeenCalledWith('/notifications', { page: 1, pageSize: 20, unreadOnly: undefined, type: undefined });
  });

  it('opening a notification marks it as read and goes to what it is about', async () => {
    page();
    const list = await screen.findByRole('list', { name: 'Notifications' });
    await userEvent.click(within(list).getByRole('button', { name: /^Critical Deadline Risk/ }));
    expect(postSpy).toHaveBeenCalledWith('/notifications/4/read');
    expect(screen.getByTestId('where')).toHaveTextContent('/tasks/6');
  });

  it('a notification without a link stays on the page; a read one is not marked again', async () => {
    page();
    const list = await screen.findByRole('list', { name: 'Notifications' });
    await userEvent.click(within(list).getByRole('button', { name: /^Password changed/ }));
    expect(screen.getByTestId('where')).toHaveTextContent('/notifications');
    expect(postSpy).not.toHaveBeenCalled();
  });

  it('marks a single notification as read without leaving the page', async () => {
    page();
    await screen.findByRole('list', { name: 'Notifications' });
    await userEvent.click(screen.getByRole('button', { name: 'Mark "Task Assigned" as read' }));
    await waitFor(() => expect(postSpy).toHaveBeenCalledWith('/notifications/5/read'));
    expect(await screen.findByText('4 notifications, 1 unread')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Mark "Task Assigned" as read' })).not.toBeInTheDocument();
    expect(screen.getByTestId('where')).toHaveTextContent('/notifications');
  });

  it('marks everything as read', async () => {
    page();
    await screen.findByRole('list', { name: 'Notifications' });
    await userEvent.click(screen.getByRole('button', { name: 'Mark all as read' }));
    await waitFor(() => expect(postSpy).toHaveBeenCalledWith('/notifications/read-all'));
    expect(await screen.findByText('4 notifications')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Mark all as read' })).toBeDisabled();
    expect(screen.getByRole('radio', { name: 'Unread' })).toBeInTheDocument();
  });

  it('deletes a notification', async () => {
    page();
    await screen.findByRole('list', { name: 'Notifications' });
    await userEvent.click(screen.getByRole('button', { name: 'Delete "Password changed"' }));
    await waitFor(() => expect(delSpy).toHaveBeenCalledWith('/notifications/2'));
    expect(await screen.findByText('3 notifications, 2 unread')).toBeInTheDocument();
    expect(screen.queryByText('Password changed')).not.toBeInTheDocument();
  });

  it('filters by unread and by kind', async () => {
    page();
    await screen.findByRole('list', { name: 'Notifications' });
    await userEvent.click(screen.getByRole('radio', { name: 'Unread (2)' }));
    await waitFor(() => expect(getSpy).toHaveBeenCalledWith('/notifications', expect.objectContaining({ unreadOnly: true })));
    expect(await screen.findByText('2 notifications, 2 unread')).toBeInTheDocument();

    await userEvent.selectOptions(screen.getByLabelText('Kind of notification'), 'Risk alerts');
    await waitFor(() => expect(getSpy).toHaveBeenCalledWith('/notifications', expect.objectContaining({ unreadOnly: true, type: 'ALERT' })));
    expect(await screen.findByText('1 notification, 2 unread')).toBeInTheDocument();

    await userEvent.selectOptions(screen.getByLabelText('Kind of notification'), 'Invitations');
    expect(await screen.findByText('Nothing unread')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('radio', { name: 'All' }));
    expect(await screen.findByText('No notifications of this kind')).toBeInTheDocument();
  });

  it('explains an empty list', async () => {
    stored = [];
    page();
    expect(await screen.findByText('No notifications yet')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Mark all as read' })).toBeDisabled();
  });

  it('shows a way to try again when the list cannot be loaded', async () => {
    getSpy.mockRejectedValueOnce(new Error('The server is not reachable.'));
    page();
    expect(await screen.findByRole('alert')).toHaveTextContent('The server is not reachable.');
    await userEvent.click(screen.getByRole('button', { name: /Try again/ }));
    expect(await screen.findByRole('list', { name: 'Notifications' })).toBeInTheDocument();
  });
});
