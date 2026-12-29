/**
 * Chat data: messages of a conversation are kept in the query cache and updated in place by
 * Socket.IO events, so an open conversation never needs a reload.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useOrg } from '@/contexts/AuthContext';
import { useRealtime } from '@/contexts/RealtimeContext';
import { useToast } from '@/contexts/ToastContext';
import { api, errorMessage } from '@/services/api';
import type { Conversation, Message } from '@/types';

export interface MessagePage {
  messages: Message[];
  hasMore: boolean;
}

const PAGE_SIZE = 40;

function merge(list: Message[], incoming: Message[]): Message[] {
  const byId = new Map(list.map((m) => [m.id, m]));
  for (const m of incoming) byId.set(m.id, m);
  return [...byId.values()].sort((a, b) => a.id - b.id);
}

export function useMessages(conversationId: number) {
  const { orgId, base } = useOrg();
  const queryClient = useQueryClient();
  const { socket } = useRealtime();
  const toast = useToast();
  const queryKey = useMemo(() => ['org', orgId, 'messages', conversationId], [orgId, conversationId]);
  const [typing, setTyping] = useState<Record<number, string>>({});
  const typingTimers = useRef<Record<number, number>>({});

  const query = useQuery({
    queryKey,
    queryFn: () => api.get<MessagePage>(`${base}/conversations/${conversationId}/messages`, { limit: PAGE_SIZE }),
    staleTime: 30_000,
  });

  const update = useCallback((fn: (page: MessagePage) => MessagePage) => queryClient.setQueryData<MessagePage>(queryKey, (old) => (old ? fn(old) : old)), [queryClient, queryKey]);

  // Live updates for this conversation
  useEffect(() => {
    if (!socket) return;
    const onNew = (m: Message) => {
      if (m.conversationId !== conversationId) return;
      update((page) => ({ ...page, messages: merge(page.messages, [m]) }));
      const senderId = m.senderId;
      if (senderId !== null) setTyping(({ [senderId]: _gone, ...rest }) => rest);
    };
    const onDeleted = (p: { conversationId: number; messageId: number }) => {
      if (p.conversationId !== conversationId) return;
      update((page) => ({ ...page, messages: page.messages.map((m) => (m.id === p.messageId ? { ...m, deleted: true, body: '', attachments: [] } : m)) }));
    };
    const onTyping = (p: { conversationId: number; userId: number; fullName: string; isTyping: boolean }) => {
      if (p.conversationId !== conversationId) return;
      window.clearTimeout(typingTimers.current[p.userId]);
      if (p.isTyping) {
        setTyping((current) => ({ ...current, [p.userId]: p.fullName }));
        // A lost "stopped typing" event must not leave the indicator on for ever.
        typingTimers.current[p.userId] = window.setTimeout(() => setTyping(({ [p.userId]: _gone, ...rest }) => rest), 6000);
      } else {
        setTyping(({ [p.userId]: _gone, ...rest }) => rest);
      }
    };
    socket.on('message:new', onNew);
    socket.on('message:updated', onNew);
    socket.on('message:deleted', onDeleted);
    socket.on('typing', onTyping);
    const timers = typingTimers.current;
    return () => {
      socket.off('message:new', onNew);
      socket.off('message:updated', onNew);
      socket.off('message:deleted', onDeleted);
      socket.off('typing', onTyping);
      Object.values(timers).forEach((t) => window.clearTimeout(t));
      setTyping({});
    };
  }, [socket, conversationId, update]);

  // After a reconnect, messages sent in the meantime are fetched again.
  useEffect(() => {
    if (!socket) return;
    const onConnect = () => void queryClient.invalidateQueries({ queryKey });
    socket.io.on('reconnect', onConnect);
    return () => {
      socket.io.off('reconnect', onConnect);
    };
  }, [socket, queryClient, queryKey]);

  const refreshList = () => void queryClient.invalidateQueries({ queryKey: ['org', orgId, 'conversations'] });
  const onError = (e: unknown) => toast.error(errorMessage(e));

  const send = useMutation({
    mutationFn: (input: { body: string; attachmentIds: number[] }) => api.post<{ message: Message }>(`${base}/conversations/${conversationId}/messages`, input),
    onSuccess: ({ message }) => {
      update((page) => ({ ...page, messages: merge(page.messages, [message]) }));
      refreshList();
    },
    onError,
  });
  const edit = useMutation({
    mutationFn: (input: { messageId: number; body: string }) => api.patch<{ message: Message }>(`${base}/messages/${input.messageId}`, { body: input.body }),
    onSuccess: ({ message }) => update((page) => ({ ...page, messages: merge(page.messages, [message]) })),
    onError,
  });
  const remove = useMutation({
    mutationFn: (messageId: number) => api.del(`${base}/messages/${messageId}`),
    onSuccess: (_r, messageId) => {
      update((page) => ({ ...page, messages: page.messages.map((m) => (m.id === messageId ? { ...m, deleted: true, body: '', attachments: [] } : m)) }));
      refreshList();
    },
    onError,
  });
  const older = useMutation({
    mutationFn: (beforeId: number) => api.get<MessagePage>(`${base}/conversations/${conversationId}/messages`, { limit: PAGE_SIZE, beforeId }),
    onSuccess: (page) => update((current) => ({ messages: merge(current.messages, page.messages), hasMore: page.hasMore })),
    onError,
  });
  const markRead = useMutation({
    mutationFn: () => api.post(`${base}/conversations/${conversationId}/read`, {}),
    onSuccess: () => {
      // The list shows the conversation as read straight away; the server event confirms it.
      queryClient.setQueryData<Conversation[]>(['org', orgId, 'conversations'], (list) => list?.map((c) => (c.id === conversationId ? { ...c, unreadCount: 0 } : c)));
    },
  });

  /** Tells the other members that this person is typing (or stopped). */
  const sendTyping = useCallback((isTyping: boolean) => socket?.emit('typing', { conversationId, isTyping }), [socket, conversationId]);

  return { query, send, edit, remove, older, markRead, typingNames: Object.values(typing), sendTyping };
}
