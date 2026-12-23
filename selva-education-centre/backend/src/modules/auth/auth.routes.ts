import { Router, Request, Response, NextFunction } from 'express';
import multer from 'multer';
import { UserAccountStatus } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../../config/prisma';
import { env } from '../../config/env';
import { AppError, sendSuccess } from '../../utils/apiResponse';
import {
  hashPassword,
  strongPasswordSchema,
  validatePasswordStrength,
  verifyPassword,
} from '../../utils/password';
import {
  generateRefreshToken,
  hashRefreshToken,
  signAccessToken,
  signApplicationToken,
} from '../../utils/jwt';
import { authenticate, authenticateApplicationToken } from '../../middleware/authenticate';
import { validateBody } from '../../middleware/validate';
import {
  authRateLimiter,
  otpVerifyRateLimiter,
  registrationRateLimiter,
  usernameCheckRateLimiter,
} from '../../middleware/rateLimit';
import { recordAuditLog } from '../audit/audit.service';
import {
  issueAndSendEmailVerificationOtp,
  normalizeEmail,
  verifyTeacherEmailOtp,
} from './emailVerification.service';
import {
  checkUsernameAvailability,
  getApplicationStatusForApplicant,
  getPublicRegistrationOptions,
  registerStudentApplication,
  registerTeacherApplication,
  resubmitRejectedApplication,
  studentRegistrationSchema,
  teacherRegistrationSchema,
  uploadApplicantPhoto,
} from './registration.service';

const router = Router();

const applicantPhotoUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: env.CLOUDINARY_MAX_AVATAR_MB * 1024 * 1024,
    files: 1,
  },
});

const loginSchema = z.object({
  identifier: z.string().trim().min(1, 'Username or email is required'),
  password: z.string().min(1, 'Password is required'),
  deviceInfo: z.string().max(180).optional(),
});

const refreshSchema = z.object({
  refreshToken: z.string().min(10),
  deviceInfo: z.string().max(180).optional(),
});

const logoutSchema = z.object({
  refreshToken: z.string().optional(),
  fcmToken: z.string().optional(),
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: strongPasswordSchema,
});

const forgotPasswordSchema = z.object({
  identifier: z.string().trim().min(1),
  message: z.string().max(500).optional(),
});

const verifyOtpSchema = z.object({
  otp: z
    .string()
    .trim()
    .regex(/^\d{6}$/, 'Enter the 6-digit verification code sent to your email'),
});

function refreshExpiresAt(): Date {
  const d = new Date();
  d.setDate(d.getDate() + env.REFRESH_TOKEN_DAYS);
  return d;
}

async function formatUserResponse(userId: string) {
  const user = await prisma.user.findUniqueOrThrow({
    where: { id: userId },
    select: {
      id: true,
      username: true,
      email: true,
      firstName: true,
      lastName: true,
      fullName: true,
      gender: true,
      cityTown: true,
      phone: true,
      profileImageUrl: true,
      role: true,
      preferredLanguage: true,
      accountStatus: true,
      isActive: true,
      emailVerifiedAt: true,
      lastLoginAt: true,
      student: {
        select: {
          id: true,
          admissionNumber: true,
          gradeId: true,
          grade: { select: { id: true, code: true, nameEn: true, nameTa: true } },
          studentSubjects: {
            where: { isActive: true },
            select: {
              gradeId: true,
              subject: {
                select: {
                  id: true,
                  code: true,
                  nameEn: true,
                  nameTa: true,
                  descriptionEn: true,
                  descriptionTa: true,
                },
              },
            },
          },
        },
      },
      teacher: {
        select: {
          id: true,
          employeeNumber: true,
          qualification: true,
          teacherAssignments: {
            select: {
              id: true,
              grade: { select: { id: true, code: true, nameEn: true, nameTa: true } },
              subject: { select: { id: true, code: true, nameEn: true, nameTa: true } },
            },
          },
        },
      },
      administrator: {
        select: { id: true, designation: true },
      },
    },
  });
  if (!user.student) return user;
  const { studentSubjects, ...restStudent } = user.student;
  const registeredSubjects = studentSubjects
    .filter((ss) => ss.gradeId === user.student!.gradeId)
    .map((ss) => ss.subject);
  return {
    ...user,
    student: {
      ...restStudent,
      registeredSubjects,
    },
  };
}

// =========================================================================
// PUBLIC REGISTRATION, USERNAME CHECK, OTP VERIFICATION & RESUBMISSION
// =========================================================================

router.get('/registration-options', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const options = await getPublicRegistrationOptions();
    sendSuccess(res, options);
  } catch (err) {
    next(err);
  }
});

router.get(
  '/check-username',
  usernameCheckRateLimiter,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const raw = typeof req.query.username === 'string' ? req.query.username : '';
      const result = await checkUsernameAvailability(raw);
      sendSuccess(res, result);
    } catch (err) {
      next(err);
    }
  },
);

router.post('/check-password', (req: Request, res: Response) => {
  const pwd = typeof req.body?.password === 'string' ? req.body.password : '';
  sendSuccess(res, validatePasswordStrength(pwd));
});

router.post(
  '/register/student',
  registrationRateLimiter,
  validateBody(studentRegistrationSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const created = await registerStudentApplication(req.body, req.ip);
      sendSuccess(res, created, 201);
    } catch (err) {
      next(err);
    }
  },
);

router.post(
  '/register/teacher',
  registrationRateLimiter,
  validateBody(teacherRegistrationSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const created = await registerTeacherApplication(req.body, req.ip);
      sendSuccess(res, created, 201);
    } catch (err) {
      next(err);
    }
  },
);

router.post(
  '/verify-email',
  otpVerifyRateLimiter,
  authenticateApplicationToken,
  validateBody(verifyOtpSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { otp } = req.body as z.infer<typeof verifyOtpSchema>;
      const verified = await verifyTeacherEmailOtp(req.applicationAuth!.sub, otp, req.ip);
      sendSuccess(res, verified);
    } catch (err) {
      next(err);
    }
  },
);

router.post(
  '/resend-verification',
  otpVerifyRateLimiter,
  authenticateApplicationToken,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const user = await prisma.user.findUnique({
        where: { id: req.applicationAuth!.sub },
        select: { id: true, email: true, fullName: true, accountStatus: true },
      });
      if (!user || !user.email) {
        throw new AppError(400, 'VALIDATION_ERROR', 'No email address on file for verification');
      }
      if (user.accountStatus !== UserAccountStatus.PENDING_EMAIL_VERIFICATION) {
        return sendSuccess(res, { alreadyVerified: true, accountStatus: user.accountStatus });
      }
      const otpMeta = await issueAndSendEmailVerificationOtp(user.id, user.email, user.fullName);
      sendSuccess(res, { resent: true, expiresAt: otpMeta.expiresAt, ttlMinutes: otpMeta.ttlMinutes });
    } catch (err) {
      next(err);
    }
  },
);

router.get(
  '/application/status',
  authenticateApplicationToken,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const status = await getApplicationStatusForApplicant(req.applicationAuth!.sub);
      sendSuccess(res, status);
    } catch (err) {
      next(err);
    }
  },
);

router.put(
  '/application/resubmit',
  registrationRateLimiter,
  authenticateApplicationToken,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const updated = await resubmitRejectedApplication(
        req.applicationAuth!.sub,
        (req.body ?? {}) as Record<string, unknown>,
        req.ip,
      );
      sendSuccess(res, updated);
    } catch (err) {
      next(err);
    }
  },
);

router.post(
  '/application/photo',
  registrationRateLimiter,
  authenticateApplicationToken,
  applicantPhotoUpload.single('image'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      if (!req.file || !req.file.buffer) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Profile photo ("image") is required');
      }
      const uploaded = await uploadApplicantPhoto(
        req.applicationAuth!.sub,
        req.file.buffer,
        req.file.mimetype,
      );
      sendSuccess(res, uploaded);
    } catch (err) {
      next(err);
    }
  },
);

// =========================================================================
// STATUS-AWARE LOGIN, REFRESH, LOGOUT & PASSWORD MANAGEMENT
// =========================================================================

router.post(
  '/login',
  authRateLimiter,
  validateBody(loginSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { identifier, password, deviceInfo } = req.body as z.infer<typeof loginSchema>;
      const user = await prisma.user.findFirst({
        where: {
          OR: [{ username: identifier }, { email: identifier }],
        },
      });

      if (!user) {
        await recordAuditLog({
          action: 'AUTH_LOGIN_FAILED',
          entityType: 'User',
          details: { identifier, reason: 'USER_NOT_FOUND' },
          ipAddress: req.ip,
        });
        throw new AppError(401, 'UNAUTHORIZED', 'Invalid credentials');
      }

      if (user.lockedUntil && user.lockedUntil > new Date()) {
        throw new AppError(429, 'RATE_LIMITED', 'Account temporarily locked due to failed attempts.');
      }

      const valid = await verifyPassword(password, user.passwordHash);
      if (!valid) {
        const failedCount = (user.failedLoginCount ?? 0) + 1;
        const lockUntil = failedCount >= 5 ? new Date(Date.now() + 15 * 60 * 1000) : null;
        await prisma.user.update({
          where: { id: user.id },
          data: {
            failedLoginCount: failedCount,
            lockedUntil: lockUntil,
          },
        });
        await recordAuditLog({
          actorUserId: user.id,
          action: 'AUTH_LOGIN_FAILED',
          entityType: 'User',
          entityId: user.id,
          details: { failedCount },
          ipAddress: req.ip,
        });
        throw new AppError(401, 'UNAUTHORIZED', 'Invalid credentials');
      }

      // Check email blocklist if user has an email
      if (user.email && typeof prisma.blockedEmail?.findUnique === 'function') {
        const blockedRecord = await prisma.blockedEmail.findUnique({
          where: { emailNormalized: normalizeEmail(user.email) },
        });
        if (blockedRecord?.isBlocked) {
          throw new AppError(
            403,
            'ACCOUNT_BLOCKED',
            'Access and registration for this email address have been restricted by administration.',
          );
        }
      }

      const status = user.accountStatus ?? (user.isActive ? UserAccountStatus.ACTIVE : UserAccountStatus.DEACTIVATED);

      if (status === UserAccountStatus.BLOCKED) {
        throw new AppError(
          403,
          'ACCOUNT_BLOCKED',
          'Your account has been blocked by Selva Education Centre administration.',
        );
      }

      if (status === UserAccountStatus.SUSPENDED) {
        throw new AppError(
          403,
          'ACCOUNT_SUSPENDED',
          'Your account access has been suspended. Please contact Selva Education Centre administration.',
        );
      }

      if (status === UserAccountStatus.PENDING_EMAIL_VERIFICATION) {
        const appRecord =
          typeof prisma.registrationApplication?.findUnique === 'function'
            ? await prisma.registrationApplication.findUnique({ where: { userId: user.id } })
            : null;
        const applicationToken = signApplicationToken({
          sub: user.id,
          applicationId: appRecord?.id,
          role: user.role,
        });
        throw new AppError(
          403,
          'ACCOUNT_PENDING_EMAIL_VERIFICATION',
          'Please verify your email address before your registration can be reviewed.',
          {
            applicationToken,
            applicationId: appRecord?.id ?? null,
            email: user.email,
            role: user.role,
          },
        );
      }

      if (status === UserAccountStatus.PENDING_ADMIN_APPROVAL) {
        const appRecord =
          typeof prisma.registrationApplication?.findUnique === 'function'
            ? await prisma.registrationApplication.findUnique({ where: { userId: user.id } })
            : null;
        const applicationToken = signApplicationToken({
          sub: user.id,
          applicationId: appRecord?.id,
          role: user.role,
        });
        throw new AppError(
          403,
          'ACCOUNT_PENDING_APPROVAL',
          'Your registration is waiting for Administrator review and approval.',
          {
            applicationToken,
            applicationId: appRecord?.id ?? null,
            role: user.role,
          },
        );
      }

      if (status === UserAccountStatus.REJECTED) {
        const appRecord =
          typeof prisma.registrationApplication?.findUnique === 'function'
            ? await prisma.registrationApplication.findUnique({ where: { userId: user.id } })
            : null;
        const applicationToken = signApplicationToken({
          sub: user.id,
          applicationId: appRecord?.id,
          role: user.role,
        });
        throw new AppError(
          403,
          'ACCOUNT_REJECTED',
          'Your registration application requires corrections before it can be approved.',
          {
            applicationToken,
            applicationId: appRecord?.id ?? null,
            role: user.role,
            rejectionReason: appRecord?.rejectionReason ?? null,
            fieldsToCorrect: Array.isArray(appRecord?.fieldsToCorrectJson)
              ? appRecord!.fieldsToCorrectJson
              : [],
            resubmissionCount: appRecord?.resubmissionCount ?? 0,
            maxResubmissions: appRecord?.maxResubmissions ?? 3,
            isLockedAfterMax: appRecord?.isLockedAfterMax ?? false,
          },
        );
      }

      if (!user.isActive || status === UserAccountStatus.DEACTIVATED || status === UserAccountStatus.INACTIVE) {
        throw new AppError(
          403,
          'ACCOUNT_DEACTIVATED',
          'Account is deactivated. Contact administrator.',
        );
      }

      const rawRefresh = generateRefreshToken();
      const tokenHash = hashRefreshToken(rawRefresh);

      await prisma.$transaction([
        prisma.user.update({
          where: { id: user.id },
          data: { failedLoginCount: 0, lockedUntil: null, lastLoginAt: new Date() },
        }),
        prisma.refreshToken.create({
          data: {
            userId: user.id,
            tokenHash,
            deviceInfo: deviceInfo ?? req.get('user-agent')?.slice(0, 180) ?? null,
            expiresAt: refreshExpiresAt(),
          },
        }),
      ]);

      const accessToken = signAccessToken({ sub: user.id, role: user.role });
      const profile = await formatUserResponse(user.id);

      await recordAuditLog({
        actorUserId: user.id,
        action: 'AUTH_LOGIN_SUCCESS',
        entityType: 'User',
        entityId: user.id,
        ipAddress: req.ip,
      });

      sendSuccess(res, { accessToken, refreshToken: rawRefresh, user: profile });
    } catch (err) {
      next(err);
    }
  },
);

router.post('/refresh', validateBody(refreshSchema), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { refreshToken, deviceInfo } = req.body as z.infer<typeof refreshSchema>;
    const tokenHash = hashRefreshToken(refreshToken);

    const existing = await prisma.refreshToken.findUnique({
      where: { tokenHash },
      include: { user: { select: { id: true, role: true, isActive: true, accountStatus: true } } },
    });

    if (!existing) {
      throw new AppError(401, 'UNAUTHORIZED', 'Invalid refresh token');
    }

    if (existing.revokedAt) {
      // Reuse detected — revoke all active refresh tokens for this user
      await prisma.refreshToken.updateMany({
        where: { userId: existing.userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      throw new AppError(401, 'UNAUTHORIZED', 'Refresh token has been revoked');
    }

    const nonActive =
      existing.user.accountStatus !== undefined &&
      existing.user.accountStatus !== null &&
      existing.user.accountStatus !== UserAccountStatus.ACTIVE;

    if (existing.expiresAt <= new Date() || !existing.user.isActive || nonActive) {
      throw new AppError(401, 'UNAUTHORIZED', 'Refresh token expired or user account is not active');
    }

    const newRaw = generateRefreshToken();
    const newHash = hashRefreshToken(newRaw);

    await prisma.$transaction([
      prisma.refreshToken.update({
        where: { id: existing.id },
        data: { revokedAt: new Date() },
      }),
      prisma.refreshToken.create({
        data: {
          userId: existing.userId,
          tokenHash: newHash,
          deviceInfo: deviceInfo ?? existing.deviceInfo,
          expiresAt: refreshExpiresAt(),
        },
      }),
    ]);

    const accessToken = signAccessToken({ sub: existing.user.id, role: existing.user.role });
    sendSuccess(res, { accessToken, refreshToken: newRaw });
  } catch (err) {
    next(err);
  }
});

router.post('/logout', authenticate, validateBody(logoutSchema), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { refreshToken, fcmToken } = req.body as z.infer<typeof logoutSchema>;
    if (refreshToken) {
      await prisma.refreshToken.updateMany({
        where: { userId: req.user!.id, tokenHash: hashRefreshToken(refreshToken), revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }
    if (fcmToken) {
      await prisma.deviceToken.deleteMany({
        where: { userId: req.user!.id, fcmToken },
      });
    }
    sendSuccess(res, { loggedOut: true });
  } catch (err) {
    next(err);
  }
});

router.post(
  '/change-password',
  authenticate,
  validateBody(changePasswordSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { currentPassword, newPassword } = req.body as z.infer<typeof changePasswordSchema>;
      const user = await prisma.user.findUniqueOrThrow({ where: { id: req.user!.id } });
      const valid = await verifyPassword(currentPassword, user.passwordHash);
      if (!valid) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Current password is incorrect');
      }
      const newHash = await hashPassword(newPassword);
      await prisma.$transaction([
        prisma.user.update({ where: { id: user.id }, data: { passwordHash: newHash } }),
        prisma.refreshToken.updateMany({
          where: { userId: user.id, revokedAt: null },
          data: { revokedAt: new Date() },
        }),
      ]);
      await recordAuditLog({
        actorUserId: user.id,
        action: 'AUTH_PASSWORD_CHANGED',
        entityType: 'User',
        entityId: user.id,
        ipAddress: req.ip,
      });
      sendSuccess(res, { passwordUpdated: true });
    } catch (err) {
      next(err);
    }
  },
);

router.post(
  '/forgot-password',
  authRateLimiter,
  validateBody(forgotPasswordSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { identifier, message } = req.body as z.infer<typeof forgotPasswordSchema>;
      const user = await prisma.user.findFirst({
        where: { OR: [{ username: identifier }, { email: identifier }], isActive: true },
        select: { id: true, username: true, fullName: true },
      });

      if (user) {
        await prisma.supportTicket.create({
          data: {
            userId: user.id,
            subject: 'Password Reset Request',
            message: message || `Password reset requested for account ${user.username}`,
          },
        });
        await recordAuditLog({
          actorUserId: user.id,
          action: 'AUTH_PASSWORD_RESET_REQUESTED',
          entityType: 'User',
          entityId: user.id,
          ipAddress: req.ip,
        });
      }

      // Always return success to prevent user enumeration
      sendSuccess(res, {
        requested: true,
        message: 'If the account exists, an administrator has been notified to assist with password reset.',
      });
    } catch (err) {
      next(err);
    }
  },
);

router.get('/me', authenticate, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const profile = await formatUserResponse(req.user!.id);
    sendSuccess(res, profile);
  } catch (err) {
    next(err);
  }
});

export default router;
