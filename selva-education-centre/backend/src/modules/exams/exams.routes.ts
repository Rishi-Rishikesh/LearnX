import { Router, Request, Response, NextFunction } from 'express';
import multer from 'multer';
import {
  AnswerReviewPolicy,
  ApprovalPolicyMode,
  AssessmentCategory,
  AssessmentCoverageType,
  AssessmentEntityType,
  AssessmentStatus,
  AssessmentVisibilityScope,
  AttemptStatus,
  Difficulty,
  ExamType,
  ExtensionRequestStatus,
  MarkingMode,
  NotificationPriority,
  NotificationType,
  QuestionType,
  ResultReleaseMode,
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
import { recordAuditLog } from '../audit/audit.service';
import {
  normalizeCategoryKey,
  resolveApprovalPolicy,
} from '../assessments/approvalPolicy.service';
import {
  destroyCloudinaryAsset,
  uploadAcademicImageToCloudinary,
} from '../profile/cloudinary.service';
import {
  applyAttemptOrdering,
  buildAttemptOrdering,
  buildExamAnalytics,
  calculateQuestionEffectiveMarks,
  computeExamTotalMarks,
  evaluateStudentResultVisibility,
  streamExamAnalyticsExcel,
  streamExamAnalyticsPdf,
  type AttemptOrdering,
} from './examAnalytics.service';
import { validateCoverageTargets } from '../lessons/lessonCoverage.service';

const router = Router();
router.use(authenticate);

const diagramUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
});

function deriveExamPolicyKey(input: {
  policyCategoryKey?: string | null;
  examType?: ExamType;
  customCategory?: string | null;
}): string {
  if (input.policyCategoryKey && input.policyCategoryKey.trim()) {
    return normalizeCategoryKey(input.policyCategoryKey);
  }
  switch (input.examType) {
    case ExamType.PRACTICE_TEST:
      return 'PRACTICE';
    case ExamType.MODEL_PAPER:
      return 'MODEL';
    case ExamType.TERM_EXAM:
      return 'TERM';
    case ExamType.UNIT_EXAM:
    default:
      if (input.customCategory && input.customCategory.trim()) {
        return normalizeCategoryKey(input.customCategory);
      }
      return 'MONTHLY';
  }
}

const createQuestionSchema = z.object({
  gradeId: z.string().min(1),
  subjectId: z.string().min(1),
  moduleId: z.string().optional().nullable(),
  topicId: z.string().optional().nullable(),
  questionType: z.nativeEnum(QuestionType),
  prompt: z.string().min(2).optional(),
  promptEn: z.string().min(2).optional(),
  promptTa: z.string().min(2).optional(),
  optionsJson: z
    .array(
      z.object({
        key: z.string().min(1).max(8),
        text: z.string().min(1).optional(),
        textEn: z.string().min(1).optional(),
        textTa: z.string().min(1).optional(),
      }),
    )
    .optional(),
  subQuestionsJson: z
    .array(
      z.object({
        label: z.string().min(1).max(16),
        prompt: z.string().min(1).optional(),
        promptEn: z.string().min(1).optional(),
        promptTa: z.string().optional(),
        marks: z.number().positive(),
      }),
    )
    .optional(),
  correctOption: z.string().max(8).optional(),
  explanationEn: z.string().optional(),
  explanationTa: z.string().optional(),
  sampleAnswerEn: z.string().optional(),
  sampleAnswerTa: z.string().optional(),
  marks: z.number().positive().optional(),
  difficulty: z.nativeEnum(Difficulty).default(Difficulty.MEDIUM),
  lessonIds: z.array(z.string().min(1)).optional(),
});

const createExamSchema = z.object({
  gradeId: z.string().min(1),
  subjectId: z.string().min(1),
  moduleId: z.string().optional().nullable(),
  teacherId: z.string().min(1).optional(),
  title: z.string().min(2).max(260).optional(),
  titleEn: z.string().min(2).max(200).optional(),
  titleTa: z.string().min(2).max(260).optional(),
  description: z.string().optional(),
  descriptionEn: z.string().optional(),
  descriptionTa: z.string().optional(),
  instructions: z.string().max(5000).optional(),
  examType: z.nativeEnum(ExamType).default(ExamType.UNIT_EXAM),
  category: z.nativeEnum(AssessmentCategory).optional(),
  coverageType: z.nativeEnum(AssessmentCoverageType).default(AssessmentCoverageType.SUBJECT_WIDE),
  visibilityScope: z.nativeEnum(AssessmentVisibilityScope).default(AssessmentVisibilityScope.BOTH),
  lessonIds: z.array(z.string().min(1)).optional(),
  chapterIds: z.array(z.string().min(1)).optional(),
  unitIds: z.array(z.string().min(1)).optional(),
  customCategory: z.string().max(60).optional().nullable(),
  policyCategoryKey: z.string().max(60).optional().nullable(),
  defaultMarkPerQuestion: z.number().positive().max(1000).optional().nullable(),
  marksOverrides: z.record(z.string(), z.number().positive().max(1000)).optional(),
  durationMinutes: z.number().int().positive().max(360),
  passMarks: z.number().min(0),
  startTime: z.string().datetime(),
  endTime: z.string().datetime(),
  maxAttempts: z.number().int().positive().max(10).default(1),
  showInstantResults: z.boolean().default(true),
  showExplanations: z.boolean().default(true),
  showLeaderboard: z.boolean().default(true),
  randomizeQuestions: z.boolean().default(false),
  randomizeOptions: z.boolean().default(false),
  answerReviewPolicy: z.nativeEnum(AnswerReviewPolicy).default(AnswerReviewPolicy.AFTER_SUBMIT),
  resultReleaseMode: z.nativeEnum(ResultReleaseMode).default(ResultReleaseMode.IMMEDIATE),
  resultReleaseDelayMinutes: z.number().int().min(0).max(43200).optional().nullable(),
  resultReleaseAt: z.string().datetime().optional().nullable(),
  resultsPublished: z.boolean().default(true),
  isPublished: z.boolean().default(true),
  questionIds: z.array(z.string().min(1)).min(1),
});

const extensionRequestSchema = z.object({
  reason: z.string().min(3).max(1000),
  requestedMinutes: z.number().int().min(5).max(180).default(20),
});

const extensionDecisionSchema = z.object({
  decision: z.enum(['APPROVE', 'REJECT']),
  approvedMinutes: z.number().int().min(1).max(180).optional(),
  comment: z.string().max(1000).optional(),
});

function canStudentViewMarks(
  exam: { showInstantResults: boolean; resultsPublished?: boolean | null },
  attempt: { status: AttemptStatus },
): boolean {
  if (exam.resultsPublished === false) return false;
  if (!exam.showInstantResults && attempt.status !== AttemptStatus.GRADED) return false;
  return true;
}

function canStudentViewAnswers(
  exam: {
    showExplanations: boolean;
    answerReviewPolicy?: AnswerReviewPolicy | null;
    endTime?: Date | string | null;
    resultsPublished?: boolean | null;
  },
  now = new Date(),
): boolean {
  if (!exam.showExplanations) return false;
  const policy = exam.answerReviewPolicy ?? AnswerReviewPolicy.AFTER_SUBMIT;
  switch (policy) {
    case AnswerReviewPolicy.NEVER:
      return false;
    case AnswerReviewPolicy.AFTER_EXAM_CLOSES:
      return Boolean(exam.endTime && now.getTime() >= new Date(exam.endTime).getTime());
    case AnswerReviewPolicy.AFTER_TEACHER_RELEASE:
      return exam.resultsPublished !== false;
    case AnswerReviewPolicy.AFTER_SUBMIT:
    default:
      return true;
  }
}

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

      const promptEn = (data.promptEn ?? data.prompt ?? data.promptTa ?? '').trim();
      const promptTa = (data.promptTa ?? data.prompt ?? data.promptEn ?? '').trim();
      if (promptEn.length < 2) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Question prompt is required (Tamil, English, or mixed Unicode)');
      }

      const normalizedOptions = data.optionsJson?.map((opt) => {
        const textEn = (opt.textEn ?? opt.text ?? opt.textTa ?? '').trim();
        const textTa = (opt.textTa ?? opt.text ?? opt.textEn ?? '').trim();
        if (!textEn) {
          throw new AppError(400, 'VALIDATION_ERROR', `Option ${opt.key} requires text`);
        }
        return { key: opt.key, textEn, textTa };
      });

      const normalizedSubQuestions = data.subQuestionsJson?.map((sq) => {
        const spEn = (sq.promptEn ?? sq.prompt ?? sq.promptTa ?? '').trim();
        const spTa = (sq.promptTa ?? sq.prompt ?? sq.promptEn ?? '').trim();
        if (!spEn) {
          throw new AppError(400, 'VALIDATION_ERROR', `Sub-question ${sq.label} requires text`);
        }
        return { label: sq.label, promptEn: spEn, promptTa: spTa, marks: sq.marks };
      });

      if (data.questionType === QuestionType.MCQ && (!normalizedOptions?.length || !data.correctOption)) {
        throw new AppError(400, 'VALIDATION_ERROR', 'MCQ questions require options and correctOption');
      }

      // Compute effective marks: for STRUCTURED with subparts, sum subparts to avoid parent/child double-counting
      let effectiveMarks = data.marks ?? 1;
      if (data.questionType === QuestionType.STRUCTURED && normalizedSubQuestions?.length) {
        effectiveMarks = Number(
          normalizedSubQuestions.reduce((sum, sq) => sum + sq.marks, 0).toFixed(2),
        );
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
          promptEn,
          promptTa,
          optionsJson: normalizedOptions ?? undefined,
          subQuestionsJson: normalizedSubQuestions ?? undefined,
          correctOption: data.correctOption ?? null,
          explanationEn: data.explanationEn ?? null,
          explanationTa: data.explanationTa ?? null,
          sampleAnswerEn: data.sampleAnswerEn ?? null,
          sampleAnswerTa: data.sampleAnswerTa ?? null,
          marks: effectiveMarks,
          difficulty: data.difficulty,
          ...(data.lessonIds?.length
            ? {
                lessonLinks: {
                  create: [...new Set(data.lessonIds)].map((lessonId) => ({
                    lessonId,
                    topicId: data.topicId ?? null,
                  })),
                },
              }
            : {}),
        },
      });
      sendSuccess(res, created, 201);
    } catch (err) {
      next(err);
    }
  },
);

// Upload / replace a question diagram or image in Cloudinary (`exams/diagrams`)
router.post(
  '/questions/:id/diagram',
  authorizeRoles(UserRole.ADMIN, UserRole.TEACHER),
  diagramUpload.single('file'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const id = String(req.params.id);
      const existing = await prisma.question.findUnique({ where: { id } });
      if (!existing || !existing.isActive) {
        throw new AppError(404, 'NOT_FOUND', 'Question not found');
      }
      await assertTeacherAssigned(req.user!, existing.gradeId, existing.subjectId);

      const file = req.file;
      if (!file) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Diagram image file is required (field name: "file")');
      }

      const uploaded = await uploadAcademicImageToCloudinary(
        file.buffer,
        'exams/diagrams',
        existing.id,
        { declaredMime: file.mimetype, maxMb: 10 },
      );

      let updated;
      try {
        updated = await prisma.question.update({
          where: { id },
          data: {
            diagramUrl: uploaded.secureUrl,
            diagramPublicId: uploaded.publicId,
          },
        });
      } catch (dbErr) {
        // Roll back newly uploaded Cloudinary image if DB update fails
        await destroyCloudinaryAsset(uploaded.publicId);
        throw dbErr;
      }

      // Destroy previous diagram ONLY AFTER DB update succeeds
      if (existing.diagramPublicId && existing.diagramPublicId !== uploaded.publicId) {
        await destroyCloudinaryAsset(existing.diagramPublicId);
      }

      await recordAuditLog({
        actorUserId: req.user!.id,
        action: 'QUESTION_DIAGRAM_UPDATED',
        entityType: 'Question',
        entityId: id,
        details: { folder: uploaded.folder, publicId: uploaded.publicId },
        ipAddress: req.ip,
      });

      sendSuccess(res, {
        id: updated.id,
        diagramUrl: updated.diagramUrl,
        diagramPublicId: updated.diagramPublicId,
      });
    } catch (err) {
      next(err);
    }
  },
);

router.patch(
  '/questions/:id',
  authorizeRoles(UserRole.ADMIN, UserRole.TEACHER),
  validateBody(createQuestionSchema.partial()),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const id = String(req.params.id);
      const existing = await prisma.question.findUnique({ where: { id } });
      if (!existing || !existing.isActive) throw new AppError(404, 'NOT_FOUND', 'Question not found');
      await assertTeacherAssigned(req.user!, existing.gradeId, existing.subjectId);
      const updated = await prisma.question.update({ where: { id }, data: req.body });
      sendSuccess(res, updated);
    } catch (err) {
      next(err);
    }
  },
);

router.delete(
  '/questions/:id',
  authorizeRoles(UserRole.ADMIN, UserRole.TEACHER),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const id = String(req.params.id);
      const existing = await prisma.question.findUnique({ where: { id } });
      if (!existing || !existing.isActive) throw new AppError(404, 'NOT_FOUND', 'Question not found');
      await assertTeacherAssigned(req.user!, existing.gradeId, existing.subjectId);
      await prisma.question.update({ where: { id }, data: { isActive: false } });
      sendSuccess(res, { deleted: true });
    } catch (err) {
      next(err);
    }
  },
);

// --- Examinations & MCQ Quizzes ---
router.get('/quizzes', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const gradeId =
      req.user!.role === UserRole.STUDENT
        ? req.user!.studentGradeId
        : typeof req.query.gradeId === 'string'
          ? req.query.gradeId
          : undefined;
    const subjectId = typeof req.query.subjectId === 'string' ? req.query.subjectId : undefined;
    const moduleId = typeof req.query.moduleId === 'string' ? req.query.moduleId : undefined;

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

    const quizzes = await prisma.examination.findMany({
      where: {
        examType: ExamType.PRACTICE_TEST,
        ...(gradeId ? { gradeId } : {}),
        ...(subjectId ? { subjectId } : {}),
        ...(moduleId ? { moduleId } : {}),
        ...studentSubjectFilter,
        ...(req.user!.role === UserRole.STUDENT
          ? {
              isPublished: true,
              approvalStatus: AssessmentStatus.PUBLISHED,
              visibilityScope: { not: AssessmentVisibilityScope.LESSON_ONLY },
            }
          : {}),
        ...(req.user!.role === UserRole.TEACHER ? { createdByTeacherId: req.user!.teacherId } : {}),
      },
      orderBy: { startTime: 'desc' },
      include: {
        grade: true,
        subject: true,
        module: true,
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
    sendSuccess(res, quizzes);
  } catch (err) {
    next(err);
  }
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

    const exams = await prisma.examination.findMany({
      where: {
        ...(gradeId ? { gradeId } : {}),
        ...(subjectId ? { subjectId } : {}),
        ...studentSubjectFilter,
        ...(req.user!.role === UserRole.STUDENT
          ? {
              isPublished: true,
              approvalStatus: AssessmentStatus.PUBLISHED,
              visibilityScope: { not: AssessmentVisibilityScope.LESSON_ONLY },
            }
          : {}),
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
    const isStudent = req.user!.role === UserRole.STUDENT;
    const sanitized = exams.map((ex) => {
      if (!isStudent || ex.resultsPublished !== false || !Array.isArray(ex.attempts)) {
        return ex;
      }
      return {
        ...ex,
        attempts: ex.attempts.map((a) => ({
          ...a,
          autoMarks: null,
          manualMarks: null,
          totalMarks: null,
          percentage: null,
          passed: null,
        })),
      };
    });
    sendSuccess(res, sanitized);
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

      const titleEn = (data.titleEn ?? data.title ?? data.titleTa ?? '').trim();
      const titleTa = (data.titleTa ?? data.title ?? data.titleEn ?? '').trim();
      if (titleEn.length < 2) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Exam title is required');
      }
      const descriptionEn = data.descriptionEn ?? data.description ?? undefined;
      const descriptionTa = data.descriptionTa ?? data.description ?? undefined;

      const startDate = new Date(data.startTime);
      const endDate = new Date(data.endTime);
      if (endDate <= startDate) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Exam endTime must be after startTime');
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

      const questionMap = new Map(questions.map((q) => [q.id, q]));
      const marksCalcInput = data.questionIds.map((qId) => {
        const q = questionMap.get(qId)!;
        const explicitOverride = data.marksOverrides?.[qId] ?? null;
        return {
          questionId: qId,
          marksOverride: explicitOverride,
          question: q,
        };
      });

      const { totalMarks, invalidQuestionIds, perQuestionMarks } = computeExamTotalMarks(
        marksCalcInput,
        data.defaultMarkPerQuestion ?? null,
      );
      if (invalidQuestionIds.length > 0 || totalMarks <= 0) {
        throw new AppError(
          400,
          'VALIDATION_ERROR',
          'Every question must have valid positive marks before creating or publishing an examination',
          { invalidQuestionIds },
        );
      }

      const policyKey = deriveExamPolicyKey({
        policyCategoryKey: data.policyCategoryKey,
        examType: data.examType,
        customCategory: data.customCategory,
      });
      const policyMode = await resolveApprovalPolicy(AssessmentEntityType.EXAMINATION, policyKey);

      const isAdmin = req.user!.role === UserRole.ADMIN;
      const teacherCanDirectPublish = policyMode === ApprovalPolicyMode.DIRECT_PUBLISH;
      const shouldPublish = Boolean(data.isPublished) && (isAdmin || teacherCanDirectPublish);

      const inferredCategory =
        data.category ??
        (data.examType === ExamType.PRACTICE_TEST
          ? AssessmentCategory.MCQ_TEST
          : data.examType === ExamType.MODEL_PAPER
            ? AssessmentCategory.MODEL_PAPER
            : AssessmentCategory.EXAMINATION);

      const hasCoverageInput =
        data.coverageType !== AssessmentCoverageType.SUBJECT_WIDE ||
        Boolean(data.lessonIds?.length || data.chapterIds?.length || data.unitIds?.length);
      const validatedCoverage = hasCoverageInput
        ? await validateCoverageTargets({
            gradeId: data.gradeId,
            subjectId: data.subjectId,
            coverageType: data.coverageType,
            lessonIds: data.lessonIds,
            chapterIds: data.chapterIds,
            unitIds: data.unitIds,
          })
        : { lessonIds: [], chapterIds: [], unitIds: [] };

      const exam = await prisma.examination.create({
        data: {
          gradeId: data.gradeId,
          subjectId: data.subjectId,
          moduleId: data.moduleId ?? null,
          createdByTeacherId: teacherId,
          titleEn,
          titleTa,
          descriptionEn,
          descriptionTa,
          instructions: data.instructions ?? null,
          examType: data.examType,
          category: inferredCategory,
          coverageType: data.coverageType,
          visibilityScope: data.visibilityScope,
          customCategory: data.customCategory ?? null,
          defaultMarkPerQuestion: data.defaultMarkPerQuestion ?? null,
          resultReleaseMode: data.resultReleaseMode,
          resultReleaseDelayMinutes: data.resultReleaseDelayMinutes ?? null,
          resultReleaseAt: data.resultReleaseAt ? new Date(data.resultReleaseAt) : null,
          approvalStatus: shouldPublish ? AssessmentStatus.PUBLISHED : AssessmentStatus.DRAFT,
          isPublished: shouldPublish,
          version: 1,
          durationMinutes: data.durationMinutes,
          totalMarks,
          passMarks: data.passMarks,
          startTime: startDate,
          endTime: endDate,
          maxAttempts: data.maxAttempts,
          showInstantResults: data.showInstantResults,
          showExplanations: data.showExplanations,
          showLeaderboard: data.showLeaderboard,
          randomizeQuestions: data.randomizeQuestions,
          randomizeOptions: data.randomizeOptions,
          answerReviewPolicy: data.answerReviewPolicy,
          resultsPublished: data.resultsPublished,
          resultsPublishedAt: data.resultsPublished ? new Date() : null,
          ...(validatedCoverage.lessonIds.length > 0
            ? { lessonLinks: { create: validatedCoverage.lessonIds.map((lessonId) => ({ lessonId })) } }
            : {}),
          ...(validatedCoverage.chapterIds.length > 0
            ? { chapterLinks: { create: validatedCoverage.chapterIds.map((chapterId) => ({ chapterId })) } }
            : {}),
          ...(validatedCoverage.unitIds.length > 0
            ? { unitLinks: { create: validatedCoverage.unitIds.map((unitId) => ({ unitId })) } }
            : {}),
          examQuestions: {
            create: data.questionIds.map((questionId, idx) => ({
              questionId,
              sortOrder: idx + 1,
              marksOverride:
                data.marksOverrides?.[questionId] ??
                (data.defaultMarkPerQuestion != null &&
                questionMap.get(questionId)?.questionType !== QuestionType.STRUCTURED
                  ? perQuestionMarks.get(questionId) ?? null
                  : null),
            })),
          },
        },
        include: { examQuestions: true },
      });

      if (typeof prisma.assessmentApprovalLog?.create === 'function') {
        await prisma.assessmentApprovalLog.create({
          data: {
            entityType: AssessmentEntityType.EXAMINATION,
            entityId: exam.id,
            examinationId: exam.id,
            version: exam.version,
            fromStatus: null,
            toStatus: exam.approvalStatus,
            actorUserId: req.user!.id,
            actorRole: req.user!.role,
            comment: shouldPublish
              ? isAdmin
                ? `Published by Admin (policy: ${policyKey} -> ${policyMode})`
                : `Direct-published by Teacher under policy (${policyKey} -> DIRECT_PUBLISH)`
              : `Saved as DRAFT (policy: ${policyKey} -> ${policyMode})`,
          },
        });
      }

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

      sendSuccess(res, { ...exam, appliedPolicy: { categoryKey: policyKey, policyMode } }, 201);
    } catch (err) {
      next(err);
    }
  },
);

// 3-Page Student Preview (Admin / assigned Teacher) — NEVER exposes correct answers or marking schemes
router.get('/:id/preview', authorizeRoles(UserRole.ADMIN, UserRole.TEACHER), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const exam = await prisma.examination.findUnique({
      where: { id: String(req.params.id) },
      include: {
        grade: true,
        subject: true,
        examQuestions: {
          orderBy: { sortOrder: 'asc' },
          include: {
            question: {
              select: {
                id: true,
                questionType: true,
                promptEn: true,
                promptTa: true,
                diagramUrl: true,
                optionsJson: true,
                subQuestionsJson: true,
                marks: true,
                topic: { select: { id: true, titleEn: true, titleTa: true } },
              },
            },
          },
        },
      },
    });

    if (!exam) throw new AppError(404, 'NOT_FOUND', 'Examination not found');
    await assertTeacherAssigned(req.user!, exam.gradeId, exam.subjectId);

    const sanitizedQuestions = exam.examQuestions.map((eq, idx) => {
      const q = eq.question;
      const effectiveMarks = calculateQuestionEffectiveMarks(q, eq.marksOverride) ?? Number(q.marks);
      const safeOptions = Array.isArray(q.optionsJson)
        ? (q.optionsJson as Array<{ key?: string; textEn?: string; textTa?: string }>).map((o) => ({
            key: o.key,
            textEn: o.textEn,
            textTa: o.textTa,
          }))
        : undefined;
      return {
        id: q.id,
        order: idx + 1,
        questionType: q.questionType,
        promptEn: q.promptEn,
        promptTa: q.promptTa,
        diagramUrl: q.diagramUrl ?? null,
        optionsJson: safeOptions,
        subQuestionsJson: q.subQuestionsJson ?? undefined,
        marks: effectiveMarks,
        topic: q.topic ?? null,
      };
    });

    sendSuccess(res, {
      page1: {
        id: exam.id,
        titleEn: exam.titleEn,
        titleTa: exam.titleTa,
        descriptionEn: exam.descriptionEn,
        descriptionTa: exam.descriptionTa,
        instructions: exam.instructions ?? null,
        category: exam.category,
        customCategory: exam.customCategory ?? null,
        examType: exam.examType,
        grade: exam.grade,
        subject: exam.subject,
        startTime: exam.startTime,
        endTime: exam.endTime,
        durationMinutes: exam.durationMinutes,
        totalMarks: Number(exam.totalMarks),
        passMarks: Number(exam.passMarks),
        maxAttempts: exam.maxAttempts,
        approvalStatus: exam.approvalStatus,
        resultReleaseMode: exam.resultReleaseMode,
      },
      page2: sanitizedQuestions,
      page3: {
        finishInstructions:
          'Review all answered questions before submitting. Once submitted, answers cannot be edited unless an authorised exception is granted.',
        totalQuestions: sanitizedQuestions.length,
        totalMarks: Number(exam.totalMarks),
        durationMinutes: exam.durationMinutes,
        maxAttempts: exam.maxAttempts,
      },
    });
  } catch (err) {
    next(err);
  }
});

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
                diagramUrl: true,
                optionsJson: true,
                subQuestionsJson: true,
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

    // Check individual approved extra-time extension (does not alter exam schedule for other students)
    const approvedExtension =
      typeof prisma.examExtensionRequest?.findFirst === 'function'
        ? await prisma.examExtensionRequest.findFirst({
            where: {
              examinationId: examId,
              studentId: req.user!.studentId!,
              status: ExtensionRequestStatus.APPROVED,
            },
            orderBy: { revisedEndTime: 'desc' },
          })
        : null;

    const effectiveEndTime =
      approvedExtension?.revisedEndTime && approvedExtension.revisedEndTime > exam.endTime
        ? approvedExtension.revisedEndTime
        : exam.endTime;

    const now = new Date();
    if (now < exam.startTime || now > effectiveEndTime) {
      throw new AppError(422, 'UNPROCESSABLE_ENTITY', 'Examination is outside the scheduled time window');
    }

    const baseQuestions = exam.examQuestions.map((eq) => ({
      ...eq.question,
      marks: calculateQuestionEffectiveMarks(eq.question, eq.marksOverride) ?? Number(eq.question.marks),
    }));

    // Resume existing IN_PROGRESS attempt if present (preserving stable per-attempt ordering)
    const existingInProgress = await prisma.examAttempt.findFirst({
      where: { examinationId: examId, studentId: req.user!.studentId!, status: AttemptStatus.IN_PROGRESS },
      include: { answers: true },
    });

    if (existingInProgress) {
      const storedOrdering: Partial<AttemptOrdering> = {
        questionOrder: Array.isArray(existingInProgress.questionOrderJson)
          ? (existingInProgress.questionOrderJson as string[])
          : undefined,
        optionOrder:
          existingInProgress.optionOrderJson && typeof existingInProgress.optionOrderJson === 'object'
            ? (existingInProgress.optionOrderJson as Record<string, string[]>)
            : undefined,
      };
      return sendSuccess(res, {
        attempt: existingInProgress,
        exam: {
          id: exam.id,
          titleEn: exam.titleEn,
          titleTa: exam.titleTa,
          instructions: exam.instructions ?? null,
          durationMinutes: exam.durationMinutes,
          totalMarks: exam.totalMarks,
          effectiveEndTime,
        },
        questions: applyAttemptOrdering(baseQuestions, storedOrdering),
      });
    }

    const attemptCount = await prisma.examAttempt.count({
      where: { examinationId: examId, studentId: req.user!.studentId! },
    });
    if (attemptCount >= exam.maxAttempts) {
      throw new AppError(409, 'CONFLICT', 'Maximum attempts reached for this examination');
    }

    const extraMinutes = approvedExtension?.approvedMinutes ?? 0;
    const expiresAt = new Date(
      Math.min(
        effectiveEndTime.getTime(),
        now.getTime() + (exam.durationMinutes + extraMinutes) * 60_000,
      ),
    );

    const ordering = buildAttemptOrdering(
      exam.examQuestions,
      exam.randomizeQuestions,
      exam.randomizeOptions,
    );

    const attempt = await prisma.examAttempt.create({
      data: {
        examinationId: examId,
        studentId: req.user!.studentId!,
        attemptNumber: attemptCount + 1,
        status: AttemptStatus.IN_PROGRESS,
        startedAt: now,
        expiresAt,
        questionOrderJson: ordering.questionOrder,
        optionOrderJson: ordering.optionOrder,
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
          instructions: exam.instructions ?? null,
          durationMinutes: exam.durationMinutes,
          totalMarks: exam.totalMarks,
          effectiveEndTime,
        },
        questions: applyAttemptOrdering(baseQuestions, ordering),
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
          const qMarks = calculateQuestionEffectiveMarks(q, eq.marksOverride) ?? Number(q.marks);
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

    const isStudent = req.user!.role === UserRole.STUDENT;
    const visibility = isStudent
      ? evaluateStudentResultVisibility(attempt.examination, attempt)
      : {
          marksVisible: true,
          answersVisible: true,
          isProvisional: attempt.status === AttemptStatus.PENDING_MANUAL_GRADING,
          reason: null,
          availableAt: null,
        };
    const allowMarks = visibility.marksVisible;
    const allowAnswers = visibility.answersVisible;

    const answerMap = new Map(attempt.answers.map((a) => [a.questionId, a]));
    const topicMap = new Map<string, { topicTitleEn: string; topicTitleTa: string; earned: number; max: number }>();

    const breakdown = attempt.examination.examQuestions.map((eq) => {
      const q = eq.question;
      const maxMarks = calculateQuestionEffectiveMarks(q, eq.marksOverride) ?? Number(q.marks);
      const ans = answerMap.get(q.id);
      const earned = allowMarks ? Number(ans?.marksAwarded ?? 0) : 0;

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
        diagramUrl: q.diagramUrl ?? null,
        maxMarks,
        marksAwarded: allowMarks ? ans?.marksAwarded ?? null : null,
        selectedOption: ans?.selectedOption ?? null,
        shortAnswerText: ans?.shortAnswerText ?? null,
        isCorrect: allowMarks ? ans?.isCorrect ?? null : null,
        correctOption: allowAnswers ? q.correctOption : null,
        explanationEn: allowAnswers ? q.explanationEn : null,
        explanationTa: allowAnswers ? q.explanationTa : null,
        teacherFeedback: allowMarks ? ans?.teacherFeedback ?? null : null,
      };
    });

    sendSuccess(res, {
      attempt: {
        id: attempt.id,
        status: attempt.status,
        isProvisional: visibility.isProvisional,
        autoMarks: allowMarks ? attempt.autoMarks : null,
        manualMarks: allowMarks && !visibility.isProvisional ? attempt.manualMarks : null,
        totalMarks: allowMarks ? attempt.totalMarks : null,
        examTotalMarks: attempt.examination.totalMarks,
        percentage: allowMarks ? attempt.percentage : null,
        passed: allowMarks && !visibility.isProvisional ? attempt.passed : null,
        submittedAt: attempt.submittedAt,
        gradedAt: attempt.gradedAt,
      },
      visibility,
      examination: {
        id: attempt.examination.id,
        titleEn: attempt.examination.titleEn,
        titleTa: attempt.examination.titleTa,
        subject: attempt.examination.subject,
        grade: attempt.examination.grade,
        resultsPublished: attempt.examination.resultsPublished,
        resultReleaseMode: attempt.examination.resultReleaseMode,
        answerReviewPolicy: attempt.examination.answerReviewPolicy,
        answersVisible: allowAnswers,
      },
      topicAnalysis: allowMarks ? Array.from(topicMap.values()) : [],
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
          if (!entry || entry.q.questionType === QuestionType.MCQ) {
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

// Teacher / Admin: Explicit Exam Result Publication
router.patch(
  '/:id/publish-results',
  authorizeRoles(UserRole.ADMIN, UserRole.TEACHER),
  validateBody(z.object({ resultsPublished: z.boolean() })),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const examId = String(req.params.id);
      const { resultsPublished } = req.body as { resultsPublished: boolean };
      const exam = await prisma.examination.findUnique({ where: { id: examId } });
      if (!exam) throw new AppError(404, 'NOT_FOUND', 'Examination not found');
      await assertTeacherAssigned(req.user!, exam.gradeId, exam.subjectId);

      const wasPublished = exam.resultsPublished;
      const updated = await prisma.examination.update({
        where: { id: examId },
        data: {
          resultsPublished,
          resultsPublishedAt: resultsPublished ? new Date() : null,
        },
      });

      await recordAuditLog({
        actorUserId: req.user!.id,
        action: resultsPublished ? 'EXAM_RESULTS_PUBLISHED' : 'EXAM_RESULTS_UNPUBLISHED',
        entityType: 'Examination',
        entityId: examId,
        ipAddress: req.ip,
      });

      if (resultsPublished && !wasPublished) {
        const attempts = await prisma.examAttempt.findMany({
          where: { examinationId: examId, status: { not: AttemptStatus.IN_PROGRESS } },
          select: { student: { select: { userId: true } } },
        });
        const userIds = attempts.map((a) => a.student.userId);
        if (userIds.length > 0) {
          await notifyUsers({
            userIds,
            type: NotificationType.EXAM,
            gradeId: exam.gradeId,
            subjectId: exam.subjectId,
            titleEn: 'Examination Results Published',
            titleTa: 'பரீட்சை முடிவுகள் வெளியிடப்பட்டன',
            bodyEn: `Results are now available for "${exam.titleEn}".`,
            bodyTa: `"${exam.titleTa}" பரீட்சை முடிவுகள் இப்போது பார்க்கலாம்.`,
            referenceType: 'Examination',
            referenceId: examId,
          });
        }
      }

      sendSuccess(res, updated);
    } catch (err) {
      next(err);
    }
  },
);

// --- Extra-Time / Extension Requests (individual student only) ---
router.post(
  '/:id/extension-requests',
  authorizeRoles(UserRole.STUDENT),
  validateBody(extensionRequestSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const examId = String(req.params.id);
      const { reason, requestedMinutes } = req.body as z.infer<typeof extensionRequestSchema>;
      const exam = await prisma.examination.findUnique({
        where: { id: examId },
        include: { createdByTeacher: { select: { userId: true } } },
      });
      if (!exam || !exam.isPublished || exam.gradeId !== req.user!.studentGradeId) {
        throw new AppError(404, 'NOT_FOUND', 'Examination not found');
      }
      await assertStudentRegisteredForSubject(req.user!, exam.gradeId, exam.subjectId);

      const created = await prisma.examExtensionRequest.create({
        data: {
          examinationId: examId,
          studentId: req.user!.studentId!,
          reason,
          requestedMinutes,
          originalEndTime: exam.endTime,
          status: ExtensionRequestStatus.PENDING,
        },
      });

      const admins = await prisma.user.findMany({
        where: { role: UserRole.ADMIN, isActive: true },
        select: { id: true },
      });
      const notifyIds = [...new Set([...admins.map((a) => a.id), exam.createdByTeacher.userId])];
      if (notifyIds.length > 0) {
        await notifyUsers({
          userIds: notifyIds,
          type: NotificationType.EXAM,
          priority: NotificationPriority.IMPORTANT,
          titleEn: 'Exam Extra-Time Request',
          titleTa: 'பரீட்சை கூடுதல் நேரக் கோரிக்கை',
          bodyEn: `${req.user!.fullName} requested +${requestedMinutes} min for "${exam.titleEn}".`,
          bodyTa: `${req.user!.fullName} "${exam.titleTa}" பரீட்சைக்கு +${requestedMinutes} நிமிடங்கள் கோரியுள்ளார்.`,
          referenceType: 'ExamExtensionRequest',
          referenceId: created.id,
        });
      }

      sendSuccess(res, created, 201);
    } catch (err) {
      next(err);
    }
  },
);

router.get(
  '/:id/extension-requests',
  authorizeRoles(UserRole.ADMIN, UserRole.TEACHER),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const exam = await prisma.examination.findUnique({ where: { id: String(req.params.id) } });
      if (!exam) throw new AppError(404, 'NOT_FOUND', 'Examination not found');
      await assertTeacherAssigned(req.user!, exam.gradeId, exam.subjectId);

      const requests = await prisma.examExtensionRequest.findMany({
        where: { examinationId: exam.id },
        orderBy: { createdAt: 'desc' },
        include: {
          student: { include: { user: { select: { fullName: true, username: true } } } },
        },
      });
      sendSuccess(res, requests);
    } catch (err) {
      next(err);
    }
  },
);

router.patch(
  '/extension-requests/:requestId',
  authorizeRoles(UserRole.ADMIN, UserRole.TEACHER),
  validateBody(extensionDecisionSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const requestId = String(req.params.requestId);
      const { decision, approvedMinutes, comment } = req.body as z.infer<typeof extensionDecisionSchema>;

      const existing = await prisma.examExtensionRequest.findUnique({
        where: { id: requestId },
        include: {
          examination: true,
          student: { select: { id: true, userId: true } },
        },
      });
      if (!existing) throw new AppError(404, 'NOT_FOUND', 'Extension request not found');
      await assertTeacherAssigned(req.user!, existing.examination.gradeId, existing.examination.subjectId);

      const now = new Date();
      const minutesToGrant = decision === 'APPROVE' ? approvedMinutes ?? existing.requestedMinutes : null;
      const revisedEndTime =
        decision === 'APPROVE' && minutesToGrant
          ? new Date(existing.originalEndTime.getTime() + minutesToGrant * 60_000)
          : null;

      const updated = await prisma.examExtensionRequest.update({
        where: { id: requestId },
        data: {
          status: decision === 'APPROVE' ? ExtensionRequestStatus.APPROVED : ExtensionRequestStatus.REJECTED,
          approvedMinutes: minutesToGrant,
          revisedEndTime,
          reviewedByUserId: req.user!.id,
          reviewComment: comment ?? null,
          reviewedAt: now,
        },
      });

      // Apply extension ONLY to this specific student's IN_PROGRESS attempt (never mutate global exam.endTime)
      if (decision === 'APPROVE' && minutesToGrant && revisedEndTime) {
        const activeAttempt = await prisma.examAttempt.findFirst({
          where: {
            examinationId: existing.examinationId,
            studentId: existing.studentId,
            status: AttemptStatus.IN_PROGRESS,
          },
        });
        if (activeAttempt) {
          const extendedAttemptExpiry = new Date(
            Math.max(activeAttempt.expiresAt.getTime(), activeAttempt.expiresAt.getTime() + minutesToGrant * 60_000),
          );
          await prisma.examAttempt.update({
            where: { id: activeAttempt.id },
            data: { expiresAt: extendedAttemptExpiry },
          });
        }
      }

      await recordAuditLog({
        actorUserId: req.user!.id,
        action: 'EXAM_EXTENSION_DECIDED',
        entityType: 'ExamExtensionRequest',
        entityId: requestId,
        details: {
          examinationId: existing.examinationId,
          studentId: existing.studentId,
          decision,
          approvedMinutes: minutesToGrant,
          revisedEndTime: revisedEndTime?.toISOString() ?? null,
          comment: comment ?? null,
        },
        ipAddress: req.ip,
      });

      await notifyUsers({
        userIds: [existing.student.userId],
        type: NotificationType.EXAM,
        priority: NotificationPriority.IMPORTANT,
        titleEn: decision === 'APPROVE' ? 'Extra Time Approved' : 'Extra Time Request Rejected',
        titleTa: decision === 'APPROVE' ? 'கூடுதல் நேரம் அனுமதிக்கப்பட்டது' : 'கூடுதல் நேரக் கோரிக்கை நிராகரிக்கப்பட்டது',
        bodyEn:
          decision === 'APPROVE'
            ? `You were granted +${minutesToGrant} min for "${existing.examination.titleEn}".${comment ? ` Note: ${comment}` : ''}`
            : `Your request for "${existing.examination.titleEn}" was rejected.${comment ? ` Reason: ${comment}` : ''}`,
        bodyTa:
          decision === 'APPROVE'
            ? `"${existing.examination.titleTa}" பரீட்சைக்கு +${minutesToGrant} நிமிடங்கள் வழங்கப்பட்டது.`
            : `"${existing.examination.titleTa}" பரீட்சைக்கான கோரிக்கை நிராகரிக்கப்பட்டது.`,
        referenceType: 'ExamExtensionRequest',
        referenceId: requestId,
      });

      sendSuccess(res, updated);
    } catch (err) {
      next(err);
    }
  },
);

// --- Exam Analytics & Downloadable Reports (PDF / Excel) ---
router.get(
  '/:id/analytics',
  authorizeRoles(UserRole.ADMIN, UserRole.TEACHER),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const exam = await prisma.examination.findUnique({ where: { id: String(req.params.id) } });
      if (!exam) throw new AppError(404, 'NOT_FOUND', 'Examination not found');
      await assertTeacherAssigned(req.user!, exam.gradeId, exam.subjectId);

      const analytics = await buildExamAnalytics(exam.id);
      sendSuccess(res, analytics);
    } catch (err) {
      next(err);
    }
  },
);

router.get(
  '/:id/report',
  authorizeRoles(UserRole.ADMIN, UserRole.TEACHER),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const format = String(req.query.format || 'pdf').toLowerCase();
      if (format !== 'pdf' && format !== 'xlsx') {
        throw new AppError(400, 'VALIDATION_ERROR', 'format must be "pdf" or "xlsx"');
      }
      const exam = await prisma.examination.findUnique({ where: { id: String(req.params.id) } });
      if (!exam) throw new AppError(404, 'NOT_FOUND', 'Examination not found');
      await assertTeacherAssigned(req.user!, exam.gradeId, exam.subjectId);

      const analytics = await buildExamAnalytics(exam.id);
      if (format === 'xlsx') {
        await streamExamAnalyticsExcel(res, analytics);
      } else {
        await streamExamAnalyticsPdf(res, analytics);
      }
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
      if (!exam.showLeaderboard || exam.resultsPublished === false || exam.gradeId !== req.user!.studentGradeId) {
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
    const sanitized = history.map((h) => {
      if (h.examination.resultsPublished === false) {
        return { ...h, autoMarks: null, manualMarks: null, totalMarks: null, percentage: null, passed: null };
      }
      return h;
    });
    sendSuccess(res, sanitized);
  } catch (err) {
    next(err);
  }
});

export default router;
