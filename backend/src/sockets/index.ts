/**
 * Socket.IO server.
 *  - Every connection is authenticated with the same HTTP-only session cookie as the REST API.
 *  - A socket only joins rooms the user is entitled to (own user room, organizations, visible
 *    projects, conversations). Private events are emitted to those rooms only.
 *  - Presence counts connections per user, so several tabs or devices behave correctly.
 */
import type { Server as HttpServer } from 'node:http';
import { Server, Socket } from 'socket.io';
import { db } from '../config/db';
import { env } from '../config/env';
import { resolveSession } from '../middleware/auth';
import { orgRepo } from '../repositories/org.repo';
import { userRepo } from '../repositories/user.repo';
import { accessibleProjectIds } from '../services/access.service';
import { conversationIdsFor } from '../services/chat.service';
import type { SessionUser } from '../types';
import { logger } from '../utils/logger';
import { presence, realtime, rooms, setIo } from './realtime';

interface SocketData {
  user: SessionUser;
  orgIds: number[];
}

function cookieValue(header: string | undefined, name: string): string | null {
  if (!header) return null;
  for (const part of header.split(';')) {
    const [key, ...rest] = part.trim().split('=');
    if (key === name) return decodeURIComponent(rest.join('='));
  }
  return null;
}

/** Stores the person's presence as it is right now (the in-memory connection count decides). */
async function recordPresence(userId: number) {
  const connections = presence.connectionCount(userId);
  await db.execute(
    `INSERT INTO user_presence (user_id, status, connections, last_seen_at) VALUES (?, ?, ?, UTC_TIMESTAMP())
     ON DUPLICATE KEY UPDATE status = VALUES(status), connections = VALUES(connections), last_seen_at = UTC_TIMESTAMP()`,
    [userId, connections > 0 ? 'ONLINE' : 'OFFLINE', connections],
  );
  await userRepo.touchLastSeen(userId);
}

function broadcastPresence(data: SocketData, online: boolean) {
  const payload = { userId: data.user.id, online, lastSeenAt: new Date() };
  for (const orgId of data.orgIds) realtime.toOrg(orgId, 'presence:update', payload);
}

export function initSockets(httpServer: HttpServer): Server {
  const io = new Server(httpServer, {
    cors: { origin: env.corsOrigins, credentials: true },
    serveClient: false,
    // Browsers always send Origin on a WebSocket handshake; pages of other sites are refused
    // before the session cookie is even looked at. (Non-browser clients send no Origin.)
    allowRequest: (req, callback) => {
      const origin = req.headers.origin;
      callback(null, !origin || env.corsOrigins.includes(origin));
    },
  });

  io.use(async (socket, next) => {
    try {
      const session = await resolveSession(cookieValue(socket.handshake.headers.cookie, env.SESSION_COOKIE_NAME));
      if (!session) return next(new Error('UNAUTHORIZED'));
      (socket.data as SocketData).user = session.user;
      next();
    } catch (err) {
      next(err as Error);
    }
  });

  io.on('connection', async (socket: Socket) => {
    const data = socket.data as SocketData;
    const user = data.user;
    data.orgIds = [];
    /** True while this socket is part of the person's presence count. */
    let counted = false;

    // Both listeners are attached before the first `await` below. A tab can close while its rooms
    // are still being loaded; a "disconnect" listener added after that would never run, and the
    // person would be shown as online until the server restarts.
    socket.on('disconnect', async () => {
      if (!counted) return; // closed during set-up: it was never announced as online
      counted = false;
      // The announcement goes out together with the change of the count, before the database is
      // written, so "offline" and a following "online" can never overtake each other.
      if (presence.remove(user.id, socket.id)) broadcastPresence(data, false);
      try {
        await recordPresence(user.id);
      } catch (err) {
        logger.warn('Presence update failed', { message: (err as Error).message });
      }
    });

    /** Typing indicator: relayed only to members of a conversation this socket has joined. */
    socket.on('typing', (payload: { conversationId?: unknown; isTyping?: unknown }) => {
      const conversationId = Number(payload?.conversationId);
      if (!Number.isInteger(conversationId) || !socket.rooms.has(rooms.conversation(conversationId))) return;
      socket.to(rooms.conversation(conversationId)).emit('typing', {
        conversationId,
        userId: user.id,
        fullName: user.fullName,
        isTyping: Boolean(payload?.isTyping),
      });
    });

    try {
      const memberships = await orgRepo.listForUser(user.id);
      data.orgIds = memberships.map((m) => m.organizationId);
      await socket.join(rooms.user(user.id));
      for (const m of memberships) {
        await socket.join(rooms.org(m.organizationId));
        for (const projectId of await accessibleProjectIds(m.organizationId, user.id, m.role)) await socket.join(rooms.project(projectId));
      }
      for (const conversationId of await conversationIdsFor(user.id)) await socket.join(rooms.conversation(conversationId));

      // The tab closed while the rooms were being loaded: it was never online and is not counted.
      // (Socket.IO has already emptied its rooms and ignores a join after the disconnect.)
      if (!socket.connected) return;

      counted = true;
      if (presence.add(user.id, socket.id)) broadcastPresence(data, true);
      await recordPresence(user.id);

      // Who is online right now in my organizations (sent once to this socket)
      const peers = new Set<number>();
      for (const orgId of data.orgIds) for (const m of await orgRepo.listMembers(orgId)) if (presence.isOnline(m.id)) peers.add(m.id);
      socket.emit('presence:snapshot', { onlineUserIds: [...peers] });
    } catch (err) {
      logger.error('Socket setup failed', { message: (err as Error).message });
      socket.disconnect(true);
    }
  });

  setIo(io);
  return io;
}

export async function closeSockets(io: Server | null) {
  setIo(null);
  presence.clear();
  if (io) await io.close();
}
