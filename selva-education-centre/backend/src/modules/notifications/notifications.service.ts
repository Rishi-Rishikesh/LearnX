import { NotificationPriority, NotificationType, Prisma } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { sendFcmPush } from '../../config/firebase';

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

  await prisma.notification.createMany({
    data: eligibleUserIds.map((recipientUserId) => ({
      recipientUserId,
      type: input.type,
      priority: input.priority ?? NotificationPriority.MEDIUM,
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
      deviceTokens: { select: { fcmToken: true } },
    },
  });

  const enTokens: string[] = [];
  const taTokens: string[] = [];
  for (const u of users) {
    const p = prefMap.get(u.id);
    if (p && p.pushEnabled === false) continue;
    const tokens = u.deviceTokens.map((d) => d.fcmToken);
    if (u.preferredLanguage === 'TA') {
      taTokens.push(...tokens);
    } else {
      enTokens.push(...tokens);
    }
  }

  const dataPayload: Record<string, string> = {
    type: input.type,
    priority: input.priority ?? NotificationPriority.MEDIUM,
    ...(input.referenceType ? { referenceType: input.referenceType } : {}),
    ...(input.referenceId ? { referenceId: input.referenceId } : {}),
    ...(input.gradeId ? { gradeId: input.gradeId } : {}),
    ...(input.subjectId ? { subjectId: input.subjectId } : {}),
  };

  await Promise.all([
    sendFcmPush(enTokens, input.titleEn, input.bodyEn, dataPayload),
    sendFcmPush(taTokens, input.titleTa, input.bodyTa, dataPayload),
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

export function buildNotificationWhere(userId: string, unreadOnly?: boolean): Prisma.NotificationWhereInput {
  return {
    recipientUserId: userId,
    ...(unreadOnly ? { isRead: false } : {}),
  };
}
