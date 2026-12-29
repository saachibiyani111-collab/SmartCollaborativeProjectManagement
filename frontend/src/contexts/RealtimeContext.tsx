/**
 * One Socket.IO connection per signed-in browser tab.
 * Incoming events refresh the affected data (TanStack Query) so every open screen stays current:
 * board moves, task changes, notifications, chat, presence.
 */
import { useQueryClient } from '@tanstack/react-query';
import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { io, type Socket } from 'socket.io-client';
import { SOCKET_URL } from '@/services/api';
import type { AppNotification } from '@/types';
import { useAuth } from './AuthContext';
import { useToast } from './ToastContext';

interface RealtimeValue {
  socket: Socket | null;
  connected: boolean;
  isOnline: (userId: number | null | undefined) => boolean;
  onlineIds: Set<number>;
}

const RealtimeContext = createContext<RealtimeValue>({ socket: null, connected: false, isOnline: () => false, onlineIds: new Set() });

export function RealtimeProvider({ children }: { children: ReactNode }) {
  const { status, user, org, refresh } = useAuth();
  const queryClient = useQueryClient();
  const toast = useToast();
  const navigate = useNavigate();
  const [socket, setSocket] = useState<Socket | null>(null);
  const [connected, setConnected] = useState(false);
  const [onlineIds, setOnlineIds] = useState<Set<number>>(new Set());
  const orgIdRef = useRef<number | null>(null);
  orgIdRef.current = org?.id ?? null;

  const userId = status === 'ready' ? (user?.id ?? null) : null;

  useEffect(() => {
    if (!userId) return;
    const s = io(SOCKET_URL, { withCredentials: true, transports: ['websocket', 'polling'] });
    setSocket(s);

    const invalidate = (...segments: unknown[]) => {
      const orgId = orgIdRef.current;
      if (orgId) void queryClient.invalidateQueries({ queryKey: ['org', orgId, ...segments] });
    };

    s.on('connect', () => setConnected(true));
    s.on('disconnect', () => setConnected(false));
    s.on('connect_error', (err) => {
      setConnected(false);
      if (err.message === 'UNAUTHORIZED') void refresh();
    });

    // ---- presence
    s.on('presence:snapshot', (p: { onlineUserIds: number[] }) => setOnlineIds(new Set(p.onlineUserIds)));
    s.on('presence:update', (p: { userId: number; online: boolean }) =>
      setOnlineIds((current) => {
        const next = new Set(current);
        if (p.online) next.add(p.userId);
        else next.delete(p.userId);
        return next;
      }),
    );

    // ---- tasks, projects, files
    const onTask = () => {
      invalidate('tasks');
      invalidate('task');
      invalidate('projects');
      invalidate('project');
      invalidate('dashboard');
      invalidate('analytics');
      invalidate('allocation');
    };
    s.on('task:created', onTask);
    s.on('task:updated', onTask);
    s.on('task:deleted', onTask);
    const onProject = () => {
      invalidate('projects');
      invalidate('project');
      invalidate('dashboard');
    };
    s.on('project:updated', onProject);
    s.on('project:changed', onProject);
    s.on('project:deleted', onProject);
    s.on('project:activity', () => {
      invalidate('activity');
      invalidate('dashboard');
    });
    s.on('org:activity', () => invalidate('dashboard'));
    s.on('files:changed', () => {
      invalidate('files');
      invalidate('task');
    });
    s.on('member:updated', () => {
      invalidate('team');
      invalidate('analytics');
      invalidate('allocation');
    });
    s.on('membership:changed', () => void refresh());
    s.on('profile:updated', () => void refresh());

    // ---- notifications
    s.on('notification:new', (n: AppNotification) => {
      void queryClient.invalidateQueries({ queryKey: ['notifications'] });
      toast.info(`${n.title}: ${n.message}`, n.link ? { label: 'Open', onClick: () => navigate(n.link as string) } : undefined);
    });
    s.on('notification:read', () => void queryClient.invalidateQueries({ queryKey: ['notifications'] }));

    // ---- chat (the Messages page also listens for message events to update the open conversation)
    const onConversations = () => invalidate('conversations');
    s.on('message:new', onConversations);
    s.on('message:updated', onConversations);
    s.on('message:deleted', onConversations);
    s.on('conversation:new', onConversations);
    s.on('conversation:updated', onConversations);
    s.on('conversation:removed', onConversations);
    s.on('conversation:read', onConversations);

    return () => {
      s.removeAllListeners();
      s.disconnect();
      setSocket(null);
      setConnected(false);
      setOnlineIds(new Set());
    };
    // The connection belongs to the signed-in user; it is rebuilt only when the user changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);

  const value = useMemo<RealtimeValue>(
    () => ({ socket, connected, onlineIds, isOnline: (id) => (id ? onlineIds.has(id) : false) }),
    [socket, connected, onlineIds],
  );
  return <RealtimeContext.Provider value={value}>{children}</RealtimeContext.Provider>;
}

export function useRealtime(): RealtimeValue {
  return useContext(RealtimeContext);
}
