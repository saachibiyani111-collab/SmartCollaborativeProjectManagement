/**
 * One open conversation: messages (live), read receipts, typing indicator, edit / delete of own
 * messages, attachments and the composer.
 */
import clsx from 'clsx';
import { ArrowLeft, CheckCheck, Download, FileText, FolderKanban, MoreHorizontal, Paperclip, Send, Users, X } from 'lucide-react';
import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { Link } from 'react-router-dom';
import { Popover, MenuItem } from '@/components/Menu';
import { ConfirmDialog } from '@/components/Modal';
import { Avatar, ErrorState, LoadingBlock, Spinner } from '@/components/ui';
import { useOrg } from '@/contexts/AuthContext';
import { useRealtime } from '@/contexts/RealtimeContext';
import { api, errorMessage, fileUrl } from '@/services/api';
import type { Conversation, FileItem, Message } from '@/types';
import { dayKey, dayLabel, fileSize, formatTime, timeAgo } from '@/utils/format';
import { ACCEPT, FilePreviewModal, previewKind, useUpload } from '../files/attachments';
import { useMessages } from './api';

export function conversationSubtitle(conversation: Conversation, isOnline: (id: number | null) => boolean): string {
  if (conversation.type === 'DIRECT') {
    const other = conversation.members.find((m) => m.userId === conversation.otherUserId);
    if (!other) return 'This person is no longer a member';
    if (isOnline(other.userId)) return 'Online';
    return other.lastSeenAt ? `Last seen ${timeAgo(other.lastSeenAt)}` : 'Offline';
  }
  const count = conversation.members.length;
  return `${conversation.type === 'PROJECT' ? 'Project chat' : 'Group'}, ${count === 1 ? '1 member' : `${count} members`}`;
}

function Attachment({ file, onPreview, mine }: { file: Message['attachments'][number]; onPreview: () => void; mine: boolean }) {
  const { orgId } = useOrg();
  const kind = previewKind({ mimeType: file.mimeType });
  const tone = mine ? 'border-brand/25 bg-surface/70' : 'border-line bg-surface';
  if (kind === 'image') {
    return (
      <button type="button" onClick={onPreview} className={clsx('block overflow-hidden rounded-control border', tone)} aria-label={`Open image ${file.name}`}>
        <img src={fileUrl(orgId, file.id, 'preview')} alt={file.name} loading="lazy" className="max-h-52 max-w-full object-cover" />
      </button>
    );
  }
  return (
    <div className={clsx('flex items-center gap-2.5 rounded-control border px-2.5 py-2', tone)}>
      <FileText className="h-4 w-4 shrink-0 text-muted" aria-hidden />
      <div className="min-w-0 flex-1">
        {kind ? (
          <button type="button" onClick={onPreview} className="block max-w-full truncate text-left text-[0.8125rem] font-medium text-ink hover:underline">
            {file.name}
          </button>
        ) : (
          <p className="truncate text-[0.8125rem] font-medium text-ink">{file.name}</p>
        )}
        <p className="text-xs text-muted">{fileSize(file.sizeBytes)}</p>
      </div>
      <a href={fileUrl(orgId, file.id)} download className="btn-icon h-7 w-7" aria-label={`Download ${file.name}`}>
        <Download className="h-4 w-4" />
      </a>
    </div>
  );
}

export function Thread({ conversation, onBack, onOpenDetails }: { conversation: Conversation; onBack: () => void; onOpenDetails: () => void }) {
  const { user, base } = useOrg();
  const { isOnline } = useRealtime();
  const { query, send, edit, remove, older, markRead, typingNames, sendTyping } = useMessages(conversation.id);
  const [draft, setDraft] = useState('');
  const [pending, setPending] = useState<FileItem[]>([]);
  const [editing, setEditing] = useState<{ id: number; body: string } | null>(null);
  const [deleting, setDeleting] = useState<Message | null>(null);
  const [previewing, setPreviewing] = useState<FileItem | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const typingTimer = useRef<number | undefined>(undefined);
  const typingOn = useRef(false);
  const stick = useRef(true); // keep the view at the newest message
  const keepFrom = useRef<number | null>(null); // scroll height before older messages were added
  const { upload, uploading, progress } = useUpload({ scope: 'CHAT', conversationId: conversation.id }, (file) => setPending((list) => [...list, file]));

  const messages = useMemo(() => query.data?.messages ?? [], [query.data]);
  const lastId = messages.at(-1)?.id ?? 0;
  const firstId = messages[0]?.id ?? 0;
  const others = conversation.members.filter((m) => m.userId !== user.id);
  const myLastRead = conversation.members.find((m) => m.userId === user.id)?.lastReadMessageId ?? 0;
  const lastOwn = [...messages].reverse().find((m) => m.senderId === user.id && m.type === 'TEXT' && !m.deleted);

  // ---- scrolling: stay at the bottom for new messages, keep the place when older ones are added
  useLayoutEffect(() => {
    const el = listRef.current;
    if (!el) return;
    if (keepFrom.current !== null) {
      el.scrollTop += el.scrollHeight - keepFrom.current;
      keepFrom.current = null;
    } else if (stick.current) {
      el.scrollTop = el.scrollHeight;
    }
  }, [lastId, firstId, typingNames.length, pending.length]);
  const onScroll = () => {
    const el = listRef.current;
    if (el) stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 120;
  };

  // ---- read receipt: whatever is on screen in an open conversation counts as read
  const marked = useRef(0);
  useEffect(() => {
    marked.current = 0;
    stick.current = true;
    setDraft('');
    setPending([]);
    setEditing(null);
    inputRef.current?.focus();
  }, [conversation.id]);
  useEffect(() => {
    const unreadFromOthers = messages.some((m) => m.id > myLastRead && m.senderId !== user.id);
    if (lastId > 0 && unreadFromOthers && lastId > marked.current && document.visibilityState === 'visible') {
      marked.current = lastId;
      markRead.mutate();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lastId, myLastRead, conversation.id]);
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible' && conversation.unreadCount > 0) markRead.mutate();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conversation.id, conversation.unreadCount]);

  // ---- typing indicator for the others
  const stopTyping = () => {
    window.clearTimeout(typingTimer.current);
    if (typingOn.current) {
      typingOn.current = false;
      sendTyping(false);
    }
  };
  const noteTyping = (value: string) => {
    if (value.trim() === '') return stopTyping();
    if (!typingOn.current) {
      typingOn.current = true;
      sendTyping(true);
    }
    window.clearTimeout(typingTimer.current);
    typingTimer.current = window.setTimeout(stopTyping, 2500);
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => stopTyping, [conversation.id]);

  const submit = () => {
    const body = draft.trim();
    if ((body === '' && pending.length === 0) || send.isPending || uploading) return;
    stopTyping();
    stick.current = true;
    send.mutate(
      { body, attachmentIds: pending.map((f) => f.id) },
      {
        onSuccess: () => {
          setDraft('');
          setPending([]);
        },
      },
    );
  };
  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      submit();
    }
  };
  const dropPending = (file: FileItem) => {
    setPending((list) => list.filter((f) => f.id !== file.id));
    void api.del(`${base}/files/${file.id}`).catch(() => undefined); // never sent: remove it from storage as well
  };

  const receipt = (() => {
    if (!lastOwn || others.length === 0) return null;
    const readers = others.filter((m) => m.lastReadMessageId >= lastOwn.id);
    if (conversation.type === 'DIRECT') return readers.length > 0 ? 'Read' : 'Sent';
    if (readers.length === 0) return 'Sent';
    if (readers.length === others.length) return 'Read by everyone';
    return readers.length <= 2 ? `Read by ${readers.map((r) => r.fullName.split(' ')[0]).join(' and ')}` : `Read by ${readers.length} of ${others.length}`;
  })();

  const other = conversation.type === 'DIRECT' ? conversation.members.find((m) => m.userId === conversation.otherUserId) : null;
  const typingText = typingNames.length === 0 ? null : typingNames.length === 1 ? `${typingNames[0].split(' ')[0]} is typing` : typingNames.length === 2 ? `${typingNames.map((n) => n.split(' ')[0]).join(' and ')} are typing` : 'Several people are typing';

  return (
    <section className="flex h-full min-h-0 flex-col" aria-label={`Conversation with ${conversation.name}`}>
      <header className="flex shrink-0 items-center gap-3 border-b border-line px-4 py-3">
        <button type="button" className="btn-icon -ml-1.5 lg:hidden" onClick={onBack} aria-label="Back to conversations">
          <ArrowLeft className="h-4 w-4" />
        </button>
        {conversation.type === 'DIRECT' ? (
          <Avatar name={conversation.name} color={other?.avatarColor} online={isOnline(conversation.otherUserId)} />
        ) : (
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-sunken text-muted">{conversation.type === 'PROJECT' ? <FolderKanban className="h-4 w-4" /> : <Users className="h-4 w-4" />}</span>
        )}
        <div className="min-w-0 flex-1">
          <h2 className="truncate font-sans text-[0.9375rem] font-semibold">{conversation.name}</h2>
          <p className="truncate text-xs text-muted">{conversationSubtitle(conversation, isOnline)}</p>
        </div>
        {conversation.type === 'PROJECT' && conversation.projectId && (
          <Link to={`/projects/${conversation.projectId}`} className="btn-secondary btn-sm hidden sm:inline-flex">
            Open project
          </Link>
        )}
        {conversation.type !== 'DIRECT' && (
          <button type="button" className="btn-secondary btn-sm" onClick={onOpenDetails}>
            <Users className="h-4 w-4" /> Members
          </button>
        )}
      </header>

      <div ref={listRef} onScroll={onScroll} className="min-h-0 flex-1 overflow-y-auto px-4 py-4" role="log" aria-live="polite" aria-label="Messages">
        {query.isLoading && <LoadingBlock label="Loading messages" />}
        {query.isError && <ErrorState message={errorMessage(query.error)} onRetry={() => query.refetch()} />}
        {query.data?.hasMore && (
          <div className="mb-3 text-center">
            <button
              type="button"
              className="btn-secondary btn-sm"
              disabled={older.isPending}
              onClick={() => {
                keepFrom.current = listRef.current?.scrollHeight ?? null;
                older.mutate(firstId);
              }}
            >
              {older.isPending && <Spinner className="h-4 w-4" />}
              Show earlier messages
            </button>
          </div>
        )}
        {query.data && messages.length === 0 && <p className="py-10 text-center text-sm text-muted">No messages yet. Write the first one below.</p>}

        <ol className="space-y-1">
          {messages.map((m, index) => {
            const previous = messages[index - 1];
            const newDay = !previous || dayKey(previous.createdAt) !== dayKey(m.createdAt);
            const mine = m.senderId === user.id;
            const grouped = !newDay && previous && previous.senderId === m.senderId && previous.type === 'TEXT' && m.type === 'TEXT' && new Date(m.createdAt).getTime() - new Date(previous.createdAt).getTime() < 5 * 60_000;
            return (
              <Fragment key={m.id}>
                {newDay && (
                  <li className="flex items-center gap-3 py-3" role="separator" aria-label={dayLabel(m.createdAt)}>
                    <span className="h-px flex-1 bg-line" />
                    <span className="text-xs font-medium text-muted">{dayLabel(m.createdAt)}</span>
                    <span className="h-px flex-1 bg-line" />
                  </li>
                )}
                {m.type === 'SYSTEM' ? (
                  <li className="py-1.5 text-center text-xs text-muted">{m.body}</li>
                ) : (
                  <li className={clsx('group flex gap-2.5', mine ? 'flex-row-reverse' : '', grouped ? 'mt-0.5' : 'mt-3')} data-message-id={m.id}>
                    <div className="w-8 shrink-0">{!mine && !grouped && <Avatar name={m.senderName ?? 'Former member'} color={m.senderColor} />}</div>
                    <div className={clsx('flex min-w-0 max-w-[min(34rem,80%)] flex-col', mine ? 'items-end' : 'items-start')}>
                      {!grouped && (
                        <p className="mb-0.5 px-1 text-xs text-muted">
                          {!mine && <span className="font-medium text-body">{m.senderName ?? 'Former member'} </span>}
                          <time dateTime={m.createdAt}>{formatTime(m.createdAt)}</time>
                        </p>
                      )}
                      {editing?.id === m.id ? (
                        <form
                          className="w-[min(30rem,70vw)] space-y-2"
                          onSubmit={(e) => {
                            e.preventDefault();
                            const body = editing.body.trim();
                            if (body) edit.mutate({ messageId: m.id, body }, { onSuccess: () => setEditing(null) });
                          }}
                        >
                          <textarea className="input" rows={2} maxLength={4000} aria-label="Edit message" autoFocus value={editing.body} onChange={(e) => setEditing({ id: m.id, body: e.target.value })} />
                          <div className="flex justify-end gap-2">
                            <button type="button" className="btn-ghost btn-sm" onClick={() => setEditing(null)}>
                              Cancel
                            </button>
                            <button type="submit" className="btn-primary btn-sm" disabled={!editing.body.trim() || edit.isPending}>
                              Save message
                            </button>
                          </div>
                        </form>
                      ) : (
                        <div className={clsx('flex items-start gap-1', mine ? 'flex-row-reverse' : '')}>
                          <div className={clsx('min-w-0 rounded-panel px-3 py-2 text-sm leading-relaxed', m.deleted ? 'border border-dashed border-line-strong text-muted' : mine ? 'bg-brand-soft text-ink' : 'bg-ink/[0.05] text-ink')}>
                            {m.deleted ? (
                              <span className="italic">This message was deleted</span>
                            ) : (
                              <>
                                {m.body && <p className="whitespace-pre-wrap break-words">{m.body}</p>}
                                {m.attachments.length > 0 && (
                                  <div className={clsx('space-y-1.5', m.body && 'mt-2')}>
                                    {m.attachments.map((a) => (
                                      <Attachment key={a.id} file={a} mine={mine} onPreview={() => setPreviewing({ ...a, uploadedBy: m.senderId, uploaderName: m.senderName, createdAt: m.createdAt })} />
                                    ))}
                                  </div>
                                )}
                                {m.editedAt && <span className="ml-1 text-xs text-muted">(edited)</span>}
                              </>
                            )}
                          </div>
                          {mine && !m.deleted && (
                            <Popover
                              align={mine ? 'end' : 'start'}
                              width="w-36"
                              label="Message actions"
                              trigger={({ open, toggle }) => (
                                <button type="button" onClick={toggle} aria-haspopup="menu" aria-expanded={open} aria-label="Message actions" className={clsx('mt-1 flex h-6 w-6 items-center justify-center rounded text-muted hover:bg-ink/5 hover:text-ink focus:opacity-100 group-hover:opacity-100', open ? 'opacity-100' : 'opacity-0 max-lg:opacity-60')}>
                                  <MoreHorizontal className="h-4 w-4" />
                                </button>
                              )}
                            >
                              {(close) => (
                                <>
                                  {m.body !== '' && (
                                    <MenuItem
                                      onClick={() => {
                                        close();
                                        setEditing({ id: m.id, body: m.body });
                                      }}
                                    >
                                      Edit
                                    </MenuItem>
                                  )}
                                  <MenuItem
                                    danger
                                    onClick={() => {
                                      close();
                                      setDeleting(m);
                                    }}
                                  >
                                    Delete
                                  </MenuItem>
                                </>
                              )}
                            </Popover>
                          )}
                        </div>
                      )}
                      {mine && lastOwn?.id === m.id && receipt && (
                        <p className="mt-0.5 flex items-center gap-1 px-1 text-xs text-muted" data-testid="read-receipt">
                          {receipt !== 'Sent' && <CheckCheck className="h-3.5 w-3.5 text-brand" aria-hidden />}
                          {receipt}
                        </p>
                      )}
                    </div>
                  </li>
                )}
              </Fragment>
            );
          })}
        </ol>
        <p className="mt-2 h-5 px-10 text-xs text-muted" role="status" aria-live="polite">
          {typingText && (
            <>
              {typingText}
              <span className="ml-1 inline-flex gap-0.5 align-middle" aria-hidden>
                <span className="h-1 w-1 animate-pulse rounded-full bg-muted" />
                <span className="h-1 w-1 animate-pulse rounded-full bg-muted [animation-delay:200ms]" />
                <span className="h-1 w-1 animate-pulse rounded-full bg-muted [animation-delay:400ms]" />
              </span>
            </>
          )}
        </p>
      </div>

      <footer className="shrink-0 border-t border-line p-3">
        {pending.length > 0 && (
          <ul className="mb-2 flex flex-wrap gap-2" aria-label="Files to send">
            {pending.map((f) => (
              <li key={f.id} className="flex items-center gap-2 rounded-control border border-line bg-sunken py-1 pl-2.5 pr-1 text-[0.8125rem]">
                <Paperclip className="h-3.5 w-3.5 text-muted" aria-hidden />
                <span className="max-w-[12rem] truncate text-ink">{f.name}</span>
                <span className="text-xs text-muted">{fileSize(f.sizeBytes)}</span>
                <button type="button" className="flex h-6 w-6 items-center justify-center rounded text-muted hover:text-danger" onClick={() => dropPending(f)} aria-label={`Remove ${f.name}`}>
                  <X className="h-3.5 w-3.5" />
                </button>
              </li>
            ))}
          </ul>
        )}
        <form
          className="flex items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <input
            ref={fileInput}
            type="file"
            className="sr-only"
            tabIndex={-1}
            aria-hidden
            accept={ACCEPT}
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (file) void upload(file).catch(() => undefined);
            }}
          />
          <button type="button" className="btn-icon shrink-0" onClick={() => fileInput.current?.click()} disabled={uploading || pending.length >= 10} aria-label="Attach a file">
            {uploading ? <Spinner className="h-4 w-4" /> : <Paperclip className="h-[1.125rem] w-[1.125rem]" />}
          </button>
          <label htmlFor="chat-message" className="sr-only">
            Message
          </label>
          <textarea
            id="chat-message"
            ref={inputRef}
            className="input max-h-40 !min-h-9 flex-1 resize-none py-2"
            rows={Math.min(5, Math.max(1, draft.split('\n').length))}
            maxLength={4000}
            placeholder={uploading ? `Uploading ${progress ?? 0}%` : `Message ${conversation.name}`}
            value={draft}
            onChange={(e) => {
              setDraft(e.target.value);
              noteTyping(e.target.value);
            }}
            onKeyDown={onKeyDown}
          />
          <button type="submit" className="btn-primary shrink-0" disabled={(draft.trim() === '' && pending.length === 0) || send.isPending || uploading}>
            {send.isPending ? <Spinner className="h-4 w-4 text-current" /> : <Send className="h-4 w-4" />}
            Send
          </button>
        </form>
        <p className="mt-1.5 hidden text-xs text-muted sm:block">Enter sends the message. Shift and Enter starts a new line.</p>
      </footer>

      <FilePreviewModal file={previewing} onClose={() => setPreviewing(null)} />
      <ConfirmDialog open={deleting !== null} onClose={() => setDeleting(null)} onConfirm={() => (deleting ? remove.mutateAsync(deleting.id) : undefined)} title="Delete this message?" confirmLabel="Delete message">
        Everyone in the conversation will see that a message was deleted. Its text and files are removed.
      </ConfirmDialog>
    </section>
  );
}
