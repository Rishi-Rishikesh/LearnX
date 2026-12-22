import { Router, Request, Response, NextFunction } from 'express';
import {
  ApprovalPolicyMode,
  AssessmentCategory,
  AssessmentEntityType,
  AssessmentStatus,
  AttemptStatus,
  CorrectAnswerState,
  DocumentImportMode,
  DocumentJobStatus,
  ExamType,
  ExtractionMethod,
  NotificationPriority,
  NotificationType,
  QuestionReviewStatus,
  StorageScope,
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
import { notifyAdmins, notifySubjectStudents, notifyUsers } from '../notifications/notifications.service';
import { recordAuditLog } from '../audit/audit.service';
import { getAuthorizedDownloadUrl } from '../storage/storage.service';
import { b2GetObjectStream } from '../storage/b2Client';
import { extractTextFromDocumentBuffer, parseQuestionPaperText } from './paperExtractor';
import { listEffectiveApprovalPolicies, normalizeCategoryKey } from './approvalPolicy.service';

const router = Router();
router.use(authenticate);

export type AssessmentKind = 'MCQ_QUIZ' | 'ASSIGNMENT' | 'EXAM' | 'QUESTION_PAPER';
export type StudentCategoryGroup = 'ASSIGNMENTS' | 'EXAMINATIONS' | 'MCQ_TESTS' | 'QUESTION_PAPERS';

function getBaseUrl(req: Request): string {
  return `${req.protocol}://${req.get('host')}`;
}

function classifyExamCategoryGroup(category: AssessmentCategory, examType: ExamType): StudentCategoryGroup {
  if (
    category === AssessmentCategory.MODEL_PAPER ||
    category === AssessmentCategory.PRACTICE_PAPER ||
    category === AssessmentCategory.WORD_PAPER ||
    category === AssessmentCategory.PDF_PAPER
  ) {
    return 'QUESTION_PAPERS';
  }
  if (category === AssessmentCategory.MCQ_TEST || examType === ExamType.PRACTICE_TEST) {
    return 'MCQ_TESTS';
  }
  return 'EXAMINATIONS';
}

function classifyExamKind(category: AssessmentCategory, examType: ExamType): AssessmentKind {
  const group = classifyExamCategoryGroup(category, examType);
  if (group === 'QUESTION_PAPERS') return 'QUESTION_PAPER';
  if (group === 'MCQ_TESTS') return 'MCQ_QUIZ';
  return 'EXAM';
}

function parseEntityType(raw: string): AssessmentEntityType {
  const upper = raw.toUpperCase();
  if (upper === 'EXAMINATION' || upper === 'EXAM') return AssessmentEntityType.EXAMINATION;
  if (upper === 'ASSIGNMENT') return AssessmentEntityType.ASSIGNMENT;
  throw new AppError(400, 'VALIDATION_ERROR', 'entityType must be EXAMINATION or ASSIGNMENT');
}

async function getAssessmentOwnerUserId(entityType: AssessmentEntityType, entityId: string): Promise<{
  record: any;
  ownerUserId: string | null;
}> {
  if (entityType === AssessmentEntityType.EXAMINATION) {
    const record = await prisma.examination.findUnique({
      where: { id: entityId },
      include: {
        grade: true,
        subject: true,
        createdByTeacher: { include: { user: { select: { id: true, fullName: true } } } },
        attachmentObject: true,
      },
    });
    return { record, ownerUserId: record?.createdByTeacher?.user?.id ?? null };
  }
  const record = await prisma.assignment.findUnique({
    where: { id: entityId },
    include: {
      grade: true,
      subject: true,
      teacher: { include: { user: { select: { id: true, fullName: true } } } },
      attachmentObject: true,
    },
  });
  return { record, ownerUserId: record?.teacher?.user?.id ?? null };
}

async function writeApprovalLog(input: {
  entityType: AssessmentEntityType;
  entityId: string;
  version: number;
  fromStatus: AssessmentStatus | null;
  toStatus: AssessmentStatus;
  actorUserId: string;
  actorRole: UserRole;
  comment?: string | null;
}) {
  if (typeof prisma.assessmentApprovalLog?.create !== 'function') return;
  await prisma.assessmentApprovalLog.create({
    data: {
      entityType: input.entityType,
      entityId: input.entityId,
      examinationId: input.entityType === AssessmentEntityType.EXAMINATION ? input.entityId : null,
      assignmentId: input.entityType === AssessmentEntityType.ASSIGNMENT ? input.entityId : null,
      version: input.version,
      fromStatus: input.fromStatus,
      toStatus: input.toStatus,
      actorUserId: input.actorUserId,
      actorRole: input.actorRole,
      comment: input.comment ?? null,
    },
  });
}

// =========================================================================
// 0. APPROVAL POLICY RULES (per Exam & Assignment category)
// =========================================================================
const updatePolicySchema = z.object({
  entityType: z.nativeEnum(AssessmentEntityType),
  categoryKey: z.string().trim().min(2).max(60),
  policyMode: z.nativeEnum(ApprovalPolicyMode),
});

router.get('/policies', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const policies = await listEffectiveApprovalPolicies();
    sendSuccess(res, policies);
  } catch (err) {
    next(err);
  }
});

router.put(
  '/policies',
  authorizeRoles(UserRole.ADMIN),
  validateBody(updatePolicySchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const data = req.body as z.infer<typeof updatePolicySchema>;
      const categoryKey = normalizeCategoryKey(data.categoryKey);

      const saved = await prisma.approvalPolicyRule.upsert({
        where: {
          entityType_categoryKey: {
            entityType: data.entityType,
            categoryKey,
          },
        },
        update: {
          policyMode: data.policyMode,
          updatedByUserId: req.user!.id,
        },
        create: {
          entityType: data.entityType,
          categoryKey,
          policyMode: data.policyMode,
          updatedByUserId: req.user!.id,
        },
      });

      await recordAuditLog({
        actorUserId: req.user!.id,
        action: 'APPROVAL_POLICY_UPDATED',
        entityType: 'ApprovalPolicyRule',
        entityId: saved.id,
        details: {
          entityType: data.entityType,
          categoryKey,
          policyMode: data.policyMode,
        },
        ipAddress: req.ip,
      });

      sendSuccess(res, saved);
    } catch (err) {
      next(err);
    }
  },
);

// =========================================================================
// 1. UNIFIED STUDENT / TEACHER / ADMIN ASSESSMENTS FEED
// =========================================================================
router.get('/', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const subjectId = typeof req.query.subjectId === 'string' ? req.query.subjectId : undefined;
    const moduleId = typeof req.query.moduleId === 'string' ? req.query.moduleId : undefined;
    const gradeIdQuery = typeof req.query.gradeId === 'string' ? req.query.gradeId : undefined;
    const kindFilter = typeof req.query.kind === 'string' ? (req.query.kind as AssessmentKind) : undefined;
    const groupFilter =
      typeof req.query.categoryGroup === 'string' ? (req.query.categoryGroup as StudentCategoryGroup) : undefined;

    let scopeWhere: Record<string, unknown> = {};
    const isStudent = req.user!.role === UserRole.STUDENT;

    if (isStudent) {
      if (gradeIdQuery && gradeIdQuery !== req.user!.studentGradeId) {
        throw new AppError(403, 'FORBIDDEN', 'You do not have access to this grade');
      }
      const registeredSubjectIds = await getStudentRegisteredSubjectIds(req.user!);
      if (subjectId && !registeredSubjectIds.includes(subjectId)) {
        throw new AppError(403, 'FORBIDDEN', 'You are not registered for this subject');
      }
      if (registeredSubjectIds.length === 0) {
        return sendSuccess(res, {
          summary: {
            mcqQuizzesCount: 0,
            assignmentsCount: 0,
            examsCount: 0,
            questionPapersCount: 0,
            pendingCount: 0,
          },
          items: [],
        });
      }
      scopeWhere = {
        gradeId: req.user!.studentGradeId,
        subjectId: subjectId ?? { in: registeredSubjectIds },
        isPublished: true,
        approvalStatus: AssessmentStatus.PUBLISHED,
        ...(moduleId ? { moduleId } : {}),
      };
    } else if (req.user!.role === UserRole.TEACHER) {
      const pairs = await getTeacherAssignedPairs(req.user!);
      const scoped = pairs.filter(
        (p) => (!gradeIdQuery || p.gradeId === gradeIdQuery) && (!subjectId || p.subjectId === subjectId),
      );
      if (scoped.length === 0) {
        if (gradeIdQuery || subjectId) {
          throw new AppError(403, 'FORBIDDEN', 'You are not assigned to this grade and subject');
        }
        return sendSuccess(res, {
          summary: {
            mcqQuizzesCount: 0,
            assignmentsCount: 0,
            examsCount: 0,
            questionPapersCount: 0,
            pendingCount: 0,
          },
          items: [],
        });
      }
      scopeWhere = {
        OR: scoped.map((p) => ({ gradeId: p.gradeId, subjectId: p.subjectId })),
        ...(moduleId ? { moduleId } : {}),
      };
    } else {
      scopeWhere = {
        ...(gradeIdQuery ? { gradeId: gradeIdQuery } : {}),
        ...(subjectId ? { subjectId } : {}),
        ...(moduleId ? { moduleId } : {}),
      };
    }

    const fetchExams =
      (!kindFilter && !groupFilter) ||
      kindFilter === 'MCQ_QUIZ' ||
      kindFilter === 'EXAM' ||
      kindFilter === 'QUESTION_PAPER' ||
      groupFilter === 'EXAMINATIONS' ||
      groupFilter === 'MCQ_TESTS' ||
      groupFilter === 'QUESTION_PAPERS';
    const fetchAssignments =
      (!kindFilter && !groupFilter) || kindFilter === 'ASSIGNMENT' || groupFilter === 'ASSIGNMENTS';

    const [exams, assignments] = await Promise.all([
      fetchExams
        ? prisma.examination.findMany({
            where: scopeWhere,
            orderBy: { startTime: 'asc' },
            include: {
              grade: { select: { id: true, code: true, nameEn: true, nameTa: true } },
              subject: { select: { id: true, code: true, nameEn: true, nameTa: true } },
              module: { select: { id: true, titleEn: true, titleTa: true } },
              _count: { select: { examQuestions: true, attempts: true } },
              attempts: req.user!.studentId
                ? {
                    where: { studentId: req.user!.studentId },
                    orderBy: { attemptNumber: 'desc' },
                    take: 1,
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
          })
        : [],
      fetchAssignments
        ? prisma.assignment.findMany({
            where: scopeWhere,
            orderBy: { dueDate: 'asc' },
            include: {
              grade: { select: { id: true, code: true, nameEn: true, nameTa: true } },
              subject: { select: { id: true, code: true, nameEn: true, nameTa: true } },
              module: { select: { id: true, titleEn: true, titleTa: true } },
              topic: { select: { id: true, titleEn: true, titleTa: true } },
              submissions: req.user!.studentId
                ? {
                    where: { studentId: req.user!.studentId },
                    select: { id: true, status: true, marks: true, submittedAt: true, feedback: true },
                  }
                : false,
            },
          })
        : [],
    ]);

    const items: Array<Record<string, unknown>> = [];
    let mcqQuizzesCount = 0;
    let examsCount = 0;
    let questionPapersCount = 0;
    let pendingCount = 0;
    const now = new Date();

    for (const ex of exams) {
      const exCategory = (ex as any).category ?? AssessmentCategory.EXAMINATION;
      const categoryGroup = classifyExamCategoryGroup(exCategory, ex.examType);
      const kind = classifyExamKind(exCategory, ex.examType);

      if (kindFilter && kind !== kindFilter) continue;
      if (groupFilter && categoryGroup !== groupFilter) continue;

      if (kind === 'MCQ_QUIZ') mcqQuizzesCount++;
      else if (kind === 'QUESTION_PAPER') questionPapersCount++;
      else examsCount++;

      const latest = Array.isArray(ex.attempts) ? ex.attempts[0] : undefined;
      const hideMarks = isStudent && ex.resultsPublished === false;
      const isPending =
        isStudent &&
        (!latest || latest.status === AttemptStatus.IN_PROGRESS) &&
        new Date(ex.endTime) >= now;
      if (isPending) pendingCount++;

      items.push({
        id: ex.id,
        entityType: AssessmentEntityType.EXAMINATION,
        kind,
        category: exCategory,
        categoryGroup,
        examType: ex.examType,
        approvalStatus: (ex as any).approvalStatus ?? (ex.isPublished ? AssessmentStatus.PUBLISHED : AssessmentStatus.DRAFT),
        version: (ex as any).version ?? 1,
        reviewComment: (ex as any).reviewComment ?? null,
        titleEn: ex.titleEn,
        titleTa: ex.titleTa,
        descriptionEn: ex.descriptionEn,
        descriptionTa: ex.descriptionTa,
        grade: ex.grade,
        subject: ex.subject,
        module: ex.module,
        durationMinutes: ex.durationMinutes,
        totalMarks: ex.totalMarks,
        passMarks: ex.passMarks,
        startTime: ex.startTime,
        endTime: ex.endTime,
        dueDate: ex.endTime,
        isPublished: ex.isPublished,
        resultsPublished: ex.resultsPublished,
        answerReviewPolicy: ex.answerReviewPolicy,
        hasAttachment: Boolean((ex as any).attachmentKey || (ex as any).attachmentObjectId),
        attachmentName: (ex as any).attachmentName ?? null,
        attachmentMimeType: (ex as any).attachmentMimeType ?? null,
        questionCount: ex._count?.examQuestions ?? 0,
        status: latest ? latest.status : 'NOT_STARTED',
        latestAttempt: latest
          ? {
              ...latest,
              autoMarks: hideMarks ? null : latest.autoMarks,
              manualMarks: hideMarks ? null : latest.manualMarks,
              totalMarks: hideMarks ? null : latest.totalMarks,
              percentage: hideMarks ? null : latest.percentage,
              passed: hideMarks ? null : latest.passed,
            }
          : null,
      });
    }

    for (const asg of assignments) {
      const sub = Array.isArray(asg.submissions) ? asg.submissions[0] : undefined;
      const isPending = isStudent && !sub && new Date(asg.dueDate) >= now;
      if (isPending) pendingCount++;

      items.push({
        id: asg.id,
        entityType: AssessmentEntityType.ASSIGNMENT,
        kind: 'ASSIGNMENT' as AssessmentKind,
        category: (asg as any).category ?? AssessmentCategory.ASSIGNMENT,
        categoryGroup: 'ASSIGNMENTS' as StudentCategoryGroup,
        approvalStatus: (asg as any).approvalStatus ?? (asg.isPublished ? AssessmentStatus.PUBLISHED : AssessmentStatus.DRAFT),
        version: (asg as any).version ?? 1,
        reviewComment: (asg as any).reviewComment ?? null,
        titleEn: asg.titleEn,
        titleTa: asg.titleTa,
        descriptionEn: asg.instructionsEn,
        descriptionTa: asg.instructionsTa,
        grade: asg.grade,
        subject: asg.subject,
        module: asg.module,
        topic: asg.topic,
        totalMarks: asg.maxMarks,
        dueDate: asg.dueDate,
        isPublished: asg.isPublished,
        hasAttachment: Boolean(asg.attachmentKey || asg.attachmentObjectId),
        attachmentName: asg.attachmentName,
        attachmentMimeType: asg.attachmentMimeType,
        status: sub ? sub.status : 'PENDING',
        submission: sub ?? null,
      });
    }

    items.sort((a, b) => new Date(String(a.dueDate)).getTime() - new Date(String(b.dueDate)).getTime());

    sendSuccess(res, {
      summary: {
        mcqQuizzesCount,
        assignmentsCount: assignments.length,
        examsCount,
        questionPapersCount,
        pendingCount,
      },
      items,
    });
  } catch (err) {
    next(err);
  }
});

// =========================================================================
// 2. TEACHER PAPER UPLOAD (PDF / DOC / DOCX / Model Paper / Practice Paper)
// =========================================================================
const createPaperSchema = z.object({
  gradeId: z.string().min(1),
  subjectId: z.string().min(1),
  moduleId: z.string().optional().nullable(),
  titleEn: z.string().trim().min(2).max(200),
  titleTa: z.string().trim().min(2).max(260),
  descriptionEn: z.string().optional(),
  descriptionTa: z.string().optional(),
  category: z.nativeEnum(AssessmentCategory).default(AssessmentCategory.PDF_PAPER),
  totalMarks: z.number().positive().default(100),
  passMarks: z.number().min(0).default(40),
  durationMinutes: z.number().int().positive().max(360).default(60),
  startTime: z.string().datetime(),
  endTime: z.string().datetime(),
  attachmentObjectId: z.string().min(1),
  submitForApproval: z.boolean().default(false),
});

router.post(
  '/papers',
  authorizeRoles(UserRole.ADMIN, UserRole.TEACHER),
  validateBody(createPaperSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const data = req.body as z.infer<typeof createPaperSchema>;
      await assertTeacherAssigned(req.user!, data.gradeId, data.subjectId);

      const obj = await prisma.storedObject.findUnique({ where: { id: data.attachmentObjectId } });
      if (!obj || obj.isDeleted) {
        throw new AppError(404, 'NOT_FOUND', 'Uploaded question paper file not found');
      }
      if (req.user!.role !== UserRole.ADMIN && obj.uploadedByUserId !== req.user!.id) {
        throw new AppError(403, 'FORBIDDEN', 'Cannot attach another user file');
      }
      if (
        obj.scope !== StorageScope.EXAM_DOCUMENT &&
        obj.scope !== StorageScope.ASSIGNMENT_ATTACHMENT &&
        obj.scope !== StorageScope.MATERIAL
      ) {
        throw new AppError(400, 'VALIDATION_ERROR', 'File scope is not valid for a question paper');
      }

      let teacherId = req.user!.teacherId;
      if (!teacherId) {
        const assigned = await prisma.teacherAssignment.findFirst({
          where: { gradeId: data.gradeId, subjectId: data.subjectId },
          select: { teacherId: true },
        });
        teacherId = assigned?.teacherId ?? (await prisma.teacher.findFirst({ select: { id: true } }))?.id;
        if (!teacherId) throw new AppError(400, 'VALIDATION_ERROR', 'No teacher profile available');
      }

      const initialStatus = data.submitForApproval ? AssessmentStatus.PENDING_APPROVAL : AssessmentStatus.DRAFT;

      const created = await prisma.examination.create({
        data: {
          gradeId: data.gradeId,
          subjectId: data.subjectId,
          moduleId: data.moduleId ?? null,
          createdByTeacherId: teacherId,
          titleEn: data.titleEn,
          titleTa: data.titleTa,
          descriptionEn: data.descriptionEn ?? null,
          descriptionTa: data.descriptionTa ?? null,
          examType:
            data.category === AssessmentCategory.MODEL_PAPER
              ? ExamType.MODEL_PAPER
              : data.category === AssessmentCategory.PRACTICE_PAPER
                ? ExamType.PRACTICE_TEST
                : ExamType.UNIT_EXAM,
          category: data.category,
          approvalStatus: initialStatus,
          version: 1,
          durationMinutes: data.durationMinutes,
          totalMarks: data.totalMarks,
          passMarks: data.passMarks,
          startTime: new Date(data.startTime),
          endTime: new Date(data.endTime),
          isPublished: false,
          submittedByUserId: data.submitForApproval ? req.user!.id : null,
          submittedAt: data.submitForApproval ? new Date() : null,
          attachmentObjectId: obj.id,
          attachmentKey: obj.storageKey,
          attachmentName: obj.originalName,
          attachmentMimeType: obj.mimeType,
          attachmentSizeBytes: obj.sizeBytes,
        },
        include: { grade: true, subject: true },
      });

      await writeApprovalLog({
        entityType: AssessmentEntityType.EXAMINATION,
        entityId: created.id,
        version: 1,
        fromStatus: null,
        toStatus: initialStatus,
        actorUserId: req.user!.id,
        actorRole: req.user!.role,
        comment: data.submitForApproval ? 'Question paper uploaded and submitted for approval' : 'Question paper draft uploaded',
      });

      if (data.submitForApproval) {
        await notifyAdmins({
          type: NotificationType.APPROVAL,
          priority: NotificationPriority.IMPORTANT,
          titleEn: 'Assessment Pending Approval',
          titleTa: 'மதிப்பீடு அனுமதிக்காகக் காத்திருக்கிறது',
          bodyEn: `${created.titleEn} (${created.category}) submitted for review`,
          bodyTa: `${created.titleTa} மதிப்பாய்வுக்காக சமர்ப்பிக்கப்பட்டது`,
          referenceType: 'Examination',
          referenceId: created.id,
        });
      }

      sendSuccess(res, created, 201);
    } catch (err) {
      next(err);
    }
  },
);

// =========================================================================
// 3. TEACHER OWN ASSESSMENTS LIST (with status & admin feedback)
// =========================================================================
router.get('/teacher/mine', authorizeRoles(UserRole.TEACHER, UserRole.ADMIN), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const statusFilter = typeof req.query.status === 'string' ? (req.query.status as AssessmentStatus) : undefined;
    const examWhere = {
      ...(req.user!.role === UserRole.TEACHER ? { createdByTeacherId: req.user!.teacherId } : {}),
      ...(statusFilter ? { approvalStatus: statusFilter } : {}),
    };
    const asgWhere = {
      ...(req.user!.role === UserRole.TEACHER ? { teacherId: req.user!.teacherId } : {}),
      ...(statusFilter ? { approvalStatus: statusFilter } : {}),
    };

    const [exams, assignments] = await Promise.all([
      prisma.examination.findMany({
        where: examWhere,
        orderBy: { updatedAt: 'desc' },
        include: { grade: true, subject: true, module: true, _count: { select: { examQuestions: true } } },
      }),
      prisma.assignment.findMany({
        where: asgWhere,
        orderBy: { updatedAt: 'desc' },
        include: { grade: true, subject: true, module: true, topic: true },
      }),
    ]);

    const items = [
      ...exams.map((ex) => ({ ...ex, entityType: AssessmentEntityType.EXAMINATION })),
      ...assignments.map((a) => ({ ...a, entityType: AssessmentEntityType.ASSIGNMENT })),
    ];
    sendSuccess(res, items);
  } catch (err) {
    next(err);
  }
});

// =========================================================================
// 4. SUBMIT FOR ADMIN APPROVAL / PUBLISH APPROVED / OPTIONAL PAPER EXTRACT
// =========================================================================
router.post(
  '/:entityType/:id/submit-approval',
  authorizeRoles(UserRole.TEACHER, UserRole.ADMIN),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const entityType = parseEntityType(String(req.params.entityType));
      const id = String(req.params.id);
      const { record, ownerUserId } = await getAssessmentOwnerUserId(entityType, id);
      if (!record) throw new AppError(404, 'NOT_FOUND', 'Assessment not found');

      if (req.user!.role === UserRole.TEACHER && ownerUserId !== req.user!.id) {
        throw new AppError(403, 'FORBIDDEN', 'You can only submit your own assessments');
      }

      const allowedFrom: AssessmentStatus[] = [
        AssessmentStatus.DRAFT,
        AssessmentStatus.REJECTED,
        AssessmentStatus.REVISION_REQUIRED,
      ];
      if (!allowedFrom.includes(record.approvalStatus)) {
        throw new AppError(409, 'CONFLICT', `Cannot submit assessment from status ${record.approvalStatus}`);
      }

      const updated =
        entityType === AssessmentEntityType.EXAMINATION
          ? await prisma.examination.update({
              where: { id },
              data: {
                approvalStatus: AssessmentStatus.PENDING_APPROVAL,
                submittedByUserId: req.user!.id,
                submittedAt: new Date(),
                isPublished: false,
              },
            })
          : await prisma.assignment.update({
              where: { id },
              data: {
                approvalStatus: AssessmentStatus.PENDING_APPROVAL,
                submittedByUserId: req.user!.id,
                submittedAt: new Date(),
                isPublished: false,
              },
            });

      await writeApprovalLog({
        entityType,
        entityId: id,
        version: updated.version,
        fromStatus: record.approvalStatus,
        toStatus: AssessmentStatus.PENDING_APPROVAL,
        actorUserId: req.user!.id,
        actorRole: req.user!.role,
        comment: typeof req.body?.comment === 'string' ? req.body.comment : 'Submitted for administrator approval',
      });

      await notifyAdmins({
        type: NotificationType.APPROVAL,
        priority: NotificationPriority.IMPORTANT,
        titleEn: 'Assessment Pending Approval',
        titleTa: 'மதிப்பீடு அனுமதிக்காகக் காத்திருக்கிறது',
        bodyEn: `${updated.titleEn} (${record.grade?.nameEn ?? ''}) awaits your review`,
        bodyTa: `${updated.titleTa} உங்கள் பரிசீலனைக்காகக் காத்திருக்கிறது`,
        referenceType: entityType,
        referenceId: id,
      });

      sendSuccess(res, updated);
    } catch (err) {
      next(err);
    }
  },
);

router.post(
  '/:entityType/:id/publish',
  authorizeRoles(UserRole.TEACHER, UserRole.ADMIN),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const entityType = parseEntityType(String(req.params.entityType));
      const id = String(req.params.id);
      const { record, ownerUserId } = await getAssessmentOwnerUserId(entityType, id);
      if (!record) throw new AppError(404, 'NOT_FOUND', 'Assessment not found');

      if (req.user!.role === UserRole.TEACHER && ownerUserId !== req.user!.id) {
        throw new AppError(403, 'FORBIDDEN', 'You can only publish your own assessments');
      }

      if (record.approvalStatus !== AssessmentStatus.APPROVED && req.user!.role !== UserRole.ADMIN) {
        throw new AppError(
          409,
          'APPROVAL_REQUIRED',
          `Assessment must be APPROVED by an administrator before publishing (current status: ${record.approvalStatus})`,
        );
      }

      const updated =
        entityType === AssessmentEntityType.EXAMINATION
          ? await prisma.examination.update({
              where: { id },
              data: { approvalStatus: AssessmentStatus.PUBLISHED, isPublished: true },
            })
          : await prisma.assignment.update({
              where: { id },
              data: { approvalStatus: AssessmentStatus.PUBLISHED, isPublished: true },
            });

      await writeApprovalLog({
        entityType,
        entityId: id,
        version: updated.version,
        fromStatus: record.approvalStatus,
        toStatus: AssessmentStatus.PUBLISHED,
        actorUserId: req.user!.id,
        actorRole: req.user!.role,
        comment: 'Published to registered students',
      });

      await notifySubjectStudents(record.gradeId, record.subjectId, {
        type: entityType === AssessmentEntityType.ASSIGNMENT ? NotificationType.ASSIGNMENT : NotificationType.EXAM,
        priority: NotificationPriority.IMPORTANT,
        titleEn: 'New Assessment Published',
        titleTa: 'புதிய மதிப்பீடு வெளியிடப்பட்டது',
        bodyEn: `${updated.titleEn} is now available`,
        bodyTa: `${updated.titleTa} இப்போது கிடைக்கிறது`,
        referenceType: entityType,
        referenceId: id,
      });

      sendSuccess(res, updated);
    } catch (err) {
      next(err);
    }
  },
);

router.post(
  '/:entityType/:id/extract-questions',
  authorizeRoles(UserRole.TEACHER, UserRole.ADMIN),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const entityType = parseEntityType(String(req.params.entityType));
      const id = String(req.params.id);
      const { record, ownerUserId } = await getAssessmentOwnerUserId(entityType, id);
      if (!record) throw new AppError(404, 'NOT_FOUND', 'Assessment not found');

      if (req.user!.role === UserRole.TEACHER && ownerUserId !== req.user!.id) {
        throw new AppError(403, 'FORBIDDEN', 'You can only extract questions from your own assessments');
      }

      // Accept raw text directly OR extract text cleanly from B2/storage (original B2 file always preserved).
      let rawText = typeof req.body?.rawText === 'string' ? req.body.rawText : '';
      let method: ExtractionMethod = ExtractionMethod.MANUAL;
      let isLikelyScanned = false;
      let extractionWarnings: string[] = [];

      if (!rawText && record.attachmentObject && record.attachmentObject.driver === 'b2') {
        try {
          const { stream } = await b2GetObjectStream(record.attachmentObject.storageKey);
          const chunks: Buffer[] = [];
          let totalBytes = 0;
          const MAX_PARSE_BYTES = 25 * 1024 * 1024;
          for await (const chunk of stream) {
            const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
            totalBytes += buf.length;
            if (totalBytes > MAX_PARSE_BYTES) {
              extractionWarnings.push(
                'Document exceeds 25 MB automatic extraction buffer limit. Original file remains preserved for manual entry.',
              );
              break;
            }
            chunks.push(buf);
          }
          if (totalBytes <= MAX_PARSE_BYTES && chunks.length > 0) {
            const combined = Buffer.concat(chunks);
            const extracted = await extractTextFromDocumentBuffer(
              combined,
              record.attachmentObject.extension || '',
            );
            rawText = extracted.text;
            method = extracted.method;
            isLikelyScanned = extracted.isLikelyScanned;
            extractionWarnings = [...extractionWarnings, ...extracted.warnings];
          }
        } catch (err) {
          rawText = '';
          extractionWarnings.push(
            `Could not read document from storage: ${err instanceof Error ? err.message : 'Unknown error'}`,
          );
        }
      }

      const drafts = parseQuestionPaperText(rawText);

      // Save ImportedDocument + processing job metadata (non-destructive; never deletes original B2 file)
      const doc =
        record.attachmentObject && typeof prisma.importedDocument?.create === 'function'
          ? await prisma.importedDocument.create({
              data: {
                uploadedByUserId: req.user!.id,
                gradeId: record.gradeId,
                subjectId: record.subjectId,
                topicId: record.topicId ?? null,
                documentType: record.category ?? 'PDF_PAPER',
                originalName: record.attachmentObject.originalName,
                storageKey: record.attachmentObject.storageKey.slice(0, 255),
                mimeType: record.attachmentObject.mimeType,
                sizeBytes: Number(record.attachmentObject.sizeBytes),
                sha256: record.attachmentObject.sha256 || 'pending',
              },
            })
          : null;

      if (doc && typeof prisma.documentProcessingJob?.create === 'function') {
        await prisma.documentProcessingJob.create({
          data: {
            documentId: doc.id,
            mode: DocumentImportMode.EXTRACT_EXISTING,
            status: drafts.length > 0 ? DocumentJobStatus.COMPLETED : DocumentJobStatus.FAILED,
            progress: 100,
            extractionMethod: method,
            errorMessage:
              drafts.length > 0
                ? null
                : extractionWarnings[0] ||
                  'Could not extract structured text automatically (scanned/binary PDF). Original document remains preserved in storage for manual review.',
            startedAt: new Date(),
            finishedAt: new Date(),
          },
        });
      }

      // Optionally persist reviewed drafts into the Question bank only when saveToBank=true
      const savedQuestions: unknown[] = [];
      if (req.body?.saveToBank === true && drafts.length > 0 && record.createdByTeacherId) {
        for (const d of drafts) {
          const q = await prisma.question.create({
            data: {
              gradeId: record.gradeId,
              subjectId: record.subjectId,
              moduleId: record.moduleId ?? null,
              createdByTeacherId: record.createdByTeacherId,
              questionType: d.questionType,
              promptEn: d.promptEn,
              promptTa: d.promptEn,
              optionsJson: d.options.length > 0 ? d.options : undefined,
              subQuestionsJson: d.subQuestions.length > 0 ? d.subQuestions : undefined,
              correctOption: d.correctOption,
              marks: d.marks ?? 1,
              reviewStatus: QuestionReviewStatus.NEEDS_REVIEW,
              answerVerified: false,
              correctAnswerState: d.answerState ?? CorrectAnswerState.MISSING,
              sourceDocumentId: doc?.id ?? null,
              extractionMethod: method,
              extractionConfidence: d.confidence,
              qualityFlagsJson: d.reviewFlags,
            },
          });
          savedQuestions.push(q);
        }
      }

      sendSuccess(res, {
        extractedCount: drafts.length,
        originalDocumentPreserved: true,
        requiresManualReview: true,
        extractionMethod: method,
        isLikelyScanned,
        warnings: extractionWarnings,
        questions: drafts,
        savedCount: savedQuestions.length,
        message:
          drafts.length > 0
            ? 'Questions extracted for teacher review. Missing answers/marks are flagged and never invented.'
            : isLikelyScanned
              ? 'Scanned PDF detected (minimal text layer). OCR is required; original file remains safely preserved in Backblaze B2.'
              : 'No readable questions detected automatically. Original file remains safely preserved in Backblaze B2.',
      });
    } catch (err) {
      next(err);
    }
  },
);

// =========================================================================
// 5. ADMIN APPROVAL OVERVIEW, DECISIONS & AUDIT HISTORY
// =========================================================================
router.get(
  '/admin/overview',
  authorizeRoles(UserRole.ADMIN),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const gradeId = typeof req.query.gradeId === 'string' ? req.query.gradeId : undefined;
      const subjectId = typeof req.query.subjectId === 'string' ? req.query.subjectId : undefined;
      const teacherId = typeof req.query.teacherId === 'string' ? req.query.teacherId : undefined;
      const category = typeof req.query.category === 'string' ? (req.query.category as AssessmentCategory) : undefined;
      const status = typeof req.query.status === 'string' ? (req.query.status as AssessmentStatus) : undefined;
      const fromDate = typeof req.query.fromDate === 'string' ? new Date(req.query.fromDate) : undefined;
      const toDate = typeof req.query.toDate === 'string' ? new Date(req.query.toDate) : undefined;

      const commonFilters = {
        ...(gradeId ? { gradeId } : {}),
        ...(subjectId ? { subjectId } : {}),
        ...(category ? { category } : {}),
        ...(status ? { approvalStatus: status } : {}),
        ...(fromDate || toDate
          ? {
              submittedAt: {
                ...(fromDate ? { gte: fromDate } : {}),
                ...(toDate ? { lte: toDate } : {}),
              },
            }
          : {}),
      };

      const [exams, assignments] = await Promise.all([
        prisma.examination.findMany({
          where: {
            ...commonFilters,
            ...(teacherId ? { createdByTeacherId: teacherId } : {}),
          },
          orderBy: [{ submittedAt: 'desc' }, { updatedAt: 'desc' }],
          include: {
            grade: true,
            subject: true,
            module: true,
            createdByTeacher: { include: { user: { select: { id: true, fullName: true } } } },
            _count: { select: { examQuestions: true } },
          },
        }),
        prisma.assignment.findMany({
          where: {
            ...commonFilters,
            ...(teacherId ? { teacherId } : {}),
          },
          orderBy: [{ submittedAt: 'desc' }, { updatedAt: 'desc' }],
          include: {
            grade: true,
            subject: true,
            module: true,
            teacher: { include: { user: { select: { id: true, fullName: true } } } },
          },
        }),
      ]);

      const allItems = [
        ...exams.map((e) => ({
          id: e.id,
          entityType: AssessmentEntityType.EXAMINATION,
          titleEn: e.titleEn,
          titleTa: e.titleTa,
          category: e.category,
          approvalStatus: e.approvalStatus,
          version: e.version,
          isPublished: e.isPublished,
          grade: e.grade,
          subject: e.subject,
          teacherName: e.createdByTeacher?.user?.fullName ?? '',
          submittedAt: e.submittedAt,
          reviewedAt: e.reviewedAt,
          reviewComment: e.reviewComment,
          hasAttachment: Boolean(e.attachmentKey || e.attachmentObjectId),
          attachmentName: e.attachmentName,
          questionCount: e._count?.examQuestions ?? 0,
        })),
        ...assignments.map((a) => ({
          id: a.id,
          entityType: AssessmentEntityType.ASSIGNMENT,
          titleEn: a.titleEn,
          titleTa: a.titleTa,
          category: a.category,
          approvalStatus: a.approvalStatus,
          version: a.version,
          isPublished: a.isPublished,
          grade: a.grade,
          subject: a.subject,
          teacherName: a.teacher?.user?.fullName ?? '',
          submittedAt: a.submittedAt,
          reviewedAt: a.reviewedAt,
          reviewComment: a.reviewComment,
          hasAttachment: Boolean(a.attachmentKey || a.attachmentObjectId),
          attachmentName: a.attachmentName,
          questionCount: 0,
        })),
      ];

      const counts: Record<string, number> = {
        DRAFT: 0,
        PENDING_APPROVAL: 0,
        APPROVED: 0,
        REJECTED: 0,
        REVISION_REQUIRED: 0,
        PUBLISHED: 0,
        CLOSED: 0,
        ARCHIVED: 0,
      };
      for (const item of allItems) {
        counts[item.approvalStatus] = (counts[item.approvalStatus] ?? 0) + 1;
      }

      sendSuccess(res, { counts, items: allItems });
    } catch (err) {
      next(err);
    }
  },
);

const decisionSchema = z.object({
  decision: z.enum(['APPROVE', 'REJECT', 'REQUEST_REVISION', 'CLOSE', 'ARCHIVE']),
  comment: z.string().trim().max(2000).optional(),
  autoPublish: z.boolean().optional().default(false),
});

router.post(
  '/admin/:entityType/:id/decision',
  authorizeRoles(UserRole.ADMIN),
  validateBody(decisionSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const entityType = parseEntityType(String(req.params.entityType));
      const id = String(req.params.id);
      const { decision, comment, autoPublish } = req.body as z.infer<typeof decisionSchema>;

      if ((decision === 'REJECT' || decision === 'REQUEST_REVISION') && (!comment || comment.trim().length < 2)) {
        throw new AppError(400, 'VALIDATION_ERROR', 'A reason/comment is required when rejecting or requesting revision');
      }

      const { record, ownerUserId } = await getAssessmentOwnerUserId(entityType, id);
      if (!record) throw new AppError(404, 'NOT_FOUND', 'Assessment not found');

      let nextStatus: AssessmentStatus = AssessmentStatus.APPROVED;
      let isPublished = record.isPublished;
      let priority: NotificationPriority = NotificationPriority.MEDIUM;

      switch (decision) {
        case 'APPROVE':
          nextStatus = autoPublish ? AssessmentStatus.PUBLISHED : AssessmentStatus.APPROVED;
          isPublished = Boolean(autoPublish);
          priority = NotificationPriority.MEDIUM;
          break;
        case 'REJECT':
          nextStatus = AssessmentStatus.REJECTED;
          isPublished = false;
          priority = NotificationPriority.HIGHEST;
          break;
        case 'REQUEST_REVISION':
          nextStatus = AssessmentStatus.REVISION_REQUIRED;
          isPublished = false;
          priority = NotificationPriority.IMPORTANT;
          break;
        case 'CLOSE':
          nextStatus = AssessmentStatus.CLOSED;
          isPublished = false;
          break;
        case 'ARCHIVE':
          nextStatus = AssessmentStatus.ARCHIVED;
          isPublished = false;
          break;
      }

      const updateData = {
        approvalStatus: nextStatus,
        isPublished,
        reviewedByAdminId: req.user!.id,
        reviewedAt: new Date(),
        reviewComment: comment ?? null,
        ...(nextStatus === AssessmentStatus.ARCHIVED ? { archivedAt: new Date() } : {}),
      };

      const updated =
        entityType === AssessmentEntityType.EXAMINATION
          ? await prisma.examination.update({ where: { id }, data: updateData })
          : await prisma.assignment.update({ where: { id }, data: updateData });

      await writeApprovalLog({
        entityType,
        entityId: id,
        version: updated.version,
        fromStatus: record.approvalStatus,
        toStatus: nextStatus,
        actorUserId: req.user!.id,
        actorRole: UserRole.ADMIN,
        comment: comment ?? `Decision: ${decision}`,
      });

      await recordAuditLog({
        actorUserId: req.user!.id,
        action: `ASSESSMENT_${decision}`,
        entityType,
        entityId: id,
        details: { fromStatus: record.approvalStatus, toStatus: nextStatus, comment },
        ipAddress: req.ip,
      });

      if (ownerUserId) {
        await notifyUsers({
          userIds: [ownerUserId],
          type: NotificationType.APPROVAL,
          priority,
          titleEn: `Assessment ${nextStatus.replace(/_/g, ' ')}`,
          titleTa: `மதிப்பீடு நிலை: ${nextStatus}`,
          bodyEn: `${updated.titleEn}${comment ? ` — ${comment}` : ''}`,
          bodyTa: `${updated.titleTa}${comment ? ` — ${comment}` : ''}`,
          referenceType: entityType,
          referenceId: id,
        });
      }

      if (nextStatus === AssessmentStatus.PUBLISHED) {
        await notifySubjectStudents(record.gradeId, record.subjectId, {
          type: entityType === AssessmentEntityType.ASSIGNMENT ? NotificationType.ASSIGNMENT : NotificationType.EXAM,
          priority: NotificationPriority.IMPORTANT,
          titleEn: 'New Assessment Published',
          titleTa: 'புதிய மதிப்பீடு வெளியிடப்பட்டது',
          bodyEn: `${updated.titleEn} is now available`,
          bodyTa: `${updated.titleTa} இப்போது கிடைக்கிறது`,
          referenceType: entityType,
          referenceId: id,
        });
      }

      sendSuccess(res, updated);
    } catch (err) {
      next(err);
    }
  },
);

router.get('/:entityType/:id/history', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const entityType = parseEntityType(String(req.params.entityType));
    const id = String(req.params.id);
    const { record, ownerUserId } = await getAssessmentOwnerUserId(entityType, id);
    if (!record) throw new AppError(404, 'NOT_FOUND', 'Assessment not found');

    if (req.user!.role === UserRole.STUDENT) {
      throw new AppError(403, 'FORBIDDEN', 'Students cannot view approval history');
    }
    if (req.user!.role === UserRole.TEACHER && ownerUserId !== req.user!.id) {
      throw new AppError(403, 'FORBIDDEN', 'You can only view approval history for your own assessments');
    }

    const logs = await prisma.assessmentApprovalLog.findMany({
      where: { entityType, entityId: id },
      orderBy: { createdAt: 'desc' },
      include: { actor: { select: { id: true, fullName: true, username: true, role: true } } },
    });
    sendSuccess(res, logs);
  } catch (err) {
    next(err);
  }
});

router.get('/:entityType/:id/attachment', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const entityType = parseEntityType(String(req.params.entityType));
    const id = String(req.params.id);
    const { record, ownerUserId } = await getAssessmentOwnerUserId(entityType, id);
    if (!record) throw new AppError(404, 'NOT_FOUND', 'Assessment not found');
    if (!record.attachmentObject) {
      throw new AppError(404, 'NOT_FOUND', 'No question paper document attached to this assessment');
    }

    const user = req.user!;
    if (user.role === UserRole.STUDENT) {
      if (!record.isPublished || record.approvalStatus !== AssessmentStatus.PUBLISHED) {
        throw new AppError(403, 'FORBIDDEN', 'Assessment is not yet published');
      }
      await assertStudentRegisteredForSubject(user, record.gradeId, record.subjectId);
    } else if (user.role === UserRole.TEACHER && ownerUserId !== user.id) {
      await assertTeacherAssigned(user, record.gradeId, record.subjectId);
    }

    const signed = await getAuthorizedDownloadUrl(
      getBaseUrl(req),
      record.attachmentObject,
      req.query.disposition === 'inline' ? 'inline' : 'attachment',
    );

    await recordAuditLog({
      actorUserId: user.id,
      action: 'FILE_DOWNLOADED',
      entityType,
      entityId: id,
      details: { objectId: record.attachmentObject.id, fileName: record.attachmentObject.originalName },
      ipAddress: req.ip,
    });

    sendSuccess(res, {
      objectId: record.attachmentObject.id,
      fileName: record.attachmentObject.originalName,
      mimeType: record.attachmentObject.mimeType,
      sizeBytes: record.attachmentObject.sizeBytes,
      url: signed.url,
      expiresInSeconds: signed.expiresInSeconds,
    });
  } catch (err) {
    next(err);
  }
});

export default router;
