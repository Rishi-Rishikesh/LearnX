import { Router, Request, Response, NextFunction } from 'express';
import {
  ApprovalStatus,
  ContentLanguage,
  MaterialCategory,
  MaterialFileType,
  NotificationType,
  UserRole,
} from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../../config/prisma';
import { deleteStoredFile, resolveSafeFilePath, saveBuffer } from '../../config/storage';
import { AppError, sendSuccess } from '../../utils/apiResponse';
import { buildPaginationMeta, parsePagination } from '../../utils/pagination';
import { authenticate } from '../../middleware/authenticate';
import {
  assertStudentRegisteredForSubject,
  assertTeacherAssigned,
  authorizeRoles,
  getStudentRegisteredSubjectIds,
  getTeacherAssignedPairs,
} from '../../middleware/authorize';
import { validateBody } from '../../middleware/validate';
import { memoryUpload, validateUploadedBuffer } from '../../middleware/upload';
import { notifyAdmins, notifySubjectStudents, notifyUsers } from '../notifications/notifications.service';
import { recordAuditLog } from '../audit/audit.service';

const router = Router();
router.use(authenticate);

const createMaterialSchema = z.object({
  gradeId: z.string().min(1),
  subjectId: z.string().min(1),
  moduleId: z.string().optional().nullable(),
  topicId: z.string().optional().nullable(),
  titleEn: z.string().trim().min(2).max(200),
  titleTa: z.string().trim().min(2).max(260),
  descriptionEn: z.string().optional(),
  descriptionTa: z.string().optional(),
  bodyEn: z.string().optional(),
  bodyTa: z.string().optional(),
  category: z.nativeEnum(MaterialCategory),
  language: z.nativeEnum(ContentLanguage).default(ContentLanguage.BOTH),
  isPublished: z.boolean().default(true),
  videoUrl: z.string().url().optional(),
  videoTitleEn: z.string().max(180).optional(),
  videoTitleTa: z.string().max(220).optional(),
  submitForApproval: z.boolean().default(true),
});

const approvalDecisionSchema = z.object({
  decision: z.enum(['APPROVE', 'REJECT']),
  rejectionReason: z.string().max(1000).optional(),
});

router.get('/', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { page, limit, skip } = parsePagination(req.query as Record<string, unknown>);
    const subjectId = typeof req.query.subjectId === 'string' ? req.query.subjectId : undefined;
    const moduleId = typeof req.query.moduleId === 'string' ? req.query.moduleId : undefined;
    const topicId = typeof req.query.topicId === 'string' ? req.query.topicId : undefined;
    const category = typeof req.query.category === 'string' ? (req.query.category as MaterialCategory) : undefined;
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : undefined;
    const gradeIdQuery = typeof req.query.gradeId === 'string' ? req.query.gradeId : undefined;
    const statusQuery = typeof req.query.approvalStatus === 'string' ? (req.query.approvalStatus as ApprovalStatus) : undefined;
    const mineOnly = req.query.mine === 'true';

    const where: Record<string, unknown> = {
      isActive: true,
      ...(subjectId ? { subjectId } : {}),
      ...(moduleId ? { moduleId } : {}),
      ...(topicId ? { topicId } : {}),
      ...(category ? { category } : {}),
      ...(q
        ? {
            OR: [
              { titleEn: { contains: q } },
              { titleTa: { contains: q } },
              { descriptionEn: { contains: q } },
              { descriptionTa: { contains: q } },
            ],
          }
        : {}),
    };

    if (req.user!.role === UserRole.STUDENT) {
      const registeredSubjectIds = await getStudentRegisteredSubjectIds(req.user!);
      if (subjectId && !registeredSubjectIds.includes(subjectId)) {
        throw new AppError(403, 'FORBIDDEN', 'You are not registered for this subject');
      }
      if (registeredSubjectIds.length === 0) {
        return sendSuccess(res, [], 200, buildPaginationMeta(page, limit, 0));
      }
      where.gradeId = req.user!.studentGradeId;
      where.subjectId = subjectId ?? { in: registeredSubjectIds };
      where.isPublished = true;
      where.approvalStatus = ApprovalStatus.APPROVED;
    } else if (req.user!.role === UserRole.TEACHER) {
      if (gradeIdQuery) where.gradeId = gradeIdQuery;
      if (statusQuery) where.approvalStatus = statusQuery;
      if (mineOnly) {
        where.createdByUserId = req.user!.id;
      } else {
        const pairs = await getTeacherAssignedPairs(req.user!);
        if (pairs.length === 0) {
          return sendSuccess(res, [], 200, buildPaginationMeta(page, limit, 0));
        }
        const scopedPairs = pairs.filter(
          (p) => (!gradeIdQuery || p.gradeId === gradeIdQuery) && (!subjectId || p.subjectId === subjectId),
        );
        if (scopedPairs.length === 0) {
          throw new AppError(403, 'FORBIDDEN', 'You are not assigned to the requested grade and subject');
        }
        where.AND = [
          {
            OR: scopedPairs.map((p) => ({ gradeId: p.gradeId, subjectId: p.subjectId })),
          },
        ];
      }
    } else {
      if (gradeIdQuery) where.gradeId = gradeIdQuery;
      if (statusQuery) where.approvalStatus = statusQuery;
    }

    const [items, total] = await Promise.all([
      prisma.learningMaterial.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: {
          grade: { select: { id: true, code: true, nameEn: true, nameTa: true } },
          subject: { select: { id: true, code: true, nameEn: true, nameTa: true } },
          module: { select: { id: true, titleEn: true, titleTa: true } },
          topic: { select: { id: true, titleEn: true, titleTa: true } },
          files: true,
          bookmarks: req.user!.studentId ? { where: { studentId: req.user!.studentId }, select: { id: true } } : false,
        },
      }),
      prisma.learningMaterial.count({ where }),
    ]);

    sendSuccess(res, items, 200, buildPaginationMeta(page, limit, total));
  } catch (err) {
    next(err);
  }
});

router.get('/:id', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const id = String(req.params.id);
    const item = await prisma.learningMaterial.findUnique({
      where: { id },
      include: {
        grade: true,
        subject: true,
        topic: true,
        files: true,
        createdBy: { select: { id: true, fullName: true } },
        bookmarks: req.user!.studentId ? { where: { studentId: req.user!.studentId }, select: { id: true } } : false,
      },
    });

    if (!item || !item.isActive) throw new AppError(404, 'NOT_FOUND', 'Learning material not found');
    if (req.user!.role === UserRole.STUDENT) {
      if (
        item.gradeId !== req.user!.studentGradeId ||
        item.approvalStatus !== ApprovalStatus.APPROVED ||
        item.isPublished === false
      ) {
        throw new AppError(403, 'FORBIDDEN', 'Material is not available for your grade');
      }
      await assertStudentRegisteredForSubject(req.user!, item.gradeId, item.subjectId);
    } else if (req.user!.role === UserRole.TEACHER) {
      await assertTeacherAssigned(req.user!, item.gradeId, item.subjectId);
    }

    sendSuccess(res, item);
  } catch (err) {
    next(err);
  }
});

router.post(
  '/',
  authorizeRoles(UserRole.ADMIN, UserRole.TEACHER),
  validateBody(createMaterialSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const data = req.body as z.infer<typeof createMaterialSchema>;
      await assertTeacherAssigned(req.user!, data.gradeId, data.subjectId);

      const settings = await prisma.institutionSetting.findUnique({ where: { id: 'singleton' } });
      const needsApproval = req.user!.role === UserRole.TEACHER && (settings?.requireContentApproval ?? true);

      const approvalStatus = !needsApproval
        ? ApprovalStatus.APPROVED
        : data.submitForApproval
          ? ApprovalStatus.PENDING
          : ApprovalStatus.DRAFT;

      const created = await prisma.learningMaterial.create({
        data: {
          gradeId: data.gradeId,
          subjectId: data.subjectId,
          moduleId: data.moduleId ?? null,
          topicId: data.topicId ?? null,
          createdByUserId: req.user!.id,
          titleEn: data.titleEn,
          titleTa: data.titleTa,
          descriptionEn: data.descriptionEn,
          descriptionTa: data.descriptionTa,
          bodyEn: data.bodyEn,
          bodyTa: data.bodyTa,
          category: data.category,
          language: data.language,
          isPublished: data.isPublished,
          approvalStatus,
          ...(approvalStatus === ApprovalStatus.APPROVED
            ? { approvedByUserId: req.user!.id, approvedAt: new Date(), publishedAt: new Date() }
            : {}),
          ...(data.videoUrl
            ? {
                files: {
                  create: {
                    fileType: MaterialFileType.VIDEO_LINK,
                    titleEn: data.videoTitleEn || data.titleEn,
                    titleTa: data.videoTitleTa || data.titleTa,
                    externalUrl: data.videoUrl,
                  },
                },
              }
            : {}),
        },
        include: { files: true },
      });

      if (approvalStatus === ApprovalStatus.PENDING) {
        await notifyAdmins({
          type: NotificationType.APPROVAL,
          titleEn: 'New Content Pending Approval',
          titleTa: 'புதிய பாடம் அனுமதிக்காக காத்திருக்கிறது',
          bodyEn: `${req.user!.fullName} submitted "${created.titleEn}" for approval.`,
          bodyTa: `${req.user!.fullName} "${created.titleTa}" பாடத்தை அனுமதிக்காக அனுப்பியுள்ளார்.`,
          referenceType: 'LearningMaterial',
          referenceId: created.id,
        });
      } else if (approvalStatus === ApprovalStatus.APPROVED && created.isPublished) {
        await notifySubjectStudents(created.gradeId, created.subjectId, {
          type: NotificationType.MATERIAL,
          titleEn: 'New Learning Material Available',
          titleTa: 'புதிய கற்றல் உள்ளடக்கம் வெளியிடப்பட்டது',
          bodyEn: created.titleEn,
          bodyTa: created.titleTa,
          referenceType: 'LearningMaterial',
          referenceId: created.id,
        });
      }

      sendSuccess(res, created, 201);
    } catch (err) {
      next(err);
    }
  },
);

router.patch(
  '/:id',
  authorizeRoles(UserRole.ADMIN, UserRole.TEACHER),
  validateBody(createMaterialSchema.partial()),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const id = String(req.params.id);
      const existing = await prisma.learningMaterial.findUnique({ where: { id } });
      if (!existing) throw new AppError(404, 'NOT_FOUND', 'Material not found');

      if (req.user!.role === UserRole.TEACHER && existing.createdByUserId !== req.user!.id) {
        throw new AppError(403, 'FORBIDDEN', 'Teachers can only edit their own materials');
      }

      const body = req.body as Partial<z.infer<typeof createMaterialSchema>>;
      const updated = await prisma.learningMaterial.update({
        where: { id },
        data: {
          ...(body.titleEn !== undefined ? { titleEn: body.titleEn } : {}),
          ...(body.titleTa !== undefined ? { titleTa: body.titleTa } : {}),
          ...(body.descriptionEn !== undefined ? { descriptionEn: body.descriptionEn } : {}),
          ...(body.descriptionTa !== undefined ? { descriptionTa: body.descriptionTa } : {}),
          ...(body.bodyEn !== undefined ? { bodyEn: body.bodyEn } : {}),
          ...(body.bodyTa !== undefined ? { bodyTa: body.bodyTa } : {}),
          ...(body.category !== undefined ? { category: body.category } : {}),
          ...(body.language !== undefined ? { language: body.language } : {}),
          ...(body.moduleId !== undefined ? { moduleId: body.moduleId } : {}),
          ...(body.topicId !== undefined ? { topicId: body.topicId } : {}),
          ...(body.isPublished !== undefined ? { isPublished: body.isPublished } : {}),
        },
        include: { files: true },
      });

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
      const existing = await prisma.learningMaterial.findUnique({ where: { id }, include: { files: true } });
      if (!existing) throw new AppError(404, 'NOT_FOUND', 'Material not found');
      if (req.user!.role === UserRole.TEACHER && existing.createdByUserId !== req.user!.id) {
        throw new AppError(403, 'FORBIDDEN', 'Cannot delete another teacher material');
      }
      await prisma.learningMaterial.update({ where: { id }, data: { isActive: false } });
      sendSuccess(res, { deleted: true });
    } catch (err) {
      next(err);
    }
  },
);

router.post(
  '/:id/files',
  authorizeRoles(UserRole.ADMIN, UserRole.TEACHER),
  memoryUpload.single('file'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const id = String(req.params.id);
      const material = await prisma.learningMaterial.findUnique({ where: { id } });
      if (!material) throw new AppError(404, 'NOT_FOUND', 'Material not found');
      await assertTeacherAssigned(req.user!, material.gradeId, material.subjectId);

      if (!req.file) throw new AppError(400, 'VALIDATION_ERROR', 'File is required');
      const verified = await validateUploadedBuffer(req.file, ['PDF', 'IMAGE']);
      const stored = await saveBuffer('materials', verified.ext, req.file.buffer);

      const fileRecord = await prisma.materialFile.create({
        data: {
          materialId: id,
          fileType: verified.kind === 'PDF' ? MaterialFileType.PDF : MaterialFileType.IMAGE,
          titleEn: req.body.titleEn || req.file.originalname,
          titleTa: req.body.titleTa || req.file.originalname,
          storageKey: stored.storageKey,
          originalName: req.file.originalname,
          mimeType: verified.mime,
          sizeBytes: stored.sizeBytes,
        },
      });

      sendSuccess(res, fileRecord, 201);
    } catch (err) {
      next(err);
    }
  },
);

router.delete(
  '/:id/files/:fileId',
  authorizeRoles(UserRole.ADMIN, UserRole.TEACHER),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const file = await prisma.materialFile.findUnique({
        where: { id: String(req.params.fileId) },
        include: { material: true },
      });
      if (!file || file.materialId !== String(req.params.id)) {
        throw new AppError(404, 'NOT_FOUND', 'File not found');
      }
      await assertTeacherAssigned(req.user!, file.material.gradeId, file.material.subjectId);
      await prisma.materialFile.delete({ where: { id: file.id } });
      await deleteStoredFile(file.storageKey);
      sendSuccess(res, { deleted: true });
    } catch (err) {
      next(err);
    }
  },
);

router.get('/:id/files/:fileId/download', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const file = await prisma.materialFile.findUnique({
      where: { id: String(req.params.fileId) },
      include: { material: true },
    });
    if (!file || file.materialId !== String(req.params.id)) {
      throw new AppError(404, 'NOT_FOUND', 'File not found');
    }
    if (req.user!.role === UserRole.STUDENT) {
      if (
        file.material.gradeId !== req.user!.studentGradeId ||
        file.material.approvalStatus !== ApprovalStatus.APPROVED ||
        file.material.isPublished === false
      ) {
        throw new AppError(403, 'FORBIDDEN', 'You cannot download this file');
      }
      await assertStudentRegisteredForSubject(req.user!, file.material.gradeId, file.material.subjectId);
    }
    if (!file.storageKey) {
      throw new AppError(400, 'VALIDATION_ERROR', 'This record is an external link rather than a stored file');
    }

    const fullPath = resolveSafeFilePath(file.storageKey);
    res.download(fullPath, file.originalName || `material-${file.id}`);
  } catch (err) {
    next(err);
  }
});

// Approval Workflow
router.post(
  '/:id/submit-approval',
  authorizeRoles(UserRole.TEACHER),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const id = String(req.params.id);
      const material = await prisma.learningMaterial.findUnique({ where: { id } });
      if (!material || material.createdByUserId !== req.user!.id) {
        throw new AppError(404, 'NOT_FOUND', 'Material not found');
      }
      const updated = await prisma.learningMaterial.update({
        where: { id },
        data: { approvalStatus: ApprovalStatus.PENDING, rejectionReason: null },
      });
      await notifyAdmins({
        type: NotificationType.APPROVAL,
        titleEn: 'Content Submitted for Approval',
        titleTa: 'உள்ளடக்கம் அனுமதிக்காக அனுப்பப்பட்டது',
        bodyEn: updated.titleEn,
        bodyTa: updated.titleTa,
        referenceType: 'LearningMaterial',
        referenceId: updated.id,
      });
      sendSuccess(res, updated);
    } catch (err) {
      next(err);
    }
  },
);

router.get('/approvals/pending', authorizeRoles(UserRole.ADMIN), async (_req, res, next) => {
  try {
    const pending = await prisma.learningMaterial.findMany({
      where: { approvalStatus: ApprovalStatus.PENDING, isActive: true },
      orderBy: { updatedAt: 'asc' },
      include: {
        grade: true,
        subject: true,
        topic: true,
        createdBy: { select: { id: true, fullName: true } },
        files: true,
      },
    });
    sendSuccess(res, pending);
  } catch (err) {
    next(err);
  }
});

router.post(
  '/approvals/:contentId/decision',
  authorizeRoles(UserRole.ADMIN),
  validateBody(approvalDecisionSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const contentId = String(req.params.contentId);
      const { decision, rejectionReason } = req.body as z.infer<typeof approvalDecisionSchema>;

      const existing = await prisma.learningMaterial.findUnique({ where: { id: contentId } });
      if (!existing) throw new AppError(404, 'NOT_FOUND', 'Learning material not found');

      if (decision === 'REJECT' && !rejectionReason) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Rejection reason is required when rejecting content');
      }

      const updated = await prisma.learningMaterial.update({
        where: { id: contentId },
        data:
          decision === 'APPROVE'
            ? {
                approvalStatus: ApprovalStatus.APPROVED,
                approvedByUserId: req.user!.id,
                approvedAt: new Date(),
                publishedAt: new Date(),
                rejectionReason: null,
              }
            : {
                approvalStatus: ApprovalStatus.REJECTED,
                rejectionReason,
              },
      });

      await recordAuditLog({
        actorUserId: req.user!.id,
        action: decision === 'APPROVE' ? 'CONTENT_APPROVED' : 'CONTENT_REJECTED',
        entityType: 'LearningMaterial',
        entityId: contentId,
        details: rejectionReason ? { rejectionReason } : undefined,
        ipAddress: req.ip,
      });

      await notifyUsers({
        userIds: [existing.createdByUserId],
        type: NotificationType.APPROVAL,
        titleEn: decision === 'APPROVE' ? 'Content Approved' : 'Content Rejected',
        titleTa: decision === 'APPROVE' ? 'உள்ளடக்கம் அங்கீகரிக்கப்பட்டது' : 'உள்ளடக்கம் நிராகரிக்கப்பட்டது',
        bodyEn:
          decision === 'APPROVE'
            ? `"${existing.titleEn}" is now visible to students.`
            : `"${existing.titleEn}" needs revision: ${rejectionReason}`,
        bodyTa:
          decision === 'APPROVE'
            ? `"${existing.titleTa}" மாணவர்களுக்கு வெளியிடப்பட்டது.`
            : `"${existing.titleTa}" திருத்தப்பட வேண்டும்: ${rejectionReason}`,
        referenceType: 'LearningMaterial',
        referenceId: existing.id,
      });

      if (decision === 'APPROVE') {
        await notifySubjectStudents(existing.gradeId, existing.subjectId, {
          type: NotificationType.MATERIAL,
          titleEn: 'New Learning Material',
          titleTa: 'புதிய கற்றல் உள்ளடக்கம்',
          bodyEn: existing.titleEn,
          bodyTa: existing.titleTa,
          referenceType: 'LearningMaterial',
          referenceId: existing.id,
        });
      }

      sendSuccess(res, updated);
    } catch (err) {
      next(err);
    }
  },
);

// Bookmarks (Student)
router.get('/bookmarks/list', authorizeRoles(UserRole.STUDENT), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const registeredSubjectIds = await getStudentRegisteredSubjectIds(req.user!);
    if (registeredSubjectIds.length === 0) {
      return sendSuccess(res, []);
    }
    const bookmarks = await prisma.bookmark.findMany({
      where: {
        studentId: req.user!.studentId!,
        material: {
          isActive: true,
          isPublished: true,
          approvalStatus: ApprovalStatus.APPROVED,
          gradeId: req.user!.studentGradeId,
          subjectId: { in: registeredSubjectIds },
        },
      },
      orderBy: { createdAt: 'desc' },
      include: {
        material: {
          include: { grade: true, subject: true, module: true, topic: true, files: true },
        },
      },
    });
    sendSuccess(res, bookmarks);
  } catch (err) {
    next(err);
  }
});

router.post('/bookmarks/:contentId', authorizeRoles(UserRole.STUDENT), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const materialId = String(req.params.contentId);
    const mat = await prisma.learningMaterial.findUnique({ where: { id: materialId } });
    if (
      !mat ||
      !mat.isActive ||
      mat.isPublished === false ||
      mat.gradeId !== req.user!.studentGradeId ||
      mat.approvalStatus !== ApprovalStatus.APPROVED
    ) {
      throw new AppError(404, 'NOT_FOUND', 'Material not available');
    }
    await assertStudentRegisteredForSubject(req.user!, mat.gradeId, mat.subjectId);
    const bookmark = await prisma.bookmark.upsert({
      where: { studentId_materialId: { studentId: req.user!.studentId!, materialId } },
      update: {},
      create: { studentId: req.user!.studentId!, materialId },
    });
    sendSuccess(res, bookmark, 201);
  } catch (err) {
    next(err);
  }
});

router.delete('/bookmarks/:contentId', authorizeRoles(UserRole.STUDENT), async (req: Request, res: Response, next: NextFunction) => {
  try {
    await prisma.bookmark.deleteMany({
      where: { studentId: req.user!.studentId!, materialId: String(req.params.contentId) },
    });
    sendSuccess(res, { removed: true });
  } catch (err) {
    next(err);
  }
});

export default router;
