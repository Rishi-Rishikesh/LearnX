import { NotificationPriority, NotificationType } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { sendEmailMessage } from '../auth/emailVerification.service';
import { notifyUsers } from '../notifications/notifications.service';

const REDACTED_FIELD_PATTERNS = [
  /password/i,
  /secret/i,
  /token/i,
  /otp/i,
  /salary/i,
];

export function isSensitiveField(fieldName: string): boolean {
  return REDACTED_FIELD_PATTERNS.some((rx) => rx.test(fieldName));
}

export function stringifyAuditValue(fieldName: string, value: unknown): string | null {
  if (value === undefined || value === null || value === '') return null;
  if (/password|secret|token|otp/i.test(fieldName)) {
    return '[REDACTED]';
  }
  if (Array.isArray(value)) {
    return value.map((v) => (typeof v === 'object' ? JSON.stringify(v) : String(v))).join(', ');
  }
  if (typeof value === 'object') {
    return JSON.stringify(value);
  }
  return String(value);
}

export interface FieldChangeEntry {
  field: string;
  label?: string;
  previousValue?: unknown;
  newValue?: unknown;
}

export async function revokeAllUserSessions(userId: string): Promise<void> {
  if (typeof prisma.refreshToken?.updateMany !== 'function') return;
  await prisma.refreshToken.updateMany({
    where: { userId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
}

export async function recordAdminUserChangesAndNotify(options: {
  targetUserId: string;
  adminUserId: string;
  adminName: string;
  actionType: string;
  changes: FieldChangeEntry[];
  reason?: string | null;
  applicationId?: string | null;
  changeRequestId?: string | null;
  notifyUser?: boolean;
  priority?: NotificationPriority;
  customNotification?: {
    titleEn: string;
    titleTa: string;
    bodyEn: string;
    bodyTa: string;
    referenceType?: string;
    referenceId?: string;
  };
  sendEmailTo?: string | null;
}): Promise<void> {
  const {
    targetUserId,
    adminUserId,
    adminName,
    actionType,
    changes,
    reason,
    applicationId,
    changeRequestId,
    notifyUser = true,
    priority = NotificationPriority.HIGHEST,
    customNotification,
    sendEmailTo,
  } = options;

  const meaningfulChanges = changes.filter((c) => {
    const prev = stringifyAuditValue(c.field, c.previousValue);
    const next = stringifyAuditValue(c.field, c.newValue);
    return prev !== next;
  });

  if (meaningfulChanges.length === 0 && !customNotification) {
    return;
  }

  const now = new Date();
  const stamp = now.toISOString().replace('T', ' ').slice(0, 16);
  const attribution = `${adminName} (Selva Education Centre Administration)`;

  // Build user-visible lines (never include Admin-only salary or redacted auth secrets in notifications)
  const visibleChanges = meaningfulChanges.filter((c) => !isSensitiveField(c.field));
  const changeLinesEn = visibleChanges.map((c) => {
    const label = c.label || c.field;
    const prev = stringifyAuditValue(c.field, c.previousValue) ?? '—';
    const next = stringifyAuditValue(c.field, c.newValue) ?? '—';
    return `• ${label}: ${prev} → ${next}`;
  });

  let notificationDelivered = false;

  if (notifyUser && (customNotification || changeLinesEn.length > 0)) {
    const titleEn = customNotification?.titleEn ?? 'Your Account Information Was Updated';
    const titleTa = customNotification?.titleTa ?? 'உங்கள் கணக்கு விவரங்கள் புதுப்பிக்கப்பட்டன';
    const bodyEn =
      customNotification?.bodyEn ??
      [
        `Updated by ${attribution} on ${stamp} UTC.`,
        ...changeLinesEn,
        reason?.trim() ? `Reason: ${reason.trim()}` : '',
      ]
        .filter(Boolean)
        .join('\n');
    const bodyTa =
      customNotification?.bodyTa ??
      [
        `${attribution} (${stamp} UTC) மாற்றங்களைச் செய்துள்ளார்.`,
        ...changeLinesEn,
        reason?.trim() ? `காரணம்: ${reason.trim()}` : '',
      ]
        .filter(Boolean)
        .join('\n');

    try {
      await notifyUsers({
        userIds: [targetUserId],
        type: NotificationType.ACCOUNT_UPDATE,
        priority,
        titleEn,
        titleTa,
        bodyEn,
        bodyTa,
        referenceType: customNotification?.referenceType ?? 'UserAccountChange',
        referenceId: customNotification?.referenceId ?? targetUserId,
      });
      notificationDelivered = true;
    } catch {
      notificationDelivered = false;
    }

    if (sendEmailTo?.trim()) {
      await sendEmailMessage({
        to: sendEmailTo.trim(),
        subject: `Selva Education Centre — ${titleEn}`,
        text: bodyEn,
        html: `<p>${bodyEn.replace(/\n/g, '<br/>')}</p>`,
      }).catch(() => {});
    }
  }

  if (typeof prisma.adminUserChangeLog?.createMany === 'function') {
    const rows =
      meaningfulChanges.length > 0
        ? meaningfulChanges.map((c) => ({
            targetUserId,
            adminUserId,
            actionType,
            changedField: c.field,
            previousValue: stringifyAuditValue(c.field, c.previousValue),
            newValue: stringifyAuditValue(c.field, c.newValue),
            reason: reason?.trim() || null,
            applicationId: applicationId ?? null,
            changeRequestId: changeRequestId ?? null,
            notificationDelivered,
          }))
        : [
            {
              targetUserId,
              adminUserId,
              actionType,
              changedField: 'status',
              previousValue: null,
              newValue: actionType,
              reason: reason?.trim() || null,
              applicationId: applicationId ?? null,
              changeRequestId: changeRequestId ?? null,
              notificationDelivered,
            },
          ];

    await prisma.adminUserChangeLog.createMany({ data: rows });
  }
}
