import { Router, Request, Response, NextFunction } from 'express';
import { NotificationType, SubmissionStatus, UserRole } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../../config/prisma';
import { resolveSafeFilePath, saveBuffer } from '../../config/storage';
import { AppError, sendSuccess } from '../../utils/apiResponse';
import { authenticate } from '../../middleware/authenticate';
import {
  assertStudentRegisteredForSubject,
  assertTeacherAssigned,
  authorizeRoles,
  getStudentRegisteredSubjectIds,
} from '../../middleware/authorize';
import { validateBody } from '../../middleware/validate';
import { memoryUpload, validateUploadedBuffer } from '../../middleware/upload';
import { notifySubjectStudents, notifyUsers } from '../notifications/notifications.service';

const router = Router();
router.use(authenticate);

const createAssignmentSchema = z.object({
  gradeId: z.string().min(1),
  subjectId: z.string().min(1),
  moduleId: z.string().optional().nullable(),
  topicId: z.string().optional().nullable(),
  teacherId: z.string().min(1).optional(),
  titleEn: z.string().trim().min(2).max(200),
  titleTa: z.string().trim().min(2).max(260),
  instructionsEn: z.string().min(2),
  instructionsTa: z.string().min(2),
  maxMarks: z.number().positive().default(100),
  dueDate: z.string().datetime(),
  isPublished: z.boolean().default(true),
});

const gradeSubmissionSchema = z.object({
  marks: z.number().min(0),
  feedback: z.string().max(2000).optional(),
});

router.get('/', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const gradeId =
      req.user!.role === UserRole.STUDENT
        ? req.user!.studentGradeId
        : typeof req.query.gradeId === 'string'
          ? req.query.gradeId
          : undefined;
    const subjectId = typeof req.query.subjectId === 'string' ? req.query.subjectId : undefined;

    let studentSubjectFilter: Record<string, unknown> = {};
    if (req.user!.role === UserRole.STUDENT) {
      const registeredSubjectIds = await getStudentRegisteredSubjectIds(req.user!);
      if (subjectId && !registeredSubjectIds.includes(subjectId)) {
        throw new AppError(403, 'FORBIDDEN', 'You are not registered for this subject');
      }
      if (registeredSubjectIds.length === 0) {
        return sendSuccess(res, []);
      }
      studentSubjectFilter = { subjectId: subjectId ?? { in: registeredSubjectIds } };
    }

    const assignments = await prisma.assignment.findMany({
      where: {
        ...(gradeId ? { gradeId } : {}),
        ...(subjectId ? { subjectId } : {}),
        ...studentSubjectFilter,
        ...(req.user!.role === UserRole.STUDENT ? { isPublished: true } : {}),
        ...(req.user!.role === UserRole.TEACHER ? { teacherId: req.user!.teacherId } : {}),
      },
      orderBy: { dueDate: 'asc' },
      include: {
        grade: true,
        subject: true,
        module: true,
        topic: true,
        teacher: { include: { user: { select: { fullName: true } } } },
        submissions: req.user!.studentId ? { where: { studentId: req.user!.studentId } } : false,
      },
    });
    sendSuccess(res, assignments);
  } catch (err) {
    next(err);
  }
});

router.post(
  '/',
  authorizeRoles(UserRole.ADMIN, UserRole.TEACHER),
  validateBody(createAssignmentSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const data = req.body as z.infer<typeof createAssignmentSchema>;
      await assertTeacherAssigned(req.user!, data.gradeId, data.subjectId);
      let teacherId = req.user!.teacherId || data.teacherId;
      if (!teacherId) {
        const assignedTeacher = await prisma.teacherAssignment.findFirst({
          where: { gradeId: data.gradeId, subjectId: data.subjectId },
          select: { teacherId: true },
        });
        if (assignedTeacher) {
          teacherId = assignedTeacher.teacherId;
        } else {
          const firstTeacher = await prisma.teacher.findFirst({ select: { id: true } });
          if (!firstTeacher) throw new AppError(400, 'VALIDATION_ERROR', 'No teacher profile exists to own assignment');
          teacherId = firstTeacher.id;
        }
      }

      const created = await prisma.assignment.create({
        data: {
          gradeId: data.gradeId,
          subjectId: data.subjectId,
          moduleId: data.moduleId ?? null,
          topicId: data.topicId ?? null,
          teacherId,
          titleEn: data.titleEn,
          titleTa: data.titleTa,
          instructionsEn: data.instructionsEn,
          instructionsTa: data.instructionsTa,
          maxMarks: data.maxMarks,
          dueDate: new Date(data.dueDate),
          isPublished: data.isPublished,
        },
      });

      if (created.isPublished) {
        await notifySubjectStudents(created.gradeId, created.subjectId, {
          type: NotificationType.ASSIGNMENT,
          titleEn: 'New Assignment Posted',
          titleTa: 'புதிய வீட்டுப்பாடம் வெளியிடப்பட்டது',
          bodyEn: `${created.titleEn} (Due: ${created.dueDate.toISOString().slice(0, 10)})`,
          bodyTa: `${created.titleTa} (கடைசி நாள்: ${created.dueDate.toISOString().slice(0, 10)})`,
          referenceType: 'Assignment',
          referenceId: created.id,
        });
      }

      sendSuccess(res, created, 201);
    } catch (err) {
      next(err);
    }
  },
);

router.post(
  '/:id/submit',
  authorizeRoles(UserRole.STUDENT),
  memoryUpload.single('file'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const assignmentId = String(req.params.id);
      const assignment = await prisma.assignment.findUnique({ where: { id: assignmentId } });
      if (!assignment || !assignment.isPublished || assignment.gradeId !== req.user!.studentGradeId) {
        throw new AppError(404, 'NOT_FOUND', 'Assignment not available');
      }
      await assertStudentRegisteredForSubject(req.user!, assignment.gradeId, assignment.subjectId);

      let fileKey: string | undefined;
      let fileName: string | undefined;
      let mimeType: string | undefined;
      let sizeBytes: number | undefined;

      if (req.file) {
        const verified = await validateUploadedBuffer(req.file, ['PDF', 'IMAGE']);
        const stored = await saveBuffer('submissions', verified.ext, req.file.buffer);
        fileKey = stored.storageKey;
        fileName = req.file.originalname;
        mimeType = verified.mime;
        sizeBytes = stored.sizeBytes;
      }

      const answerText = typeof req.body.answerText === 'string' ? req.body.answerText : undefined;
      if (!answerText && !fileKey) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Provide answer text or upload a file');
      }

      const isLate = new Date() > assignment.dueDate;
      const submission = await prisma.assignmentSubmission.upsert({
        where: { assignmentId_studentId: { assignmentId, studentId: req.user!.studentId! } },
        update: {
          answerText: answerText ?? null,
          ...(fileKey ? { fileKey, fileName, mimeType, sizeBytes } : {}),
          submittedAt: new Date(),
          status: isLate ? SubmissionStatus.LATE : SubmissionStatus.SUBMITTED,
        },
        create: {
          assignmentId,
          studentId: req.user!.studentId!,
          answerText: answerText ?? null,
          fileKey: fileKey ?? null,
          fileName: fileName ?? null,
          mimeType: mimeType ?? null,
          sizeBytes: sizeBytes ?? null,
          status: isLate ? SubmissionStatus.LATE : SubmissionStatus.SUBMITTED,
        },
      });

      sendSuccess(res, submission, 201);
    } catch (err) {
      next(err);
    }
  },
);

router.get(
  '/:id/submissions',
  authorizeRoles(UserRole.ADMIN, UserRole.TEACHER),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const assignment = await prisma.assignment.findUnique({ where: { id: String(req.params.id) } });
      if (!assignment) throw new AppError(404, 'NOT_FOUND', 'Assignment not found');
      await assertTeacherAssigned(req.user!, assignment.gradeId, assignment.subjectId);

      const submissions = await prisma.assignmentSubmission.findMany({
        where: { assignmentId: assignment.id },
        orderBy: { submittedAt: 'desc' },
        include: {
          student: {
            include: { user: { select: { fullName: true, username: true } } },
          },
        },
      });
      sendSuccess(res, submissions);
    } catch (err) {
      next(err);
    }
  },
);

router.get('/submissions/:submissionId/file', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const sub = await prisma.assignmentSubmission.findUnique({
      where: { id: String(req.params.submissionId) },
      include: { assignment: true },
    });
    if (!sub || !sub.fileKey) throw new AppError(404, 'NOT_FOUND', 'Submission file not found');

    if (req.user!.role === UserRole.STUDENT && sub.studentId !== req.user!.studentId) {
      throw new AppError(403, 'FORBIDDEN', 'Cannot access another student submission');
    }
    if (req.user!.role === UserRole.TEACHER) {
      await assertTeacherAssigned(req.user!, sub.assignment.gradeId, sub.assignment.subjectId);
    }

    const fullPath = resolveSafeFilePath(sub.fileKey);
    res.download(fullPath, sub.fileName || `submission-${sub.id}`);
  } catch (err) {
    next(err);
  }
});

router.patch(
  '/submissions/:submissionId/grade',
  authorizeRoles(UserRole.ADMIN, UserRole.TEACHER),
  validateBody(gradeSubmissionSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const subId = String(req.params.submissionId);
      const { marks, feedback } = req.body as z.infer<typeof gradeSubmissionSchema>;

      const sub = await prisma.assignmentSubmission.findUnique({
        where: { id: subId },
        include: { assignment: true, student: true },
      });
      if (!sub) throw new AppError(404, 'NOT_FOUND', 'Submission not found');
      await assertTeacherAssigned(req.user!, sub.assignment.gradeId, sub.assignment.subjectId);

      if (marks > Number(sub.assignment.maxMarks)) {
        throw new AppError(400, 'VALIDATION_ERROR', `Marks cannot exceed ${sub.assignment.maxMarks}`);
      }

      const updated = await prisma.assignmentSubmission.update({
        where: { id: subId },
        data: {
          marks,
          feedback: feedback ?? null,
          status: SubmissionStatus.GRADED,
          gradedByTeacherId: req.user!.teacherId ?? null,
          gradedAt: new Date(),
        },
      });

      await notifyUsers({
        userIds: [sub.student.userId],
        type: NotificationType.ASSIGNMENT,
        titleEn: 'Assignment Graded',
        titleTa: 'வீட்டுப்பாடம் மதிப்பிடப்பட்டது',
        bodyEn: `${sub.assignment.titleEn}: ${marks}/${sub.assignment.maxMarks}`,
        bodyTa: `${sub.assignment.titleTa}: ${marks}/${sub.assignment.maxMarks}`,
        referenceType: 'Assignment',
        referenceId: sub.assignmentId,
      });

      sendSuccess(res, updated);
    } catch (err) {
      next(err);
    }
  },
);

export default router;
