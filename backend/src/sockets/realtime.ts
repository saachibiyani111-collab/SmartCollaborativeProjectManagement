/**
 * Real-time delivery helpers. Services call these after their database work is committed.
 * Socket.IO only DELIVERS updates; MySQL stays the source of truth.
 *
 * Rooms:
 *   user:<id>          every tab/device of one user
 *   org:<id>           active members of an organization
 *   project:<id>       users who may see the project
 *   conversation:<id>  members of a conversation
 */
import type { Server } from 'socket.io';

let io: Server | null = null;

export const rooms = {
  user: (id: number) => `user:${id}`,
  org: (id: number) => `org:${id}`,
  project: (id: number) => `project:${id}`,
  conversation: (id: number) => `conversation:${id}`,
};

/** userId -> ids of connected sockets (several tabs or devices are several sockets). */
const connections = new Map<number, Set<string>>();

export const presence = {
  add(userId: number, socketId: string): boolean {
    let set = connections.get(userId);
    const wasOffline = !set || set.size === 0;
    if (!set) {
      set = new Set();
      connections.set(userId, set);
    }
    set.add(socketId);
    return wasOffline;
  },
  /** Returns true when this was the user's last connection (the user is now offline). */
  remove(userId: number, socketId: string): boolean {
    const set = connections.get(userId);
    if (!set) return false;
    set.delete(socketId);
    if (set.size === 0) {
      connections.delete(userId);
      return true;
    }
    return false;
  },
  isOnline(userId: number): boolean {
    return (connections.get(userId)?.size ?? 0) > 0;
  },
  connectionCount(userId: number): number {
    return connections.get(userId)?.size ?? 0;
  },
  onlineAmong(userIds: number[]): number[] {
    return userIds.filter((id) => presence.isOnline(id));
  },
  clear() {
    connections.clear();
  },
};

export function setIo(server: Server | null) {
  io = server;
}

export function getIo(): Server | null {
  return io;
}

export const realtime = {
  toUser(userId: number, event: string, payload: unknown) {
    io?.to(rooms.user(userId)).emit(event, payload);
  },
  toUsers(userIds: number[], event: string, payload: unknown) {
    if (!io || userIds.length === 0) return;
    io.to(userIds.map(rooms.user)).emit(event, payload);
  },
  toOrg(orgId: number, event: string, payload: unknown) {
    io?.to(rooms.org(orgId)).emit(event, payload);
  },
  toProject(projectId: number, event: string, payload: unknown) {
    io?.to(rooms.project(projectId)).emit(event, payload);
  },
  toConversation(conversationId: number, event: string, payload: unknown) {
    io?.to(rooms.conversation(conversationId)).emit(event, payload);
  },
  /** Adds every connected socket of the users to a room (after a membership was granted). */
  join(userIds: number[], room: string) {
    if (!io || userIds.length === 0) return;
    io.in(userIds.map(rooms.user)).socketsJoin(room);
  },
  /** Removes every connected socket of the users from a room (after access was revoked). */
  leave(userIds: number[], room: string) {
    if (!io || userIds.length === 0) return;
    io.in(userIds.map(rooms.user)).socketsLeave(room);
  },
};
