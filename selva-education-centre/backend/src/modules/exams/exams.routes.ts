import { Router, Request, Response, NextFunction } from 'express';
import {
  AttemptStatus,
  Difficulty,
  ExamType,
  MarkingMode,
  NotificationType,
  QuestionType,
  UserRole,
} from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../../config/prisma';
import { AppError, sendSuccess } from '../../utils/apiResponse';
import { authenticate } from '../../middleware/authenticate';
import {
  assertStudentRegisteredForSubject,
  assertTeacherAssigned,
  authorizeRoles,
  getStudentRegisteredSubjectIds,
  getTeacherAssignedPairs,
} from '../../middleware/authorize';
import { validateBody } from '../../middleware/validate';
import { notifySubjectStudents, notifyUsers } from '../notifications/notifications.service';

const router = Router();
router.use(authenticate);

const createQuestionSchema = z.object({
  gradeId: z.string().min(1),
  subjectId: z.string().min(1),
  moduleId: z.string().optional().nullable(),
  topicId: z.string().optional().nullable(),
  questionType: z.nativeEnum(QuestionType),
  promptEn: z.string().min(2),
  promptTa: z.string().min(2),
  optionsJson: z
    .array(
      z.object({
        key: z.string().min(1).max(4),
        textEn: z.string().min(1),
        textTa: z.string().min(1),
      }),
    )
    .optional(),
  correctOption: z.string().max(8).optional(),
  explanationEn: z.string().optional(),
  explanationTa: z.string().optional(),
  sampleAnswerEn: z.string().optional(),
  sampleAnswerTa: z.string().optional(),
  marks: z.number().positive().default(1),
  difficulty: z.nativeEnum(Difficulty).default(Difficulty.MEDIUM),
});

const createExamSchema = z.object({
  gradeId: z.string().min(1),
  subjectId: z.string().min(1),
  moduleId: z.string().optional().nullable(),
  teacherId: z.string().min(1).optional(),
  titleEn: z.string().min(2).max(200),
  titleTa: z.string().min(2).max(260),
  descriptionEn: z.string().optional(),
  descriptionTa: z.string().optional(),
  examType: z.nativeEnum(ExamType).default(ExamType.UNIT_EXAM),
  durationMinutes: z.number().int().positive().max(360),
  passMarks: z.number().min(0),
  startTime: z.string().datetime(),
  endTime: z.string().datetime(),
  maxAttempts: z.number().int().positive().max(10).default(1),
  showInstantResults: z.boolean().default(true),
  showExplanations: z.boolean().default(true),
  showLeaderboard: z.boolean().default(true),
  isPublished: z.boolean().default(true),
  questionIds: z.array(z.string().min(1)).min(1),
});

const saveAnswersSchema = z.object({
  answers: z.array(
    z.object({
      questionId: z.string().min(1),
      selectedOption: z.string().max(8).optional().nullable(),
      shortAnswerText: z.string().max(4000).optional().nullable(),
    }),
  ),
});

const manualGradeSchema = z.object({
  grades: z.array(
    z.object({
      questionId: z.string().min(1),
      marksAwarded: z.number().min(0),
      teacherFeedback: z.string().max(1000).optional(),
    }),
  ),
});

// --- Question Bank ---
router.get('/questions', authorizeRoles(UserRole.ADMIN, UserRole.TEACHER), async (req, res, next) => {
  try {
    const gradeId = typeof req.query.gradeId === 'string' ? req.query.gradeId : undefined;
    const subjectId = typeof req.query.subjectId === 'string' ? req.query.subjectId : undefined;
    const moduleId = typeof req.query.moduleId === 'string' ? req.query.moduleId : undefined;
    const topicId = typeof req.query.topicId === 'string' ? req.query.topicId : undefined;
    const questionType = typeof req.query.type === 'string' ? (req.query.type as QuestionType) : undefined;

    let teacherScope: Record<string, unknown> = {};
    if (req.user!.role === UserRole.TEACHER) {
      const pairs = await getTeacherAssignedPairs(req.user!);
      if (pairs.length === 0) {
        return sendSuccess(res, []);
      }
      const scoped = pairs.filter(
        (p) => (!gradeId || p.gradeId === gradeId) && (!subjectId || p.subjectId === subjectId),
      );
      if (scoped.length === 0) {
        throw new AppError(403, 'FORBIDDEN', 'You are not assigned to this grade and subject');
      }
      teacherScope = {
        OR: scoped.map((p) => ({ gradeId: p.gradeId, subjectId: p.subjectId })),
      };
    }

    const questions = await prisma.question.findMany({
      where: {
        isActive: true,
        ...(gradeId ? { gradeId } : {}),
        ...(subjectId ? { subjectId } : {}),
        ...(moduleId ? { moduleId } : {}),
        ...(topicId ? { topicId } : {}),
        ...(questionType ? { questionType } : {}),
        ...teacherScope,
      },
      orderBy: { createdAt: 'desc' },
      include: { grade: true, subject: true, module: true, topic: true },
    });
    sendSuccess(res, questions);
  } catch (err) {
    next(err);
  }
});

router.post(
  '/questions',
  authorizeRoles(UserRole.ADMIN, UserRole.TEACHER),
  validateBody(createQuestionSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const data = req.body as z.infer<typeof createQuestionSchema>;
      await assertTeacherAssigned(req.user!, data.gradeId, data.subjectId);

      if (data.questionType === QuestionType.MCQ && (!data.optionsJson?.length || !data.correctOption)) {
        throw new AppError(400, 'VALIDATION_ERROR', 'MCQ questions require options and correctOption');
      }

      let teacherId = req.user!.teacherId;
      if (!teacherId) {
        const firstTeacher = await prisma.teacher.findFirst();
        if (!firstTeacher) throw new AppError(400, 'VALIDATION_ERROR', 'No teacher profile exists');
        teacherId = firstTeacher.id;
      }

      const created = await prisma.question.create({
        data: {
          gradeId: data.gradeId,
          subjectId: data.subjectId,
          moduleId: data.moduleId ?? null,
          topicId: data.topicId ?? null,
          createdByTeacherId: teacherId,
          questionType: data.questionType,
          promptEn: data.promptEn,
          promptTa: data.promptTa,
          optionsJson: data.optionsJson ?? undefined,
          correctOption: data.correctOption ?? null,
          explanationEn: data.explanationEn ?? null,
          explanationTa: data.explanationTa ?? null,
          sampleAnswerEn: data.sampleAnswerEn ?? null,
          sampleAnswerTa: data.sampleAnswerTa ?? null,
          marks: data.marks,
          difficulty: data.difficulty,
        },
      });
      sendSuccess(res, created, 201);
    } catch (err) {
      next(err);
    }
  },
);

// --- Examinations ---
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

    const exams = await prisma.examination.findMany({
      where: {
        ...(gradeId ? { gradeId } : {}),
        ...(subjectId ? { subjectId } : {}),
        ...studentSubjectFilter,
        ...(req.user!.role === UserRole.STUDENT ? { isPublished: true } : {}),
        ...(req.user!.role === UserRole.TEACHER ? { createdByTeacherId: req.user!.teacherId } : {}),
      },
      orderBy: { startTime: 'desc' },
      include: {
        grade: true,
        subject: true,
        _count: { select: { examQuestions: true, attempts: true } },
        attempts: req.user!.studentId
          ? {
              where: { studentId: req.user!.studentId },
              orderBy: { attemptNumber: 'desc' },
              select: {
                id: true,
                attemptNumber: true,
                status: true,
                autoMarks: true,
                manualMarks: true,
                totalMarks: true,
                percentage: true,
                passed: true,
                submittedAt: true,
              },
            }
          : false,
      },
    });
    sendSuccess(res, exams);
  } catch (err) {
    next(err);
  }
});

router.post(
  '/',
  authorizeRoles(UserRole.ADMIN, UserRole.TEACHER),
  validateBody(createExamSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const data = req.body as z.infer<typeof createExamSchema>;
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
          if (!firstTeacher) throw new AppError(400, 'VALIDATION_ERROR', 'No teacher profile exists');
          teacherId = firstTeacher.id;
        }
      }

      const questions = await prisma.question.findMany({
        where: { id: { in: data.questionIds }, isActive: true },
      });
      if (questions.length !== data.questionIds.length) {
        throw new AppError(400, 'VALIDATION_ERROR', 'One or more questionIds are invalid');
      }
      const mismatched = questions.filter((q) => q.gradeId !== data.gradeId || q.subjectId !== data.subjectId);
      if (mismatched.length > 0) {
        throw new AppError(
          400,
          'VALIDATION_ERROR',
          'All questions must belong to the examination grade and subject',
          { mismatchedQuestionIds: mismatched.map((m) => m.id) },
        );
      }

      const totalMarks = questions.reduce((sum, q) => sum + Number(q.marks), 0);

      const exam = await prisma.examination.create({
        data: {
          gradeId: data.gradeId,
          subjectId: data.subjectId,
          moduleId: data.moduleId ?? null,
          createdByTeacherId: teacherId,
          titleEn: data.titleEn,
          titleTa: data.titleTa,
          descriptionEn: data.descriptionEn,
          descriptionTa: data.descriptionTa,
          examType: data.examType,
          durationMinutes: data.durationMinutes,
          totalMarks,
          passMarks: data.passMarks,
          startTime: new Date(data.startTime),
          endTime: new Date(data.endTime),
          maxAttempts: data.maxAttempts,
          showInstantResults: data.showInstantResults,
          showExplanations: data.showExplanations,
          showLeaderboard: data.showLeaderboard,
          isPublished: data.isPublished,
          examQuestions: {
            create: data.questionIds.map((questionId, idx) => ({
              questionId,
              sortOrder: idx + 1,
            })),
          },
        },
        include: { examQuestions: true },
      });

      if (exam.isPublished) {
        await notifySubjectStudents(exam.gradeId, exam.subjectId, {
          type: NotificationType.EXAM,
          titleEn: 'New Online Examination Scheduled',
          titleTa: 'புதிய இணையவழிப் பரீட்சை அறிவிக்கப்பட்டது',
          bodyEn: exam.titleEn,
          bodyTa: exam.titleTa,
          referenceType: 'Examination',
          referenceId: exam.id,
        });
      }

      sendSuccess(res, exam, 201);
    } catch (err) {
      next(err);
    }
  },
);

// Student: Start Timed Exam
router.post('/:id/start', authorizeRoles(UserRole.STUDENT), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const examId = String(req.params.id);
    const exam = await prisma.examination.findUnique({
      where: { id: examId },
      include: {
        examQuestions: {
          orderBy: { sortOrder: 'asc' },
          include: {
            question: {
              select: {
                id: true,
                questionType: true,
                promptEn: true,
                promptTa: true,
                optionsJson: true,
                marks: true,
                topic: { select: { id: true, titleEn: true, titleTa: true } },
              },
            },
          },
        },
      },
    });

    if (!exam || !exam.isPublished || exam.gradeId !== req.user!.studentGradeId) {
      throw new AppError(404, 'NOT_FOUND', 'Examination not available');
    }
    await assertStudentRegisteredForSubject(req.user!, exam.gradeId, exam.subjectId);

    const now = new Date();
    if (now < exam.startTime || now > exam.endTime) {
      throw new AppError(422, 'UNPROCESSABLE_ENTITY', 'Examination is outside the scheduled time window');
    }

    // Resume existing IN_PROGRESS attempt if present
    const existingInProgress = await prisma.examAttempt.findFirst({
      where: { examinationId: examId, studentId: req.user!.studentId!, status: AttemptStatus.IN_PROGRESS },
      include: { answers: true },
    });

    if (existingInProgress) {
      return sendSuccess(res, {
        attempt: existingInProgress,
        exam: {
          id: exam.id,
          titleEn: exam.titleEn,
          titleTa: exam.titleTa,
          durationMinutes: exam.durationMinutes,
          totalMarks: exam.totalMarks,
        },
        questions: exam.examQuestions.map((eq) => ({
          ...eq.question,
          marks: eq.marksOverride ?? eq.question.marks,
        })),
      });
    }

    const attemptCount = await prisma.examAttempt.count({
      where: { examinationId: examId, studentId: req.user!.studentId! },
    });
    if (attemptCount >= exam.maxAttempts) {
      throw new AppError(409, 'CONFLICT', 'Maximum attempts reached for this examination');
    }

    const expiresAt = new Date(Math.min(exam.endTime.getTime(), now.getTime() + exam.durationMinutes * 60_000));

    const attempt = await prisma.examAttempt.create({
      data: {
        examinationId: examId,
        studentId: req.user!.studentId!,
        attemptNumber: attemptCount + 1,
        status: AttemptStatus.IN_PROGRESS,
        startedAt: now,
        expiresAt,
      },
      include: { answers: true },
    });

    sendSuccess(
      res,
      {
        attempt,
        exam: {
          id: exam.id,
          titleEn: exam.titleEn,
          titleTa: exam.titleTa,
          durationMinutes: exam.durationMinutes,
          totalMarks: exam.totalMarks,
        },
        questions: exam.examQuestions.map((eq) => ({
          ...eq.question,
          marks: eq.marksOverride ?? eq.question.marks,
        })),
      },
      201,
    );
  } catch (err) {
    next(err);
  }
});

// Autosave answers during attempt
router.patch(
  '/attempts/:attemptId/answers',
  authorizeRoles(UserRole.STUDENT),
  validateBody(saveAnswersSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const attemptId = String(req.params.attemptId);
      const { answers } = req.body as z.infer<typeof saveAnswersSchema>;

      const attempt = await prisma.examAttempt.findUnique({
        where: { id: attemptId },
        include: { examination: { include: { examQuestions: { include: { question: true } } } } },
      });
      if (!attempt || attempt.studentId !== req.user!.studentId) {
        throw new AppError(404, 'NOT_FOUND', 'Exam attempt not found');
      }
      if (attempt.status !== AttemptStatus.IN_PROGRESS) {
        throw new AppError(409, 'CONFLICT', 'Exam attempt is already submitted');
      }
      if (attempt.expiresAt && Date.now() > new Date(attempt.expiresAt).getTime() + 60_000) {
        throw new AppError(422, 'ATTEMPT_EXPIRED', 'Examination time limit has expired');
      }

      const qMap = new Map(attempt.examination.examQuestions.map((eq) => [eq.questionId, eq.question]));

      await prisma.$transaction(
        answers
          .filter((a) => qMap.has(a.questionId))
          .map((a) => {
            const q = qMap.get(a.questionId)!;
            const mode = q.questionType === QuestionType.MCQ ? MarkingMode.AUTO_MARKED : MarkingMode.TEACHER_MARKED;
            return prisma.studentAnswer.upsert({
              where: { attemptId_questionId: { attemptId, questionId: a.questionId } },
              update: {
                selectedOption: a.selectedOption ?? null,
                shortAnswerText: a.shortAnswerText ?? null,
              },
              create: {
                attemptId,
                questionId: a.questionId,
                selectedOption: a.selectedOption ?? null,
                shortAnswerText: a.shortAnswerText ?? null,
                markingMode: mode,
              },
            });
          }),
      );

      sendSuccess(res, { saved: true });
    } catch (err) {
      next(err);
    }
  },
);

// Submit Exam + Automatic MCQ Evaluation inside Transaction
router.post(
  '/attempts/:attemptId/submit',
  authorizeRoles(UserRole.STUDENT),
  validateBody(saveAnswersSchema.optional()),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const attemptId = String(req.params.attemptId);
      const body = req.body as z.infer<typeof saveAnswersSchema> | undefined;

      const result = await prisma.$transaction(async (tx) => {
        const attempt = await tx.examAttempt.findUnique({
          where: { id: attemptId },
          include: {
            answers: true,
            examination: {
              include: {
                examQuestions: {
                  orderBy: { sortOrder: 'asc' },
                  include: { question: true },
                },
              },
            },
          },
        });

        if (!attempt || attempt.studentId !== req.user!.studentId) {
          throw new AppError(404, 'NOT_FOUND', 'Exam attempt not found');
        }
        if (attempt.status !== AttemptStatus.IN_PROGRESS) {
          throw new AppError(409, 'CONFLICT', 'Exam attempt has already been submitted');
        }
        if (attempt.expiresAt && Date.now() > new Date(attempt.expiresAt).getTime() + 60_000) {
          throw new AppError(422, 'ATTEMPT_EXPIRED', 'Examination time limit has expired');
        }

        const incomingMap = new Map((body?.answers ?? []).map((a) => [a.questionId, a]));
        const savedMap = new Map(attempt.answers.map((a) => [a.questionId, a]));

        let autoMarks = 0;
        let hasShortAnswer = false;
        const now = new Date();

        for (const eq of attempt.examination.examQuestions) {
          const q = eq.question;
          const qMarks = Number(eq.marksOverride ?? q.marks);
          const incoming = incomingMap.get(q.id);
          const existing = savedMap.get(q.id);

          const selectedOption = incoming?.selectedOption ?? existing?.selectedOption ?? null;
          const shortAnswerText = incoming?.shortAnswerText ?? existing?.shortAnswerText ?? null;

          if (q.questionType === QuestionType.MCQ) {
            const isCorrect = Boolean(selectedOption && q.correctOption && selectedOption === q.correctOption);
            const awarded = isCorrect ? qMarks : 0;
            autoMarks += awarded;

            await tx.studentAnswer.upsert({
              where: { attemptId_questionId: { attemptId, questionId: q.id } },
              update: {
                selectedOption,
                markingMode: MarkingMode.AUTO_MARKED,
                isCorrect,
                marksAwarded: awarded,
                gradedAt: now,
              },
              create: {
                attemptId,
                questionId: q.id,
                selectedOption,
                markingMode: MarkingMode.AUTO_MARKED,
                isCorrect,
                marksAwarded: awarded,
                gradedAt: now,
              },
            });
          } else {
            hasShortAnswer = true;
            await tx.studentAnswer.upsert({
              where: { attemptId_questionId: { attemptId, questionId: q.id } },
              update: {
                shortAnswerText,
                markingMode: MarkingMode.TEACHER_MARKED,
              },
              create: {
                attemptId,
                questionId: q.id,
                shortAnswerText,
                markingMode: MarkingMode.TEACHER_MARKED,
              },
            });
          }
        }

        const totalExamMarks = Number(attempt.examination.totalMarks) || 1;
        const finalStatus = hasShortAnswer ? AttemptStatus.PENDING_MANUAL_GRADING : AttemptStatus.GRADED;
        const percentage = Number(((autoMarks / totalExamMarks) * 100).toFixed(2));
        const passed = finalStatus === AttemptStatus.GRADED ? autoMarks >= Number(attempt.examination.passMarks) : null;

        return tx.examAttempt.update({
          where: { id: attemptId },
          data: {
            status: finalStatus,
            submittedAt: now,
            autoMarks,
            totalMarks: autoMarks,
            percentage,
            passed,
            ...(finalStatus === AttemptStatus.GRADED ? { gradedAt: now } : {}),
          },
          include: { answers: true },
        });
      });

      sendSuccess(res, result);
    } catch (err) {
      next(err);
    }
  },
);

// View Result + Topic Breakdown + Clearly Distinguished Auto vs Teacher Marks
router.get('/attempts/:attemptId/result', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const attempt = await prisma.examAttempt.findUnique({
      where: { id: String(req.params.attemptId) },
      include: {
        student: { include: { user: { select: { fullName: true } } } },
        examination: {
          include: {
            subject: true,
            grade: true,
            examQuestions: {
              orderBy: { sortOrder: 'asc' },
              include: { question: { include: { topic: true } } },
            },
          },
        },
        answers: true,
      },
    });

    if (!attempt) throw new AppError(404, 'NOT_FOUND', 'Exam attempt not found');
    if (req.user!.role === UserRole.STUDENT && attempt.studentId !== req.user!.studentId) {
      throw new AppError(403, 'FORBIDDEN', 'Cannot view another student result');
    }
    if (req.user!.role === UserRole.TEACHER) {
      await assertTeacherAssigned(req.user!, attempt.examination.gradeId, attempt.examination.subjectId);
    }

    const hideDetails =
      req.user!.role === UserRole.STUDENT &&
      !attempt.examination.showInstantResults &&
      attempt.status !== AttemptStatus.GRADED;

    const answerMap = new Map(attempt.answers.map((a) => [a.questionId, a]));
    const topicMap = new Map<string, { topicTitleEn: string; topicTitleTa: string; earned: number; max: number }>();

    const breakdown = attempt.examination.examQuestions.map((eq) => {
      const q = eq.question;
      const maxMarks = Number(eq.marksOverride ?? q.marks);
      const ans = answerMap.get(q.id);
      const earned = Number(ans?.marksAwarded ?? 0);

      const topicKey = q.topic?.id ?? 'GENERAL';
      const currentTopic = topicMap.get(topicKey) ?? {
        topicTitleEn: q.topic?.titleEn ?? 'General',
        topicTitleTa: q.topic?.titleTa ?? 'பொது',
        earned: 0,
        max: 0,
      };
      currentTopic.earned += earned;
      currentTopic.max += maxMarks;
      topicMap.set(topicKey, currentTopic);

      return {
        questionId: q.id,
        questionType: q.questionType,
        markingMode: q.questionType === QuestionType.MCQ ? MarkingMode.AUTO_MARKED : MarkingMode.TEACHER_MARKED,
        promptEn: q.promptEn,
        promptTa: q.promptTa,
        maxMarks,
        marksAwarded: hideDetails ? null : ans?.marksAwarded ?? null,
        selectedOption: ans?.selectedOption ?? null,
        shortAnswerText: ans?.shortAnswerText ?? null,
        isCorrect: hideDetails ? null : ans?.isCorrect ?? null,
        correctOption: attempt.examination.showExplanations && !hideDetails ? q.correctOption : null,
        explanationEn: attempt.examination.showExplanations && !hideDetails ? q.explanationEn : null,
        explanationTa: attempt.examination.showExplanations && !hideDetails ? q.explanationTa : null,
        teacherFeedback: ans?.teacherFeedback ?? null,
      };
    });

    sendSuccess(res, {
      attempt: {
        id: attempt.id,
        status: attempt.status,
        autoMarks: attempt.autoMarks,
        manualMarks: attempt.manualMarks,
        totalMarks: attempt.totalMarks,
        examTotalMarks: attempt.examination.totalMarks,
        percentage: attempt.percentage,
        passed: attempt.passed,
        submittedAt: attempt.submittedAt,
        gradedAt: attempt.gradedAt,
      },
      examination: {
        id: attempt.examination.id,
        titleEn: attempt.examination.titleEn,
        titleTa: attempt.examination.titleTa,
        subject: attempt.examination.subject,
        grade: attempt.examination.grade,
      },
      topicAnalysis: Array.from(topicMap.values()),
      questions: breakdown,
    });
  } catch (err) {
    next(err);
  }
});

// Teacher: List Attempts & Manual Mark Short Answers
router.get('/:id/attempts', authorizeRoles(UserRole.ADMIN, UserRole.TEACHER), async (req, res, next) => {
  try {
    const exam = await prisma.examination.findUnique({ where: { id: String(req.params.id) } });
    if (!exam) throw new AppError(404, 'NOT_FOUND', 'Examination not found');
    await assertTeacherAssigned(req.user!, exam.gradeId, exam.subjectId);

    const attempts = await prisma.examAttempt.findMany({
      where: { examinationId: exam.id, status: { not: AttemptStatus.IN_PROGRESS } },
      orderBy: { submittedAt: 'desc' },
      include: {
        student: { include: { user: { select: { fullName: true, username: true } } } },
      },
    });
    sendSuccess(res, attempts);
  } catch (err) {
    next(err);
  }
});

router.patch(
  '/attempts/:attemptId/manual-grade',
  authorizeRoles(UserRole.ADMIN, UserRole.TEACHER),
  validateBody(manualGradeSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const attemptId = String(req.params.attemptId);
      const { grades } = req.body as z.infer<typeof manualGradeSchema>;

      const attempt = await prisma.examAttempt.findUnique({
        where: { id: attemptId },
        include: {
          student: true,
          examination: { include: { examQuestions: { include: { question: true } } } },
        },
      });
      if (!attempt) throw new AppError(404, 'NOT_FOUND', 'Exam attempt not found');
      await assertTeacherAssigned(req.user!, attempt.examination.gradeId, attempt.examination.subjectId);

      const qMap = new Map(
        attempt.examination.examQuestions.map((eq) => [
          eq.questionId,
          { q: eq.question, maxMarks: Number(eq.marksOverride ?? eq.question.marks) },
        ]),
      );

      const now = new Date();
      const updated = await prisma.$transaction(async (tx) => {
        for (const g of grades) {
          const entry = qMap.get(g.questionId);
          if (!entry || entry.q.questionType !== QuestionType.SHORT_ANSWER) {
            throw new AppError(400, 'VALIDATION_ERROR', `Question ${g.questionId} is not teacher-marked`);
          }
          if (g.marksAwarded > entry.maxMarks) {
            throw new AppError(400, 'VALIDATION_ERROR', `Marks cannot exceed ${entry.maxMarks}`);
          }
          await tx.studentAnswer.upsert({
            where: { attemptId_questionId: { attemptId, questionId: g.questionId } },
            update: {
              markingMode: MarkingMode.TEACHER_MARKED,
              marksAwarded: g.marksAwarded,
              teacherFeedback: g.teacherFeedback ?? null,
              gradedAt: now,
            },
            create: {
              attemptId,
              questionId: g.questionId,
              markingMode: MarkingMode.TEACHER_MARKED,
              marksAwarded: g.marksAwarded,
              teacherFeedback: g.teacherFeedback ?? null,
              gradedAt: now,
            },
          });
        }

        const allAnswers = await tx.studentAnswer.findMany({ where: { attemptId } });
        const manualMarks = allAnswers
          .filter((a) => a.markingMode === MarkingMode.TEACHER_MARKED)
          .reduce((sum, a) => sum + Number(a.marksAwarded ?? 0), 0);
        const autoMarks = Number(attempt.autoMarks);
        const totalMarks = autoMarks + manualMarks;
        const examTotal = Number(attempt.examination.totalMarks) || 1;
        const percentage = Number(((totalMarks / examTotal) * 100).toFixed(2));
        const passed = totalMarks >= Number(attempt.examination.passMarks);

        return tx.examAttempt.update({
          where: { id: attemptId },
          data: {
            manualMarks,
            totalMarks,
            percentage,
            passed,
            status: AttemptStatus.GRADED,
            gradedByTeacherId: req.user!.teacherId ?? null,
            gradedAt: now,
          },
        });
      });

      await notifyUsers({
        userIds: [attempt.student.userId],
        type: NotificationType.EXAM,
        titleEn: 'Exam Result Finalized',
        titleTa: 'பரீட்சை முடிவு வெளியிடப்பட்டது',
        bodyEn: `${attempt.examination.titleEn}: ${updated.totalMarks}/${attempt.examination.totalMarks}`,
        bodyTa: `${attempt.examination.titleTa}: ${updated.totalMarks}/${attempt.examination.totalMarks}`,
        referenceType: 'ExamAttempt',
        referenceId: updated.id,
      });

      sendSuccess(res, updated);
    } catch (err) {
      next(err);
    }
  },
);

// Leaderboard
router.get('/:id/leaderboard', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const exam = await prisma.examination.findUnique({ where: { id: String(req.params.id) } });
    if (!exam) throw new AppError(404, 'NOT_FOUND', 'Examination not found');
    if (req.user!.role === UserRole.STUDENT) {
      if (!exam.showLeaderboard || exam.gradeId !== req.user!.studentGradeId) {
        throw new AppError(403, 'FORBIDDEN', 'Leaderboard is not enabled for this examination');
      }
      await assertStudentRegisteredForSubject(req.user!, exam.gradeId, exam.subjectId);
    }

    const attempts = await prisma.examAttempt.findMany({
      where: { examinationId: exam.id, status: AttemptStatus.GRADED },
      orderBy: [{ totalMarks: 'desc' }, { submittedAt: 'asc' }],
      take: 30,
      include: {
        student: { include: { user: { select: { fullName: true } } } },
      },
    });

    const ranked = attempts.map((a, idx) => ({
      rank: idx + 1,
      studentId: a.studentId,
      studentName: a.student.user.fullName,
      totalMarks: a.totalMarks,
      percentage: a.percentage,
    }));

    sendSuccess(res, ranked);
  } catch (err) {
    next(err);
  }
});

// Student Exam History
router.get('/results/my-history', authorizeRoles(UserRole.STUDENT), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const history = await prisma.examAttempt.findMany({
      where: { studentId: req.user!.studentId!, status: { not: AttemptStatus.IN_PROGRESS } },
      orderBy: { submittedAt: 'desc' },
      include: {
        examination: { include: { subject: true, grade: true } },
      },
    });
    sendSuccess(res, history);
  } catch (err) {
    next(err);
  }
});

export default router;
