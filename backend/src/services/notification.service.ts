/**
 * Notifications — port of service/NotificationService.java, extended with categories,
 * user preferences and live delivery. (threads/NotificationMonitor.java polled every 10 s;
 * the web version pushes each new notification through Socket.IO instead.)
 */
import { NotificationPreferences, notificationRepo } from '../repositories/notification.repo';
import { presence, realtime } from '../sockets/realtime';

export type NotificationCategory = 'ASSIGNMENT' | 'DEADLINE' | 'RISK' | 'PROJECT' | 'CHAT' | 'INVITATION' | 'ALLOCATION' | 'SYSTEM';

/** Stored `type` value per category (ASSIGNMENT, ALERT and SYSTEM are the original type names). */
const TYPE: Record<NotificationCategory, string> = {
  ASSIGNMENT: 'ASSIGNMENT',
  DEADLINE: 'DEADLINE',
  RISK: 'ALERT',
  PROJECT: 'PROJECT',
  CHAT: 'CHAT',
  INVITATION: 'INVITATION',
  ALLOCATION: 'ALLOCATION',
  SYSTEM: 'SYSTEM',
};

const PREFERENCE: Record<NotificationCategory, keyof NotificationPreferences | null> = {
  ASSIGNMENT: 'taskAssignments',
  DEADLINE: 'deadlineReminders',
  RISK: 'riskAlerts',
  PROJECT: 'projectUpdates',
  CHAT: 'chatMessages',
  INVITATION: 'invitations',
  ALLOCATION: 'allocationDecisions',
  SYSTEM: null,
};

export interface NotifyInput {
  orgId: number | null;
  category: NotificationCategory;
  title: string;
  message: string;
  link?: string | null;
  /** Do not notify the person who caused the event. */
  excludeUserId?: number | null;
  /** Skip users who already have an unread notification of this type for the same link. */
  dedupeByLink?: boolean;
  /** Skip users who are connected right now (used for chat). */
  onlyOffline?: boolean;
}

/** NotificationService.sendNotification() for one or many users. Returns how many were created. */
export async function notify(userIds: (number | null | undefined)[], input: NotifyInput): Promise<number> {
  const targets = [...new Set(userIds.filter((id): id is number => typeof id === 'number' && id > 0 && id !== input.excludeUserId))];
  if (targets.length === 0) return 0;

  const prefKey = PREFERENCE[input.category];
  const prefs = prefKey ? await notificationRepo.getPreferencesFor(targets) : new Map<number, NotificationPreferences>();
  const type = TYPE[input.category];
  let created = 0;

  for (const userId of targets) {
    if (prefKey && prefs.get(userId)?.[prefKey] === false) continue;
    if (input.onlyOffline && presence.isOnline(userId)) continue;
    if (input.dedupeByLink && input.link && (await notificationRepo.hasUnreadWithLink(userId, type, input.link))) continue;
    const row = await notificationRepo.create({
      userId,
      orgId: input.orgId,
      title: input.title,
      message: input.message,
      type,
      link: input.link ?? null,
    });
    created++;
    realtime.toUser(userId, 'notification:new', row);
  }
  return created;
}
