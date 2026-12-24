import crypto from 'crypto';
import nodemailer from 'nodemailer';
import {
  NotificationPriority,
  NotificationType,
  RegistrationApplicationStatus,
  UserAccountStatus,
} from '@prisma/client';
import { env } from '../../config/env';
import { logger } from '../../config/logger';
import { prisma } from '../../config/prisma';
import { AppError } from '../../utils/apiResponse';
import { recordAuditLog } from '../audit/audit.service';
import { notifyAdmins } from '../notifications/notifications.service';

const MAX_OTP_ATTEMPTS = 5;

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function hashOtpCode(otp: string): string {
  return crypto.createHash('sha256').update(otp.trim(), 'utf8').digest('hex');
}

export function generateSixDigitOtp(): string {
  return crypto.randomInt(100000, 1000000).toString();
}

export async function sendEmailMessage(options: {
  to: string;
  subject: string;
  text: string;
  html: string;
}): Promise<{ deliveredVia: 'smtp' | 'dev_console' | 'test_skip' }> {
  if (env.NODE_ENV === 'test') {
    return { deliveredVia: 'test_skip' };
  }

  if (!env.SMTP_HOST.trim()) {
    if (env.NODE_ENV !== 'production') {
      logger.info('SMTP_HOST not configured — dev email preview', {
        to: options.to,
        subject: options.subject,
        text: options.text,
      });
      return { deliveredVia: 'dev_console' };
    }
    throw new AppError(
      503,
      'EMAIL_SERVICE_UNAVAILABLE',
      'Email verification service is temporarily unavailable. Please contact administration.',
    );
  }

  const transporter = nodemailer.createTransport({
    host: env.SMTP_HOST.trim(),
    port: env.SMTP_PORT,
    secure: env.SMTP_PORT === 465,
    ...(env.SMTP_USER.trim()
      ? {
          auth: {
            user: env.SMTP_USER.trim(),
            pass: env.SMTP_PASS,
          },
        }
      : {}),
  });

  await transporter.sendMail({
    from: env.SMTP_FROM,
    to: options.to,
    subject: options.subject,
    text: options.text,
    html: options.html,
  });

  return { deliveredVia: 'smtp' };
}

export async function issueAndSendEmailVerificationOtp(
  userId: string,
  rawEmail: string,
  fullName: string,
): Promise<{ expiresAt: Date; ttlMinutes: number }> {
  const email = normalizeEmail(rawEmail);
  const otp = generateSixDigitOtp();
  const otpHash = hashOtpCode(otp);
  const ttlMinutes = env.EMAIL_OTP_TTL_MINUTES || 15;
  const expiresAt = new Date(Date.now() + ttlMinutes * 60_000);
  const now = new Date();

  await prisma.$transaction([
    prisma.emailVerificationToken.updateMany({
      where: { userId, consumedAt: null },
      data: { consumedAt: now },
    }),
    prisma.emailVerificationToken.create({
      data: {
        userId,
        email,
        otpHash,
        expiresAt,
        attemptCount: 0,
      },
    }),
  ]);

  await sendEmailMessage({
    to: email,
    subject: 'Selva Education Centre — Verify Your Teacher Email',
    text: `Hello ${fullName},\n\nYour Selva Education Centre email verification code is: ${otp}\n\nThis code expires in ${ttlMinutes} minutes. After email verification, your registration will be reviewed by an Administrator before login access is activated.`,
    html: `<p>Hello <strong>${fullName}</strong>,</p><p>Your Selva Education Centre teacher registration verification code is:</p><h2 style="letter-spacing:4px;">${otp}</h2><p>This code expires in <strong>${ttlMinutes} minutes</strong>. After verifying your email, your application will proceed to Administrator review before login is enabled.</p>`,
  });

  return { expiresAt, ttlMinutes };
}

export async function verifyTeacherEmailOtp(
  userId: string,
  rawOtp: string,
  ipAddress?: string,
): Promise<{ verified: true; accountStatus: UserAccountStatus; applicationId?: string }> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: { registrationApplication: true },
  });
  if (!user) {
    throw new AppError(404, 'NOT_FOUND', 'Registration account not found');
  }

  if (user.emailVerifiedAt && user.accountStatus !== UserAccountStatus.PENDING_EMAIL_VERIFICATION) {
    return {
      verified: true,
      accountStatus: user.accountStatus,
      applicationId: user.registrationApplication?.id,
    };
  }

  const tokenRecord = await prisma.emailVerificationToken.findFirst({
    where: { userId, consumedAt: null },
    orderBy: { createdAt: 'desc' },
  });

  if (!tokenRecord) {
    throw new AppError(
      400,
      'OTP_NOT_FOUND',
      'No active verification code found. Please request a new code.',
    );
  }

  const now = new Date();
  if (tokenRecord.expiresAt <= now) {
    throw new AppError(
      400,
      'OTP_EXPIRED',
      'Verification code has expired. Please request a new code.',
    );
  }

  if (tokenRecord.attemptCount >= MAX_OTP_ATTEMPTS) {
    throw new AppError(
      429,
      'OTP_MAX_ATTEMPTS',
      'Maximum verification attempts exceeded. Please request a new code.',
    );
  }

  const providedBuf = Buffer.from(hashOtpCode(rawOtp), 'utf8');
  const expectedBuf = Buffer.from(tokenRecord.otpHash, 'utf8');
  const matches =
    providedBuf.length === expectedBuf.length && crypto.timingSafeEqual(providedBuf, expectedBuf);

  if (!matches) {
    const nextAttempts = tokenRecord.attemptCount + 1;
    await prisma.emailVerificationToken.update({
      where: { id: tokenRecord.id },
      data: { attemptCount: nextAttempts },
    });
    const remaining = Math.max(0, MAX_OTP_ATTEMPTS - nextAttempts);
    throw new AppError(
      400,
      'INVALID_OTP',
      `Invalid verification code. ${remaining} attempt(s) remaining.`,
      { remainingAttempts: remaining },
    );
  }

  // Email verification NEVER activates the account — transitions strictly to PENDING_ADMIN_APPROVAL
  await prisma.$transaction(async (tx) => {
    await tx.emailVerificationToken.update({
      where: { id: tokenRecord.id },
      data: { consumedAt: now },
    });
    await tx.user.update({
      where: { id: user.id },
      data: {
        emailVerifiedAt: now,
        accountStatus: UserAccountStatus.PENDING_ADMIN_APPROVAL,
        isActive: false,
      },
    });
    if (user.registrationApplication) {
      await tx.registrationApplication.update({
        where: { id: user.registrationApplication.id },
        data: { status: RegistrationApplicationStatus.PENDING_ADMIN_APPROVAL },
      });
      await tx.registrationApplicationEvent.create({
        data: {
          applicationId: user.registrationApplication.id,
          eventType: 'EMAIL_VERIFIED',
          actorUserId: user.id,
          resubmissionNumber: user.registrationApplication.resubmissionCount,
        },
      });
    }
  });

  await recordAuditLog({
    actorUserId: user.id,
    action: 'TEACHER_EMAIL_VERIFIED',
    entityType: 'RegistrationApplication',
    entityId: user.registrationApplication?.id ?? user.id,
    ipAddress,
  });

  const stamp = now.toISOString().replace('T', ' ').slice(0, 16);
  await notifyAdmins({
    type: NotificationType.REGISTRATION,
    priority: NotificationPriority.IMPORTANT,
    titleEn: 'New Teacher Registration Ready for Review',
    titleTa: 'புதிய ஆசிரியர் பதிவு ஆய்விற்கு தயாராக உள்ளது',
    bodyEn: `${user.fullName} (Teacher) verified ${user.email ?? 'email'} on ${stamp} UTC and awaits Admin approval.`,
    bodyTa: `${user.fullName} (ஆசிரியர்) மின்னஞ்சலை உறுதிப்படுத்தியுள்ளார் (${stamp} UTC). நிர்வாக ஒப்புதல் தேவை.`,
    referenceType: 'RegistrationApplication',
    referenceId: user.registrationApplication?.id ?? user.id,
  });

  return {
    verified: true,
    accountStatus: UserAccountStatus.PENDING_ADMIN_APPROVAL,
    applicationId: user.registrationApplication?.id,
  };
}
