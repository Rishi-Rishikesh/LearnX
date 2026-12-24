import { DeviceTokenType, NotificationPriority, NotificationType, Prisma } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { env } from '../../config/env';
import { sendFcmPush } from '../../config/firebase';
import { logger } from '../../config/logger';

export const NOTIFICATION_PRIORITY_META: Record<
  NotificationPriority,
  { label: string; colorHex: string }
> = {
  [NotificationPriority.MEDIUM]: { label: 'Medium', colorHex: '#2563EB' }, // Blue
  [NotificationPriority.IMPORTANT]: { label: 'Important', colorHex: '#F97316' }, // Orange
  [NotificationPriority.HIGHEST]: { label: 'Highest', colorHex: '#DC2626' }, // Red
};

export function attachPriorityMeta<T extends { priority?: NotificationPriority | null }>(item: T) {
  const priority = item.priority ?? NotificationPriority.MEDIUM;
  return {
    ...item,
    priority,
    priorityColor: NOTIFICATION_PRIORITY_META[priority].colorHex,
    priorityLabel: NOTIFICATION_PRIORITY_META[priority].label,
  };
}

export interface NotifyUsersInput {
  userIds: string[];
  type: NotificationType;
  priority?: NotificationPriority;
  gradeId?: string;
  subjectId?: string;
  titleEn: string;
  titleTa: string;
  bodyEn: string;
  bodyTa: string;
  referenceType?: string;
  referenceId?: string;
}

type PrefField = 'announcements' | 'materials' | 'exams' | 'assignments' | 'results' | 'timetable' | 'attendance';

function mapNotificationTypeToPref(type: NotificationType): PrefField | null {
  switch (type) {
    case NotificationType.ANNOUNCEMENT:
      return 'announcements';
    case NotificationType.MATERIAL:
      return 'materials';
    case NotificationType.EXAM:
      return 'exams';
    case NotificationType.ASSIGNMENT:
      return 'assignments';
    case NotificationType.TIMETABLE:
      return 'timetable';
    default:
      return null;
  }
}

async function sendExpoPushBatch(
  tokens: string[],
  title: string,
  body: string,
  data: Record<string, string>,
  priority: NotificationPriority,
): Promise<void> {
  if (env.NODE_ENV === 'test' || tokens.length === 0) return;
  const validExpoTokens = tokens.filter(
    (t) => t.startsWith('ExponentPushToken[') || t.startsWith('ExpoPushToken['),
  );
  if (validExpoTokens.length === 0) return;

  try {
    const messages = validExpoTokens.map((to) => ({
      to,
      sound: 'default',
      title,
      body,
      data,
      priority: priority === NotificationPriority.HIGHEST ? 'high' : 'default',
    }));
    await fetch('https://exp.host/--/api/v2/push/send', {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(messages),
    });
  } catch (error) {
    logger.warn('Expo push notification batch failed', { error });
  }
}

export async function notifyUsers(input: NotifyUsersInput): Promise<void> {
  const uniqueIds = [...new Set(input.userIds)];
  if (uniqueIds.length === 0) return;

  const prefField = mapNotificationTypeToPref(input.type);
  const prefs =
    typeof prisma.notificationPreference?.findMany === 'function'
      ? await prisma.notificationPreference.findMany({
          where: { userId: { in: uniqueIds } },
        })
      : [];
  const prefMap = new Map(prefs.map((p) => [p.userId, p]));

  const eligibleUserIds = uniqueIds.filter((uid) => {
    if (!prefField) return true;
    const p = prefMap.get(uid);
    if (!p) return true;
    return p[prefField] !== false;
  });

  if (eligibleUserIds.length === 0) return;

  const priority = input.priority ?? NotificationPriority.MEDIUM;

  await prisma.notification.createMany({
    data: eligibleUserIds.map((recipientUserId) => ({
      recipientUserId,
      type: input.type,
      priority,
      gradeId: input.gradeId ?? null,
      subjectId: input.subjectId ?? null,
      titleEn: input.titleEn,
      titleTa: input.titleTa,
      bodyEn: input.bodyEn,
      bodyTa: input.bodyTa,
      referenceType: input.referenceType ?? null,
      referenceId: input.referenceId ?? null,
    })),
  });

  const users = await prisma.user.findMany({
    where: { id: { in: eligibleUserIds }, isActive: true },
    select: {
      id: true,
      preferredLanguage: true,
      deviceTokens: { select: { fcmToken: true, tokenType: true } },
    },
  });

  const enFcmTokens: string[] = [];
  const taFcmTokens: string[] = [];
  const enExpoTokens: string[] = [];
  const taExpoTokens: string[] = [];

  for (const u of users) {
    const p = prefMap.get(u.id);
    if (p && p.pushEnabled === false) continue;
    for (const d of u.deviceTokens ?? []) {
      const isExpo =
        d.tokenType === DeviceTokenType.EXPO ||
        d.fcmToken.startsWith('ExponentPushToken[') ||
        d.fcmToken.startsWith('ExpoPushToken[');
      if (isExpo) {
        if (u.preferredLanguage === 'TA') taExpoTokens.push(d.fcmToken);
        else enExpoTokens.push(d.fcmToken);
      } else {
        if (u.preferredLanguage === 'TA') taFcmTokens.push(d.fcmToken);
        else enFcmTokens.push(d.fcmToken);
      }
    }
  }

  const dataPayload: Record<string, string> = {
    type: input.type,
    priority,
    priorityColor: NOTIFICATION_PRIORITY_META[priority].colorHex,
    ...(input.referenceType ? { referenceType: input.referenceType } : {}),
    ...(input.referenceId ? { referenceId: input.referenceId } : {}),
    ...(input.gradeId ? { gradeId: input.gradeId } : {}),
    ...(input.subjectId ? { subjectId: input.subjectId } : {}),
  };

  await Promise.all([
    sendFcmPush(enFcmTokens, input.titleEn, input.bodyEn, dataPayload),
    sendFcmPush(taFcmTokens, input.titleTa, input.bodyTa, dataPayload),
    sendExpoPushBatch(enExpoTokens, input.titleEn, input.bodyEn, dataPayload, priority),
    sendExpoPushBatch(taExpoTokens, input.titleTa, input.bodyTa, dataPayload, priority),
  ]);
}

export async function notifyGradeStudents(
  gradeId: string,
  payload: Omit<NotifyUsersInput, 'userIds'>,
): Promise<void> {
  const students = await prisma.student.findMany({
    where: { gradeId, user: { isActive: true } },
    select: { userId: true },
  });
  await notifyUsers({
    ...payload,
    gradeId,
    userIds: students.map((s) => s.userId),
  });
}

/**
 * Notifies ONLY students actively registered for (gradeId, subjectId).
 */
export async function notifySubjectStudents(
  gradeId: string,
  subjectId: string,
  payload: Omit<NotifyUsersInput, 'userIds'>,
): Promise<void> {
  const students = await prisma.student.findMany({
    where: {
      gradeId,
      user: { isActive: true },
      studentSubjects: {
        some: {
          gradeId,
          subjectId,
          isActive: true,
        },
      },
    },
    select: { userId: true },
  });
  await notifyUsers({
    ...payload,
    gradeId,
    subjectId,
    userIds: students.map((s) => s.userId),
  });
}

export async function notifyAdmins(payload: Omit<NotifyUsersInput, 'userIds'>): Promise<void> {
  const admins = await prisma.user.findMany({
    where: { role: 'ADMIN', isActive: true },
    select: { id: true },
  });
  await notifyUsers({
    ...payload,
    userIds: admins.map((a) => a.id),
  });
}

export function buildNotificationWhere(
  userId: string,
  unreadOnly?: boolean,
  priority?: NotificationPriority,
): Prisma.NotificationWhereInput {
  return {
    recipientUserId: userId,
    ...(unreadOnly ? { isRead: false } : {}),
    ...(priority ? { priority } : {}),
  };
}
