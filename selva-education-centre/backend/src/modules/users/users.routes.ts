import { Router, Request, Response, NextFunction } from 'express';
import { AppLanguage, Prisma, UserAccountStatus, UserRole } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../../config/prisma';
import { AppError, sendSuccess } from '../../utils/apiResponse';
import { hashPassword } from '../../utils/password';
import { buildPaginationMeta, parsePagination } from '../../utils/pagination';
import { authenticate } from '../../middleware/authenticate';
import { authorizeRoles, getTeacherAssignedPairs } from '../../middleware/authorize';
import { validateBody } from '../../middleware/validate';
import { recordAuditLog } from '../audit/audit.service';
import {
  approveRegistrationApplication,
  blockEmailAddress,
  changeUserAccountStatus,
  decideProfileChangeRequest,
  getRegistrationApplicationDetail,
  listBlockedEmails,
  listProfileChangeRequests,
  listRegistrationApplications,
  rejectRegistrationApplication,
  unblockEmailAddress,
} from './adminRegistrations.service';
import {
  recordAdminUserChangesAndNotify,
  revokeAllUserSessions,
} from './userChangeAudit.service';
import {
  generateIndividualProfilePdf,
  generateStudentDirectoryPdf,
  generateTeacherDirectoryPdf,
} from './userDirectoryPdf.service';

const router = Router();
router.use(authenticate);

const createStudentSchema = z.object({
  username: z.string().trim().min(3).max(60).optional(),
  email: z.string().email().optional().or(z.literal('')),
  password: z.string().min(8).max(128),
  fullName: z.string().trim().min(2).max(120),
  phone: z.string().max(30).optional(),
  preferredLanguage: z.nativeEnum(AppLanguage).default(AppLanguage.EN),
  admissionNumber: z.string().trim().min(2).max(40).optional(),
  gradeId: z.string().min(1),
  dateOfBirth: z.string().datetime().optional(),
  guardianName: z.string().max(120).optional(),
  guardianPhone: z.string().max(30).optional(),
  address: z.string().max(255).optional(),
  subjectIds: z.array(z.string().min(1)).optional(),
});

const updateStudentSchema = z.object({
  firstName: z.string().trim().min(1).max(80).optional(),
  lastName: z.string().trim().min(1).max(80).optional(),
  fullName: z.string().trim().min(2).max(120).optional(),
  cityTown: z.string().trim().max(100).optional().nullable(),
  email: z.string().email().optional().nullable(),
  phone: z.string().max(30).optional().nullable(),
  preferredLanguage: z.nativeEnum(AppLanguage).optional(),
  gradeId: z.string().min(1).optional(),
  schoolName: z.string().max(180).optional().nullable(),
  guardianName: z.string().max(120).optional().nullable(),
  guardianPhone: z.string().max(30).optional().nullable(),
  emergencyContactName: z.string().max(120).optional().nullable(),
  emergencyContactPhone: z.string().max(30).optional().nullable(),
  address: z.string().max(255).optional().nullable(),
  subjectIds: z.array(z.string().min(1)).optional(),
  reason: z.string().max(500).optional(),
});

const studentSubjectsSchema = z.object({
  subjectIds: z.array(z.string().min(1)),
  reason: z.string().max(500).optional(),
});

async function syncStudentSubjectsTx(
  tx: Prisma.TransactionClient,
  studentId: string,
  gradeId: string,
  subjectIds: string[],
  actorUserId: string,
) {
  const uniqueSubjectIds = [...new Set(subjectIds)];

  if (uniqueSubjectIds.length > 0) {
    const offered = await tx.gradeSubject.findMany({
      where: { gradeId, subjectId: { in: uniqueSubjectIds } },
      select: { subjectId: true },
    });
    const offeredSet = new Set(offered.map((o) => o.subjectId));
    const invalid = uniqueSubjectIds.filter((sid) => !offeredSet.has(sid));
    if (invalid.length > 0) {
      throw new AppError(400, 'VALIDATION_ERROR', 'One or more subjects are not offered for the selected grade', {
        invalidSubjectIds: invalid,
        gradeId,
      });
    }
  }

  // Deactivate registrations outside the new active set for this student
  await tx.studentSubject.updateMany({
    where: {
      studentId,
      isActive: true,
      ...(uniqueSubjectIds.length > 0
        ? {
            NOT: {
              gradeId,
              subjectId: { in: uniqueSubjectIds },
            },
          }
        : {}),
    },
    data: { isActive: false },
  });

  for (const subjectId of uniqueSubjectIds) {
    await tx.studentSubject.upsert({
      where: { studentId_gradeId_subjectId: { studentId, gradeId, subjectId } },
      update: { isActive: true, registeredByUserId: actorUserId },
      create: { studentId, gradeId, subjectId, isActive: true, registeredByUserId: actorUserId },
    });
  }
}

const createTeacherSchema = z.object({
  username: z.string().trim().min(3).max(60),
  email: z.string().email().optional().or(z.literal('')),
  password: z.string().min(8).max(128),
  fullName: z.string().trim().min(2).max(120),
  phone: z.string().max(30).optional(),
  preferredLanguage: z.nativeEnum(AppLanguage).default(AppLanguage.EN),
  employeeNumber: z.string().trim().min(2).max(40).optional(),
  qualification: z.string().max(160).optional(),
  bioEn: z.string().max(2000).optional(),
  bioTa: z.string().max(2000).optional(),
  assignments: z
    .array(
      z.object({
        gradeId: z.string().min(1),
        subjectId: z.string().min(1),
      }),
    )
    .optional(),
});

const updateTeacherSchema = z.object({
  firstName: z.string().trim().min(1).max(80).optional(),
  lastName: z.string().trim().min(1).max(80).optional(),
  fullName: z.string().trim().min(2).max(120).optional(),
  cityTown: z.string().trim().max(100).optional().nullable(),
  email: z.string().email().optional().nullable(),
  phone: z.string().max(30).optional().nullable(),
  preferredLanguage: z.nativeEnum(AppLanguage).optional(),
  address: z.string().max(255).optional().nullable(),
  teacherType: z.string().max(40).optional().nullable(),
  schoolName: z.string().max(180).optional().nullable(),
  employmentStatus: z.string().max(40).optional().nullable(),
  teachingExperience: z.string().max(40).optional().nullable(),
  qualification: z.string().max(160).optional().nullable(),
  educationalQualifications: z.string().max(1000).optional().nullable(),
  professionalQualifications: z.string().max(1000).optional().nullable(),
  monthlySalaryScale: z.string().max(120).optional().nullable(),
  bioEn: z.string().max(2000).optional().nullable(),
  bioTa: z.string().max(2000).optional().nullable(),
  reason: z.string().max(500).optional(),
});

const assignTeacherSchema = z.object({
  assignments: z.array(
    z.object({
      gradeId: z.string().min(1),
      subjectId: z.string().min(1),
    }),
  ),
  reason: z.string().max(500).optional(),
});

const statusSchema = z.object({
  isActive: z.boolean().optional(),
  accountStatus: z.nativeEnum(UserAccountStatus).optional(),
  reason: z.string().max(500).optional(),
});
const resetPwdSchema = z.object({ newPassword: z.string().min(8).max(128) });

// --- Students ---
router.get(
  '/students',
  authorizeRoles(UserRole.ADMIN, UserRole.TEACHER),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { page, limit, skip } = parsePagination(req.query as Record<string, unknown>);
      const gradeId = typeof req.query.gradeId === 'string' && req.query.gradeId ? req.query.gradeId : undefined;
      const subjectId = typeof req.query.subjectId === 'string' && req.query.subjectId ? req.query.subjectId : undefined;
      const academicYearId =
        typeof req.query.academicYearId === 'string' && req.query.academicYearId ? req.query.academicYearId : undefined;
      const accountStatusParam =
        typeof req.query.accountStatus === 'string' && req.query.accountStatus
          ? (req.query.accountStatus.toUpperCase() as UserAccountStatus)
          : undefined;
      const q = typeof req.query.q === 'string' ? req.query.q.trim() : undefined;

      let teacherPairs: Array<{ gradeId: string; subjectId: string }> = [];
      let allowedGradeIds: string[] | undefined;
      if (req.user!.role === UserRole.TEACHER) {
        teacherPairs = await getTeacherAssignedPairs(req.user!);
        allowedGradeIds = [...new Set(teacherPairs.map((a) => a.gradeId))];
        if (gradeId && !allowedGradeIds.includes(gradeId)) {
          throw new AppError(403, 'FORBIDDEN', 'You are not assigned to this grade');
        }
        if (subjectId && gradeId && !teacherPairs.some((p) => p.gradeId === gradeId && p.subjectId === subjectId)) {
          throw new AppError(403, 'FORBIDDEN', 'You are not assigned to this grade and subject');
        }
        if (teacherPairs.length === 0) {
          return sendSuccess(res, [], 200, buildPaginationMeta(page, limit, 0));
        }
      }

      const subjectFilter =
        req.user!.role === UserRole.TEACHER
          ? {
              studentSubjects: {
                some: {
                  isActive: true,
                  OR: teacherPairs
                    .filter((p) => (!gradeId || p.gradeId === gradeId) && (!subjectId || p.subjectId === subjectId))
                    .map((p) => ({ gradeId: p.gradeId, subjectId: p.subjectId })),
                },
              },
            }
          : subjectId
            ? { studentSubjects: { some: { isActive: true, subjectId } } }
            : {};

      const where: Prisma.StudentWhereInput = {
        ...(gradeId ? { gradeId } : allowedGradeIds ? { gradeId: { in: allowedGradeIds } } : {}),
        ...(academicYearId ? { academicYearId } : {}),
        ...(accountStatusParam ? { user: { accountStatus: accountStatusParam } } : {}),
        ...subjectFilter,
        ...(q
          ? {
              OR: [
                { admissionNumber: { contains: q } },
                { user: { fullName: { contains: q } } },
                { user: { username: { contains: q } } },
                { user: { email: { contains: q } } },
              ],
            }
          : {}),
      };

      const [items, total] = await Promise.all([
        prisma.student.findMany({
          where,
          skip,
          take: limit,
          orderBy: { createdAt: 'desc' },
          include: {
            user: {
              select: {
                id: true,
                username: true,
                email: true,
                fullName: true,
                phone: true,
                profileImageUrl: true,
                preferredLanguage: true,
                isActive: true,
                accountStatus: true,
                lastLoginAt: true,
                createdAt: true,
              },
            },
            grade: { select: { id: true, code: true, nameEn: true, nameTa: true } },
            studentSubjects: {
              where: { isActive: true },
              include: { subject: { select: { id: true, code: true, nameEn: true, nameTa: true } } },
            },
          },
        }),
        prisma.student.count({ where }),
      ]);

      sendSuccess(res, items, 200, buildPaginationMeta(page, limit, total));
    } catch (err) {
      next(err);
    }
  },
);

router.post(
  '/students',
  authorizeRoles(UserRole.ADMIN),
  validateBody(createStudentSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const data = req.body as z.infer<typeof createStudentSchema>;
      const passwordHash = await hashPassword(data.password);

      const created = await prisma.$transaction(async (tx) => {
        const year = new Date().getFullYear();
        const count = await tx.student.count();
        const seq = String(count + 1).padStart(4, '0');
        const admissionNumber = data.admissionNumber?.trim() || `SEC-${year}-${seq}`;
        const safeSlug = data.fullName.toLowerCase().replace(/[^a-z0-9]+/g, '.').replace(/^\.+|\.+$/g, '').slice(0, 24) || 'student';
        const username = data.username?.trim() || `${safeSlug}.${seq}`;

        const user = await tx.user.create({
          data: {
            username,
            email: data.email || null,
            passwordHash,
            fullName: data.fullName,
            phone: data.phone,
            role: UserRole.STUDENT,
            preferredLanguage: data.preferredLanguage,
            isActive: true,
            accountStatus: UserAccountStatus.ACTIVE,
            student: {
              create: {
                admissionNumber,
                gradeId: data.gradeId,
                dateOfBirth: data.dateOfBirth ? new Date(data.dateOfBirth) : null,
                guardianName: data.guardianName,
                guardianPhone: data.guardianPhone,
                address: data.address,
              },
            },
          },
          select: {
            id: true,
            username: true,
            email: true,
            fullName: true,
            role: true,
            student: { include: { grade: true } },
          },
        });

        if (user.student) {
          const initialSubjectIds =
            data.subjectIds !== undefined
              ? data.subjectIds
              : (await tx.gradeSubject.findMany({ where: { gradeId: data.gradeId }, select: { subjectId: true } })).map(
                  (gs) => gs.subjectId,
                );
          await syncStudentSubjectsTx(tx, user.student.id, data.gradeId, initialSubjectIds, req.user!.id);
          const regs = await tx.studentSubject.findMany({
            where: { studentId: user.student.id, gradeId: data.gradeId, isActive: true },
            include: { subject: true },
          });
          return {
            ...user,
            student: {
              ...user.student,
              studentSubjects: regs,
            },
          };
        }

        return user;
      });

      await recordAuditLog({
        actorUserId: req.user!.id,
        action: 'STUDENT_CREATED',
        entityType: 'Student',
        entityId: created.student?.id,
        details: { username: created.username, gradeId: data.gradeId },
        ipAddress: req.ip,
      });

      sendSuccess(res, created, 201);
    } catch (err) {
      next(err);
    }
  },
);

router.get('/students/:id', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const id = String(req.params.id);
    if (req.user!.role === UserRole.STUDENT && req.user!.studentId !== id) {
      throw new AppError(403, 'FORBIDDEN', 'Students can only access their own profile');
    }

    const student = await prisma.student.findUnique({
      where: { id },
      include: {
        user: {
          select: {
            id: true,
            username: true,
            email: true,
            fullName: true,
            phone: true,
            preferredLanguage: true,
            isActive: true,
            lastLoginAt: true,
          },
        },
        grade: true,
        studentSubjects: {
          where: { isActive: true },
          include: { subject: true },
        },
      },
    });
    if (!student) throw new AppError(404, 'NOT_FOUND', 'Student not found');

    if (req.user!.role === UserRole.TEACHER) {
      const assigned = await prisma.teacherAssignment.count({
        where: { teacherId: req.user!.teacherId, gradeId: student.gradeId },
      });
      if (assigned === 0) throw new AppError(403, 'FORBIDDEN', 'Not assigned to this student grade');
    }

    sendSuccess(res, student);
  } catch (err) {
    next(err);
  }
});

router.patch(
  '/students/:id',
  authorizeRoles(UserRole.ADMIN),
  validateBody(updateStudentSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const id = String(req.params.id);
      const body = req.body as z.infer<typeof updateStudentSchema>;
      const existing = await prisma.student.findUnique({
        where: { id },
        include: {
          user: true,
          grade: true,
          studentSubjects: { where: { isActive: true }, include: { subject: true } },
        },
      });
      if (!existing) throw new AppError(404, 'NOT_FOUND', 'Student not found');

      const computedFullName =
        body.fullName ??
        (body.firstName || body.lastName
          ? `${body.firstName ?? existing.user?.firstName ?? ''} ${body.lastName ?? existing.user?.lastName ?? ''}`.trim() ||
            undefined
          : undefined);

      const updated = await prisma.$transaction(async (tx) => {
        const effectiveGradeId = body.gradeId ?? existing.gradeId;
        await tx.student.update({
          where: { id },
          data: {
            ...(body.gradeId !== undefined ? { grade: { connect: { id: body.gradeId } } } : {}),
            ...(body.schoolName !== undefined ? { schoolName: body.schoolName } : {}),
            ...(body.guardianName !== undefined ? { guardianName: body.guardianName } : {}),
            ...(body.guardianPhone !== undefined ? { guardianPhone: body.guardianPhone } : {}),
            ...(body.emergencyContactName !== undefined
              ? { emergencyContactName: body.emergencyContactName }
              : {}),
            ...(body.emergencyContactPhone !== undefined
              ? { emergencyContactPhone: body.emergencyContactPhone }
              : {}),
            ...(body.address !== undefined ? { address: body.address } : {}),
            user: {
              update: {
                ...(body.firstName !== undefined ? { firstName: body.firstName } : {}),
                ...(body.lastName !== undefined ? { lastName: body.lastName } : {}),
                ...(computedFullName !== undefined ? { fullName: computedFullName } : {}),
                ...(body.cityTown !== undefined ? { cityTown: body.cityTown } : {}),
                ...(body.email !== undefined ? { email: body.email } : {}),
                ...(body.phone !== undefined ? { phone: body.phone } : {}),
                ...(body.preferredLanguage !== undefined ? { preferredLanguage: body.preferredLanguage } : {}),
              },
            },
          },
        });

        if (body.subjectIds !== undefined) {
          await syncStudentSubjectsTx(tx, id, effectiveGradeId, body.subjectIds, req.user!.id);
        } else if (body.gradeId && body.gradeId !== existing.gradeId) {
          await tx.studentSubject.updateMany({
            where: { studentId: id, gradeId: existing.gradeId, isActive: true },
            data: { isActive: false },
          });
        }

        return tx.student.findUniqueOrThrow({
          where: { id },
          include: {
            user: { select: { id: true, username: true, email: true, fullName: true, phone: true, isActive: true } },
            grade: true,
            studentSubjects: { where: { isActive: true }, include: { subject: true } },
          },
        });
      });

      await recordAdminUserChangesAndNotify({
        targetUserId: existing.userId,
        adminUserId: req.user!.id,
        adminName: req.user!.fullName,
        actionType: 'ADMIN_UPDATED_STUDENT',
        reason: body.reason,
        changes: [
          { field: 'fullName', label: 'Full Name', previousValue: existing.user?.fullName, newValue: updated.user.fullName },
          { field: 'email', label: 'Email', previousValue: existing.user?.email, newValue: updated.user.email },
          { field: 'phone', label: 'Phone', previousValue: existing.user?.phone, newValue: updated.user.phone },
          { field: 'grade', label: 'Grade', previousValue: existing.grade?.nameEn, newValue: updated.grade?.nameEn },
          { field: 'address', label: 'Address', previousValue: existing.address, newValue: updated.address },
          {
            field: 'subjects',
            label: 'Enrolled Subjects',
            previousValue: existing.studentSubjects?.map((s) => s.subject?.nameEn).filter(Boolean),
            newValue: updated.studentSubjects?.map((s) => s.subject?.nameEn).filter(Boolean),
          },
        ],
      });

      await recordAuditLog({
        actorUserId: req.user!.id,
        action: 'STUDENT_UPDATED',
        entityType: 'Student',
        entityId: id,
        ipAddress: req.ip,
      });

      sendSuccess(res, updated);
    } catch (err) {
      next(err);
    }
  },
);

router.patch(
  '/students/:id/status',
  authorizeRoles(UserRole.ADMIN),
  validateBody(statusSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const id = String(req.params.id);
      const body = req.body as z.infer<typeof statusSchema>;
      const student = await prisma.student.findUnique({ where: { id } });
      if (!student) throw new AppError(404, 'NOT_FOUND', 'Student not found');

      const nextStatus: UserAccountStatus =
        body.accountStatus ?? (body.isActive === false ? UserAccountStatus.DEACTIVATED : UserAccountStatus.ACTIVE);
      const nextIsActive = nextStatus === UserAccountStatus.ACTIVE;

      await prisma.user.update({
        where: { id: student.userId },
        data: { isActive: nextIsActive, accountStatus: nextStatus },
      });
      if (!nextIsActive) {
        await revokeAllUserSessions(student.userId);
      }
      await recordAdminUserChangesAndNotify({
        targetUserId: student.userId,
        adminUserId: req.user!.id,
        adminName: req.user!.fullName,
        actionType: `STUDENT_STATUS_${nextStatus}`,
        reason: body.reason,
        changes: [{ field: 'accountStatus', label: 'Account Status', newValue: nextStatus }],
      });
      await recordAuditLog({
        actorUserId: req.user!.id,
        action:
          nextStatus === UserAccountStatus.SUSPENDED
            ? 'STUDENT_SUSPENDED'
            : nextIsActive
              ? 'STUDENT_ACTIVATED'
              : 'STUDENT_DEACTIVATED',
        entityType: 'Student',
        entityId: id,
        details: { accountStatus: nextStatus },
        ipAddress: req.ip,
      });
      sendSuccess(res, { id, isActive: nextIsActive, accountStatus: nextStatus });
    } catch (err) {
      next(err);
    }
  },
);

router.post(
  '/students/promote',
  authorizeRoles(UserRole.ADMIN),
  validateBody(
    z.object({
      studentIds: z.array(z.string().min(1)).min(1).max(200),
      toGradeId: z.string().min(1),
      academicYearId: z.string().optional().nullable(),
      notes: z.string().max(255).optional(),
    }),
  ),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { studentIds, toGradeId, academicYearId, notes } = req.body as {
        studentIds: string[];
        toGradeId: string;
        academicYearId?: string | null;
        notes?: string;
      };
      const targetGrade = await prisma.grade.findUnique({ where: { id: toGradeId } });
      if (!targetGrade) throw new AppError(404, 'NOT_FOUND', 'Target grade not found');

      const students = await prisma.student.findMany({ where: { id: { in: studentIds } } });
      if (students.length === 0) throw new AppError(404, 'NOT_FOUND', 'No matching students found');

      await prisma.$transaction(async (tx) => {
        for (const st of students) {
          if (st.gradeId === toGradeId) continue;
          await tx.studentEnrollmentHistory.create({
            data: {
              studentId: st.id,
              fromGradeId: st.gradeId,
              toGradeId,
              academicYearId: academicYearId ?? null,
              promotedByUserId: req.user!.id,
              notes: notes ?? null,
            },
          });
          await tx.student.update({
            where: { id: st.id },
            data: { gradeId: toGradeId },
          });
        }
      });

      await recordAuditLog({
        actorUserId: req.user!.id,
        action: 'STUDENTS_PROMOTED',
        entityType: 'Grade',
        entityId: toGradeId,
        details: { studentIds, count: students.length, academicYearId },
        ipAddress: req.ip,
      });

      sendSuccess(res, { promotedCount: students.length, toGradeId, toGradeName: targetGrade.nameEn });
    } catch (err) {
      next(err);
    }
  },
);

router.get('/students/:id/enrollment-history', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const id = String(req.params.id);
    if (req.user!.role === UserRole.STUDENT && req.user!.studentId !== id) {
      throw new AppError(403, 'FORBIDDEN', 'You can only view your own enrollment history');
    }
    const history = await prisma.studentEnrollmentHistory.findMany({
      where: { studentId: id },
      orderBy: { promotedAt: 'desc' },
    });
    sendSuccess(res, history);
  } catch (err) {
    next(err);
  }
});

router.post(
  '/students/:id/reset-password',
  authorizeRoles(UserRole.ADMIN),
  validateBody(resetPwdSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const id = String(req.params.id);
      const { newPassword } = req.body as z.infer<typeof resetPwdSchema>;
      const student = await prisma.student.findUnique({ where: { id } });
      if (!student) throw new AppError(404, 'NOT_FOUND', 'Student not found');

      const passwordHash = await hashPassword(newPassword);
      await prisma.$transaction([
        prisma.user.update({ where: { id: student.userId }, data: { passwordHash, failedLoginCount: 0, lockedUntil: null } }),
        prisma.refreshToken.updateMany({ where: { userId: student.userId, revokedAt: null }, data: { revokedAt: new Date() } }),
      ]);
      await recordAuditLog({
        actorUserId: req.user!.id,
        action: 'ADMIN_RESET_USER_PASSWORD',
        entityType: 'Student',
        entityId: id,
        ipAddress: req.ip,
      });
      sendSuccess(res, { reset: true });
    } catch (err) {
      next(err);
    }
  },
);

router.get('/students/:id/subjects', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const id = String(req.params.id);
    if (req.user!.role === UserRole.STUDENT && req.user!.studentId !== id) {
      throw new AppError(403, 'FORBIDDEN', 'Students can only view their own registered subjects');
    }

    const student = await prisma.student.findUnique({ where: { id }, select: { id: true, gradeId: true } });
    if (!student) throw new AppError(404, 'NOT_FOUND', 'Student not found');

    if (req.user!.role === UserRole.TEACHER) {
      const assigned = await prisma.teacherAssignment.count({
        where: { teacherId: req.user!.teacherId, gradeId: student.gradeId },
      });
      if (assigned === 0) throw new AppError(403, 'FORBIDDEN', 'Not assigned to this student grade');
    }

    const regs = await prisma.studentSubject.findMany({
      where: { studentId: id, gradeId: student.gradeId, isActive: true },
      include: { subject: true },
      orderBy: { subject: { code: 'asc' } },
    });

    sendSuccess(res, {
      studentId: student.id,
      gradeId: student.gradeId,
      subjects: regs.map((r) => r.subject),
    });
  } catch (err) {
    next(err);
  }
});

router.put(
  '/students/:id/subjects',
  authorizeRoles(UserRole.ADMIN),
  validateBody(studentSubjectsSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const id = String(req.params.id);
      const { subjectIds, reason } = req.body as z.infer<typeof studentSubjectsSchema>;
      const student = await prisma.student.findUnique({
        where: { id },
        select: { id: true, userId: true, gradeId: true },
      });
      if (!student) throw new AppError(404, 'NOT_FOUND', 'Student not found');

      const regs = await prisma.$transaction(async (tx) => {
        await syncStudentSubjectsTx(tx, student.id, student.gradeId, subjectIds, req.user!.id);
        return tx.studentSubject.findMany({
          where: { studentId: student.id, gradeId: student.gradeId, isActive: true },
          include: { subject: true },
          orderBy: { subject: { code: 'asc' } },
        });
      });

      if (student.userId) {
        await recordAdminUserChangesAndNotify({
          targetUserId: student.userId,
          adminUserId: req.user!.id,
          adminName: req.user!.fullName,
          actionType: 'STUDENT_SUBJECTS_UPDATED',
          reason,
          changes: [
            {
              field: 'subjects',
              label: 'Enrolled Subjects',
              newValue: regs.map((r) => r.subject.nameEn),
            },
          ],
        });
      }

      await recordAuditLog({
        actorUserId: req.user!.id,
        action: 'STUDENT_SUBJECTS_UPDATED',
        entityType: 'Student',
        entityId: student.id,
        details: { gradeId: student.gradeId, subjectIds: regs.map((r) => r.subjectId) },
        ipAddress: req.ip,
      });

      sendSuccess(res, {
        studentId: student.id,
        gradeId: student.gradeId,
        subjects: regs.map((r) => r.subject),
      });
    } catch (err) {
      next(err);
    }
  },
);

// --- Teachers ---
router.get('/teachers', authorizeRoles(UserRole.ADMIN), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { page, limit, skip } = parsePagination(req.query as Record<string, unknown>);
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : undefined;
    const gradeId = typeof req.query.gradeId === 'string' && req.query.gradeId ? req.query.gradeId : undefined;
    const subjectId = typeof req.query.subjectId === 'string' && req.query.subjectId ? req.query.subjectId : undefined;
    const employmentStatus =
      typeof req.query.employmentStatus === 'string' && req.query.employmentStatus
        ? req.query.employmentStatus.trim().toUpperCase()
        : undefined;
    const accountStatusParam =
      typeof req.query.accountStatus === 'string' && req.query.accountStatus
        ? (req.query.accountStatus.toUpperCase() as UserAccountStatus)
        : undefined;

    const where: Prisma.TeacherWhereInput = {
      ...(employmentStatus ? { employmentStatus } : {}),
      ...(accountStatusParam ? { user: { accountStatus: accountStatusParam } } : {}),
      ...(gradeId || subjectId
        ? {
            teacherAssignments: {
              some: {
                ...(gradeId ? { gradeId } : {}),
                ...(subjectId ? { subjectId } : {}),
              },
            },
          }
        : {}),
      ...(q
        ? {
            OR: [
              { employeeNumber: { contains: q } },
              { user: { fullName: { contains: q } } },
              { user: { username: { contains: q } } },
              { user: { email: { contains: q } } },
            ],
          }
        : {}),
    };

    const [items, total] = await Promise.all([
      prisma.teacher.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: {
          user: {
            select: {
              id: true,
              username: true,
              email: true,
              fullName: true,
              phone: true,
              profileImageUrl: true,
              preferredLanguage: true,
              isActive: true,
              accountStatus: true,
              lastLoginAt: true,
              createdAt: true,
            },
          },
          teacherAssignments: {
            include: { grade: true, subject: true },
          },
        },
      }),
      prisma.teacher.count({ where }),
    ]);
    sendSuccess(res, items, 200, buildPaginationMeta(page, limit, total));
  } catch (err) {
    next(err);
  }
});

router.get('/teachers/:id', authorizeRoles(UserRole.ADMIN), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const id = String(req.params.id);
    const teacher = await prisma.teacher.findUnique({
      where: { id },
      include: {
        user: {
          select: {
            id: true,
            username: true,
            email: true,
            firstName: true,
            lastName: true,
            fullName: true,
            phone: true,
            gender: true,
            cityTown: true,
            profileImageUrl: true,
            preferredLanguage: true,
            isActive: true,
            accountStatus: true,
            emailVerifiedAt: true,
            lastLoginAt: true,
            createdAt: true,
          },
        },
        teacherAssignments: {
          include: { grade: true, subject: true },
        },
      },
    });
    if (!teacher) throw new AppError(404, 'NOT_FOUND', 'Teacher not found');
    sendSuccess(res, teacher);
  } catch (err) {
    next(err);
  }
});

// --- Directory & Individual Profile PDF Export (Admin Only — Never Includes Secrets) ---
router.get('/export/pdf', authorizeRoles(UserRole.ADMIN), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const role = String(req.query.role || 'STUDENT').toUpperCase();
    const studentId = typeof req.query.studentId === 'string' && req.query.studentId ? req.query.studentId : undefined;
    const teacherId = typeof req.query.teacherId === 'string' && req.query.teacherId ? req.query.teacherId : undefined;
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : undefined;
    const gradeId = typeof req.query.gradeId === 'string' && req.query.gradeId ? req.query.gradeId : undefined;
    const subjectId = typeof req.query.subjectId === 'string' && req.query.subjectId ? req.query.subjectId : undefined;
    const academicYearId =
      typeof req.query.academicYearId === 'string' && req.query.academicYearId ? req.query.academicYearId : undefined;
    const employmentStatus =
      typeof req.query.employmentStatus === 'string' && req.query.employmentStatus
        ? req.query.employmentStatus.trim().toUpperCase()
        : undefined;
    const accountStatusParam =
      typeof req.query.accountStatus === 'string' && req.query.accountStatus
        ? (req.query.accountStatus.toUpperCase() as UserAccountStatus)
        : undefined;

    if (studentId) {
      const s = await prisma.student.findUnique({
        where: { id: studentId },
        include: {
          user: {
            select: {
              username: true,
              email: true,
              fullName: true,
              phone: true,
              accountStatus: true,
              createdAt: true,
            },
          },
          grade: { select: { nameEn: true } },
          studentSubjects: { where: { isActive: true }, include: { subject: { select: { nameEn: true } } } },
        },
      });
      if (!s) throw new AppError(404, 'NOT_FOUND', 'Student not found');
      const pdf = await generateIndividualProfilePdf('STUDENT', {
        fullName: s.user.fullName,
        admissionNumber: s.admissionNumber,
        username: s.user.username,
        gradeName: s.grade?.nameEn ?? '—',
        subjects: s.studentSubjects.map((x) => x.subject.nameEn),
        accountStatus: s.user.accountStatus,
        email: s.user.email,
        phone: s.user.phone,
        schoolName: s.schoolName,
        dateOfBirth: s.dateOfBirth ? s.dateOfBirth.toISOString().slice(0, 10) : null,
        address: s.address,
        guardianName: s.guardianName,
        guardianPhone: s.guardianPhone,
        emergencyContactName: s.emergencyContactName,
        emergencyContactPhone: s.emergencyContactPhone,
        academicYear: s.academicYearId ?? null,
        registeredAt: s.user.createdAt.toISOString().slice(0, 10),
      });
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="student-${s.admissionNumber}.pdf"`);
      return res.send(pdf);
    }

    if (teacherId) {
      const t = await prisma.teacher.findUnique({
        where: { id: teacherId },
        include: {
          user: {
            select: {
              username: true,
              email: true,
              fullName: true,
              phone: true,
              accountStatus: true,
              createdAt: true,
            },
          },
          teacherAssignments: { include: { grade: { select: { nameEn: true } }, subject: { select: { nameEn: true } } } },
        },
      });
      if (!t) throw new AppError(404, 'NOT_FOUND', 'Teacher not found');
      const pdf = await generateIndividualProfilePdf('TEACHER', {
        fullName: t.user.fullName,
        employeeNumber: t.employeeNumber,
        username: t.user.username,
        subjects: [...new Set(t.teacherAssignments.map((a) => a.subject.nameEn))],
        grades: [...new Set(t.teacherAssignments.map((a) => a.grade.nameEn))],
        accountStatus: t.user.accountStatus,
        email: t.user.email,
        phone: t.user.phone,
        address: t.address,
        teacherType: t.teacherType,
        schoolName: t.schoolName,
        employmentStatus: t.employmentStatus,
        teachingExperience: t.teachingExperience,
        qualification: t.qualification || t.educationalQualifications,
        registeredAt: t.user.createdAt.toISOString().slice(0, 10),
      });
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="teacher-${t.employeeNumber}.pdf"`);
      return res.send(pdf);
    }

    const filterTags: string[] = [];
    if (q) filterTags.push(`Search: "${q}"`);
    if (accountStatusParam) filterTags.push(`Status: ${accountStatusParam}`);
    if (employmentStatus) filterTags.push(`Employment: ${employmentStatus}`);

    if (role === 'TEACHER') {
      const where: Prisma.TeacherWhereInput = {
        ...(employmentStatus ? { employmentStatus } : {}),
        ...(accountStatusParam ? { user: { accountStatus: accountStatusParam } } : {}),
        ...(gradeId || subjectId
          ? {
              teacherAssignments: {
                some: {
                  ...(gradeId ? { gradeId } : {}),
                  ...(subjectId ? { subjectId } : {}),
                },
              },
            }
          : {}),
        ...(q
          ? {
              OR: [
                { employeeNumber: { contains: q } },
                { user: { fullName: { contains: q } } },
                { user: { username: { contains: q } } },
                { user: { email: { contains: q } } },
              ],
            }
          : {}),
      };
      const teachers = await prisma.teacher.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        take: 500,
        include: {
          user: { select: { username: true, fullName: true, accountStatus: true } },
          teacherAssignments: { include: { grade: { select: { nameEn: true } }, subject: { select: { nameEn: true } } } },
        },
      });
      const pdf = await generateTeacherDirectoryPdf(
        teachers.map((t) => ({
          fullName: t.user.fullName,
          employeeNumber: t.employeeNumber,
          username: t.user.username,
          subjects: [...new Set(t.teacherAssignments.map((a) => a.subject.nameEn))],
          grades: [...new Set(t.teacherAssignments.map((a) => a.grade.nameEn))],
          accountStatus: t.user.accountStatus,
        })),
        filterTags.length ? `Filtered Teachers (${filterTags.join(', ')})` : 'All Teachers',
      );
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', 'attachment; filename="selva-teachers-directory.pdf"');
      return res.send(pdf);
    }

    const where: Prisma.StudentWhereInput = {
      ...(gradeId ? { gradeId } : {}),
      ...(academicYearId ? { academicYearId } : {}),
      ...(accountStatusParam ? { user: { accountStatus: accountStatusParam } } : {}),
      ...(subjectId ? { studentSubjects: { some: { isActive: true, subjectId } } } : {}),
      ...(q
        ? {
            OR: [
              { admissionNumber: { contains: q } },
              { user: { fullName: { contains: q } } },
              { user: { username: { contains: q } } },
              { user: { email: { contains: q } } },
            ],
          }
        : {}),
    };
    const students = await prisma.student.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: 500,
      include: {
        user: { select: { username: true, fullName: true, accountStatus: true } },
        grade: { select: { nameEn: true } },
        studentSubjects: { where: { isActive: true }, include: { subject: { select: { nameEn: true } } } },
      },
    });
    const pdf = await generateStudentDirectoryPdf(
      students.map((s) => ({
        fullName: s.user.fullName,
        admissionNumber: s.admissionNumber,
        username: s.user.username,
        gradeName: s.grade?.nameEn ?? '—',
        subjects: s.studentSubjects.map((x) => x.subject.nameEn),
        accountStatus: s.user.accountStatus,
      })),
      filterTags.length ? `Filtered Students (${filterTags.join(', ')})` : 'All Students',
    );
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', 'attachment; filename="selva-students-directory.pdf"');
    return res.send(pdf);
  } catch (err) {
    next(err);
  }
});

router.post(
  '/teachers',
  authorizeRoles(UserRole.ADMIN),
  validateBody(createTeacherSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const data = req.body as z.infer<typeof createTeacherSchema>;
      const passwordHash = await hashPassword(data.password);
      const year = new Date().getFullYear();
      const teacherCount =
        typeof prisma.teacher.count === 'function' ? await prisma.teacher.count() : 0;
      const employeeNumber =
        data.employeeNumber?.trim() || `TCH-${year}-${String(teacherCount + 1).padStart(4, '0')}`;

      const created = await prisma.user.create({
        data: {
          username: data.username,
          email: data.email || null,
          emailVerifiedAt: data.email ? new Date() : null,
          passwordHash,
          fullName: data.fullName,
          phone: data.phone,
          role: UserRole.TEACHER,
          preferredLanguage: data.preferredLanguage,
          isActive: true,
          accountStatus: UserAccountStatus.ACTIVE,
          teacher: {
            create: {
              employeeNumber,
              qualification: data.qualification,
              bioEn: data.bioEn,
              bioTa: data.bioTa,
              ...(data.assignments && data.assignments.length > 0
                ? {
                    teacherAssignments: {
                      create: data.assignments.map((a) => ({
                        gradeId: a.gradeId,
                        subjectId: a.subjectId,
                      })),
                    },
                  }
                : {}),
            },
          },
        },
        select: {
          id: true,
          username: true,
          email: true,
          fullName: true,
          role: true,
          accountStatus: true,
          teacher: {
            include: {
              teacherAssignments: { include: { grade: true, subject: true } },
            },
          },
        },
      });
      await recordAuditLog({
        actorUserId: req.user!.id,
        action: 'TEACHER_CREATED',
        entityType: 'Teacher',
        entityId: created.teacher?.id,
        ipAddress: req.ip,
      });
      sendSuccess(res, created, 201);
    } catch (err) {
      next(err);
    }
  },
);

router.patch(
  '/teachers/:id',
  authorizeRoles(UserRole.ADMIN),
  validateBody(updateTeacherSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const id = String(req.params.id);
      const body = req.body as z.infer<typeof updateTeacherSchema>;
      const existing =
        typeof prisma.teacher.findUnique === 'function'
          ? await prisma.teacher.findUnique({ where: { id }, include: { user: true } })
          : null;
      const computedFullName =
        body.fullName ??
        (body.firstName || body.lastName
          ? `${body.firstName ?? existing?.user?.firstName ?? ''} ${body.lastName ?? existing?.user?.lastName ?? ''}`.trim() ||
            undefined
          : undefined);

      const updated = await prisma.teacher.update({
        where: { id },
        data: {
          ...(body.address !== undefined ? { address: body.address } : {}),
          ...(body.teacherType !== undefined ? { teacherType: body.teacherType } : {}),
          ...(body.schoolName !== undefined ? { schoolName: body.schoolName } : {}),
          ...(body.employmentStatus !== undefined ? { employmentStatus: body.employmentStatus } : {}),
          ...(body.teachingExperience !== undefined ? { teachingExperience: body.teachingExperience } : {}),
          ...(body.qualification !== undefined ? { qualification: body.qualification } : {}),
          ...(body.educationalQualifications !== undefined
            ? { educationalQualifications: body.educationalQualifications }
            : {}),
          ...(body.professionalQualifications !== undefined
            ? { professionalQualifications: body.professionalQualifications }
            : {}),
          ...(body.monthlySalaryScale !== undefined ? { monthlySalaryScale: body.monthlySalaryScale } : {}),
          ...(body.bioEn !== undefined ? { bioEn: body.bioEn } : {}),
          ...(body.bioTa !== undefined ? { bioTa: body.bioTa } : {}),
          user: {
            update: {
              ...(body.firstName !== undefined ? { firstName: body.firstName } : {}),
              ...(body.lastName !== undefined ? { lastName: body.lastName } : {}),
              ...(computedFullName !== undefined ? { fullName: computedFullName } : {}),
              ...(body.cityTown !== undefined ? { cityTown: body.cityTown } : {}),
              ...(body.email !== undefined ? { email: body.email } : {}),
              ...(body.phone !== undefined ? { phone: body.phone } : {}),
              ...(body.preferredLanguage !== undefined ? { preferredLanguage: body.preferredLanguage } : {}),
            },
          },
        },
        include: {
          user: { select: { id: true, username: true, email: true, fullName: true, phone: true, isActive: true } },
          teacherAssignments: { include: { grade: true, subject: true } },
        },
      });
      if (updated.user?.id) {
        await recordAdminUserChangesAndNotify({
          targetUserId: updated.user.id,
          adminUserId: req.user!.id,
          adminName: req.user!.fullName,
          actionType: 'ADMIN_UPDATED_TEACHER',
          reason: body.reason,
          changes: [
            { field: 'fullName', label: 'Full Name', previousValue: existing?.user?.fullName, newValue: updated.user.fullName },
            { field: 'email', label: 'Email', previousValue: existing?.user?.email, newValue: updated.user.email },
            { field: 'phone', label: 'Phone', previousValue: existing?.user?.phone, newValue: updated.user.phone },
            { field: 'qualification', label: 'Qualification', previousValue: existing?.qualification, newValue: updated.qualification },
            { field: 'monthlySalaryScale', label: 'Salary Scale', previousValue: existing?.monthlySalaryScale, newValue: updated.monthlySalaryScale },
          ],
        });
      }
      await recordAuditLog({
        actorUserId: req.user!.id,
        action: 'TEACHER_UPDATED',
        entityType: 'Teacher',
        entityId: id,
        ipAddress: req.ip,
      });
      sendSuccess(res, updated);
    } catch (err) {
      next(err);
    }
  },
);

router.patch(
  '/teachers/:id/status',
  authorizeRoles(UserRole.ADMIN),
  validateBody(statusSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const id = String(req.params.id);
      const body = req.body as z.infer<typeof statusSchema>;
      const teacher = await prisma.teacher.findUnique({ where: { id } });
      if (!teacher) throw new AppError(404, 'NOT_FOUND', 'Teacher not found');
      const nextStatus: UserAccountStatus =
        body.accountStatus ?? (body.isActive === false ? UserAccountStatus.DEACTIVATED : UserAccountStatus.ACTIVE);
      const nextIsActive = nextStatus === UserAccountStatus.ACTIVE;
      await prisma.user.update({
        where: { id: teacher.userId },
        data: { isActive: nextIsActive, accountStatus: nextStatus },
      });
      if (!nextIsActive) {
        await revokeAllUserSessions(teacher.userId);
      }
      await recordAdminUserChangesAndNotify({
        targetUserId: teacher.userId,
        adminUserId: req.user!.id,
        adminName: req.user!.fullName,
        actionType: `TEACHER_STATUS_${nextStatus}`,
        reason: body.reason,
        changes: [{ field: 'accountStatus', label: 'Account Status', newValue: nextStatus }],
      });
      await recordAuditLog({
        actorUserId: req.user!.id,
        action:
          nextStatus === UserAccountStatus.SUSPENDED
            ? 'TEACHER_SUSPENDED'
            : nextIsActive
              ? 'TEACHER_ACTIVATED'
              : 'TEACHER_DEACTIVATED',
        entityType: 'Teacher',
        entityId: id,
        details: { accountStatus: nextStatus },
        ipAddress: req.ip,
      });
      sendSuccess(res, { id, isActive: nextIsActive, accountStatus: nextStatus });
    } catch (err) {
      next(err);
    }
  },
);

router.put(
  '/teachers/:id/assignments',
  authorizeRoles(UserRole.ADMIN),
  validateBody(assignTeacherSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const id = String(req.params.id);
      const { assignments, reason } = req.body as z.infer<typeof assignTeacherSchema>;

      const teacher = await prisma.teacher.findUnique({ where: { id } });
      if (!teacher) throw new AppError(404, 'NOT_FOUND', 'Teacher not found');

      await prisma.$transaction([
        prisma.teacherAssignment.deleteMany({ where: { teacherId: id } }),
        prisma.teacherAssignment.createMany({
          data: assignments.map((a) => ({
            teacherId: id,
            gradeId: a.gradeId,
            subjectId: a.subjectId,
          })),
          skipDuplicates: true,
        }),
      ]);

      const updated = await prisma.teacherAssignment.findMany({
        where: { teacherId: id },
        include: { grade: true, subject: true },
      });

      if (teacher.userId) {
        await recordAdminUserChangesAndNotify({
          targetUserId: teacher.userId,
          adminUserId: req.user!.id,
          adminName: req.user!.fullName,
          actionType: 'TEACHER_ASSIGNMENTS_UPDATED',
          reason,
          changes: [
            {
              field: 'teacherAssignments',
              label: 'Teaching Assignments',
              newValue: updated.map((u) => `${u.grade?.nameEn ?? u.gradeId} · ${u.subject?.nameEn ?? u.subjectId}`),
            },
          ],
        });
      }

      await recordAuditLog({
        actorUserId: req.user!.id,
        action: 'TEACHER_ASSIGNMENTS_UPDATED',
        entityType: 'Teacher',
        entityId: id,
        details: { count: updated.length },
        ipAddress: req.ip,
      });

      sendSuccess(res, updated);
    } catch (err) {
      next(err);
    }
  },
);

// =========================================================================
// ADMIN REGISTRATION MANAGEMENT, EMAIL BLOCKING, CHANGE REQUESTS & AUDIT
// =========================================================================

const approveApplicationSchema = z.object({
  comment: z.string().trim().max(1000).optional(),
  notes: z.string().trim().max(1000).optional(),
});

const rejectApplicationSchema = z.object({
  reason: z.string().trim().min(3, 'Rejection reason is required').max(1000),
  fieldsToCorrect: z.array(z.string().trim().min(1).max(80)).max(25).optional(),
  actionType: z.enum(['REJECT', 'REQUEST_CORRECTION']).optional(),
});

const blockEmailSchema = z.object({
  email: z.string().trim().email('Enter a valid email address').max(160),
  reason: z.string().trim().min(3, 'Enter a reason for blocking this email').max(1000),
});

const unblockEmailSchema = z.object({
  reason: z.string().trim().max(1000).optional(),
});

const unifiedStatusSchema = z.object({
  status: z.enum(['ACTIVE', 'DEACTIVATED', 'SUSPENDED']),
  reason: z.string().trim().max(1000).optional(),
});

const changeRequestDecisionSchema = z.object({
  decision: z.enum(['APPROVE', 'REJECT']),
  comment: z.string().trim().max(1000).optional(),
});

router.get(
  '/registrations',
  authorizeRoles(UserRole.ADMIN),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await listRegistrationApplications(req.query as Record<string, unknown>);
      sendSuccess(res, { items: result.items, counts: result.counts }, 200, result.meta);
    } catch (err) {
      next(err);
    }
  },
);

router.get(
  '/registrations/:applicationId',
  authorizeRoles(UserRole.ADMIN),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const detail = await getRegistrationApplicationDetail(String(req.params.applicationId));
      sendSuccess(res, detail);
    } catch (err) {
      next(err);
    }
  },
);

router.post(
  '/registrations/:applicationId/approve',
  authorizeRoles(UserRole.ADMIN),
  validateBody(approveApplicationSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { comment, notes } = req.body as z.infer<typeof approveApplicationSchema>;
      const approved = await approveRegistrationApplication(
        String(req.params.applicationId),
        { id: req.user!.id, fullName: req.user!.fullName },
        comment ?? notes,
        req.ip,
      );
      sendSuccess(res, approved);
    } catch (err) {
      next(err);
    }
  },
);

router.post(
  '/registrations/:applicationId/reject',
  authorizeRoles(UserRole.ADMIN),
  validateBody(rejectApplicationSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const body = req.body as z.infer<typeof rejectApplicationSchema>;
      const rejected = await rejectRegistrationApplication(
        String(req.params.applicationId),
        { id: req.user!.id, fullName: req.user!.fullName },
        body,
        req.ip,
      );
      sendSuccess(res, rejected);
    } catch (err) {
      next(err);
    }
  },
);

router.get(
  '/email-blocks',
  authorizeRoles(UserRole.ADMIN),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const onlyActive = req.query.activeOnly === 'true';
      const items = await listBlockedEmails(onlyActive);
      sendSuccess(res, items);
    } catch (err) {
      next(err);
    }
  },
);

router.post(
  '/email-blocks',
  authorizeRoles(UserRole.ADMIN),
  validateBody(blockEmailSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const body = req.body as z.infer<typeof blockEmailSchema>;
      const blocked = await blockEmailAddress(
        { id: req.user!.id, fullName: req.user!.fullName },
        body,
        req.ip,
      );
      sendSuccess(res, blocked, 201);
    } catch (err) {
      next(err);
    }
  },
);

router.post(
  '/email-blocks/:id/unblock',
  authorizeRoles(UserRole.ADMIN),
  validateBody(unblockEmailSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { reason } = req.body as z.infer<typeof unblockEmailSchema>;
      const unblocked = await unblockEmailAddress(
        { id: req.user!.id, fullName: req.user!.fullName },
        String(req.params.id),
        reason,
        req.ip,
      );
      sendSuccess(res, unblocked);
    } catch (err) {
      next(err);
    }
  },
);

router.patch(
  '/:userId/account-status',
  authorizeRoles(UserRole.ADMIN),
  validateBody(unifiedStatusSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const body = req.body as z.infer<typeof unifiedStatusSchema>;
      const result = await changeUserAccountStatus(
        String(req.params.userId),
        { id: req.user!.id, fullName: req.user!.fullName },
        body,
        req.ip,
      );
      sendSuccess(res, result);
    } catch (err) {
      next(err);
    }
  },
);

router.get(
  '/change-requests',
  authorizeRoles(UserRole.ADMIN),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const items = await listProfileChangeRequests(req.query as Record<string, unknown>);
      sendSuccess(res, items);
    } catch (err) {
      next(err);
    }
  },
);

router.post(
  '/change-requests/:id/decision',
  authorizeRoles(UserRole.ADMIN),
  validateBody(changeRequestDecisionSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const body = req.body as z.infer<typeof changeRequestDecisionSchema>;
      const decided = await decideProfileChangeRequest(
        String(req.params.id),
        { id: req.user!.id, fullName: req.user!.fullName },
        body,
        req.ip,
      );
      sendSuccess(res, decided);
    } catch (err) {
      next(err);
    }
  },
);

router.get(
  '/:userId/audit-history',
  authorizeRoles(UserRole.ADMIN),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const logs = await prisma.adminUserChangeLog.findMany({
        where: { targetUserId: String(req.params.userId) },
        orderBy: { createdAt: 'desc' },
        take: 100,
        include: {
          adminUser: { select: { id: true, fullName: true, username: true } },
        },
      });
      sendSuccess(res, logs);
    } catch (err) {
      next(err);
    }
  },
);

export default router;
