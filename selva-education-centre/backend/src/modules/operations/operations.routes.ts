import { Router, Request, Response, NextFunction } from 'express';
import {
  AnnouncementScope,
  AppLanguage,
  ApprovalStatus,
  AttemptStatus,
  AttendanceStatus,
  CalendarEventType,
  DayOfWeek,
  DeviceTokenType,
  FeePaymentMethod,
  FeeStatus,
  NotificationPriority,
  NotificationType,
  SubmissionStatus,
  TicketStatus,
  TimetableStatus,
  UserRole,
} from '@prisma/client';
import { computeStudentPartCompletion } from '../assignments/assignmentMetrics.service';
import { calculateWeightedAverage } from '../reports/reports.service';
import { z } from 'zod';
import { prisma } from '../../config/prisma';
import { AppError, sendSuccess } from '../../utils/apiResponse';
import { buildPaginationMeta, parsePagination } from '../../utils/pagination';
import { authenticate } from '../../middleware/authenticate';
import {
  assertTeacherAssigned,
  assertTeacherAssignedToGrade,
  authorizeRoles,
  getStudentRegisteredSubjectIds,
  getTeacherAssignedGradeIds,
} from '../../middleware/authorize';
import { validateBody } from '../../middleware/validate';
import {
  attachPriorityMeta,
  buildNotificationWhere,
  notifyGradeStudents,
  notifySubjectStudents,
  notifyUsers,
} from '../notifications/notifications.service';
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

    const [student, studentSubjects, unreadNotifications] = await Promise.all([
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
    ]);

    const registeredSubjectIds = studentSubjects.map((ss) => ss.subjectId);
    const hasSubjects = registeredSubjectIds.length > 0;

    const recentAnnouncements = await prisma.announcement.findMany({
      where: {
        OR: [
          { scope: AnnouncementScope.INSTITUTION },
          { scope: AnnouncementScope.GRADE, gradeId },
          ...(hasSubjects
            ? [{ scope: AnnouncementScope.SUBJECT, gradeId, subjectId: { in: registeredSubjectIds } }]
            : []),
        ],
      },
      orderBy: [{ isPinned: 'desc' }, { publishedAt: 'desc' }],
      take: 5,
    });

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
        orderBy: { submittedAt: 'desc' },
        include: { examination: { include: { subject: true } } },
      }),
      prisma.assignmentSubmission.findMany({
        where: { studentId: targetStudentId },
        include: {
          assignment: {
            include: {
              subject: true,
              parts: { orderBy: { sortOrder: 'asc' } },
            },
          },
          partSubmissions: true,
        },
      }),
      prisma.attendanceRecord.findMany({ where: { studentId: targetStudentId } }),
    ]);

    const isStudentViewer = req.user!.role === UserRole.STUDENT;

    // Examinations: ONLY fully GRADED & published results enter averageExamPercentage
    const finalizedExams = attempts.filter(
      (a) => a.status === AttemptStatus.GRADED && a.examination?.resultsPublished !== false,
    );
    const provisionalExamsCount = attempts.filter(
      (a) => a.status === AttemptStatus.PENDING_MANUAL_GRADING,
    ).length;
    const examPairs = finalizedExams.map((a) => ({
      obtained: Number(a.totalMarks),
      max: Number(a.examination.totalMarks),
    }));
    const avgExamPercentage = calculateWeightedAverage(examPairs);

    // Graded assignments: strictly exclude non-graded practice tasks from academic averages
    const gradedAssignments = submissions.filter(
      (s) =>
        s.assignment?.isGraded !== false &&
        s.status === SubmissionStatus.GRADED &&
        s.marks != null,
    );
    const gradedAssignmentPairs = gradedAssignments.map((s) => ({
      obtained: Number(s.marks),
      max: Number(s.assignment.maxMarks),
    }));
    const gradedAssignmentAvgPct = calculateWeightedAverage(gradedAssignmentPairs);

    // Non-graded practice / homework completion (never affects academic averages)
    const nonGradedSubmissions = submissions.filter((s) => s.assignment?.isGraded === false);

    // Assignment part-completion metrics (strictly separate from marks)
    const assignmentPartProgress = submissions
      .filter((s) => Array.isArray(s.assignment?.parts) && s.assignment.parts.length > 0)
      .map((s) => ({
        assignmentId: s.assignmentId,
        titleEn: s.assignment.titleEn,
        titleTa: s.assignment.titleTa,
        isGraded: s.assignment.isGraded !== false,
        marks: s.assignment.isGraded !== false && s.marks != null ? Number(s.marks) : null,
        maxMarks: s.assignment.isGraded !== false ? Number(s.assignment.maxMarks) : null,
        completion: computeStudentPartCompletion(s.assignment.parts, s.partSubmissions ?? []),
      }));

    // Mask unpublished exam marks for students
    const sanitizedRecentExams = attempts.slice(0, 10).map((att) => {
      if (isStudentViewer && att.examination?.resultsPublished === false) {
        return {
          ...att,
          autoMarks: null,
          manualMarks: null,
          totalMarks: null,
          percentage: null,
          passed: null,
          isPublishedResult: false,
        };
      }
      return {
        ...att,
        isProvisional: att.status === AttemptStatus.PENDING_MANUAL_GRADING,
        isPublishedResult: att.examination?.resultsPublished !== false,
      };
    });

    const presentCount = attendance.filter(
      (a) => a.status === AttendanceStatus.PRESENT || a.status === AttendanceStatus.LATE,
    ).length;
    const attendanceRate = attendance.length > 0 ? Number(((presentCount / attendance.length) * 100).toFixed(2)) : 100;

    sendSuccess(res, {
      student,
      calculationMethod:
        'Exams, graded assignments, non-graded practice, and part-completion metrics are reported separately. Pending manual marking, unpublished exams, and non-graded assignments are excluded from academic averages.',
      examsCompleted: finalizedExams.length,
      averageExamPercentage: avgExamPercentage,
      assignmentsSubmitted: submissions.length,
      attendanceTotalDays: attendance.length,
      attendanceRate,
      examSummary: {
        finalizedCount: finalizedExams.length,
        provisionalCount: provisionalExamsCount,
        averagePercentage: avgExamPercentage,
      },
      gradedAssignmentSummary: {
        gradedCount: gradedAssignments.length,
        averagePercentage: gradedAssignmentAvgPct,
      },
      practiceSummary: {
        completedCount: nonGradedSubmissions.length,
        excludedFromAverages: true,
      },
      assignmentPartProgress,
      recentExamScores: sanitizedRecentExams,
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
  teacherId: z.string().min(1).optional(),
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
    } else if (req.user!.role === UserRole.TEACHER) {
      where.teacherId = req.user!.teacherId;
      if (gradeIdQuery) {
        where.gradeId = gradeIdQuery;
      }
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

const timetableUpdateSchema = z.object({
  gradeId: z.string().min(1).optional(),
  subjectId: z.string().min(1).optional(),
  teacherId: z.string().min(1).optional(),
  dayOfWeek: z.nativeEnum(DayOfWeek).optional(),
  startTime: z.string().regex(/^\d{2}:\d{2}$/).optional(),
  endTime: z.string().regex(/^\d{2}:\d{2}$/).optional(),
  room: z.string().max(60).optional().nullable(),
  status: z.nativeEnum(TimetableStatus).optional(),
  cancelReason: z.string().max(255).optional().nullable(),
  cancelledDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable(),
  rescheduledNote: z.string().max(255).optional().nullable(),
});

router.post(
  '/timetable',
  authenticate,
  authorizeRoles(UserRole.ADMIN, UserRole.TEACHER),
  validateBody(timetableSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const payload = req.body as z.infer<typeof timetableSchema>;
      if (payload.startTime >= payload.endTime) {
        throw new AppError(400, 'VALIDATION_ERROR', 'End time must be later than start time');
      }

      let resolvedTeacherId: string;
      if (req.user!.role === UserRole.TEACHER) {
        if (!req.user!.teacherId) {
          throw new AppError(403, 'FORBIDDEN', 'Teacher profile not found');
        }
        await assertTeacherAssigned(req.user!, payload.gradeId, payload.subjectId);
        resolvedTeacherId = req.user!.teacherId;
      } else {
        if (!payload.teacherId) {
          throw new AppError(400, 'VALIDATION_ERROR', 'teacherId is required when admin creates a timetable entry');
        }
        resolvedTeacherId = payload.teacherId;
      }

      const conflicting = await prisma.timetableEntry.findFirst({
        where: {
          isActive: true,
          status: { not: TimetableStatus.CANCELLED },
          dayOfWeek: payload.dayOfWeek,
          AND: [
            { startTime: { lt: payload.endTime } },
            { endTime: { gt: payload.startTime } },
            {
              OR: [{ teacherId: resolvedTeacherId }, { gradeId: payload.gradeId }],
            },
          ],
        },
        include: { grade: true, subject: true },
      });

      if (conflicting) {
        const reason = conflicting.teacherId === resolvedTeacherId ? 'teacher' : 'grade';
        throw new AppError(
          409,
          'SCHEDULE_CONFLICT',
          `Schedule clash for this ${reason} on ${payload.dayOfWeek} (${conflicting.startTime}-${conflicting.endTime})`,
          { conflictingEntryId: conflicting.id, reason },
        );
      }

      const created = await prisma.timetableEntry.create({
        data: {
          gradeId: payload.gradeId,
          subjectId: payload.subjectId,
          teacherId: resolvedTeacherId,
          dayOfWeek: payload.dayOfWeek,
          startTime: payload.startTime,
          endTime: payload.endTime,
          room: payload.room?.trim() || null,
        },
        include: { grade: true, subject: true, teacher: { include: { user: { select: { fullName: true } } } } },
      });

      await notifySubjectStudents(created.gradeId, created.subjectId, {
        type: NotificationType.TIMETABLE,
        priority: NotificationPriority.MEDIUM,
        titleEn: 'New Class Scheduled',
        titleTa: 'புதிய வகுப்பு நேர அட்டவணை சேர்க்கப்பட்டது',
        bodyEn: `${created.subject.nameEn} on ${created.dayOfWeek} (${created.startTime}-${created.endTime})`,
        bodyTa: `${created.subject.nameTa} - ${created.dayOfWeek} (${created.startTime}-${created.endTime})`,
        referenceType: 'TimetableEntry',
        referenceId: created.id,
      });

      if (created.teacher?.userId) {
        await notifyUsers({
          userIds: [created.teacher.userId],
          type: NotificationType.TIMETABLE,
          priority: NotificationPriority.MEDIUM,
          gradeId: created.gradeId,
          subjectId: created.subjectId,
          titleEn: 'New Class Assigned to Your Timetable',
          titleTa: 'உங்கள் நேர அட்டவணையில் புதிய வகுப்பு',
          bodyEn: `${created.grade.nameEn} · ${created.subject.nameEn} on ${created.dayOfWeek} (${created.startTime}-${created.endTime})`,
          bodyTa: `${created.grade.nameTa} · ${created.subject.nameTa} - ${created.dayOfWeek} (${created.startTime}-${created.endTime})`,
          referenceType: 'TimetableEntry',
          referenceId: created.id,
        });
      }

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

router.patch(
  '/timetable/:id',
  authenticate,
  authorizeRoles(UserRole.ADMIN, UserRole.TEACHER),
  validateBody(timetableUpdateSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const id = String(req.params.id);
      const body = req.body as z.infer<typeof timetableUpdateSchema>;
      const existing = await prisma.timetableEntry.findUnique({ where: { id } });
      if (!existing || !existing.isActive) {
        throw new AppError(404, 'NOT_FOUND', 'Timetable entry not found');
      }
      if (req.user!.role === UserRole.TEACHER && existing.teacherId !== req.user!.teacherId) {
        throw new AppError(403, 'FORBIDDEN', 'You can only update your own timetable entries');
      }

      const nextGradeId = body.gradeId ?? existing.gradeId;
      const nextSubjectId = body.subjectId ?? existing.subjectId;
      const nextTeacherId = req.user!.role === UserRole.TEACHER ? existing.teacherId : (body.teacherId ?? existing.teacherId);
      if (req.user!.role === UserRole.TEACHER) {
        await assertTeacherAssigned(req.user!, nextGradeId, nextSubjectId);
      }
      const nextDay = body.dayOfWeek ?? existing.dayOfWeek;
      const nextStart = body.startTime ?? existing.startTime;
      const nextEnd = body.endTime ?? existing.endTime;
      const nextStatus = body.status ?? existing.status;

      if (nextStart >= nextEnd) {
        throw new AppError(400, 'VALIDATION_ERROR', 'End time must be later than start time');
      }

      if (nextStatus !== TimetableStatus.CANCELLED) {
        const conflicting = await prisma.timetableEntry.findFirst({
          where: {
            id: { not: id },
            isActive: true,
            status: { not: TimetableStatus.CANCELLED },
            dayOfWeek: nextDay,
            AND: [
              { startTime: { lt: nextEnd } },
              { endTime: { gt: nextStart } },
              { OR: [{ teacherId: nextTeacherId }, { gradeId: nextGradeId }] },
            ],
          },
          include: { grade: true, subject: true },
        });
        if (conflicting) {
          const reason = conflicting.teacherId === nextTeacherId ? 'teacher' : 'grade';
          throw new AppError(
            409,
            'SCHEDULE_CONFLICT',
            `Schedule clash for this ${reason} on ${nextDay} (${conflicting.startTime}-${conflicting.endTime})`,
            { conflictingEntryId: conflicting.id, reason },
          );
        }
      }

      const updated = await prisma.timetableEntry.update({
        where: { id },
        data: {
          ...(body.gradeId !== undefined ? { gradeId: body.gradeId } : {}),
          ...(body.subjectId !== undefined ? { subjectId: body.subjectId } : {}),
          ...(body.teacherId !== undefined ? { teacherId: body.teacherId } : {}),
          ...(body.dayOfWeek !== undefined ? { dayOfWeek: body.dayOfWeek } : {}),
          ...(body.startTime !== undefined ? { startTime: body.startTime } : {}),
          ...(body.endTime !== undefined ? { endTime: body.endTime } : {}),
          ...(body.room !== undefined ? { room: body.room } : {}),
          ...(body.status !== undefined ? { status: body.status } : {}),
          ...(body.cancelReason !== undefined ? { cancelReason: body.cancelReason } : {}),
          ...(body.cancelledDate !== undefined
            ? { cancelledDate: body.cancelledDate ? new Date(body.cancelledDate) : null }
            : {}),
          ...(body.rescheduledNote !== undefined ? { rescheduledNote: body.rescheduledNote } : {}),
        },
        include: { grade: true, subject: true, teacher: { select: { userId: true } } },
      });

      const isCancelled = nextStatus === TimetableStatus.CANCELLED;
      const isTimeChanged =
        nextStatus === TimetableStatus.RESCHEDULED ||
        nextDay !== existing.dayOfWeek ||
        nextStart !== existing.startTime ||
        nextEnd !== existing.endTime;

      const priority = isCancelled
        ? NotificationPriority.HIGHEST
        : isTimeChanged
          ? NotificationPriority.IMPORTANT
          : NotificationPriority.MEDIUM;

      const titleEn = isCancelled ? 'Class Cancelled' : isTimeChanged ? 'Class Rescheduled' : 'Timetable Updated';
      const titleTa = isCancelled ? 'வகுப்பு ரத்து செய்யப்பட்டது' : isTimeChanged ? 'வகுப்பு நேரம் மாற்றப்பட்டது' : 'நேர அட்டவணை புதுப்பிக்கப்பட்டது';
      const detail = isCancelled && body.cancelReason ? ` — ${body.cancelReason}` : '';
      const bodyEn = `${updated.subject.nameEn} (${updated.dayOfWeek} ${updated.startTime}-${updated.endTime})${detail}`;
      const bodyTa = `${updated.subject.nameTa} (${updated.dayOfWeek} ${updated.startTime}-${updated.endTime})${detail}`;

      await notifySubjectStudents(updated.gradeId, updated.subjectId, {
        type: NotificationType.TIMETABLE,
        priority,
        titleEn,
        titleTa,
        bodyEn,
        bodyTa,
        referenceType: 'TimetableEntry',
        referenceId: updated.id,
      });

      if (updated.teacher?.userId) {
        await notifyUsers({
          userIds: [updated.teacher.userId],
          type: NotificationType.TIMETABLE,
          priority,
          gradeId: updated.gradeId,
          subjectId: updated.subjectId,
          titleEn,
          titleTa,
          bodyEn: `${updated.grade.nameEn} · ${bodyEn}`,
          bodyTa: `${updated.grade.nameTa} · ${bodyTa}`,
          referenceType: 'TimetableEntry',
          referenceId: updated.id,
        });
      }

      await recordAuditLog({
        actorUserId: req.user!.id,
        action: isCancelled ? 'TIMETABLE_CANCELLED' : 'TIMETABLE_UPDATED',
        entityType: 'TimetableEntry',
        entityId: id,
        ipAddress: req.ip,
      });

      sendSuccess(res, updated);
    } catch (err) {
      next(err);
    }
  },
);

router.post(
  '/timetable/:id/cancel',
  authenticate,
  authorizeRoles(UserRole.ADMIN, UserRole.TEACHER),
  validateBody(
    z.object({
      cancelReason: z.string().trim().min(2).max(255),
      cancelledDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    }),
  ),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const id = String(req.params.id);
      const { cancelReason, cancelledDate } = req.body as { cancelReason: string; cancelledDate?: string };
      const existing = await prisma.timetableEntry.findUnique({ where: { id } });
      if (!existing || !existing.isActive) {
        throw new AppError(404, 'NOT_FOUND', 'Timetable entry not found');
      }
      if (req.user!.role === UserRole.TEACHER && existing.teacherId !== req.user!.teacherId) {
        throw new AppError(403, 'FORBIDDEN', 'You can only cancel your own timetable entries');
      }

      const updated = await prisma.timetableEntry.update({
        where: { id },
        data: {
          status: TimetableStatus.CANCELLED,
          cancelReason,
          cancelledDate: cancelledDate ? new Date(cancelledDate) : null,
        },
        include: { grade: true, subject: true, teacher: { select: { userId: true } } },
      });

      await notifySubjectStudents(updated.gradeId, updated.subjectId, {
        type: NotificationType.TIMETABLE,
        priority: NotificationPriority.HIGHEST,
        titleEn: 'Class Cancelled',
        titleTa: 'வகுப்பு ரத்து செய்யப்பட்டது',
        bodyEn: `${updated.subject.nameEn} (${updated.dayOfWeek} ${updated.startTime}-${updated.endTime}): ${cancelReason}`,
        bodyTa: `${updated.subject.nameTa} (${updated.dayOfWeek} ${updated.startTime}-${updated.endTime}): ${cancelReason}`,
        referenceType: 'TimetableEntry',
        referenceId: updated.id,
      });

      if (updated.teacher?.userId) {
        await notifyUsers({
          userIds: [updated.teacher.userId],
          type: NotificationType.TIMETABLE,
          priority: NotificationPriority.HIGHEST,
          gradeId: updated.gradeId,
          subjectId: updated.subjectId,
          titleEn: 'Class Cancelled',
          titleTa: 'வகுப்பு ரத்து செய்யப்பட்டது',
          bodyEn: `${updated.grade.nameEn} · ${updated.subject.nameEn}: ${cancelReason}`,
          bodyTa: `${updated.grade.nameTa} · ${updated.subject.nameTa}: ${cancelReason}`,
          referenceType: 'TimetableEntry',
          referenceId: updated.id,
        });
      }

      await recordAuditLog({
        actorUserId: req.user!.id,
        action: 'TIMETABLE_CANCELLED',
        entityType: 'TimetableEntry',
        entityId: id,
        details: { cancelReason, cancelledDate },
        ipAddress: req.ip,
      });

      sendSuccess(res, updated);
    } catch (err) {
      next(err);
    }
  },
);

router.delete('/timetable/:id', authenticate, authorizeRoles(UserRole.ADMIN), async (req, res, next) => {
  try {
    const id = String(req.params.id);
    const updated = await prisma.timetableEntry.update({
      where: { id },
      data: { isActive: false },
      include: { grade: true, subject: true, teacher: { select: { userId: true } } },
    });

    await notifySubjectStudents(updated.gradeId, updated.subjectId, {
      type: NotificationType.TIMETABLE,
      priority: NotificationPriority.HIGHEST,
      titleEn: 'Class Removed from Timetable',
      titleTa: 'வகுப்பு நேர அட்டவணையிலிருந்து நீக்கப்பட்டது',
      bodyEn: `${updated.subject.nameEn} on ${updated.dayOfWeek} (${updated.startTime}-${updated.endTime})`,
      bodyTa: `${updated.subject.nameTa} - ${updated.dayOfWeek} (${updated.startTime}-${updated.endTime})`,
      referenceType: 'TimetableEntry',
      referenceId: updated.id,
    });

    await recordAuditLog({
      actorUserId: req.user!.id,
      action: 'TIMETABLE_DELETED',
      entityType: 'TimetableEntry',
      entityId: id,
      ipAddress: req.ip,
    });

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
  subjectId: z.string().optional().nullable(),
  priority: z.nativeEnum(NotificationPriority).default(NotificationPriority.MEDIUM),
  isPinned: z.boolean().default(false),
});

router.get('/announcements', authenticate, async (req: Request, res: Response, next: NextFunction) => {
  try {
    let where: Record<string, unknown> = {};
    if (req.user!.role === UserRole.STUDENT) {
      const registeredSubjectIds = await getStudentRegisteredSubjectIds(req.user!);
      where = {
        OR: [
          { scope: AnnouncementScope.INSTITUTION },
          { scope: AnnouncementScope.GRADE, gradeId: req.user!.studentGradeId },
          ...(registeredSubjectIds.length > 0
            ? [
                {
                  scope: AnnouncementScope.SUBJECT,
                  gradeId: req.user!.studentGradeId,
                  subjectId: { in: registeredSubjectIds },
                },
              ]
            : []),
        ],
      };
    }
    const items = await prisma.announcement.findMany({
      where,
      orderBy: [{ isPinned: 'desc' }, { publishedAt: 'desc' }],
      include: { grade: true, subject: true, author: { select: { fullName: true, role: true } } },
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
        if (data.scope === AnnouncementScope.INSTITUTION) {
          throw new AppError(403, 'FORBIDDEN', 'Teachers can only publish class/grade or subject announcements');
        }
        if (!data.gradeId) {
          throw new AppError(400, 'VALIDATION_ERROR', 'gradeId is required for class/subject announcements');
        }
        if (data.scope === AnnouncementScope.SUBJECT) {
          if (!data.subjectId) {
            throw new AppError(400, 'VALIDATION_ERROR', 'subjectId is required for subject announcements');
          }
          await assertTeacherAssigned(req.user!, data.gradeId, data.subjectId);
        } else {
          await assertTeacherAssignedToGrade(req.user!, data.gradeId);
        }
      }

      const created = await prisma.announcement.create({
        data: {
          titleEn: data.titleEn,
          titleTa: data.titleTa,
          bodyEn: data.bodyEn,
          bodyTa: data.bodyTa,
          scope: data.scope,
          gradeId: data.scope !== AnnouncementScope.INSTITUTION ? data.gradeId ?? null : null,
          subjectId: data.scope === AnnouncementScope.SUBJECT ? data.subjectId ?? null : null,
          authorUserId: req.user!.id,
          isPinned: data.isPinned,
        },
      });

      if (created.scope === AnnouncementScope.SUBJECT && created.gradeId && created.subjectId) {
        await notifySubjectStudents(created.gradeId, created.subjectId, {
          type: NotificationType.ANNOUNCEMENT,
          priority: data.priority,
          titleEn: created.titleEn,
          titleTa: created.titleTa,
          bodyEn: created.bodyEn.slice(0, 140),
          bodyTa: created.bodyTa.slice(0, 140),
          referenceType: 'Announcement',
          referenceId: created.id,
        });
      } else if (created.scope === AnnouncementScope.GRADE && created.gradeId) {
        await notifyGradeStudents(created.gradeId, {
          type: NotificationType.ANNOUNCEMENT,
          priority: data.priority,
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
          priority: data.priority,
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

const deviceTokenSchema = z.object({
  fcmToken: z.string().min(10).max(512).optional(),
  token: z.string().min(10).max(512).optional(),
  tokenType: z.nativeEnum(DeviceTokenType).optional(),
  platform: z.string().max(20).optional(),
  deviceName: z.string().max(120).optional(),
});

router.post('/notifications/device-token', authenticate, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const parsed = deviceTokenSchema.parse(req.body);
    const rawToken = (parsed.fcmToken || parsed.token || '').trim();
    if (!rawToken) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Push token (token or fcmToken) is required');
    }
    const inferredType =
      parsed.tokenType ??
      (rawToken.startsWith('ExponentPushToken[') || rawToken.startsWith('ExpoPushToken[')
        ? DeviceTokenType.EXPO
        : DeviceTokenType.FCM);

    const saved = await prisma.deviceToken.upsert({
      where: { fcmToken: rawToken },
      update: {
        userId: req.user!.id,
        tokenType: inferredType,
        ...(parsed.platform ? { platform: parsed.platform } : {}),
        ...(parsed.deviceName ? { deviceName: parsed.deviceName } : {}),
        lastSeenAt: new Date(),
      },
      create: {
        userId: req.user!.id,
        fcmToken: rawToken,
        tokenType: inferredType,
        platform: parsed.platform ?? 'android',
        deviceName: parsed.deviceName ?? null,
        lastSeenAt: new Date(),
      },
    });
    sendSuccess(res, saved, 201);
  } catch (err) {
    next(err);
  }
});

router.delete('/notifications/device-token', authenticate, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const parsed = deviceTokenSchema.parse(req.body ?? {});
    const rawToken = (parsed.fcmToken || parsed.token || '').trim();
    if (!rawToken) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Push token (token or fcmToken) is required');
    }
    await prisma.deviceToken.deleteMany({
      where: { userId: req.user!.id, fcmToken: rawToken },
    });
    sendSuccess(res, { removed: true });
  } catch (err) {
    next(err);
  }
});

router.get('/notifications/unread-count', authenticate, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const [medium, important, highest] = await Promise.all([
      prisma.notification.count({
        where: buildNotificationWhere(req.user!.id, true, NotificationPriority.MEDIUM),
      }),
      prisma.notification.count({
        where: buildNotificationWhere(req.user!.id, true, NotificationPriority.IMPORTANT),
      }),
      prisma.notification.count({
        where: buildNotificationWhere(req.user!.id, true, NotificationPriority.HIGHEST),
      }),
    ]);
    sendSuccess(res, {
      unreadCount: medium + important + highest,
      byPriority: {
        MEDIUM: medium,
        IMPORTANT: important,
        HIGHEST: highest,
      },
    });
  } catch (err) {
    next(err);
  }
});

router.get('/notifications', authenticate, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const unreadOnly = req.query.unreadOnly === 'true';
    const rawPriority = typeof req.query.priority === 'string' ? req.query.priority.toUpperCase() : undefined;
    const priority =
      rawPriority && Object.values(NotificationPriority).includes(rawPriority as NotificationPriority)
        ? (rawPriority as NotificationPriority)
        : undefined;

    const items = await prisma.notification.findMany({
      where: buildNotificationWhere(req.user!.id, unreadOnly, priority),
      orderBy: { createdAt: 'desc' },
      take: 60,
    });
    sendSuccess(res, items.map(attachPriorityMeta));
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

router.delete('/notifications/:id', authenticate, async (req: Request, res: Response, next: NextFunction) => {
  try {
    await prisma.notification.deleteMany({
      where: { id: String(req.params.id), recipientUserId: req.user!.id },
    });
    sendSuccess(res, { deleted: true });
  } catch (err) {
    next(err);
  }
});

router.post(
  '/notifications/broadcast',
  authenticate,
  authorizeRoles(UserRole.ADMIN, UserRole.TEACHER),
  validateBody(
    z.object({
      titleEn: z.string().min(2),
      titleTa: z.string().min(2),
      bodyEn: z.string().min(2),
      bodyTa: z.string().min(2),
      priority: z.nativeEnum(NotificationPriority).default(NotificationPriority.MEDIUM),
      gradeId: z.string().optional(),
      subjectId: z.string().optional(),
    }),
  ),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { titleEn, titleTa, bodyEn, bodyTa, priority, gradeId, subjectId } = req.body;
      if (req.user!.role === UserRole.TEACHER) {
        if (!gradeId) {
          throw new AppError(403, 'FORBIDDEN', 'Teachers must specify a gradeId for notifications');
        }
        if (subjectId) {
          await assertTeacherAssigned(req.user!, gradeId, subjectId);
        } else {
          await assertTeacherAssignedToGrade(req.user!, gradeId);
        }
      }

      if (gradeId && subjectId) {
        await notifySubjectStudents(gradeId, subjectId, {
          type: NotificationType.GENERAL,
          priority,
          titleEn,
          titleTa,
          bodyEn,
          bodyTa,
        });
      } else if (gradeId) {
        await notifyGradeStudents(gradeId, {
          type: NotificationType.GENERAL,
          priority,
          titleEn,
          titleTa,
          bodyEn,
          bodyTa,
        });
      } else {
        const users = await prisma.user.findMany({ where: { isActive: true }, select: { id: true } });
        await notifyUsers({
          userIds: users.map((u) => u.id),
          type: NotificationType.GENERAL,
          priority,
          titleEn,
          titleTa,
          bodyEn,
          bodyTa,
        });
      }
      sendSuccess(res, { sent: true, priority }, 201);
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
