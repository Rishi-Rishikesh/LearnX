import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { prisma } from '../../config/prisma';
import { env } from '../../config/env';
import { AppError, sendSuccess } from '../../utils/apiResponse';
import { hashPassword, verifyPassword } from '../../utils/password';
import { generateRefreshToken, hashRefreshToken, signAccessToken } from '../../utils/jwt';
import { authenticate } from '../../middleware/authenticate';
import { validateBody } from '../../middleware/validate';
import { authRateLimiter } from '../../middleware/rateLimit';
import { recordAuditLog } from '../audit/audit.service';

const router = Router();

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
  newPassword: z.string().min(8, 'New password must be at least 8 characters').max(128),
});

const forgotPasswordSchema = z.object({
  identifier: z.string().trim().min(1),
  message: z.string().max(500).optional(),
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
      fullName: true,
      phone: true,
      profileImageUrl: true,
      role: true,
      preferredLanguage: true,
      accountStatus: true,
      isActive: true,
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

      if (!user.isActive) {
        throw new AppError(403, 'FORBIDDEN', 'Account is deactivated. Contact administrator.');
      }

      if (user.lockedUntil && user.lockedUntil > new Date()) {
        throw new AppError(429, 'RATE_LIMITED', 'Account temporarily locked due to failed attempts.');
      }

      const valid = await verifyPassword(password, user.passwordHash);
      if (!valid) {
        const failedCount = user.failedLoginCount + 1;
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
      include: { user: { select: { id: true, role: true, isActive: true } } },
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

    if (existing.expiresAt <= new Date() || !existing.user.isActive) {
      throw new AppError(401, 'UNAUTHORIZED', 'Refresh token expired or user inactive');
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
