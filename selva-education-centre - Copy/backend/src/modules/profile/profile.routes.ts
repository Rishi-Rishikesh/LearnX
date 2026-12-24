import { Router, Request, Response, NextFunction } from 'express';
import {
  NotificationPriority,
  NotificationType,
  Prisma,
  ProfileChangeRequestType,
  UserRole,
} from '@prisma/client';
import multer from 'multer';
import { z } from 'zod';
import { env } from '../../config/env';
import { prisma } from '../../config/prisma';
import { AppError, sendSuccess } from '../../utils/apiResponse';
import { authenticate } from '../../middleware/authenticate';
import { authorizeRoles } from '../../middleware/authorize';
import { validateBody } from '../../middleware/validate';
import { recordAuditLog } from '../audit/audit.service';
import { notifyAdmins } from '../notifications/notifications.service';
import {
  destroyCloudinaryAvatar,
  getCloudinaryFolderForRole,
  uploadProfileAvatarToCloudinary,
  validateAvatarBuffer,
} from './cloudinary.service';

const router = Router();
router.use(authenticate);

const avatarUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: env.CLOUDINARY_MAX_AVATAR_MB * 1024 * 1024,
    files: 1,
  },
});

async function loadRoleProfile(userId: string) {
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
      profileImagePublicId: true,
      role: true,
      preferredLanguage: true,
      accountStatus: true,
      isActive: true,
      emailVerifiedAt: true,
      lastLoginAt: true,
      createdAt: true,
      student: {
        select: {
          id: true,
          admissionNumber: true,
          gradeId: true,
          schoolName: true,
          learningLanguage: true,
          batchName: true,
          address: true,
          guardianName: true,
          guardianRelationship: true,
          guardianPhone: true,
          guardianAltPhone: true,
          guardianEmail: true,
          emergencyContactName: true,
          emergencyContactPhone: true,
          enrolledAt: true,
          grade: { select: { id: true, code: true, nameEn: true, nameTa: true } },
          studentSubjects: {
            where: { isActive: true },
            select: {
              gradeId: true,
              subject: { select: { id: true, code: true, nameEn: true, nameTa: true } },
            },
          },
        },
      },
      teacher: {
        select: {
          id: true,
          employeeNumber: true,
          address: true,
          teacherType: true,
          schoolName: true,
          employmentStatus: true,
          teachingExperience: true,
          qualification: true,
          educationalQualifications: true,
          professionalQualifications: true,
          ...(
            // NOTE: monthlySalaryScale is intentionally excluded from user profile (Admin-only visibility)
            {}
          ),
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

  const base = {
    id: user.id,
    username: user.username,
    email: user.email,
    firstName: user.firstName,
    lastName: user.lastName,
    fullName: user.fullName,
    gender: user.gender,
    cityTown: user.cityTown,
    phone: user.phone,
    profileImageUrl: user.profileImageUrl,
    defaultAvatarRole: user.role,
    cloudinaryFolder: getCloudinaryFolderForRole(user.role),
    role: user.role,
    preferredLanguage: user.preferredLanguage,
    accountStatus: user.accountStatus,
    isActive: user.isActive,
    emailVerifiedAt: user.emailVerifiedAt,
    lastLoginAt: user.lastLoginAt,
    createdAt: user.createdAt,
  };

  if (user.student) {
    const { studentSubjects, ...restStudent } = user.student;
    return {
      ...base,
      student: {
        ...restStudent,
        registeredSubjects: studentSubjects
          .filter((ss) => ss.gradeId === user.student!.gradeId)
          .map((ss) => ss.subject),
      },
      teacher: null,
      administrator: null,
    };
  }

  if (user.teacher) {
    const assignedSubjectsMap = new Map<string, { id: string; code: string; nameEn: string; nameTa: string }>();
    const assignedClassesMap = new Map<string, { id: string; code: string; nameEn: string; nameTa: string }>();
    for (const a of user.teacher.teacherAssignments) {
      assignedSubjectsMap.set(a.subject.id, a.subject);
      assignedClassesMap.set(a.grade.id, a.grade);
    }
    return {
      ...base,
      student: null,
      teacher: {
        ...user.teacher,
        assignedSubjects: [...assignedSubjectsMap.values()],
        assignedClasses: [...assignedClassesMap.values()],
      },
      administrator: null,
    };
  }

  return {
    ...base,
    student: null,
    teacher: null,
    administrator: user.administrator,
  };
}

// Strict allow-list: ignores/forbids role, gradeId, registeredSubjects, admissionNumber, employeeNumber, teacherAssignments, monthlySalaryScale
const updateProfileSchema = z.object({
  firstName: z.string().trim().min(1).max(80).optional(),
  lastName: z.string().trim().min(1).max(80).optional(),
  fullName: z.string().trim().min(2).max(120).optional(),
  cityTown: z.string().trim().max(100).optional().nullable(),
  email: z.string().trim().email().max(160).optional().nullable(),
  phone: z.string().trim().max(30).optional().nullable(),
  address: z.string().trim().max(255).optional().nullable(),
  guardianName: z.string().trim().max(120).optional().nullable(),
  guardianPhone: z.string().trim().max(30).optional().nullable(),
  emergencyContactName: z.string().trim().max(120).optional().nullable(),
  emergencyContactPhone: z.string().trim().max(30).optional().nullable(),
  qualification: z.string().trim().max(160).optional().nullable(),
});

const FORBIDDEN_FIELDS = [
  'role',
  'gradeId',
  'subjectIds',
  'studentSubjects',
  'registeredSubjects',
  'admissionNumber',
  'employeeNumber',
  'teacherAssignments',
  'accountStatus',
  'isActive',
  'monthlySalaryScale',
];

router.get('/me', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const profile = await loadRoleProfile(req.user!.id);
    sendSuccess(res, profile);
  } catch (err) {
    next(err);
  }
});

router.patch(
  '/me',
  (req: Request, _res: Response, next: NextFunction) => {
    const rawBody = (req.body ?? {}) as Record<string, unknown>;
    const attemptedForbidden = FORBIDDEN_FIELDS.filter((key) => rawBody[key] !== undefined);
    if (attemptedForbidden.length > 0 && req.user!.role !== UserRole.ADMIN) {
      return next(
        new AppError(
          403,
          'FORBIDDEN',
          `You cannot modify admin-controlled field(s): ${attemptedForbidden.join(', ')}`,
        ),
      );
    }
    return next();
  },
  validateBody(updateProfileSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const data = req.body as z.infer<typeof updateProfileSchema>;

      await prisma.$transaction(async (tx) => {
        const computedFullName =
          data.fullName ??
          (data.firstName || data.lastName
            ? `${data.firstName ?? ''} ${data.lastName ?? ''}`.trim() || undefined
            : undefined);

        if (
          computedFullName !== undefined ||
          data.firstName !== undefined ||
          data.lastName !== undefined ||
          data.cityTown !== undefined ||
          data.email !== undefined ||
          data.phone !== undefined
        ) {
          await tx.user.update({
            where: { id: req.user!.id },
            data: {
              ...(data.firstName !== undefined ? { firstName: data.firstName } : {}),
              ...(data.lastName !== undefined ? { lastName: data.lastName } : {}),
              ...(computedFullName !== undefined ? { fullName: computedFullName } : {}),
              ...(data.cityTown !== undefined ? { cityTown: data.cityTown } : {}),
              ...(data.email !== undefined ? { email: data.email } : {}),
              ...(data.phone !== undefined ? { phone: data.phone } : {}),
            },
          });
        }

        if (
          req.user!.role === UserRole.STUDENT &&
          req.user!.studentId &&
          (data.address !== undefined ||
            data.guardianName !== undefined ||
            data.guardianPhone !== undefined ||
            data.emergencyContactName !== undefined ||
            data.emergencyContactPhone !== undefined)
        ) {
          await tx.student.update({
            where: { id: req.user!.studentId },
            data: {
              ...(data.address !== undefined ? { address: data.address } : {}),
              ...(data.guardianName !== undefined ? { guardianName: data.guardianName } : {}),
              ...(data.guardianPhone !== undefined ? { guardianPhone: data.guardianPhone } : {}),
              ...(data.emergencyContactName !== undefined
                ? { emergencyContactName: data.emergencyContactName }
                : {}),
              ...(data.emergencyContactPhone !== undefined
                ? { emergencyContactPhone: data.emergencyContactPhone }
                : {}),
            },
          });
        }

        if (
          req.user!.role === UserRole.TEACHER &&
          req.user!.teacherId &&
          (data.qualification !== undefined || data.address !== undefined)
        ) {
          await tx.teacher.update({
            where: { id: req.user!.teacherId },
            data: {
              ...(data.qualification !== undefined ? { qualification: data.qualification } : {}),
              ...(data.address !== undefined ? { address: data.address } : {}),
            },
          });
        }
      });

      await recordAuditLog({
        actorUserId: req.user!.id,
        action: 'PROFILE_UPDATED',
        entityType: 'User',
        entityId: req.user!.id,
        ipAddress: req.ip,
      });

      const updated = await loadRoleProfile(req.user!.id);
      sendSuccess(res, updated);
    } catch (err) {
      next(err);
    }
  },
);

router.post(
  '/me/avatar',
  avatarUpload.single('image'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const file = req.file;
      if (!file || !file.buffer) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Profile image file ("image") is required');
      }

      validateAvatarBuffer(file.buffer, file.mimetype);

      const currentUser = await prisma.user.findUniqueOrThrow({
        where: { id: req.user!.id },
        select: { id: true, role: true, profileImagePublicId: true },
      });

      // 1) Upload new image to role-specific Cloudinary folder
      const uploaded = await uploadProfileAvatarToCloudinary(file.buffer, currentUser.role, currentUser.id);

      // 2) Update MySQL via Prisma (preserve old asset if DB fails!)
      let updatedUser;
      try {
        updatedUser = await prisma.user.update({
          where: { id: currentUser.id },
          data: {
            profileImageUrl: uploaded.secureUrl,
            profileImagePublicId: uploaded.publicId,
          },
          select: {
            id: true,
            profileImageUrl: true,
            role: true,
          },
        });
      } catch (dbErr) {
        // Roll back newly uploaded Cloudinary image if DB write failed
        await destroyCloudinaryAvatar(uploaded.publicId);
        throw dbErr;
      }

      // 3) ONLY AFTER DB update succeeds, delete previous Cloudinary image
      if (currentUser.profileImagePublicId && currentUser.profileImagePublicId !== uploaded.publicId) {
        await destroyCloudinaryAvatar(currentUser.profileImagePublicId);
      }

      await recordAuditLog({
        actorUserId: req.user!.id,
        action: 'PROFILE_AVATAR_UPDATED',
        entityType: 'User',
        entityId: req.user!.id,
        details: { folder: uploaded.folder },
        ipAddress: req.ip,
      });

      sendSuccess(res, {
        profileImageUrl: updatedUser.profileImageUrl,
        defaultAvatarRole: updatedUser.role,
        folder: uploaded.folder,
      });
    } catch (err) {
      next(err);
    }
  },
);

router.delete('/me/avatar', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const currentUser = await prisma.user.findUniqueOrThrow({
      where: { id: req.user!.id },
      select: { id: true, role: true, profileImagePublicId: true },
    });

    await prisma.user.update({
      where: { id: currentUser.id },
      data: {
        profileImageUrl: null,
        profileImagePublicId: null,
      },
    });

    if (currentUser.profileImagePublicId) {
      await destroyCloudinaryAvatar(currentUser.profileImagePublicId);
    }

    await recordAuditLog({
      actorUserId: req.user!.id,
      action: 'PROFILE_AVATAR_REMOVED',
      entityType: 'User',
      entityId: req.user!.id,
      ipAddress: req.ip,
    });

    sendSuccess(res, {
      removed: true,
      profileImageUrl: null,
      defaultAvatarRole: currentUser.role,
    });
  } catch (err) {
    next(err);
  }
});

// =========================================================================
// ACADEMIC / PROFESSIONAL ASSIGNMENT CHANGE REQUESTS (STUDENT & TEACHER)
// =========================================================================

const createChangeRequestSchema = z.object({
  requestType: z.nativeEnum(ProfileChangeRequestType),
  gradeId: z.string().trim().min(1).optional(),
  gradeIds: z.array(z.string().trim().min(1)).min(1).optional(),
  subjectIds: z.array(z.string().trim().min(1)).min(1).optional(),
  reason: z.string().trim().min(3, 'Please explain the reason for this change request').max(1000),
});

router.get(
  '/me/change-requests',
  authorizeRoles(UserRole.STUDENT, UserRole.TEACHER),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const items = await prisma.profileChangeRequest.findMany({
        where: { userId: req.user!.id },
        orderBy: { createdAt: 'desc' },
        include: {
          reviewedByAdmin: { select: { id: true, fullName: true } },
        },
      });
      sendSuccess(res, items);
    } catch (err) {
      next(err);
    }
  },
);

router.post(
  '/me/change-requests',
  authorizeRoles(UserRole.STUDENT, UserRole.TEACHER),
  validateBody(createChangeRequestSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const data = req.body as z.infer<typeof createChangeRequestSchema>;

      if (req.user!.role === UserRole.STUDENT) {
        if (
          data.requestType !== ProfileChangeRequestType.STUDENT_GRADE_CHANGE &&
          data.requestType !== ProfileChangeRequestType.STUDENT_SUBJECT_CHANGE
        ) {
          throw new AppError(400, 'VALIDATION_ERROR', 'Invalid change request type for a Student');
        }
        if (data.requestType === ProfileChangeRequestType.STUDENT_GRADE_CHANGE && !data.gradeId) {
          throw new AppError(400, 'VALIDATION_ERROR', 'gradeId is required for a grade change request');
        }
        if (
          data.requestType === ProfileChangeRequestType.STUDENT_SUBJECT_CHANGE &&
          (!data.subjectIds || data.subjectIds.length === 0)
        ) {
          throw new AppError(400, 'VALIDATION_ERROR', 'Select at least one subject for a subject change request');
        }
      } else {
        if (
          data.requestType !== ProfileChangeRequestType.TEACHER_GRADE_CHANGE &&
          data.requestType !== ProfileChangeRequestType.TEACHER_SUBJECT_CHANGE
        ) {
          throw new AppError(400, 'VALIDATION_ERROR', 'Invalid change request type for a Teacher');
        }
        if (
          data.requestType === ProfileChangeRequestType.TEACHER_GRADE_CHANGE &&
          (!data.gradeIds || data.gradeIds.length === 0)
        ) {
          throw new AppError(400, 'VALIDATION_ERROR', 'Select at least one grade for a grade assignment change');
        }
        if (
          data.requestType === ProfileChangeRequestType.TEACHER_SUBJECT_CHANGE &&
          (!data.subjectIds || data.subjectIds.length === 0)
        ) {
          throw new AppError(400, 'VALIDATION_ERROR', 'Select at least one subject for a subject assignment change');
        }
      }

      const currentProfile = await loadRoleProfile(req.user!.id);
      const currentSnapshot =
        req.user!.role === UserRole.STUDENT
          ? {
              grade: currentProfile.student?.grade ?? null,
              subjects: currentProfile.student?.registeredSubjects ?? [],
            }
          : {
              grades: currentProfile.teacher?.assignedClasses ?? [],
              subjects: currentProfile.teacher?.assignedSubjects ?? [],
            };

      const requestedValues = {
        ...(data.gradeId ? { gradeId: data.gradeId } : {}),
        ...(data.gradeIds ? { gradeIds: [...new Set(data.gradeIds)] } : {}),
        ...(data.subjectIds ? { subjectIds: [...new Set(data.subjectIds)] } : {}),
      };

      // Strictly creates a PENDING request — NEVER directly modifies Student or TeacherAssignment
      const created = await prisma.profileChangeRequest.create({
        data: {
          userId: req.user!.id,
          role: req.user!.role,
          requestType: data.requestType,
          currentValuesJson: currentSnapshot as unknown as Prisma.InputJsonValue,
          requestedValuesJson: requestedValues as unknown as Prisma.InputJsonValue,
          reason: data.reason,
        },
      });

      await notifyAdmins({
        type: NotificationType.REGISTRATION,
        priority: NotificationPriority.MEDIUM,
        titleEn: 'New Academic Assignment Change Request',
        titleTa: 'புதிய கல்வி மாற்றக் கோரிக்கை',
        bodyEn: `${req.user!.fullName} (${req.user!.role}) requested ${data.requestType.replace(/_/g, ' ').toLowerCase()}.\nReason: ${data.reason}`,
        bodyTa: `${req.user!.fullName} (${req.user!.role}) புதிய மாற்றக் கோரிக்கையை சமர்ப்பித்துள்ளார்.`,
        referenceType: 'ProfileChangeRequest',
        referenceId: created.id,
      });

      await recordAuditLog({
        actorUserId: req.user!.id,
        action: 'PROFILE_CHANGE_REQUEST_SUBMITTED',
        entityType: 'ProfileChangeRequest',
        entityId: created.id,
        details: { requestType: data.requestType },
        ipAddress: req.ip,
      });

      sendSuccess(res, created, 201);
    } catch (err) {
      next(err);
    }
  },
);

export default router;
