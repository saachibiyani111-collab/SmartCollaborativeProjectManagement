import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '@/services/api';
import { authValue, renderApp } from '@/test/utils';
import type { ChatMember, Conversation, Message } from '@/types';
import MessagesPage from './MessagesPage';
import { Thread, conversationSubtitle } from './Thread';

// Signed in as Aarav (id 3)
const me = { ...authValue('TEAM_MEMBER').user, id: 3, fullName: 'Aarav Patel', username: 'aarav' };
vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ ...authValue('TEAM_MEMBER'), user: me }),
  useOrg: () => ({ ...authValue('TEAM_MEMBER'), user: me }),
}));

// A stand-in for the Socket.IO connection: tests fire server events through it.
type Handler = (payload: unknown) => void;
const handlers = new Map<string, Set<Handler>>();
const fakeSocket = {
  on: (event: string, fn: Handler) => {
    if (!handlers.has(event)) handlers.set(event, new Set());
    handlers.get(event)!.add(fn);
  },
  off: (event: string, fn: Handler) => handlers.get(event)?.delete(fn),
  emit: vi.fn(),
  io: { on: vi.fn(), off: vi.fn() },
};
const serverSends = (event: string, payload: unknown) => act(() => handlers.get(event)?.forEach((fn) => fn(payload)));
vi.mock('@/contexts/RealtimeContext', () => ({
  useRealtime: () => ({ socket: fakeSocket, connected: true, isOnline: (id: number | null | undefined) => id === 4, onlineIds: new Set([4]) }),
}));

const member = (userId: number, fullName: string, extra: Partial<ChatMember> = {}): ChatMember => ({ userId, fullName, avatarColor: 'teal', jobTitle: null, memberRole: 'MEMBER', lastReadMessageId: 0, online: false, lastSeenAt: null, ...extra });
const now = new Date();
const at = (minutesAgo: number) => new Date(now.getTime() - minutesAgo * 60_000).toISOString();
const message = (id: number, senderId: number | null, body: string, extra: Partial<Message> = {}): Message => ({
  id,
  conversationId: 7,
  senderId,
  senderName: senderId === 3 ? 'Aarav Patel' : senderId === 4 ? 'Meera Sen' : senderId === 6 ? 'Vikram Singh' : null,
  senderColor: 'teal',
  body,
  type: 'TEXT',
  createdAt: at(30 - id),
  editedAt: null,
  deleted: false,
  attachments: [],
  ...extra,
});
const direct = (extra: Partial<Conversation> = {}): Conversation => ({
  id: 7,
  type: 'DIRECT',
  name: 'Meera Sen',
  description: null,
  projectId: null,
  otherUserId: 4,
  memberRole: 'MEMBER',
  createdAt: at(600),
  lastMessageAt: at(1),
  unreadCount: 0,
  lastMessage: null,
  members: [member(3, 'Aarav Patel', { lastReadMessageId: 3 }), member(4, 'Meera Sen', { lastReadMessageId: 3 })],
  ...extra,
});
const history = [message(1, 4, 'Is the API ready?'), message(2, 3, 'Almost, two endpoints left.'), message(3, 3, 'I will post an update tonight.')];

const getSpy = vi.spyOn(api, 'get');
const postSpy = vi.spyOn(api, 'post');
const patchSpy = vi.spyOn(api, 'patch');
const delSpy = vi.spyOn(api, 'del');
const log = () => screen.getByRole('log', { name: 'Messages' });

function serveMessages(messages: Message[], hasMore = false) {
  getSpy.mockImplementation(async (url: string, params?: unknown) => {
    if (url.endsWith('/messages') && (params as { beforeId?: number } | undefined)?.beforeId) return { messages: [message(0, 4, 'An older message', { createdAt: at(90) })], hasMore: false };
    if (url.endsWith('/messages')) return { messages, hasMore };
    throw new Error(`unexpected GET ${url}`);
  });
}

beforeEach(() => {
  handlers.clear();
  fakeSocket.emit.mockClear();
  getSpy.mockReset();
  postSpy.mockReset();
  patchSpy.mockReset();
  delSpy.mockReset();
  postSpy.mockResolvedValue({});
});

describe('conversationSubtitle', () => {
  it('describes each kind of conversation', () => {
    const online = (id: number | null) => id === 4;
    const nobody = () => false;
    expect(conversationSubtitle(direct(), online)).toBe('Online');
    expect(conversationSubtitle(direct({ members: [member(3, 'Aarav Patel'), member(4, 'Meera Sen', { lastSeenAt: null })] }), nobody)).toBe('Offline');
    expect(conversationSubtitle(direct({ members: [member(3, 'Aarav Patel'), member(4, 'Meera Sen', { lastSeenAt: at(125) })] }), nobody)).toBe('Last seen 2 h ago');
    expect(conversationSubtitle(direct({ type: 'GROUP', otherUserId: null, members: [member(3, 'A'), member(4, 'B'), member(6, 'C')] }), nobody)).toBe('Group, 3 members');
    expect(conversationSubtitle(direct({ type: 'PROJECT', projectId: 1, otherUserId: null }), nobody)).toBe('Project chat, 2 members');
  });
});

describe('Thread', () => {
  it('shows the history with a read receipt under the last own message', async () => {
    serveMessages(history);
    renderApp(<Thread conversation={direct()} onBack={() => undefined} onOpenDetails={() => undefined} />);
    expect(await within(log()).findByText('Is the API ready?')).toBeInTheDocument();
    expect(within(log()).getByText('Almost, two endpoints left.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Meera Sen' })).toBeInTheDocument();
    expect(screen.getByText('Online', { selector: 'p' })).toBeInTheDocument();
    expect(screen.getByTestId('read-receipt')).toHaveTextContent('Read');
    // only one receipt, under the newest own message
    expect(screen.getAllByTestId('read-receipt')).toHaveLength(1);
    expect(getSpy).toHaveBeenCalledWith('/orgs/1/conversations/7/messages', { limit: 40 });
  });

  it('says "Sent" until the other person has read the message', async () => {
    serveMessages(history);
    renderApp(<Thread conversation={direct({ members: [member(3, 'Aarav Patel', { lastReadMessageId: 3 }), member(4, 'Meera Sen', { lastReadMessageId: 1 })] })} onBack={() => undefined} onOpenDetails={() => undefined} />);
    await within(log()).findByText('I will post an update tonight.');
    expect(screen.getByTestId('read-receipt')).toHaveTextContent('Sent');
  });

  it('names the readers in a group', async () => {
    serveMessages(history);
    const members = [member(3, 'Aarav Patel', { lastReadMessageId: 3 }), member(4, 'Meera Sen', { lastReadMessageId: 3 }), member(6, 'Vikram Singh', { lastReadMessageId: 2 })];
    const view = renderApp(<Thread conversation={direct({ type: 'GROUP', name: 'Release crew', otherUserId: null, members })} onBack={() => undefined} onOpenDetails={() => undefined} />);
    await within(log()).findByText('I will post an update tonight.');
    expect(screen.getByTestId('read-receipt')).toHaveTextContent('Read by Meera');
    expect(screen.getByText('Group, 3 members')).toBeInTheDocument();
    view.unmount();

    serveMessages(history);
    const all = members.map((m) => ({ ...m, lastReadMessageId: 3 }));
    renderApp(<Thread conversation={direct({ type: 'GROUP', name: 'Release crew', otherUserId: null, members: all })} onBack={() => undefined} onOpenDetails={() => undefined} />);
    await within(log()).findByText('I will post an update tonight.');
    expect(screen.getByTestId('read-receipt')).toHaveTextContent('Read by everyone');
  });

  it('sends with Enter, keeps Shift+Enter for a new line and clears the box', async () => {
    serveMessages(history);
    postSpy.mockImplementation(async (url: string, body?: unknown) => {
      if (url.endsWith('/messages')) return { message: message(4, 3, (body as { body: string }).body, { createdAt: at(0) }) };
      return {};
    });
    renderApp(<Thread conversation={direct()} onBack={() => undefined} onOpenDetails={() => undefined} />);
    await within(log()).findByText('Is the API ready?');
    const box = screen.getByRole('textbox', { name: 'Message' });
    await userEvent.type(box, 'Line one{Shift>}{Enter}{/Shift}Line two');
    expect(postSpy).not.toHaveBeenCalledWith('/orgs/1/conversations/7/messages', expect.anything());
    await userEvent.type(box, '{Enter}');
    await waitFor(() => expect(postSpy).toHaveBeenCalledWith('/orgs/1/conversations/7/messages', { body: 'Line one\nLine two', attachmentIds: [] }));
    await waitFor(() => expect(box).toHaveValue(''));
    expect(await within(log()).findByText(/Line one\s+Line two/)).toBeInTheDocument();
  });

  it('does not send an empty message', async () => {
    serveMessages(history);
    renderApp(<Thread conversation={direct()} onBack={() => undefined} onOpenDetails={() => undefined} />);
    await within(log()).findByText('Is the API ready?');
    expect(screen.getByRole('button', { name: 'Send' })).toBeDisabled();
    await userEvent.type(screen.getByRole('textbox', { name: 'Message' }), '   {Enter}');
    expect(postSpy).not.toHaveBeenCalledWith('/orgs/1/conversations/7/messages', expect.anything());
  });

  it('tells the others when the person starts and stops typing', async () => {
    serveMessages(history);
    renderApp(<Thread conversation={direct()} onBack={() => undefined} onOpenDetails={() => undefined} />);
    await within(log()).findByText('Is the API ready?');
    const box = screen.getByRole('textbox', { name: 'Message' });
    await userEvent.type(box, 'Hel');
    expect(fakeSocket.emit).toHaveBeenCalledTimes(1); // once, not for every key
    expect(fakeSocket.emit).toHaveBeenCalledWith('typing', { conversationId: 7, isTyping: true });
    await userEvent.clear(box);
    expect(fakeSocket.emit).toHaveBeenLastCalledWith('typing', { conversationId: 7, isTyping: false });
  });

  it('adds, changes and removes messages as the server reports them', async () => {
    serveMessages(history);
    renderApp(<Thread conversation={direct()} onBack={() => undefined} onOpenDetails={() => undefined} />);
    await within(log()).findByText('Is the API ready?');

    serverSends('typing', { conversationId: 7, userId: 4, fullName: 'Meera Sen', isTyping: true });
    expect(await screen.findByText('Meera is typing')).toBeInTheDocument();
    serverSends('typing', { conversationId: 99, userId: 6, fullName: 'Vikram Singh', isTyping: true }); // another conversation
    expect(screen.queryByText(/Vikram/)).not.toBeInTheDocument();

    serverSends('message:new', message(4, 4, 'Great, thanks!', { createdAt: at(0) }));
    expect(await within(log()).findByText('Great, thanks!')).toBeInTheDocument();
    expect(screen.queryByText('Meera is typing')).not.toBeInTheDocument(); // a message ends "typing"

    serverSends('message:new', message(5, 6, 'Wrong room', { conversationId: 99 }));
    serverSends('message:updated', message(4, 4, 'Great, thank you!', { createdAt: at(0), editedAt: at(0) }));
    expect(await within(log()).findByText('Great, thank you!')).toBeInTheDocument();
    expect(within(log()).getByText('(edited)')).toBeInTheDocument();
    expect(within(log()).queryByText('Great, thanks!')).not.toBeInTheDocument();
    expect(screen.queryByText('Wrong room')).not.toBeInTheDocument();

    serverSends('message:deleted', { conversationId: 99, messageId: 4 }); // same id, another conversation
    serverSends('message:deleted', { conversationId: 7, messageId: 4 });
    expect(await within(log()).findByText('This message was deleted')).toBeInTheDocument();
    expect(within(log()).queryByText('Great, thank you!')).not.toBeInTheDocument();
  });

  it('marks the conversation as read when it shows messages the person has not seen', async () => {
    serveMessages([...history, message(4, 4, 'New for you', { createdAt: at(0) })]);
    renderApp(<Thread conversation={direct({ unreadCount: 1 })} onBack={() => undefined} onOpenDetails={() => undefined} />);
    await within(log()).findByText('New for you');
    await waitFor(() => expect(postSpy).toHaveBeenCalledWith('/orgs/1/conversations/7/read', {}));
  });

  it('does not report "read" when there is nothing new', async () => {
    serveMessages(history);
    renderApp(<Thread conversation={direct()} onBack={() => undefined} onOpenDetails={() => undefined} />);
    await within(log()).findByText('Is the API ready?');
    expect(postSpy).not.toHaveBeenCalledWith('/orgs/1/conversations/7/read', {});
  });

  it('offers Edit and Delete on own messages only, and saves an edit', async () => {
    serveMessages(history);
    patchSpy.mockResolvedValue({ message: message(3, 3, 'I will post an update tomorrow.', { editedAt: at(0) }) });
    renderApp(<Thread conversation={direct()} onBack={() => undefined} onOpenDetails={() => undefined} />);
    await within(log()).findByText('Is the API ready?');
    expect(screen.getAllByRole('button', { name: 'Message actions' })).toHaveLength(2); // two own messages, none for Meera's

    await userEvent.click(screen.getAllByRole('button', { name: 'Message actions' })[1]);
    await userEvent.click(screen.getByRole('menuitem', { name: 'Edit' }));
    const editor = screen.getByRole('textbox', { name: 'Edit message' });
    expect(editor).toHaveValue('I will post an update tonight.');
    await userEvent.clear(editor);
    await userEvent.type(editor, 'I will post an update tomorrow.');
    await userEvent.click(screen.getByRole('button', { name: 'Save message' }));
    await waitFor(() => expect(patchSpy).toHaveBeenCalledWith('/orgs/1/messages/3', { body: 'I will post an update tomorrow.' }));
    expect(await within(log()).findByText('I will post an update tomorrow.')).toBeInTheDocument();
  });

  it('asks before deleting a message', async () => {
    serveMessages(history);
    delSpy.mockResolvedValue({});
    renderApp(<Thread conversation={direct()} onBack={() => undefined} onOpenDetails={() => undefined} />);
    await within(log()).findByText('Is the API ready?');
    await userEvent.click(screen.getAllByRole('button', { name: 'Message actions' })[0]);
    await userEvent.click(screen.getByRole('menuitem', { name: 'Delete' }));
    expect(delSpy).not.toHaveBeenCalled();
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete message' }));
    await waitFor(() => expect(delSpy).toHaveBeenCalledWith('/orgs/1/messages/2'));
    expect(await within(log()).findByText('This message was deleted')).toBeInTheDocument();
    expect(within(log()).queryByText('Almost, two endpoints left.')).not.toBeInTheDocument();
  });

  it('loads earlier messages on request', async () => {
    serveMessages(history, true);
    renderApp(<Thread conversation={direct()} onBack={() => undefined} onOpenDetails={() => undefined} />);
    await within(log()).findByText('Is the API ready?');
    await userEvent.click(screen.getByRole('button', { name: 'Show earlier messages' }));
    expect(await within(log()).findByText('An older message')).toBeInTheDocument();
    expect(getSpy).toHaveBeenCalledWith('/orgs/1/conversations/7/messages', { limit: 40, beforeId: 1 });
    expect(screen.queryByRole('button', { name: 'Show earlier messages' })).not.toBeInTheDocument();
  });

  it('shows system messages and attachments', async () => {
    serveMessages([
      message(1, null, 'Aarav Patel created the group "Release crew"', { type: 'SYSTEM' }),
      message(2, 4, 'Mockups attached', { attachments: [{ id: 21, name: 'mockups.pdf', mimeType: 'application/pdf', sizeBytes: 204800 }] }),
    ]);
    renderApp(<Thread conversation={direct({ type: 'GROUP', name: 'Release crew', otherUserId: null })} onBack={() => undefined} onOpenDetails={() => undefined} />);
    expect(await within(log()).findByText('Aarav Patel created the group "Release crew"')).toBeInTheDocument();
    expect(within(log()).getByRole('button', { name: 'mockups.pdf' })).toBeInTheDocument();
    expect(within(log()).getByRole('link', { name: 'Download mockups.pdf' })).toHaveAttribute('href', '/api/orgs/1/files/21/download');
    expect(within(log()).getByText('200 KB')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Members/ })).toBeInTheDocument();
  });
});

describe('MessagesPage', () => {
  const conversations: Conversation[] = [
    direct({ unreadCount: 2, lastMessage: { id: 3, senderId: 4, senderName: 'Meera Sen', body: 'See you at standup', type: 'TEXT', createdAt: at(2) } }),
    direct({ id: 8, type: 'GROUP', name: 'Design Sync', otherUserId: null, lastMessage: { id: 9, senderId: null, senderName: null, body: 'Meera Sen left the group', type: 'SYSTEM', createdAt: at(50) } }),
    direct({ id: 9, type: 'PROJECT', name: 'Smart Campus Management System', projectId: 1, otherUserId: null, lastMessage: { id: 11, senderId: 3, senderName: 'Aarav Patel', body: 'Deployed to staging', type: 'TEXT', createdAt: at(80) } }),
  ];
  const page = (route: string) =>
    renderApp(
      <Routes>
        <Route path="/messages" element={<MessagesPage />} />
        <Route path="/messages/:conversationId" element={<MessagesPage />} />
      </Routes>,
      route,
    );

  beforeEach(() => {
    getSpy.mockImplementation(async (url: string) => {
      if (url === '/orgs/1/conversations') return { conversations };
      if (url.endsWith('/messages')) return { messages: history, hasMore: false };
      if (url === '/orgs/1/messages/search') return { messages: [{ ...message(2, 3, 'Almost, two endpoints left.'), conversationName: 'Meera Sen' }] };
      throw new Error(`unexpected GET ${url}`);
    });
  });

  it('lists conversations with unread counts and a preview of the last message', async () => {
    page('/messages');
    const list = await screen.findByRole('list', { name: 'Conversation list' });
    const rows = within(list).getAllByRole('button');
    expect(rows).toHaveLength(3);
    expect(within(rows[0]).getByText('Meera Sen')).toBeInTheDocument();
    expect(within(rows[0]).getByLabelText('2 unread')).toBeInTheDocument();
    expect(within(rows[0]).getByText('See you at standup')).toBeInTheDocument(); // no name prefix in a direct conversation
    expect(within(rows[1]).getByText('Meera Sen left the group')).toBeInTheDocument(); // system messages have no "Name:" prefix
    expect(within(rows[2]).getByText('You: Deployed to staging')).toBeInTheDocument();
    expect(screen.getByText('Choose a conversation')).toBeInTheDocument();
  });

  it('filters the list by kind of conversation', async () => {
    page('/messages');
    const list = await screen.findByRole('list', { name: 'Conversation list' });
    await userEvent.click(screen.getByRole('radio', { name: 'Groups' }));
    expect(within(list).getAllByRole('button')).toHaveLength(1);
    expect(within(list).getByText('Design Sync')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('radio', { name: 'Projects' }));
    expect(within(list).getByText('Smart Campus Management System')).toBeInTheDocument();
    expect(within(list).queryByText('Design Sync')).not.toBeInTheDocument();
  });

  it('opens the conversation named in the address', async () => {
    page('/messages/7');
    expect(await screen.findByRole('region', { name: 'Conversation with Meera Sen' })).toBeInTheDocument();
    expect(await within(log()).findByText('Is the API ready?')).toBeInTheDocument();
  });

  it('explains when a conversation is not available to this person', async () => {
    page('/messages/555');
    expect(await screen.findByText('This conversation is not available')).toBeInTheDocument();
    expect(screen.queryByRole('log')).not.toBeInTheDocument();
  });

  it('searches in messages after a short pause', async () => {
    page('/messages');
    await screen.findByRole('list', { name: 'Conversation list' });
    await userEvent.type(screen.getByRole('searchbox', { name: 'Search in messages' }), 'endpoints');
    const found = await screen.findByRole('list', { name: 'Messages found' });
    expect(within(found).getByText(/two endpoints left/)).toBeInTheDocument();
    expect(getSpy).toHaveBeenCalledWith('/orgs/1/messages/search', { q: 'endpoints' });
  });
});
