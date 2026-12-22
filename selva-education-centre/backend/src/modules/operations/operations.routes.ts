import { Router, Request, Response, NextFunction } from 'express';
import {
  AnnouncementScope,
  AppLanguage,
  ApprovalStatus,
  AttemptStatus,
  AttendanceStatus,
  CalendarEventType,
  DayOfWeek,
  FeePaymentMethod,
  FeeStatus,
  NotificationType,
  TicketStatus,
  UserRole,
} from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../../config/prisma';
import { AppError, sendSuccess } from '../../utils/apiResponse';
import { buildPaginationMeta, parsePagination } from '../../utils/pagination';
import { authenticate } from '../../middleware/authenticate';
import {
  assertTeacherAssignedToGrade,
  authorizeRoles,
  getStudentRegisteredSubjectIds,
  getTeacherAssignedGradeIds,
} from '../../middleware/authorize';
import { validateBody } from '../../middleware/validate';
import { buildNotificationWhere, notifyGradeStudents, notifyUsers } from '../notifications/notifications.service';
import { recordAuditLog } from '../audit/audit.service';

const router = Router();

// ==========================================
// 1. STUDENT DASHBOARD & PROGRESS MONITORING
// ==========================================
router.get('/student/dashboard', authenticate, authorizeRoles(UserRole.STUDENT), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const studentId = req.user!.studentId!;
    const gradeId = req.user!.studentGradeId!;
    const now = new Date();
    const sevenDaysLater = new Date(now.getTime() + 7 * 24 * 3600_000);

    const [student, studentSubjects, unreadNotifications, recentAnnouncements] = await Promise.all([
      prisma.student.findUniqueOrThrow({
        where: { id: studentId },
        include: { grade: true, user: { select: { fullName: true, username: true, preferredLanguage: true } } },
      }),
      prisma.studentSubject.findMany({
        where: { studentId, gradeId, isActive: true },
        include: { subject: true },
        orderBy: { subject: { code: 'asc' } },
      }),
      prisma.notification.count({ where: { recipientUserId: req.user!.id, isRead: false } }),
      prisma.announcement.findMany({
        where: { OR: [{ scope: AnnouncementScope.INSTITUTION }, { scope: AnnouncementScope.GRADE, gradeId }] },
        orderBy: [{ isPinned: 'desc' }, { publishedAt: 'desc' }],
        take: 5,
      }),
    ]);

    const registeredSubjectIds = studentSubjects.map((ss) => ss.subjectId);
    const hasSubjects = registeredSubjectIds.length > 0;

    const [pendingAssignments, upcomingExams, recentResults] = hasSubjects
      ? await Promise.all([
          prisma.assignment.count({
            where: {
              gradeId,
              subjectId: { in: registeredSubjectIds },
              isPublished: true,
              dueDate: { gte: now },
              submissions: { none: { studentId } },
            },
          }),
          prisma.examination.findMany({
            where: {
              gradeId,
              subjectId: { in: registeredSubjectIds },
              isPublished: true,
              endTime: { gte: now },
              startTime: { lte: sevenDaysLater },
            },
            orderBy: { startTime: 'asc' },
            take: 5,
            include: { subject: true },
          }),
          prisma.examAttempt.findMany({
            where: {
              studentId,
              status: { not: AttemptStatus.IN_PROGRESS },
              examination: { subjectId: { in: registeredSubjectIds } },
            },
            orderBy: { submittedAt: 'desc' },
            take: 5,
            include: { examination: { include: { subject: true } } },
          }),
        ])
      : [0, [], []];

    sendSuccess(res, {
      student,
      subjects: studentSubjects.map((ss) => ss.subject),
      pendingAssignmentsCount: pendingAssignments,
      upcomingExams,
      recentResults,
      unreadNotificationsCount: unreadNotifications,
      recentAnnouncements,
    });
  } catch (err) {
    next(err);
  }
});

router.get('/progress/student/:studentId?', authenticate, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const targetStudentId =
      req.user!.role === UserRole.STUDENT ? req.user!.studentId! : String(req.params.studentId || '');
    if (!targetStudentId) throw new AppError(400, 'VALIDATION_ERROR', 'studentId is required');

    const student = await prisma.student.findUnique({
      where: { id: targetStudentId },
      include: { grade: true, user: { select: { fullName: true, username: true } } },
    });
    if (!student) throw new AppError(404, 'NOT_FOUND', 'Student not found');

    if (req.user!.role === UserRole.TEACHER) {
      await assertTeacherAssignedToGrade(req.user!, student.gradeId);
    }

    const [attempts, submissions, attendance] = await Promise.all([
      prisma.examAttempt.findMany({
        where: { studentId: targetStudentId, status: { not: AttemptStatus.IN_PROGRESS } },
        include: { examination: { include: { subject: true } } },
      }),
      prisma.assignmentSubmission.findMany({
        where: { studentId: targetStudentId },
        include: { assignment: { include: { subject: true } } },
      }),
      prisma.attendanceRecord.findMany({ where: { studentId: targetStudentId } }),
    ]);

    const avgPercentage =
      attempts.length > 0
        ? Number((attempts.reduce((s, a) => s + Number(a.percentage), 0) / attempts.length).toFixed(2))
        : 0;
    const presentCount = attendance.filter((a) => a.status === AttendanceStatus.PRESENT || a.status === AttendanceStatus.LATE).length;
    const attendanceRate = attendance.length > 0 ? Number(((presentCount / attendance.length) * 100).toFixed(2)) : 100;

    sendSuccess(res, {
      student,
      examsCompleted: attempts.length,
      averageExamPercentage: avgPercentage,
      assignmentsSubmitted: submissions.length,
      attendanceTotalDays: attendance.length,
      attendanceRate,
      recentExamScores: attempts.slice(0, 10),
    });
  } catch (err) {
    next(err);
  }
});

// ==========================================
// 2. ATTENDANCE MANAGEMENT
// ==========================================
const bulkAttendanceSchema = z.object({
  gradeId: z.string().min(1),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  records: z.array(
    z.object({
      studentId: z.string().min(1),
      status: z.nativeEnum(AttendanceStatus),
      remarks: z.string().max(255).optional(),
    }),
  ),
});

router.get('/attendance', authenticate, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const gradeId = typeof req.query.gradeId === 'string' ? req.query.gradeId : undefined;
    const dateStr = typeof req.query.date === 'string' ? req.query.date : undefined;

    if (req.user!.role === UserRole.STUDENT) {
      const records = await prisma.attendanceRecord.findMany({
        where: { studentId: req.user!.studentId! },
        orderBy: { date: 'desc' },
      });
      const present = records.filter((r) => r.status === AttendanceStatus.PRESENT || r.status === AttendanceStatus.LATE).length;
      return sendSuccess(res, {
        records,
        summary: {
          totalDays: records.length,
          presentDays: present,
          percentage: records.length ? Number(((present / records.length) * 100).toFixed(2)) : 100,
        },
      });
    }

    let teacherGradeFilter: string[] | undefined;
    if (req.user!.role === UserRole.TEACHER) {
      if (gradeId) {
        await assertTeacherAssignedToGrade(req.user!, gradeId);
      } else {
        teacherGradeFilter = await getTeacherAssignedGradeIds(req.user!);
        if (teacherGradeFilter.length === 0) {
          return sendSuccess(res, []);
        }
      }
    }

    const records = await prisma.attendanceRecord.findMany({
      where: {
        ...(gradeId ? { gradeId } : teacherGradeFilter ? { gradeId: { in: teacherGradeFilter } } : {}),
        ...(dateStr ? { date: new Date(dateStr) } : {}),
      },
      orderBy: { date: 'desc' },
      include: {
        student: { include: { user: { select: { fullName: true } } } },
        grade: true,
      },
    });
    sendSuccess(res, records);
  } catch (err) {
    next(err);
  }
});

router.post(
  '/attendance/bulk',
  authenticate,
  authorizeRoles(UserRole.ADMIN, UserRole.TEACHER),
  validateBody(bulkAttendanceSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { gradeId, date, records } = req.body as z.infer<typeof bulkAttendanceSchema>;
      await assertTeacherAssignedToGrade(req.user!, gradeId);
      const targetDate = new Date(date);

      const saved = await prisma.$transaction(async (tx) => {
        const results = [];
        for (const r of records) {
          const existing = await tx.attendanceRecord.findUnique({
            where: { studentId_gradeId_date: { studentId: r.studentId, gradeId, date: targetDate } },
          });

          const record = await tx.attendanceRecord.upsert({
            where: { studentId_gradeId_date: { studentId: r.studentId, gradeId, date: targetDate } },
            update: {
              status: r.status,
              remarks: r.remarks ?? null,
              ...(req.user!.role === UserRole.ADMIN ? { overriddenByAdminId: req.user!.id } : {}),
            },
            create: {
              studentId: r.studentId,
              gradeId,
              date: targetDate,
              status: r.status,
              remarks: r.remarks ?? null,
              markedByUserId: req.user!.id,
            },
          });

          if (existing && existing.status !== r.status) {
            await tx.attendanceCorrection.create({
              data: {
                attendanceRecordId: record.id,
                oldStatus: existing.status,
                newStatus: r.status,
                reason: r.remarks?.trim() || 'Status updated via attendance sheet',
                correctedByUserId: req.user!.id,
              },
            });
          }

          results.push(record);
        }
        return results;
      });

      if (req.user!.role === UserRole.ADMIN) {
        await recordAuditLog({
          actorUserId: req.user!.id,
          action: 'ATTENDANCE_ADMIN_SAVED',
          entityType: 'AttendanceRecord',
          details: { gradeId, date, count: saved.length },
          ipAddress: req.ip,
        });
      }

      sendSuccess(res, { count: saved.length, records: saved }, 201);
    } catch (err) {
      next(err);
    }
  },
);

// ==========================================
// 3. TIMETABLE MANAGEMENT
// ==========================================
const timetableSchema = z.object({
  gradeId: z.string().min(1),
  subjectId: z.string().min(1),
  teacherId: z.string().min(1),
  dayOfWeek: z.nativeEnum(DayOfWeek),
  startTime: z.string().regex(/^\d{2}:\d{2}$/),
  endTime: z.string().regex(/^\d{2}:\d{2}$/),
  room: z.string().max(60).optional(),
});

router.get('/timetable', authenticate, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const gradeIdQuery = typeof req.query.gradeId === 'string' ? req.query.gradeId : undefined;
    const where: Record<string, unknown> = { isActive: true };
    if (req.user!.role === UserRole.STUDENT) {
      const registeredSubjectIds = await getStudentRegisteredSubjectIds(req.user!);
      if (registeredSubjectIds.length === 0) {
        return sendSuccess(res, []);
      }
      where.gradeId = req.user!.studentGradeId;
      where.subjectId = { in: registeredSubjectIds };
    } else if (req.user!.role === UserRole.TEACHER && !gradeIdQuery) {
      where.teacherId = req.user!.teacherId;
    } else if (gradeIdQuery) {
      where.gradeId = gradeIdQuery;
    }

    const entries = await prisma.timetableEntry.findMany({
      where,
      orderBy: [{ dayOfWeek: 'asc' }, { startTime: 'asc' }],
      include: {
        grade: true,
        subject: true,
        teacher: { include: { user: { select: { fullName: true } } } },
      },
    });
    sendSuccess(res, entries);
  } catch (err) {
    next(err);
  }
});

router.post(
  '/timetable',
  authenticate,
  authorizeRoles(UserRole.ADMIN),
  validateBody(timetableSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const payload = req.body as z.infer<typeof timetableSchema>;
      if (payload.startTime >= payload.endTime) {
        throw new AppError(400, 'VALIDATION_ERROR', 'endTime must be after startTime');
      }

      const conflicting = await prisma.timetableEntry.findFirst({
        where: {
          isActive: true,
          dayOfWeek: payload.dayOfWeek,
          AND: [
            { startTime: { lt: payload.endTime } },
            { endTime: { gt: payload.startTime } },
            {
              OR: [{ teacherId: payload.teacherId }, { gradeId: payload.gradeId }],
            },
          ],
        },
        include: { grade: true, subject: true },
      });

      if (conflicting) {
        const reason = conflicting.teacherId === payload.teacherId ? 'teacher' : 'grade';
        throw new AppError(
          409,
          'SCHEDULE_CONFLICT',
          `Schedule clash for this ${reason} on ${payload.dayOfWeek} (${conflicting.startTime}-${conflicting.endTime})`,
          { conflictingEntryId: conflicting.id, reason },
        );
      }

      const created = await prisma.timetableEntry.create({
        data: payload,
        include: { grade: true, subject: true },
      });

      await notifyGradeStudents(created.gradeId, {
        type: NotificationType.TIMETABLE,
        titleEn: 'Timetable Updated',
        titleTa: 'நேர அட்டவணை புதுப்பிக்கப்பட்டது',
        bodyEn: `${created.subject.nameEn} on ${created.dayOfWeek} (${created.startTime}-${created.endTime})`,
        bodyTa: `${created.subject.nameTa} - ${created.dayOfWeek} (${created.startTime}-${created.endTime})`,
        referenceType: 'TimetableEntry',
        referenceId: created.id,
      });

      await recordAuditLog({
        actorUserId: req.user!.id,
        action: 'TIMETABLE_CREATED',
        entityType: 'TimetableEntry',
        entityId: created.id,
        ipAddress: req.ip,
      });

      sendSuccess(res, created, 201);
    } catch (err) {
      next(err);
    }
  },
);

router.delete('/timetable/:id', authenticate, authorizeRoles(UserRole.ADMIN), async (req, res, next) => {
  try {
    await prisma.timetableEntry.update({ where: { id: String(req.params.id) }, data: { isActive: false } });
    sendSuccess(res, { deleted: true });
  } catch (err) {
    next(err);
  }
});

// ==========================================
// 4. FEE MANAGEMENT (Display & Admin Recording Only)
// ==========================================
const feeSchema = z.object({
  studentId: z.string().min(1),
  titleEn: z.string().min(2).max(160),
  titleTa: z.string().min(2).max(220),
  amount: z.number().positive(),
  paidAmount: z.number().min(0).default(0),
  dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  status: z.nativeEnum(FeeStatus).default(FeeStatus.PENDING),
  receiptNumber: z.string().max(80).optional(),
  remarks: z.string().max(255).optional(),
  feeCategoryId: z.string().optional().nullable(),
  academicTermId: z.string().optional().nullable(),
});

const feeCategorySchema = z.object({
  code: z.string().trim().min(2).max(40),
  nameEn: z.string().trim().min(2).max(120),
  nameTa: z.string().trim().min(2).max(160),
  defaultAmount: z.number().nonnegative(),
});

const feePaymentSchema = z.object({
  amount: z.number().positive(),
  paidOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  method: z.nativeEnum(FeePaymentMethod).default(FeePaymentMethod.CASH),
  referenceNo: z.string().max(80).optional(),
});

router.get('/fees/categories', authenticate, authorizeRoles(UserRole.ADMIN, UserRole.STUDENT), async (_req, res, next) => {
  try {
    const categories = await prisma.feeCategory.findMany({
      where: { isActive: true },
      orderBy: { code: 'asc' },
    });
    sendSuccess(res, categories);
  } catch (err) {
    next(err);
  }
});

router.post(
  '/fees/categories',
  authenticate,
  authorizeRoles(UserRole.ADMIN),
  validateBody(feeCategorySchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const created = await prisma.feeCategory.create({ data: req.body });
      sendSuccess(res, created, 201);
    } catch (err) {
      next(err);
    }
  },
);

router.post(
  '/fees/:id/payments',
  authenticate,
  authorizeRoles(UserRole.ADMIN),
  validateBody(feePaymentSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const feeRecordId = String(req.params.id);
      const data = req.body as z.infer<typeof feePaymentSchema>;

      const result = await prisma.$transaction(async (tx) => {
        const fee = await tx.feeRecord.findUnique({ where: { id: feeRecordId } });
        if (!fee) throw new AppError(404, 'NOT_FOUND', 'Fee record not found');

        const receiptNumber = `SEC-RCP-${Date.now().toString(36).toUpperCase()}-${Math.floor(100 + Math.random() * 900)}`;
        const payment = await tx.feePayment.create({
          data: {
            feeRecordId,
            amount: data.amount,
            paidOn: new Date(data.paidOn),
            method: data.method,
            referenceNo: data.referenceNo ?? null,
            receiptNumber,
            recordedByAdminId: req.user!.id,
          },
        });

        const aggregate = await tx.feePayment.aggregate({
          where: { feeRecordId },
          _sum: { amount: true },
        });
        const totalPaid = Number(aggregate._sum.amount ?? 0);
        const totalDue = Number(fee.amount);
        const newStatus =
          totalPaid >= totalDue
            ? FeeStatus.PAID
            : totalPaid > 0
              ? FeeStatus.PARTIAL
              : FeeStatus.PENDING;

        const updatedFee = await tx.feeRecord.update({
          where: { id: feeRecordId },
          data: {
            paidAmount: totalPaid,
            status: newStatus,
            paidAt: newStatus === FeeStatus.PAID ? new Date(data.paidOn) : fee.paidAt,
            receiptNumber,
          },
          include: { payments: { orderBy: { paidOn: 'desc' } } },
        });

        return { payment, feeRecord: updatedFee };
      });

      await recordAuditLog({
        actorUserId: req.user!.id,
        action: 'FEE_PAYMENT_RECORDED',
        entityType: 'FeePayment',
        entityId: result.payment.id,
        details: { feeRecordId, amount: data.amount, receiptNumber: result.payment.receiptNumber },
        ipAddress: req.ip,
      });

      sendSuccess(res, result, 201);
    } catch (err) {
      next(err);
    }
  },
);

router.get('/fees/:id/receipt', authenticate, authorizeRoles(UserRole.ADMIN, UserRole.STUDENT), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const fee = await prisma.feeRecord.findUnique({
      where: { id: String(req.params.id) },
      include: {
        student: { include: { user: { select: { fullName: true, username: true } }, grade: true } },
        feeCategory: true,
        payments: { orderBy: { paidOn: 'desc' } },
      },
    });
    if (!fee) throw new AppError(404, 'NOT_FOUND', 'Fee record not found');
    if (req.user!.role === UserRole.STUDENT && fee.studentId !== req.user!.studentId) {
      throw new AppError(403, 'FORBIDDEN', 'You cannot view another student receipt');
    }
    const balance = Math.max(0, Number(fee.amount) - Number(fee.paidAmount));
    sendSuccess(res, {
      institution: 'Selva Education Centre',
      feeRecordId: fee.id,
      student: fee.student,
      titleEn: fee.titleEn,
      titleTa: fee.titleTa,
      category: fee.feeCategory,
      amount: Number(fee.amount),
      paidAmount: Number(fee.paidAmount),
      balance,
      status: fee.status,
      receiptNumber: fee.receiptNumber,
      payments: fee.payments,
    });
  } catch (err) {
    next(err);
  }
});

router.get('/reports/fees/monthly', authenticate, authorizeRoles(UserRole.ADMIN), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const year = Number(req.query.year ?? new Date().getFullYear());
    const month = Number(req.query.month ?? new Date().getMonth() + 1);
    const start = new Date(Date.UTC(year, month - 1, 1));
    const end = new Date(Date.UTC(year, month, 1));

    const [payments, feeTotals] = await Promise.all([
      prisma.feePayment.findMany({
        where: { paidOn: { gte: start, lt: end } },
        orderBy: { paidOn: 'desc' },
        include: {
          feeRecord: {
            include: { student: { include: { user: { select: { fullName: true } }, grade: true } } },
          },
        },
      }),
      prisma.feeRecord.aggregate({
        _sum: { amount: true, paidAmount: true },
        _count: { id: true },
      }),
    ]);

    const collectedThisMonth = payments.reduce((sum, p) => sum + Number(p.amount), 0);
    const totalBilled = Number(feeTotals._sum.amount ?? 0);
    const totalCollected = Number(feeTotals._sum.paidAmount ?? 0);

    sendSuccess(res, {
      year,
      month,
      collectedThisMonth,
      paymentsCount: payments.length,
      totalBilled,
      totalCollected,
      totalOutstanding: Math.max(0, totalBilled - totalCollected),
      payments,
    });
  } catch (err) {
    next(err);
  }
});

router.get('/fees', authenticate, authorizeRoles(UserRole.ADMIN, UserRole.STUDENT), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const studentId =
      req.user!.role === UserRole.STUDENT
        ? req.user!.studentId!
        : typeof req.query.studentId === 'string'
          ? req.query.studentId
          : undefined;

    const fees = await prisma.feeRecord.findMany({
      where: studentId ? { studentId } : {},
      orderBy: { dueDate: 'desc' },
      include: {
        student: { include: { user: { select: { fullName: true } }, grade: true } },
      },
    });
    sendSuccess(res, fees);
  } catch (err) {
    next(err);
  }
});

router.post('/fees', authenticate, authorizeRoles(UserRole.ADMIN), validateBody(feeSchema), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const data = req.body as z.infer<typeof feeSchema>;
    const created = await prisma.feeRecord.create({
      data: {
        studentId: data.studentId,
        titleEn: data.titleEn,
        titleTa: data.titleTa,
        amount: data.amount,
        paidAmount: data.paidAmount,
        dueDate: new Date(data.dueDate),
        paidAt: data.status === FeeStatus.PAID ? new Date() : null,
        status: data.status,
        receiptNumber: data.receiptNumber ?? null,
        remarks: data.remarks ?? null,
        recordedByAdminId: req.user!.id,
      },
    });
    await recordAuditLog({
      actorUserId: req.user!.id,
      action: 'FEE_RECORD_CREATED',
      entityType: 'FeeRecord',
      entityId: created.id,
      ipAddress: req.ip,
    });
    sendSuccess(res, created, 201);
  } catch (err) {
    next(err);
  }
});

router.patch('/fees/:id', authenticate, authorizeRoles(UserRole.ADMIN), validateBody(feeSchema.partial()), async (req, res, next) => {
  try {
    const body = req.body as Partial<z.infer<typeof feeSchema>>;
    const updated = await prisma.feeRecord.update({
      where: { id: String(req.params.id) },
      data: {
        ...(body.paidAmount !== undefined ? { paidAmount: body.paidAmount } : {}),
        ...(body.status !== undefined ? { status: body.status, paidAt: body.status === FeeStatus.PAID ? new Date() : null } : {}),
        ...(body.receiptNumber !== undefined ? { receiptNumber: body.receiptNumber } : {}),
        ...(body.remarks !== undefined ? { remarks: body.remarks } : {}),
      },
    });
    await recordAuditLog({
      actorUserId: req.user!.id,
      action: 'FEE_RECORD_UPDATED',
      entityType: 'FeeRecord',
      entityId: updated.id,
      ipAddress: req.ip,
    });
    sendSuccess(res, updated);
  } catch (err) {
    next(err);
  }
});

// ==========================================
// 5. ACADEMIC CALENDAR
// ==========================================
const calendarSchema = z.object({
  titleEn: z.string().min(2).max(180),
  titleTa: z.string().min(2).max(240),
  descriptionEn: z.string().optional(),
  descriptionTa: z.string().optional(),
  eventType: z.nativeEnum(CalendarEventType),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  gradeId: z.string().optional().nullable(),
});

router.get('/calendar', authenticate, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const events = await prisma.calendarEvent.findMany({
      where:
        req.user!.role === UserRole.STUDENT
          ? { OR: [{ gradeId: null }, { gradeId: req.user!.studentGradeId }] }
          : {},
      orderBy: { startDate: 'asc' },
      include: { grade: true },
    });
    sendSuccess(res, events);
  } catch (err) {
    next(err);
  }
});

router.post('/calendar', authenticate, authorizeRoles(UserRole.ADMIN), validateBody(calendarSchema), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const data = req.body as z.infer<typeof calendarSchema>;
    const created = await prisma.calendarEvent.create({
      data: {
        titleEn: data.titleEn,
        titleTa: data.titleTa,
        descriptionEn: data.descriptionEn,
        descriptionTa: data.descriptionTa,
        eventType: data.eventType,
        startDate: new Date(data.startDate),
        endDate: new Date(data.endDate),
        gradeId: data.gradeId ?? null,
        createdByAdminId: req.user!.id,
      },
    });
    sendSuccess(res, created, 201);
  } catch (err) {
    next(err);
  }
});

router.delete('/calendar/:id', authenticate, authorizeRoles(UserRole.ADMIN), async (req, res, next) => {
  try {
    await prisma.calendarEvent.delete({ where: { id: String(req.params.id) } });
    sendSuccess(res, { deleted: true });
  } catch (err) {
    next(err);
  }
});

// ==========================================
// 6. ANNOUNCEMENTS & NOTIFICATIONS
// ==========================================
const announcementSchema = z.object({
  titleEn: z.string().min(2).max(200),
  titleTa: z.string().min(2).max(260),
  bodyEn: z.string().min(2),
  bodyTa: z.string().min(2),
  scope: z.nativeEnum(AnnouncementScope).default(AnnouncementScope.INSTITUTION),
  gradeId: z.string().optional().nullable(),
  isPinned: z.boolean().default(false),
});

router.get('/announcements', authenticate, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const where =
      req.user!.role === UserRole.STUDENT
        ? { OR: [{ scope: AnnouncementScope.INSTITUTION }, { scope: AnnouncementScope.GRADE, gradeId: req.user!.studentGradeId }] }
        : {};
    const items = await prisma.announcement.findMany({
      where,
      orderBy: [{ isPinned: 'desc' }, { publishedAt: 'desc' }],
      include: { grade: true, author: { select: { fullName: true, role: true } } },
    });
    sendSuccess(res, items);
  } catch (err) {
    next(err);
  }
});

router.post(
  '/announcements',
  authenticate,
  authorizeRoles(UserRole.ADMIN, UserRole.TEACHER),
  validateBody(announcementSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const data = req.body as z.infer<typeof announcementSchema>;
      if (req.user!.role === UserRole.TEACHER) {
        if (data.scope !== AnnouncementScope.GRADE || !data.gradeId) {
          throw new AppError(403, 'FORBIDDEN', 'Teachers can only publish class/grade announcements');
        }
        await assertTeacherAssignedToGrade(req.user!, data.gradeId);
      }

      const created = await prisma.announcement.create({
        data: {
          titleEn: data.titleEn,
          titleTa: data.titleTa,
          bodyEn: data.bodyEn,
          bodyTa: data.bodyTa,
          scope: data.scope,
          gradeId: data.scope === AnnouncementScope.GRADE ? data.gradeId ?? null : null,
          authorUserId: req.user!.id,
          isPinned: data.isPinned,
        },
      });

      if (created.scope === AnnouncementScope.GRADE && created.gradeId) {
        await notifyGradeStudents(created.gradeId, {
          type: NotificationType.ANNOUNCEMENT,
          titleEn: created.titleEn,
          titleTa: created.titleTa,
          bodyEn: created.bodyEn.slice(0, 140),
          bodyTa: created.bodyTa.slice(0, 140),
          referenceType: 'Announcement',
          referenceId: created.id,
        });
      } else {
        const allUsers = await prisma.user.findMany({ where: { isActive: true }, select: { id: true } });
        await notifyUsers({
          userIds: allUsers.map((u) => u.id),
          type: NotificationType.ANNOUNCEMENT,
          titleEn: created.titleEn,
          titleTa: created.titleTa,
          bodyEn: created.bodyEn.slice(0, 140),
          bodyTa: created.bodyTa.slice(0, 140),
          referenceType: 'Announcement',
          referenceId: created.id,
        });
      }

      sendSuccess(res, created, 201);
    } catch (err) {
      next(err);
    }
  },
);

router.post('/notifications/device-token', authenticate, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const fcmToken = z.object({ fcmToken: z.string().min(10).max(512) }).parse(req.body).fcmToken;
    const saved = await prisma.deviceToken.upsert({
      where: { fcmToken },
      update: { userId: req.user!.id },
      create: { userId: req.user!.id, fcmToken },
    });
    sendSuccess(res, saved, 201);
  } catch (err) {
    next(err);
  }
});

router.get('/notifications', authenticate, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const unreadOnly = req.query.unreadOnly === 'true';
    const items = await prisma.notification.findMany({
      where: buildNotificationWhere(req.user!.id, unreadOnly),
      orderBy: { createdAt: 'desc' },
      take: 60,
    });
    sendSuccess(res, items);
  } catch (err) {
    next(err);
  }
});

router.patch('/notifications/:id/read', authenticate, async (req: Request, res: Response, next: NextFunction) => {
  try {
    await prisma.notification.updateMany({
      where: { id: String(req.params.id), recipientUserId: req.user!.id },
      data: { isRead: true, readAt: new Date() },
    });
    sendSuccess(res, { read: true });
  } catch (err) {
    next(err);
  }
});

router.patch('/notifications/read-all', authenticate, async (req: Request, res: Response, next: NextFunction) => {
  try {
    await prisma.notification.updateMany({
      where: { recipientUserId: req.user!.id, isRead: false },
      data: { isRead: true, readAt: new Date() },
    });
    sendSuccess(res, { readAll: true });
  } catch (err) {
    next(err);
  }
});

router.post(
  '/notifications/broadcast',
  authenticate,
  authorizeRoles(UserRole.ADMIN),
  validateBody(
    z.object({
      titleEn: z.string().min(2),
      titleTa: z.string().min(2),
      bodyEn: z.string().min(2),
      bodyTa: z.string().min(2),
      gradeId: z.string().optional(),
    }),
  ),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { titleEn, titleTa, bodyEn, bodyTa, gradeId } = req.body;
      if (gradeId) {
        await notifyGradeStudents(gradeId, { type: NotificationType.GENERAL, titleEn, titleTa, bodyEn, bodyTa });
      } else {
        const users = await prisma.user.findMany({ where: { isActive: true }, select: { id: true } });
        await notifyUsers({
          userIds: users.map((u) => u.id),
          type: NotificationType.GENERAL,
          titleEn,
          titleTa,
          bodyEn,
          bodyTa,
        });
      }
      sendSuccess(res, { sent: true }, 201);
    } catch (err) {
      next(err);
    }
  },
);

// ==========================================
// 7. MONTHLY ACADEMIC REPORTS, HELP, AUDIT & SETTINGS
// ==========================================
router.get('/reports/monthly', authenticate, authorizeRoles(UserRole.ADMIN, UserRole.TEACHER), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const year = Number(req.query.year ?? new Date().getFullYear());
    const month = Number(req.query.month ?? new Date().getMonth() + 1);
    const gradeId = typeof req.query.gradeId === 'string' ? req.query.gradeId : undefined;
    const start = new Date(Date.UTC(year, month - 1, 1));
    const end = new Date(Date.UTC(year, month, 1));

    let gradeScope: string | { in: string[] } | undefined = gradeId;
    if (req.user!.role === UserRole.TEACHER) {
      if (gradeId) {
        await assertTeacherAssignedToGrade(req.user!, gradeId);
      } else {
        const assignedGrades = await getTeacherAssignedGradeIds(req.user!);
        if (assignedGrades.length === 0) {
          return sendSuccess(res, {
            year,
            month,
            gradeId: 'ASSIGNED_NONE',
            studentsCount: 0,
            attendanceRecordsCount: 0,
            attendanceRate: 0,
            examsCompletedCount: 0,
            averageExamPercentage: 0,
            materialsPublishedCount: 0,
          });
        }
        gradeScope = { in: assignedGrades };
      }
    }

    const [studentsCount, attendance, examAttempts, materialsApproved] = await Promise.all([
      prisma.student.count({ where: gradeScope ? { gradeId: gradeScope } : {} }),
      prisma.attendanceRecord.findMany({
        where: { ...(gradeScope ? { gradeId: gradeScope } : {}), date: { gte: start, lt: end } },
      }),
      prisma.examAttempt.findMany({
        where: {
          status: AttemptStatus.GRADED,
          submittedAt: { gte: start, lt: end },
          ...(gradeScope ? { examination: { gradeId: gradeScope } } : {}),
        },
      }),
      prisma.learningMaterial.count({
        where: {
          approvalStatus: ApprovalStatus.APPROVED,
          approvedAt: { gte: start, lt: end },
          ...(gradeScope ? { gradeId: gradeScope } : {}),
        },
      }),
    ]);

    const presentCount = attendance.filter((a) => a.status === AttendanceStatus.PRESENT || a.status === AttendanceStatus.LATE).length;
    const avgExamScore =
      examAttempts.length > 0
        ? Number((examAttempts.reduce((s, a) => s + Number(a.percentage), 0) / examAttempts.length).toFixed(2))
        : 0;

    sendSuccess(res, {
      year,
      month,
      gradeId: gradeId ?? 'ALL',
      studentsCount,
      attendanceRecordsCount: attendance.length,
      attendanceRate: attendance.length > 0 ? Number(((presentCount / attendance.length) * 100).toFixed(2)) : 0,
      examsCompletedCount: examAttempts.length,
      averageExamPercentage: avgExamScore,
      materialsPublishedCount: materialsApproved,
    });
  } catch (err) {
    next(err);
  }
});

router.get('/support/faqs', authenticate, async (_req, res, next) => {
  try {
    const faqs = await prisma.supportFaq.findMany({
      where: { isPublished: true },
      orderBy: { sortOrder: 'asc' },
    });
    sendSuccess(res, faqs);
  } catch (err) {
    next(err);
  }
});

router.get('/support/tickets', authenticate, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const where = req.user!.role === UserRole.ADMIN ? {} : { userId: req.user!.id };
    const tickets = await prisma.supportTicket.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      include: { user: { select: { fullName: true, username: true, role: true } } },
    });
    sendSuccess(res, tickets);
  } catch (err) {
    next(err);
  }
});

router.post(
  '/support/tickets',
  authenticate,
  validateBody(z.object({ subject: z.string().min(3).max(180), message: z.string().min(5).max(3000) })),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const ticket = await prisma.supportTicket.create({
        data: { userId: req.user!.id, subject: req.body.subject, message: req.body.message },
      });
      sendSuccess(res, ticket, 201);
    } catch (err) {
      next(err);
    }
  },
);

router.patch(
  '/support/tickets/:id',
  authenticate,
  authorizeRoles(UserRole.ADMIN),
  validateBody(z.object({ status: z.nativeEnum(TicketStatus), adminReply: z.string().max(3000).optional() })),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const ticket = await prisma.supportTicket.update({
        where: { id: String(req.params.id) },
        data: {
          status: req.body.status,
          adminReply: req.body.adminReply ?? null,
          repliedByAdminId: req.user!.id,
          repliedAt: new Date(),
        },
      });
      sendSuccess(res, ticket);
    } catch (err) {
      next(err);
    }
  },
);

router.get('/audit-logs', authenticate, authorizeRoles(UserRole.ADMIN), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { page, limit, skip } = parsePagination(req.query as Record<string, unknown>);
    const [logs, total] = await Promise.all([
      prisma.auditLog.findMany({
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: { actor: { select: { username: true, fullName: true, role: true } } },
      }),
      prisma.auditLog.count(),
    ]);
    sendSuccess(res, logs, 200, buildPaginationMeta(page, limit, total));
  } catch (err) {
    next(err);
  }
});

router.get('/settings/institution', authenticate, async (_req, res, next) => {
  try {
    const setting = await prisma.institutionSetting.findUnique({ where: { id: 'singleton' } });
    sendSuccess(res, setting);
  } catch (err) {
    next(err);
  }
});

router.patch(
  '/settings/institution',
  authenticate,
  authorizeRoles(UserRole.ADMIN),
  validateBody(
    z.object({
      institutionNameEn: z.string().min(2).max(160).optional(),
      institutionNameTa: z.string().min(2).max(200).optional(),
      contactEmail: z.string().email().optional().nullable(),
      contactPhone: z.string().max(40).optional().nullable(),
      addressEn: z.string().max(255).optional().nullable(),
      addressTa: z.string().max(320).optional().nullable(),
      requireContentApproval: z.boolean().optional(),
      defaultLanguage: z.nativeEnum(AppLanguage).optional(),
    }),
  ),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const updated = await prisma.institutionSetting.update({
        where: { id: 'singleton' },
        data: req.body,
      });
      await recordAuditLog({
        actorUserId: req.user!.id,
        action: 'INSTITUTION_SETTINGS_UPDATED',
        entityType: 'InstitutionSetting',
        entityId: 'singleton',
        ipAddress: req.ip,
      });
      sendSuccess(res, updated);
    } catch (err) {
      next(err);
    }
  },
);

router.patch(
  '/settings/preferences',
  authenticate,
  validateBody(z.object({ preferredLanguage: z.nativeEnum(AppLanguage) })),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const updated = await prisma.user.update({
        where: { id: req.user!.id },
        data: { preferredLanguage: req.body.preferredLanguage },
        select: { id: true, preferredLanguage: true },
      });
      sendSuccess(res, updated);
    } catch (err) {
      next(err);
    }
  },
);

const notificationPrefsSchema = z.object({
  announcements: z.boolean().optional(),
  materials: z.boolean().optional(),
  exams: z.boolean().optional(),
  assignments: z.boolean().optional(),
  results: z.boolean().optional(),
  timetable: z.boolean().optional(),
  attendance: z.boolean().optional(),
  pushEnabled: z.boolean().optional(),
});

router.get('/settings/notification-preferences', authenticate, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const prefs = await prisma.notificationPreference.upsert({
      where: { userId: req.user!.id },
      update: {},
      create: { userId: req.user!.id },
    });
    sendSuccess(res, prefs);
  } catch (err) {
    next(err);
  }
});

router.patch(
  '/settings/notification-preferences',
  authenticate,
  validateBody(notificationPrefsSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const prefs = await prisma.notificationPreference.upsert({
        where: { userId: req.user!.id },
        update: req.body,
        create: { userId: req.user!.id, ...req.body },
      });
      sendSuccess(res, prefs);
    } catch (err) {
      next(err);
    }
  },
);

export default router;
