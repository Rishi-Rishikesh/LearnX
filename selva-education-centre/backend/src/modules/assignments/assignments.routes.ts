import { Router, Request, Response, NextFunction } from 'express';
import multer from 'multer';
import {
  ApprovalPolicyMode,
  AssessmentCategory,
  AssessmentCoverageType,
  AssessmentEntityType,
  AssessmentStatus,
  AssessmentVisibilityScope,
  AssignmentWorkCategory,
  NotificationPriority,
  NotificationType,
  PartSubmissionStatus,
  StorageScope,
  SubmissionStatus,
  UserRole,
} from '@prisma/client';
import { z } from 'zod';
import { env } from '../../config/env';
import { prisma } from '../../config/prisma';
import { resolveSafeFilePath } from '../../config/storage';
import { AppError, sendSuccess } from '../../utils/apiResponse';
import { authenticate } from '../../middleware/authenticate';
import {
  assertStudentRegisteredForSubject,
  assertTeacherAssigned,
  authorizeRoles,
  getStudentRegisteredSubjectIds,
} from '../../middleware/authorize';
import { validateBody } from '../../middleware/validate';
import { cleanupTempFile, diskTempUpload } from '../../middleware/upload';
import { notifySubjectStudents, notifyUsers } from '../notifications/notifications.service';
import { recordAuditLog } from '../audit/audit.service';
import { isR2DriverEnabled, r2PresignDownloadUrl } from '../storage/r2S3Client';
import { getAuthorizedDownloadUrl, storeUploadedFile } from '../storage/storage.service';
import {
  normalizeCategoryKey,
  resolveApprovalPolicy,
} from '../assessments/approvalPolicy.service';
import {
  destroyCloudinaryAsset,
  uploadAcademicImageToCloudinary,
} from '../profile/cloudinary.service';
import {
  buildAssignmentAnalytics,
  computeStudentPartCompletion,
} from './assignmentMetrics.service';
import { validateCoverageTargets } from '../lessons/lessonCoverage.service';

const router = Router();
router.use(authenticate);

const imageUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
});

const assignmentPartInputSchema = z.object({
  title: z.string().trim().min(1).max(200),
  instructions: z.string().max(4000).optional().nullable(),
  sortOrder: z.number().int().min(0).default(0),
  isRequired: z.boolean().default(true),
  maxMarks: z.number().positive().max(1000).optional().nullable(),
  acceptedTypesJson: z.array(z.string().min(1)).optional(),
});

const createAssignmentSchema = z.object({
  gradeId: z.string().min(1),
  subjectId: z.string().min(1),
  moduleId: z.string().optional().nullable(),
  topicId: z.string().optional().nullable(),
  teacherId: z.string().min(1).optional(),
  title: z.string().trim().min(2).max(260).optional(),
  titleEn: z.string().trim().min(2).max(200).optional(),
  titleTa: z.string().trim().min(2).max(260).optional(),
  instructions: z.string().min(2).optional(),
  instructionsEn: z.string().min(2).optional(),
  instructionsTa: z.string().min(2).optional(),
  workCategory: z.nativeEnum(AssignmentWorkCategory).default(AssignmentWorkCategory.HOMEWORK),
  coverageType: z.nativeEnum(AssessmentCoverageType).default(AssessmentCoverageType.SUBJECT_WIDE),
  visibilityScope: z.nativeEnum(AssessmentVisibilityScope).default(AssessmentVisibilityScope.BOTH),
  lessonIds: z.array(z.string().min(1)).optional(),
  chapterIds: z.array(z.string().min(1)).optional(),
  unitIds: z.array(z.string().min(1)).optional(),
  customCategory: z.string().trim().max(60).optional().nullable(),
  isGraded: z.boolean().default(true),
  maxMarks: z.number().positive().default(100),
  dueDate: z.string().datetime(),
  allowLateSubmission: z.boolean().default(true),
  latePolicy: z.string().max(255).optional().nullable(),
  allowResubmission: z.boolean().default(true),
  maxResubmissions: z.number().int().min(0).max(20).default(3),
  progressiveSubmission: z.boolean().default(true),
  rubricJson: z.unknown().optional(),
  allowedSubmissionTypesJson: z.array(z.string().min(1)).optional(),
  isPublished: z.boolean().default(true),
  attachmentObjectId: z.string().min(1).optional(),
  parts: z.array(assignmentPartInputSchema).optional(),
});

const submitPartSchema = z.object({
  mode: z.enum(['DRAFT', 'SUBMIT']).default('SUBMIT'),
  answerText: z.string().max(10000).optional().nullable(),
  photoUrls: z.array(z.string().url()).max(20).optional(),
  fileObjectIds: z.array(z.string().min(1)).max(10).optional(),
});

const gradePartSchema = z.object({
  status: z.enum(['ACCEPTED', 'GRADED', 'NEEDS_CORRECTION']),
  marks: z.number().min(0).max(1000).optional().nullable(),
  feedback: z.string().max(2000).optional().nullable(),
});

const grantExtensionSchema = z.object({
  studentId: z.string().min(1),
  revisedDueDate: z.string().datetime(),
  reason: z.string().trim().min(3).max(255),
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
        ...(req.user!.role === UserRole.STUDENT
          ? {
              isPublished: true,
              approvalStatus: AssessmentStatus.PUBLISHED,
              visibilityScope: { not: AssessmentVisibilityScope.LESSON_ONLY },
            }
          : {}),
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

      let attachmentFields: Record<string, unknown> = {};
      if (data.attachmentObjectId) {
        const obj = await prisma.storedObject.findUnique({ where: { id: data.attachmentObjectId } });
        if (!obj || obj.isDeleted || obj.scope !== StorageScope.ASSIGNMENT_ATTACHMENT) {
          throw new AppError(404, 'NOT_FOUND', 'Assignment attachment object not found');
        }
        if (req.user!.role !== UserRole.ADMIN && obj.uploadedByUserId !== req.user!.id) {
          throw new AppError(403, 'FORBIDDEN', 'Cannot attach another user uploaded object');
        }
        attachmentFields = {
          attachmentObjectId: obj.id,
          attachmentKey: obj.storageKey,
          attachmentName: obj.originalName,
          attachmentMimeType: obj.mimeType,
          attachmentSizeBytes: obj.sizeBytes,
        };
      }

      const titleEn = (data.titleEn ?? data.title ?? data.titleTa ?? '').trim();
      const titleTa = (data.titleTa ?? data.title ?? data.titleEn ?? '').trim();
      if (titleEn.length < 2) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Assignment title is required');
      }
      const instructionsEn = (data.instructionsEn ?? data.instructions ?? data.instructionsTa ?? '').trim();
      const instructionsTa = (data.instructionsTa ?? data.instructions ?? data.instructionsEn ?? '').trim();
      if (instructionsEn.length < 2) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Assignment instructions are required');
      }

      const policyKey =
        data.workCategory === AssignmentWorkCategory.CUSTOM && data.customCategory?.trim()
          ? normalizeCategoryKey(data.customCategory)
          : data.workCategory;
      const policyMode = await resolveApprovalPolicy(AssessmentEntityType.ASSIGNMENT, policyKey);

      const isAdmin = req.user!.role === UserRole.ADMIN;
      const teacherCanDirectPublish = policyMode === ApprovalPolicyMode.DIRECT_PUBLISH;
      const shouldPublish = Boolean(data.isPublished) && (isAdmin || teacherCanDirectPublish);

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

      const created = await prisma.assignment.create({
        data: {
          gradeId: data.gradeId,
          subjectId: data.subjectId,
          moduleId: data.moduleId ?? null,
          topicId: data.topicId ?? null,
          teacherId,
          titleEn,
          titleTa,
          instructionsEn,
          instructionsTa,
          workCategory: data.workCategory,
          coverageType: data.coverageType,
          visibilityScope: data.visibilityScope,
          customCategory: data.customCategory ?? null,
          isGraded: data.isGraded,
          maxMarks: data.maxMarks,
          dueDate: new Date(data.dueDate),
          allowLateSubmission: data.allowLateSubmission,
          latePolicy: data.latePolicy ?? null,
          allowResubmission: data.allowResubmission,
          maxResubmissions: data.maxResubmissions,
          progressiveSubmission: data.progressiveSubmission,
          rubricJson: (data.rubricJson as any) ?? undefined,
          allowedSubmissionTypesJson: data.allowedSubmissionTypesJson ?? undefined,
          category: AssessmentCategory.ASSIGNMENT,
          approvalStatus: shouldPublish ? AssessmentStatus.PUBLISHED : AssessmentStatus.DRAFT,
          isPublished: shouldPublish,
          version: 1,
          ...attachmentFields,
          ...(validatedCoverage.lessonIds.length > 0
            ? { lessonLinks: { create: validatedCoverage.lessonIds.map((lessonId) => ({ lessonId })) } }
            : {}),
          ...(validatedCoverage.chapterIds.length > 0
            ? { chapterLinks: { create: validatedCoverage.chapterIds.map((chapterId) => ({ chapterId })) } }
            : {}),
          ...(validatedCoverage.unitIds.length > 0
            ? { unitLinks: { create: validatedCoverage.unitIds.map((unitId) => ({ unitId })) } }
            : {}),
          ...(data.parts && data.parts.length > 0
            ? {
                parts: {
                  create: data.parts.map((p, idx) => ({
                    title: p.title,
                    instructions: p.instructions ?? null,
                    sortOrder: p.sortOrder ?? idx,
                    isRequired: p.isRequired ?? true,
                    maxMarks: p.maxMarks ?? null,
                    acceptedTypesJson: p.acceptedTypesJson ?? undefined,
                  })),
                },
              }
            : {}),
        },
        include: { parts: { orderBy: { sortOrder: 'asc' } }, attachments: true },
      });

      if (typeof prisma.assessmentApprovalLog?.create === 'function') {
        await prisma.assessmentApprovalLog.create({
          data: {
            entityType: AssessmentEntityType.ASSIGNMENT,
            entityId: created.id,
            assignmentId: created.id,
            version: 1,
            fromStatus: null,
            toStatus: created.approvalStatus,
            actorUserId: req.user!.id,
            actorRole: req.user!.role,
            comment: shouldPublish
              ? isAdmin
                ? `Published by Administrator (policy: ${policyKey} -> ${policyMode})`
                : `Direct-published by Teacher under policy (${policyKey} -> DIRECT_PUBLISH)`
              : `Draft created (policy: ${policyKey} -> ${policyMode})`,
          },
        });
      }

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

      sendSuccess(res, { ...created, appliedPolicy: { categoryKey: policyKey, policyMode } }, 201);
    } catch (err) {
      next(err);
    }
  },
);

router.patch(
  '/:id/attachment',
  authorizeRoles(UserRole.ADMIN, UserRole.TEACHER),
  validateBody(z.object({ attachmentObjectId: z.string().min(1) })),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const assignmentId = String(req.params.id);
      const { attachmentObjectId } = req.body as { attachmentObjectId: string };
      const assignment = await prisma.assignment.findUnique({ where: { id: assignmentId } });
      if (!assignment) throw new AppError(404, 'NOT_FOUND', 'Assignment not found');
      await assertTeacherAssigned(req.user!, assignment.gradeId, assignment.subjectId);

      const obj = await prisma.storedObject.findUnique({ where: { id: attachmentObjectId } });
      if (!obj || obj.isDeleted || obj.scope !== StorageScope.ASSIGNMENT_ATTACHMENT) {
        throw new AppError(404, 'NOT_FOUND', 'Assignment attachment object not found');
      }
      if (req.user!.role !== UserRole.ADMIN && obj.uploadedByUserId !== req.user!.id) {
        throw new AppError(403, 'FORBIDDEN', 'Cannot attach another user uploaded object');
      }

      const updated = await prisma.assignment.update({
        where: { id: assignmentId },
        data: {
          attachmentObjectId: obj.id,
          attachmentKey: obj.storageKey,
          attachmentName: obj.originalName,
          attachmentMimeType: obj.mimeType,
          attachmentSizeBytes: obj.sizeBytes,
        },
      });
      sendSuccess(res, updated);
    } catch (err) {
      next(err);
    }
  },
);

router.get('/:id/attachment', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const assignment = await prisma.assignment.findUnique({
      where: { id: String(req.params.id) },
      include: { attachmentObject: true },
    });
    if (!assignment || (!assignment.attachmentKey && !assignment.attachmentObject)) {
      throw new AppError(404, 'NOT_FOUND', 'Assignment attachment not found');
    }

    if (req.user!.role === UserRole.STUDENT) {
      if (!assignment.isPublished) {
        throw new AppError(403, 'FORBIDDEN', 'Assignment is not published');
      }
      await assertStudentRegisteredForSubject(req.user!, assignment.gradeId, assignment.subjectId);
    } else if (req.user!.role === UserRole.TEACHER) {
      await assertTeacherAssigned(req.user!, assignment.gradeId, assignment.subjectId);
    }

    const baseUrl = `${req.protocol}://${req.get('host')}`;
    const disposition = req.query.disposition === 'inline' ? 'inline' : 'attachment';
    const wantJson = req.query.mode === 'json';

    if (assignment.attachmentObject) {
      const signed = await getAuthorizedDownloadUrl(baseUrl, assignment.attachmentObject, disposition);
      if (wantJson) {
        return sendSuccess(res, {
          assignmentId: assignment.id,
          downloadUrl: signed.url,
          expiresInSeconds: signed.expiresInSeconds,
          fileName: assignment.attachmentName || assignment.attachmentObject.originalName,
          mimeType: assignment.attachmentMimeType || assignment.attachmentObject.mimeType,
          sizeBytes: assignment.attachmentSizeBytes ?? assignment.attachmentObject.sizeBytes,
        });
      }
      if (
        assignment.attachmentObject.driver === 'b2' ||
        assignment.attachmentObject.driver === 'r2' ||
        assignment.attachmentObject.driver === 's3'
      ) {
        return res.redirect(302, signed.url);
      }
      return res.download(
        resolveSafeFilePath(assignment.attachmentObject.storageKey),
        assignment.attachmentName || assignment.attachmentObject.originalName,
      );
    }

    if (isR2DriverEnabled() && assignment.attachmentKey) {
      const downloadUrl = r2PresignDownloadUrl(assignment.attachmentKey, {
        originalName: assignment.attachmentName || `assignment-${assignment.id}`,
        mimeType: assignment.attachmentMimeType || 'application/octet-stream',
        disposition,
      });
      if (wantJson) {
        return sendSuccess(res, {
          assignmentId: assignment.id,
          downloadUrl,
          expiresInSeconds: env.R2_SIGNED_URL_TTL_SECONDS,
          fileName: assignment.attachmentName || `assignment-${assignment.id}`,
          mimeType: assignment.attachmentMimeType || 'application/octet-stream',
          sizeBytes: assignment.attachmentSizeBytes,
        });
      }
      return res.redirect(302, downloadUrl);
    }

    res.download(
      resolveSafeFilePath(assignment.attachmentKey!),
      assignment.attachmentName || `assignment-${assignment.id}`,
    );
  } catch (err) {
    next(err);
  }
});

router.post(
  '/:id/submit',
  authorizeRoles(UserRole.STUDENT),
  diskTempUpload.single('file'),
  async (req: Request, res: Response, next: NextFunction) => {
    const tempPath = req.file?.path;
    try {
      const assignmentId = String(req.params.id);
      const assignment = await prisma.assignment.findUnique({ where: { id: assignmentId } });
      if (!assignment || !assignment.isPublished || assignment.gradeId !== req.user!.studentGradeId) {
        throw new AppError(404, 'NOT_FOUND', 'Assignment not available');
      }
      await assertStudentRegisteredForSubject(req.user!, assignment.gradeId, assignment.subjectId);

      let fileObjectId: string | undefined;
      let fileKey: string | undefined;
      let fileName: string | undefined;
      let mimeType: string | undefined;
      let sizeBytes: number | undefined;
      let sizeBytesBig: bigint | undefined;

      const requestedFileObjectId =
        typeof req.body?.fileObjectId === 'string' && req.body.fileObjectId.trim()
          ? req.body.fileObjectId.trim()
          : undefined;

      if (requestedFileObjectId) {
        const obj = await prisma.storedObject.findUnique({ where: { id: requestedFileObjectId } });
        if (!obj || obj.isDeleted || obj.scope !== StorageScope.ASSIGNMENT_SUBMISSION) {
          throw new AppError(404, 'NOT_FOUND', 'Uploaded submission file not found');
        }
        if (obj.uploadedByUserId !== req.user!.id) {
          throw new AppError(403, 'FORBIDDEN', 'You cannot submit another student uploaded file');
        }
        fileObjectId = obj.id;
        fileKey = obj.storageKey;
        fileName = obj.originalName;
        mimeType = obj.mimeType;
        sizeBytes = obj.sizeBytes <= BigInt(2_000_000_000) ? Number(obj.sizeBytes) : undefined;
        sizeBytesBig = obj.sizeBytes;
      } else if (req.file) {
        const { storedObject } = await storeUploadedFile({
          filePath: req.file.path,
          originalName: req.file.originalname,
          mimeType: req.file.mimetype,
          sizeBytes: req.file.size,
          scope: StorageScope.ASSIGNMENT_SUBMISSION,
          uploadedByUserId: req.user!.id,
          gradeId: assignment.gradeId,
          subjectId: assignment.subjectId,
        });
        fileObjectId = storedObject.id;
        fileKey = storedObject.storageKey;
        fileName = storedObject.originalName;
        mimeType = storedObject.mimeType;
        sizeBytes = storedObject.sizeBytes <= BigInt(2_000_000_000) ? Number(storedObject.sizeBytes) : undefined;
        sizeBytesBig = storedObject.sizeBytes;
      }

      const answerText = typeof req.body?.answerText === 'string' ? req.body.answerText : undefined;
      if (!answerText && !fileKey) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Provide answer text or upload a file');
      }

      const isLate = new Date() > assignment.dueDate;
      const submission = await prisma.assignmentSubmission.upsert({
        where: { assignmentId_studentId: { assignmentId, studentId: req.user!.studentId! } },
        update: {
          answerText: answerText ?? null,
          ...(fileKey
            ? {
                fileObjectId: fileObjectId ?? null,
                fileKey,
                fileName,
                mimeType,
                sizeBytes: sizeBytes ?? null,
                sizeBytesBig: sizeBytesBig ?? null,
              }
            : {}),
          submittedAt: new Date(),
          status: isLate ? SubmissionStatus.LATE : SubmissionStatus.SUBMITTED,
        },
        create: {
          assignmentId,
          studentId: req.user!.studentId!,
          fileObjectId: fileObjectId ?? null,
          answerText: answerText ?? null,
          fileKey: fileKey ?? null,
          fileName: fileName ?? null,
          mimeType: mimeType ?? null,
          sizeBytes: sizeBytes ?? null,
          sizeBytesBig: sizeBytesBig ?? null,
          status: isLate ? SubmissionStatus.LATE : SubmissionStatus.SUBMITTED,
        },
      });

      sendSuccess(res, submission, 201);
    } catch (err) {
      next(err);
    } finally {
      await cleanupTempFile(tempPath);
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
      include: { assignment: true, fileObject: true },
    });
    if (!sub || (!sub.fileKey && !sub.fileObject)) throw new AppError(404, 'NOT_FOUND', 'Submission file not found');

    if (req.user!.role === UserRole.STUDENT && sub.studentId !== req.user!.studentId) {
      throw new AppError(403, 'FORBIDDEN', 'Cannot access another student submission');
    }
    if (req.user!.role === UserRole.TEACHER) {
      await assertTeacherAssigned(req.user!, sub.assignment.gradeId, sub.assignment.subjectId);
    }

    const baseUrl = `${req.protocol}://${req.get('host')}`;
    const disposition = req.query.disposition === 'inline' ? 'inline' : 'attachment';
    const wantJson = req.query.mode === 'json';

    if (sub.fileObject) {
      const signed = await getAuthorizedDownloadUrl(baseUrl, sub.fileObject, disposition);
      if (wantJson) {
        return sendSuccess(res, {
          submissionId: sub.id,
          downloadUrl: signed.url,
          expiresInSeconds: signed.expiresInSeconds,
          fileName: sub.fileName || sub.fileObject.originalName,
          mimeType: sub.mimeType || sub.fileObject.mimeType,
          sizeBytes: sub.sizeBytesBig ?? sub.fileObject.sizeBytes,
        });
      }
      if (
        sub.fileObject.driver === 'b2' ||
        sub.fileObject.driver === 'r2' ||
        sub.fileObject.driver === 's3'
      ) {
        return res.redirect(302, signed.url);
      }
      return res.download(resolveSafeFilePath(sub.fileObject.storageKey), sub.fileName || sub.fileObject.originalName);
    }

    if (isR2DriverEnabled() && sub.fileKey) {
      const downloadUrl = r2PresignDownloadUrl(sub.fileKey, {
        originalName: sub.fileName || `submission-${sub.id}`,
        mimeType: sub.mimeType || 'application/octet-stream',
        disposition,
      });
      if (wantJson) {
        return sendSuccess(res, {
          submissionId: sub.id,
          downloadUrl,
          expiresInSeconds: env.R2_SIGNED_URL_TTL_SECONDS,
          fileName: sub.fileName || `submission-${sub.id}`,
          mimeType: sub.mimeType || 'application/octet-stream',
          sizeBytes: sub.sizeBytesBig ?? sub.sizeBytes,
        });
      }
      return res.redirect(302, downloadUrl);
    }

    const fullPath = resolveSafeFilePath(sub.fileKey!);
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

router.patch(
  '/:id',
  authorizeRoles(UserRole.ADMIN, UserRole.TEACHER),
  validateBody(
    z.object({
      titleEn: z.string().trim().min(2).max(200).optional(),
      titleTa: z.string().trim().min(2).max(260).optional(),
      instructionsEn: z.string().min(2).optional(),
      instructionsTa: z.string().min(2).optional(),
      moduleId: z.string().optional().nullable(),
      topicId: z.string().optional().nullable(),
      maxMarks: z.number().positive().optional(),
      dueDate: z.string().datetime().optional(),
      isPublished: z.boolean().optional(),
    }),
  ),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const id = String(req.params.id);
      const existing = await prisma.assignment.findUnique({ where: { id } });
      if (!existing) throw new AppError(404, 'NOT_FOUND', 'Assignment not found');
      await assertTeacherAssigned(req.user!, existing.gradeId, existing.subjectId);

      const body = req.body as {
        titleEn?: string;
        titleTa?: string;
        instructionsEn?: string;
        instructionsTa?: string;
        moduleId?: string | null;
        topicId?: string | null;
        maxMarks?: number;
        dueDate?: string;
        isPublished?: boolean;
      };

      const isTeacher = req.user!.role === UserRole.TEACHER;
      if (isTeacher && body.isPublished === true && existing.approvalStatus !== AssessmentStatus.APPROVED) {
        throw new AppError(
          409,
          'APPROVAL_REQUIRED',
          'Teachers cannot publish assessments before administrator approval',
        );
      }

      const contentChanged =
        body.titleEn !== undefined ||
        body.titleTa !== undefined ||
        body.instructionsEn !== undefined ||
        body.instructionsTa !== undefined ||
        body.maxMarks !== undefined ||
        body.dueDate !== undefined;

      const mustReapprove =
        isTeacher &&
        contentChanged &&
        (existing.approvalStatus === AssessmentStatus.APPROVED ||
          existing.approvalStatus === AssessmentStatus.PUBLISHED);

      const updated = await prisma.assignment.update({
        where: { id },
        data: {
          ...(body.titleEn !== undefined ? { titleEn: body.titleEn } : {}),
          ...(body.titleTa !== undefined ? { titleTa: body.titleTa } : {}),
          ...(body.instructionsEn !== undefined ? { instructionsEn: body.instructionsEn } : {}),
          ...(body.instructionsTa !== undefined ? { instructionsTa: body.instructionsTa } : {}),
          ...(body.moduleId !== undefined ? { moduleId: body.moduleId } : {}),
          ...(body.topicId !== undefined ? { topicId: body.topicId } : {}),
          ...(body.maxMarks !== undefined ? { maxMarks: body.maxMarks } : {}),
          ...(body.dueDate !== undefined ? { dueDate: new Date(body.dueDate) } : {}),
          ...(mustReapprove
            ? {
                approvalStatus: AssessmentStatus.DRAFT,
                isPublished: false,
                version: existing.version + 1,
                reviewComment: 'Edited after approval — resubmission required',
              }
            : body.isPublished !== undefined
              ? {
                  isPublished: body.isPublished,
                  approvalStatus: body.isPublished ? AssessmentStatus.PUBLISHED : existing.approvalStatus,
                }
              : {}),
        },
      });

      if (mustReapprove && typeof prisma.assessmentApprovalLog?.create === 'function') {
        await prisma.assessmentApprovalLog.create({
          data: {
            entityType: AssessmentEntityType.ASSIGNMENT,
            entityId: id,
            assignmentId: id,
            version: updated.version,
            fromStatus: existing.approvalStatus,
            toStatus: AssessmentStatus.DRAFT,
            actorUserId: req.user!.id,
            actorRole: req.user!.role,
            comment: 'Returned to DRAFT because teacher edited an approved/published assignment',
          },
        });
      }

      await recordAuditLog({
        actorUserId: req.user!.id,
        action: 'ASSIGNMENT_UPDATED',
        entityType: 'Assignment',
        entityId: id,
        ipAddress: req.ip,
      });

      if (body.isPublished === true && !existing.isPublished) {
        await notifySubjectStudents(updated.gradeId, updated.subjectId, {
          type: NotificationType.ASSIGNMENT,
          titleEn: 'New Assignment Posted',
          titleTa: 'புதிய வீட்டுப்பாடம் வெளியிடப்பட்டது',
          bodyEn: `${updated.titleEn} (Due: ${updated.dueDate.toISOString().slice(0, 10)})`,
          bodyTa: `${updated.titleTa} (கடைசி நாள்: ${updated.dueDate.toISOString().slice(0, 10)})`,
          referenceType: 'Assignment',
          referenceId: updated.id,
        });
      }

      sendSuccess(res, updated);
    } catch (err) {
      next(err);
    }
  },
);

router.delete(
  '/:id',
  authorizeRoles(UserRole.ADMIN, UserRole.TEACHER),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const id = String(req.params.id);
      const existing = await prisma.assignment.findUnique({ where: { id } });
      if (!existing) throw new AppError(404, 'NOT_FOUND', 'Assignment not found');
      await assertTeacherAssigned(req.user!, existing.gradeId, existing.subjectId);

      const subCount = await prisma.assignmentSubmission.count({ where: { assignmentId: id } });
      if (subCount > 0) {
        throw new AppError(
          409,
          'CONFLICT',
          'Cannot delete an assignment that already has student submissions. Unpublish it instead.',
        );
      }

      await prisma.assignment.delete({ where: { id } });
      await recordAuditLog({
        actorUserId: req.user!.id,
        action: 'ASSIGNMENT_DELETED',
        entityType: 'Assignment',
        entityId: id,
        ipAddress: req.ip,
      });
      sendSuccess(res, { deleted: true });
    } catch (err) {
      next(err);
    }
  },
);

// =========================================================================
// PHASE 4: Reference Images (Cloudinary), B2 Attachments, Parts,
// Progressive Submissions, Multi-Photo Handwritten Answers,
// Individual Extensions, Per-Part Grading & Analytics
// =========================================================================

// Upload teacher reference image to Cloudinary (`assignments/references`)
router.post(
  '/:id/reference-images',
  authorizeRoles(UserRole.ADMIN, UserRole.TEACHER),
  imageUpload.single('file'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const assignmentId = String(req.params.id);
      const assignment = await prisma.assignment.findUnique({ where: { id: assignmentId } });
      if (!assignment) throw new AppError(404, 'NOT_FOUND', 'Assignment not found');
      await assertTeacherAssigned(req.user!, assignment.gradeId, assignment.subjectId);

      const file = req.file;
      if (!file) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Image file is required (field name: "file")');
      }

      const uploaded = await uploadAcademicImageToCloudinary(
        file.buffer,
        'assignments/references',
        assignmentId,
        { declaredMime: file.mimetype, maxMb: 10 },
      );

      let attachment;
      try {
        attachment = await prisma.assignmentAttachment.create({
          data: {
            assignmentId,
            storageProvider: 'cloudinary',
            cloudinaryUrl: uploaded.secureUrl,
            cloudinaryPublicId: uploaded.publicId,
            fileName: file.originalname || `ref-${Date.now()}.jpg`,
            mimeType: file.mimetype || 'image/jpeg',
            sizeBytes: BigInt(file.size || file.buffer.length),
            sortOrder: Number(req.body?.sortOrder ?? 0) || 0,
          },
        });
      } catch (dbErr) {
        await destroyCloudinaryAsset(uploaded.publicId);
        throw dbErr;
      }

      await recordAuditLog({
        actorUserId: req.user!.id,
        action: 'ASSIGNMENT_REFERENCE_IMAGE_UPLOADED',
        entityType: 'AssignmentAttachment',
        entityId: attachment.id,
        details: { assignmentId, folder: uploaded.folder, publicId: uploaded.publicId },
        ipAddress: req.ip,
      });

      sendSuccess(
        res,
        { ...attachment, sizeBytes: attachment.sizeBytes != null ? Number(attachment.sizeBytes) : null },
        201,
      );
    } catch (err) {
      next(err);
    }
  },
);

// Attach private Backblaze B2 document as an AssignmentAttachment
router.post(
  '/:id/attachments',
  authorizeRoles(UserRole.ADMIN, UserRole.TEACHER),
  validateBody(z.object({ storedObjectId: z.string().min(1), sortOrder: z.number().int().min(0).default(0) })),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const assignmentId = String(req.params.id);
      const { storedObjectId, sortOrder } = req.body as { storedObjectId: string; sortOrder: number };
      const assignment = await prisma.assignment.findUnique({ where: { id: assignmentId } });
      if (!assignment) throw new AppError(404, 'NOT_FOUND', 'Assignment not found');
      await assertTeacherAssigned(req.user!, assignment.gradeId, assignment.subjectId);

      const obj = await prisma.storedObject.findUnique({ where: { id: storedObjectId } });
      if (!obj || obj.isDeleted || obj.scope !== StorageScope.ASSIGNMENT_ATTACHMENT) {
        throw new AppError(404, 'NOT_FOUND', 'Assignment attachment object not found');
      }
      if (req.user!.role !== UserRole.ADMIN && obj.uploadedByUserId !== req.user!.id) {
        throw new AppError(403, 'FORBIDDEN', 'Cannot attach another user uploaded object');
      }

      const attachment = await prisma.assignmentAttachment.create({
        data: {
          assignmentId,
          storageProvider: 'b2',
          storedObjectId: obj.id,
          fileName: obj.originalName,
          mimeType: obj.mimeType,
          sizeBytes: obj.sizeBytes,
          sortOrder,
        },
      });
      sendSuccess(
        res,
        { ...attachment, sizeBytes: attachment.sizeBytes != null ? Number(attachment.sizeBytes) : null },
        201,
      );
    } catch (err) {
      next(err);
    }
  },
);

router.delete(
  '/:id/attachments/:attachmentId',
  authorizeRoles(UserRole.ADMIN, UserRole.TEACHER),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const assignmentId = String(req.params.id);
      const attachmentId = String(req.params.attachmentId);
      const assignment = await prisma.assignment.findUnique({ where: { id: assignmentId } });
      if (!assignment) throw new AppError(404, 'NOT_FOUND', 'Assignment not found');
      await assertTeacherAssigned(req.user!, assignment.gradeId, assignment.subjectId);

      const att = await prisma.assignmentAttachment.findUnique({ where: { id: attachmentId } });
      if (!att || att.assignmentId !== assignmentId) {
        throw new AppError(404, 'NOT_FOUND', 'Attachment not found');
      }

      await prisma.assignmentAttachment.delete({ where: { id: attachmentId } });
      if (att.storageProvider === 'cloudinary' && att.cloudinaryPublicId) {
        await destroyCloudinaryAsset(att.cloudinaryPublicId);
      }

      sendSuccess(res, { deleted: true });
    } catch (err) {
      next(err);
    }
  },
);

// List parts, attachments, and (for students) part submission history + completion metric
router.get('/:id/parts', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const assignmentId = String(req.params.id);
    const assignment = await prisma.assignment.findUnique({
      where: { id: assignmentId },
      include: {
        parts: { orderBy: { sortOrder: 'asc' } },
        attachments: { orderBy: { sortOrder: 'asc' } },
      },
    });
    if (!assignment) throw new AppError(404, 'NOT_FOUND', 'Assignment not found');

    if (req.user!.role === UserRole.STUDENT) {
      if (!assignment.isPublished || assignment.gradeId !== req.user!.studentGradeId) {
        throw new AppError(404, 'NOT_FOUND', 'Assignment not available');
      }
      await assertStudentRegisteredForSubject(req.user!, assignment.gradeId, assignment.subjectId);

      const [sub, ext] = await Promise.all([
        prisma.assignmentSubmission.findUnique({
          where: { assignmentId_studentId: { assignmentId, studentId: req.user!.studentId! } },
          include: { partSubmissions: { orderBy: [{ partId: 'asc' }, { version: 'desc' }] } },
        }),
        typeof prisma.assignmentExtension?.findFirst === 'function'
          ? prisma.assignmentExtension.findFirst({
              where: { assignmentId, studentId: req.user!.studentId! },
              orderBy: { createdAt: 'desc' },
            })
          : null,
      ]);

      const partSubmissions = sub?.partSubmissions ?? [];
      const completion = computeStudentPartCompletion(assignment.parts, partSubmissions);
      const effectiveDueDate = ext?.revisedDueDate ?? assignment.dueDate;

      return sendSuccess(res, {
        assignment: {
          id: assignment.id,
          titleEn: assignment.titleEn,
          titleTa: assignment.titleTa,
          instructionsEn: assignment.instructionsEn,
          instructionsTa: assignment.instructionsTa,
          workCategory: assignment.workCategory,
          isGraded: assignment.isGraded,
          maxMarks: assignment.isGraded ? Number(assignment.maxMarks) : null,
          dueDate: assignment.dueDate,
          effectiveDueDate,
          hasExtension: Boolean(ext),
          allowLateSubmission: assignment.allowLateSubmission,
          allowResubmission: assignment.allowResubmission,
          maxResubmissions: assignment.maxResubmissions,
          progressiveSubmission: assignment.progressiveSubmission,
        },
        parts: assignment.parts,
        attachments: assignment.attachments.map((a) => ({
          ...a,
          sizeBytes: a.sizeBytes != null ? Number(a.sizeBytes) : null,
        })),
        submission: sub ? { id: sub.id, status: sub.status, marks: sub.marks, feedback: sub.feedback } : null,
        partSubmissions,
        completion,
      });
    }

    await assertTeacherAssigned(req.user!, assignment.gradeId, assignment.subjectId);
    sendSuccess(res, {
      assignment: {
        id: assignment.id,
        titleEn: assignment.titleEn,
        titleTa: assignment.titleTa,
        workCategory: assignment.workCategory,
        isGraded: assignment.isGraded,
        maxMarks: assignment.isGraded ? Number(assignment.maxMarks) : null,
        dueDate: assignment.dueDate,
        allowLateSubmission: assignment.allowLateSubmission,
        allowResubmission: assignment.allowResubmission,
        maxResubmissions: assignment.maxResubmissions,
        progressiveSubmission: assignment.progressiveSubmission,
      },
      parts: assignment.parts,
      attachments: assignment.attachments.map((a) => ({
        ...a,
        sizeBytes: a.sizeBytes != null ? Number(a.sizeBytes) : null,
      })),
    });
  } catch (err) {
    next(err);
  }
});

router.post(
  '/:id/parts',
  authorizeRoles(UserRole.ADMIN, UserRole.TEACHER),
  validateBody(assignmentPartInputSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const assignmentId = String(req.params.id);
      const assignment = await prisma.assignment.findUnique({ where: { id: assignmentId } });
      if (!assignment) throw new AppError(404, 'NOT_FOUND', 'Assignment not found');
      await assertTeacherAssigned(req.user!, assignment.gradeId, assignment.subjectId);

      const data = req.body as z.infer<typeof assignmentPartInputSchema>;
      const part = await prisma.assignmentPart.create({
        data: {
          assignmentId,
          title: data.title,
          instructions: data.instructions ?? null,
          sortOrder: data.sortOrder,
          isRequired: data.isRequired,
          maxMarks: data.maxMarks ?? null,
          acceptedTypesJson: data.acceptedTypesJson ?? undefined,
        },
      });
      sendSuccess(res, part, 201);
    } catch (err) {
      next(err);
    }
  },
);

router.patch(
  '/:id/parts/:partId',
  authorizeRoles(UserRole.ADMIN, UserRole.TEACHER),
  validateBody(assignmentPartInputSchema.partial()),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const assignmentId = String(req.params.id);
      const partId = String(req.params.partId);
      const assignment = await prisma.assignment.findUnique({ where: { id: assignmentId } });
      if (!assignment) throw new AppError(404, 'NOT_FOUND', 'Assignment not found');
      await assertTeacherAssigned(req.user!, assignment.gradeId, assignment.subjectId);

      const existing = await prisma.assignmentPart.findUnique({ where: { id: partId } });
      if (!existing || existing.assignmentId !== assignmentId) {
        throw new AppError(404, 'NOT_FOUND', 'Assignment part not found');
      }

      const data = req.body as Partial<z.infer<typeof assignmentPartInputSchema>>;
      const updated = await prisma.assignmentPart.update({
        where: { id: partId },
        data: {
          ...(data.title !== undefined ? { title: data.title } : {}),
          ...(data.instructions !== undefined ? { instructions: data.instructions } : {}),
          ...(data.sortOrder !== undefined ? { sortOrder: data.sortOrder } : {}),
          ...(data.isRequired !== undefined ? { isRequired: data.isRequired } : {}),
          ...(data.maxMarks !== undefined ? { maxMarks: data.maxMarks } : {}),
          ...(data.acceptedTypesJson !== undefined ? { acceptedTypesJson: data.acceptedTypesJson } : {}),
        },
      });
      sendSuccess(res, updated);
    } catch (err) {
      next(err);
    }
  },
);

router.delete(
  '/:id/parts/:partId',
  authorizeRoles(UserRole.ADMIN, UserRole.TEACHER),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const assignmentId = String(req.params.id);
      const partId = String(req.params.partId);
      const assignment = await prisma.assignment.findUnique({ where: { id: assignmentId } });
      if (!assignment) throw new AppError(404, 'NOT_FOUND', 'Assignment not found');
      await assertTeacherAssigned(req.user!, assignment.gradeId, assignment.subjectId);

      const existing = await prisma.assignmentPart.findUnique({ where: { id: partId } });
      if (!existing || existing.assignmentId !== assignmentId) {
        throw new AppError(404, 'NOT_FOUND', 'Assignment part not found');
      }

      const subCount = await prisma.assignmentPartSubmission.count({ where: { partId } });
      if (subCount > 0) {
        throw new AppError(409, 'CONFLICT', 'Cannot delete a part that already has student submissions');
      }

      await prisma.assignmentPart.delete({ where: { id: partId } });
      sendSuccess(res, { deleted: true });
    } catch (err) {
      next(err);
    }
  },
);

// Student: upload multiple handwritten answer photos to Cloudinary (`assignments/submissions`)
router.post(
  '/:id/parts/:partId/photos',
  authorizeRoles(UserRole.STUDENT),
  imageUpload.array('files', 10),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const assignmentId = String(req.params.id);
      const partId = String(req.params.partId);
      const assignment = await prisma.assignment.findUnique({ where: { id: assignmentId } });
      if (!assignment || !assignment.isPublished || assignment.gradeId !== req.user!.studentGradeId) {
        throw new AppError(404, 'NOT_FOUND', 'Assignment not available');
      }
      await assertStudentRegisteredForSubject(req.user!, assignment.gradeId, assignment.subjectId);

      const part = await prisma.assignmentPart.findUnique({ where: { id: partId } });
      if (!part || part.assignmentId !== assignmentId) {
        throw new AppError(404, 'NOT_FOUND', 'Assignment part not found');
      }

      const files = (req.files as Express.Multer.File[]) ?? [];
      if (files.length === 0) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Upload at least one image (field name: "files")');
      }

      const uploadedPhotos: Array<{ url: string; publicId: string; folder: string }> = [];
      for (let i = 0; i < files.length; i++) {
        const f = files[i];
        const uploaded = await uploadAcademicImageToCloudinary(
          f.buffer,
          'assignments/submissions',
          `${req.user!.studentId}_${partId}_${i}`,
          { declaredMime: f.mimetype, maxMb: 10 },
        );
        uploadedPhotos.push({
          url: uploaded.secureUrl,
          publicId: uploaded.publicId,
          folder: uploaded.folder,
        });
      }

      await recordAuditLog({
        actorUserId: req.user!.id,
        action: 'ASSIGNMENT_SUBMISSION_PHOTOS_UPLOADED',
        entityType: 'AssignmentPart',
        entityId: partId,
        details: { assignmentId, studentId: req.user!.studentId, count: uploadedPhotos.length },
        ipAddress: req.ip,
      });

      sendSuccess(res, { photos: uploadedPhotos }, 201);
    } catch (err) {
      next(err);
    }
  },
);

// Student: progressive part draft save or submission (retains previous versions)
router.post(
  '/:id/parts/:partId/submit',
  authorizeRoles(UserRole.STUDENT),
  validateBody(submitPartSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const assignmentId = String(req.params.id);
      const partId = String(req.params.partId);
      const data = req.body as z.infer<typeof submitPartSchema>;

      const assignment = await prisma.assignment.findUnique({
        where: { id: assignmentId },
        include: { parts: { orderBy: { sortOrder: 'asc' } } },
      });
      if (!assignment || !assignment.isPublished || assignment.gradeId !== req.user!.studentGradeId) {
        throw new AppError(404, 'NOT_FOUND', 'Assignment not available');
      }
      await assertStudentRegisteredForSubject(req.user!, assignment.gradeId, assignment.subjectId);

      const part = assignment.parts.find((p) => p.id === partId);
      if (!part) throw new AppError(404, 'NOT_FOUND', 'Assignment part not found');

      if (data.fileObjectIds?.length) {
        for (const objId of data.fileObjectIds) {
          const obj = await prisma.storedObject.findUnique({ where: { id: objId } });
          if (!obj || obj.isDeleted || obj.scope !== StorageScope.ASSIGNMENT_SUBMISSION) {
            throw new AppError(404, 'NOT_FOUND', `Submission file ${objId} not found`);
          }
          if (obj.uploadedByUserId !== req.user!.id) {
            throw new AppError(403, 'FORBIDDEN', 'You cannot attach another student uploaded file');
          }
        }
      }

      const ext =
        typeof prisma.assignmentExtension?.findFirst === 'function'
          ? await prisma.assignmentExtension.findFirst({
              where: { assignmentId, studentId: req.user!.studentId! },
              orderBy: { createdAt: 'desc' },
            })
          : null;
      const effectiveDueDate = ext?.revisedDueDate ?? assignment.dueDate;
      const now = new Date();
      const isLate = now.getTime() > effectiveDueDate.getTime();

      if (data.mode === 'SUBMIT' && isLate && !assignment.allowLateSubmission) {
        throw new AppError(
          422,
          'LATE_SUBMISSION_NOT_ALLOWED',
          'Late submissions are not allowed for this assignment',
        );
      }

      // Ensure parent submission exists
      const parentSubmission = await prisma.assignmentSubmission.upsert({
        where: { assignmentId_studentId: { assignmentId, studentId: req.user!.studentId! } },
        update: {
          ...(data.mode === 'SUBMIT'
            ? { submittedAt: now, status: isLate ? SubmissionStatus.LATE : SubmissionStatus.SUBMITTED }
            : {}),
        },
        create: {
          assignmentId,
          studentId: req.user!.studentId!,
          status: data.mode === 'SUBMIT' ? (isLate ? SubmissionStatus.LATE : SubmissionStatus.SUBMITTED) : SubmissionStatus.PENDING,
          submittedAt: now,
        },
      });

      const existingVersions = await prisma.assignmentPartSubmission.findMany({
        where: { submissionId: parentSubmission.id, partId },
        orderBy: { version: 'desc' },
      });

      const latest = existingVersions[0];
      const submittedVersionsCount = existingVersions.filter(
        (v) => v.status !== PartSubmissionStatus.IN_PROGRESS && v.status !== PartSubmissionStatus.NOT_STARTED,
      ).length;

      let partSubmission;
      if (data.mode === 'DRAFT') {
        if (latest && latest.status === PartSubmissionStatus.IN_PROGRESS) {
          partSubmission = await prisma.assignmentPartSubmission.update({
            where: { id: latest.id },
            data: {
              answerText: data.answerText ?? null,
              photoUrlsJson: data.photoUrls ?? undefined,
              fileObjectIdsJson: data.fileObjectIds ?? undefined,
            },
          });
        } else {
          partSubmission = await prisma.assignmentPartSubmission.create({
            data: {
              submissionId: parentSubmission.id,
              partId,
              version: (latest?.version ?? 0) + 1,
              status: PartSubmissionStatus.IN_PROGRESS,
              answerText: data.answerText ?? null,
              photoUrlsJson: data.photoUrls ?? undefined,
              fileObjectIdsJson: data.fileObjectIds ?? undefined,
              isLate: false,
            },
          });
        }
      } else {
        // Submitting a completed part: NEVER overwrite an already-submitted version!
        if (submittedVersionsCount > 0) {
          if (!assignment.allowResubmission) {
            throw new AppError(409, 'RESUBMISSION_NOT_ALLOWED', 'Resubmissions are disabled for this assignment');
          }
          if (submittedVersionsCount >= assignment.maxResubmissions) {
            throw new AppError(
              409,
              'RESUBMISSION_LIMIT_REACHED',
              `Maximum resubmission limit (${assignment.maxResubmissions}) reached for this part`,
            );
          }
        }

        partSubmission = await prisma.assignmentPartSubmission.create({
          data: {
            submissionId: parentSubmission.id,
            partId,
            version: (latest?.version ?? 0) + 1,
            status: PartSubmissionStatus.SUBMITTED,
            answerText: data.answerText ?? null,
            photoUrlsJson: data.photoUrls ?? undefined,
            fileObjectIdsJson: data.fileObjectIds ?? undefined,
            isLate,
            submittedAt: now,
          },
        });
      }

      const allPartSubs = await prisma.assignmentPartSubmission.findMany({
        where: { submissionId: parentSubmission.id },
      });
      const completion = computeStudentPartCompletion(assignment.parts, allPartSubs);

      sendSuccess(res, { partSubmission, completion }, 201);
    } catch (err) {
      next(err);
    }
  },
);

// Teacher / Admin: Grade an individual part submission or return it for correction
router.patch(
  '/part-submissions/:partSubmissionId/grade',
  authorizeRoles(UserRole.ADMIN, UserRole.TEACHER),
  validateBody(gradePartSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const partSubId = String(req.params.partSubmissionId);
      const data = req.body as z.infer<typeof gradePartSchema>;

      const partSub = await prisma.assignmentPartSubmission.findUnique({
        where: { id: partSubId },
        include: {
          part: true,
          submission: {
            include: {
              assignment: true,
              student: { select: { id: true, userId: true } },
            },
          },
        },
      });
      if (!partSub) throw new AppError(404, 'NOT_FOUND', 'Part submission not found');

      const assignment = partSub.submission.assignment;
      await assertTeacherAssigned(req.user!, assignment.gradeId, assignment.subjectId);

      if (data.marks != null) {
        if (!assignment.isGraded) {
          throw new AppError(400, 'VALIDATION_ERROR', 'Cannot assign marks on a non-graded practice assignment');
        }
        const partCap = partSub.part.maxMarks != null ? Number(partSub.part.maxMarks) : Number(assignment.maxMarks);
        if (data.marks > partCap) {
          throw new AppError(400, 'VALIDATION_ERROR', `Marks cannot exceed ${partCap}`);
        }
      }

      const updatedPartSub = await prisma.assignmentPartSubmission.update({
        where: { id: partSubId },
        data: {
          status: data.status as PartSubmissionStatus,
          marks: assignment.isGraded && data.marks !== undefined ? data.marks : undefined,
          feedback: data.feedback ?? null,
          gradedAt: new Date(),
        },
      });

      // Recalculate parent submission total marks from latest versions of graded parts
      if (assignment.isGraded) {
        const allPartSubs = await prisma.assignmentPartSubmission.findMany({
          where: { submissionId: partSub.submissionId },
        });
        const latestByPart = new Map<string, (typeof allPartSubs)[number]>();
        for (const ps of allPartSubs) {
          const prev = latestByPart.get(ps.partId);
          if (!prev || ps.version > prev.version) latestByPart.set(ps.partId, ps);
        }
        const totalMarks = [...latestByPart.values()].reduce((sum, ps) => sum + Number(ps.marks ?? 0), 0);
        const cappedTotal = Math.min(totalMarks, Number(assignment.maxMarks));

        await prisma.assignmentSubmission.update({
          where: { id: partSub.submissionId },
          data: {
            marks: cappedTotal,
            gradedByTeacherId: req.user!.teacherId ?? null,
            gradedAt: new Date(),
            ...(data.status === 'NEEDS_CORRECTION' ? {} : { status: SubmissionStatus.GRADED }),
          },
        });
      }

      await notifyUsers({
        userIds: [partSub.submission.student.userId],
        type: NotificationType.ASSIGNMENT,
        priority: data.status === 'NEEDS_CORRECTION' ? NotificationPriority.IMPORTANT : NotificationPriority.MEDIUM,
        titleEn:
          data.status === 'NEEDS_CORRECTION'
            ? 'Assignment Part Needs Correction'
            : 'Assignment Part Reviewed',
        titleTa:
          data.status === 'NEEDS_CORRECTION'
            ? 'வீட்டுப்பாடப் பகுதி திருத்தம் தேவை'
            : 'வீட்டுப்பாடப் பகுதி மதிப்பிடப்பட்டது',
        bodyEn: `${assignment.titleEn} — ${partSub.part.title}${data.feedback ? `: ${data.feedback}` : ''}`,
        bodyTa: `${assignment.titleTa} — ${partSub.part.title}`,
        referenceType: 'Assignment',
        referenceId: assignment.id,
      });

      sendSuccess(res, updatedPartSub);
    } catch (err) {
      next(err);
    }
  },
);

// Individual deadline extensions (never modifies global assignment.dueDate)
router.post(
  '/:id/extensions',
  authorizeRoles(UserRole.ADMIN, UserRole.TEACHER),
  validateBody(grantExtensionSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const assignmentId = String(req.params.id);
      const { studentId, revisedDueDate, reason } = req.body as z.infer<typeof grantExtensionSchema>;

      const assignment = await prisma.assignment.findUnique({ where: { id: assignmentId } });
      if (!assignment) throw new AppError(404, 'NOT_FOUND', 'Assignment not found');
      await assertTeacherAssigned(req.user!, assignment.gradeId, assignment.subjectId);

      const student = await prisma.student.findUnique({
        where: { id: studentId },
        select: { id: true, userId: true },
      });
      if (!student) throw new AppError(404, 'NOT_FOUND', 'Student not found');

      const ext = await prisma.assignmentExtension.create({
        data: {
          assignmentId,
          studentId,
          originalDueDate: assignment.dueDate,
          revisedDueDate: new Date(revisedDueDate),
          reason,
          grantedByUserId: req.user!.id,
        },
      });

      await recordAuditLog({
        actorUserId: req.user!.id,
        action: 'ASSIGNMENT_EXTENSION_GRANTED',
        entityType: 'AssignmentExtension',
        entityId: ext.id,
        details: { assignmentId, studentId, revisedDueDate, reason },
        ipAddress: req.ip,
      });

      await notifyUsers({
        userIds: [student.userId],
        type: NotificationType.ASSIGNMENT,
        priority: NotificationPriority.IMPORTANT,
        titleEn: 'Assignment Deadline Extended',
        titleTa: 'வீட்டுப்பாடக் கடைசி நாள் நீட்டிக்கப்பட்டது',
        bodyEn: `New deadline for "${assignment.titleEn}": ${revisedDueDate.slice(0, 10)}. Reason: ${reason}`,
        bodyTa: `"${assignment.titleTa}" புதிய கடைசி நாள்: ${revisedDueDate.slice(0, 10)}.`,
        referenceType: 'Assignment',
        referenceId: assignmentId,
      });

      sendSuccess(res, ext, 201);
    } catch (err) {
      next(err);
    }
  },
);

router.get(
  '/:id/extensions',
  authorizeRoles(UserRole.ADMIN, UserRole.TEACHER),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const assignmentId = String(req.params.id);
      const assignment = await prisma.assignment.findUnique({ where: { id: assignmentId } });
      if (!assignment) throw new AppError(404, 'NOT_FOUND', 'Assignment not found');
      await assertTeacherAssigned(req.user!, assignment.gradeId, assignment.subjectId);

      const extensions = await prisma.assignmentExtension.findMany({
        where: { assignmentId },
        orderBy: { createdAt: 'desc' },
        include: {
          student: { include: { user: { select: { fullName: true, username: true } } } },
        },
      });
      sendSuccess(res, extensions);
    } catch (err) {
      next(err);
    }
  },
);

// Teacher / Admin assignment analytics (completion % strictly separate from marks)
router.get(
  '/:id/analytics',
  authorizeRoles(UserRole.ADMIN, UserRole.TEACHER),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const assignmentId = String(req.params.id);
      const assignment = await prisma.assignment.findUnique({ where: { id: assignmentId } });
      if (!assignment) throw new AppError(404, 'NOT_FOUND', 'Assignment not found');
      await assertTeacherAssigned(req.user!, assignment.gradeId, assignment.subjectId);

      const statusFilter = typeof req.query.status === 'string' ? req.query.status : undefined;
      const analytics = await buildAssignmentAnalytics(assignmentId, statusFilter);
      sendSuccess(res, analytics);
    } catch (err) {
      next(err);
    }
  },
);

export default router;
