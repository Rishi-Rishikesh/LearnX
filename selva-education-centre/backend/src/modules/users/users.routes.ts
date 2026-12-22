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
  fullName: z.string().trim().min(2).max(120).optional(),
  email: z.string().email().optional().nullable(),
  phone: z.string().max(30).optional().nullable(),
  preferredLanguage: z.nativeEnum(AppLanguage).optional(),
  gradeId: z.string().min(1).optional(),
  guardianName: z.string().max(120).optional().nullable(),
  guardianPhone: z.string().max(30).optional().nullable(),
  address: z.string().max(255).optional().nullable(),
  subjectIds: z.array(z.string().min(1)).optional(),
});

const studentSubjectsSchema = z.object({
  subjectIds: z.array(z.string().min(1)),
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
  employeeNumber: z.string().trim().min(2).max(40),
  qualification: z.string().max(160).optional(),
  bioEn: z.string().max(2000).optional(),
  bioTa: z.string().max(2000).optional(),
});

const updateTeacherSchema = z.object({
  fullName: z.string().trim().min(2).max(120).optional(),
  email: z.string().email().optional().nullable(),
  phone: z.string().max(30).optional().nullable(),
  preferredLanguage: z.nativeEnum(AppLanguage).optional(),
  qualification: z.string().max(160).optional().nullable(),
  bioEn: z.string().max(2000).optional().nullable(),
  bioTa: z.string().max(2000).optional().nullable(),
});

const assignTeacherSchema = z.object({
  assignments: z.array(
    z.object({
      gradeId: z.string().min(1),
      subjectId: z.string().min(1),
    }),
  ),
});

const statusSchema = z.object({ isActive: z.boolean() });
const resetPwdSchema = z.object({ newPassword: z.string().min(8).max(128) });

// --- Students ---
router.get(
  '/students',
  authorizeRoles(UserRole.ADMIN, UserRole.TEACHER),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { page, limit, skip } = parsePagination(req.query as Record<string, unknown>);
      const gradeId = typeof req.query.gradeId === 'string' ? req.query.gradeId : undefined;
      const subjectId = typeof req.query.subjectId === 'string' ? req.query.subjectId : undefined;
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
        ...subjectFilter,
        ...(q
          ? {
              OR: [
                { admissionNumber: { contains: q } },
                { user: { fullName: { contains: q } } },
                { user: { username: { contains: q } } },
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
                preferredLanguage: true,
                isActive: true,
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
      const existing = await prisma.student.findUnique({ where: { id } });
      if (!existing) throw new AppError(404, 'NOT_FOUND', 'Student not found');

      const updated = await prisma.$transaction(async (tx) => {
        const effectiveGradeId = body.gradeId ?? existing.gradeId;
        await tx.student.update({
          where: { id },
          data: {
            ...(body.gradeId !== undefined ? { grade: { connect: { id: body.gradeId } } } : {}),
            ...(body.guardianName !== undefined ? { guardianName: body.guardianName } : {}),
            ...(body.guardianPhone !== undefined ? { guardianPhone: body.guardianPhone } : {}),
            ...(body.address !== undefined ? { address: body.address } : {}),
            user: {
              update: {
                ...(body.fullName !== undefined ? { fullName: body.fullName } : {}),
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
  validateBody(
    z.object({
      isActive: z.boolean().optional(),
      accountStatus: z.nativeEnum(UserAccountStatus).optional(),
    }),
  ),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const id = String(req.params.id);
      const body = req.body as { isActive?: boolean; accountStatus?: UserAccountStatus };
      const student = await prisma.student.findUnique({ where: { id } });
      if (!student) throw new AppError(404, 'NOT_FOUND', 'Student not found');

      const nextStatus: UserAccountStatus =
        body.accountStatus ?? (body.isActive === false ? UserAccountStatus.INACTIVE : UserAccountStatus.ACTIVE);
      const nextIsActive = nextStatus === UserAccountStatus.ACTIVE;

      await prisma.user.update({
        where: { id: student.userId },
        data: { isActive: nextIsActive, accountStatus: nextStatus },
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
      const { subjectIds } = req.body as z.infer<typeof studentSubjectsSchema>;
      const student = await prisma.student.findUnique({ where: { id }, select: { id: true, gradeId: true } });
      if (!student) throw new AppError(404, 'NOT_FOUND', 'Student not found');

      const regs = await prisma.$transaction(async (tx) => {
        await syncStudentSubjectsTx(tx, student.id, student.gradeId, subjectIds, req.user!.id);
        return tx.studentSubject.findMany({
          where: { studentId: student.id, gradeId: student.gradeId, isActive: true },
          include: { subject: true },
          orderBy: { subject: { code: 'asc' } },
        });
      });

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
    const [items, total] = await Promise.all([
      prisma.teacher.findMany({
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
              preferredLanguage: true,
              isActive: true,
            },
          },
          teacherAssignments: {
            include: { grade: true, subject: true },
          },
        },
      }),
      prisma.teacher.count(),
    ]);
    sendSuccess(res, items, 200, buildPaginationMeta(page, limit, total));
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
      const created = await prisma.user.create({
        data: {
          username: data.username,
          email: data.email || null,
          passwordHash,
          fullName: data.fullName,
          phone: data.phone,
          role: UserRole.TEACHER,
          preferredLanguage: data.preferredLanguage,
          teacher: {
            create: {
              employeeNumber: data.employeeNumber,
              qualification: data.qualification,
              bioEn: data.bioEn,
              bioTa: data.bioTa,
            },
          },
        },
        select: {
          id: true,
          username: true,
          email: true,
          fullName: true,
          role: true,
          teacher: true,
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
      const updated = await prisma.teacher.update({
        where: { id },
        data: {
          ...(body.qualification !== undefined ? { qualification: body.qualification } : {}),
          ...(body.bioEn !== undefined ? { bioEn: body.bioEn } : {}),
          ...(body.bioTa !== undefined ? { bioTa: body.bioTa } : {}),
          user: {
            update: {
              ...(body.fullName !== undefined ? { fullName: body.fullName } : {}),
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
      const { isActive } = req.body as z.infer<typeof statusSchema>;
      const teacher = await prisma.teacher.findUnique({ where: { id } });
      if (!teacher) throw new AppError(404, 'NOT_FOUND', 'Teacher not found');
      await prisma.user.update({ where: { id: teacher.userId }, data: { isActive } });
      await recordAuditLog({
        actorUserId: req.user!.id,
        action: isActive ? 'TEACHER_ACTIVATED' : 'TEACHER_DEACTIVATED',
        entityType: 'Teacher',
        entityId: id,
        ipAddress: req.ip,
      });
      sendSuccess(res, { id, isActive });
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
      const { assignments } = req.body as z.infer<typeof assignTeacherSchema>;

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

export default router;
