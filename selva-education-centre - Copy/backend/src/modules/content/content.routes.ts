import fs from 'fs';
import { Router, Request, Response, NextFunction } from 'express';
import multer from 'multer';
import {
  ApprovalStatus,
  ContentLanguage,
  MaterialCategory,
  MaterialFileType,
  MaterialResourceFormat,
  NotificationType,
  StorageScope,
  UserRole,
} from '@prisma/client';
import { z } from 'zod';
import { env } from '../../config/env';
import { prisma } from '../../config/prisma';
import { resolveSafeFilePath } from '../../config/storage';
import { AppError, sendSuccess } from '../../utils/apiResponse';
import { buildPaginationMeta, parsePagination } from '../../utils/pagination';
import { authenticate } from '../../middleware/authenticate';
import {
  assertGradeHasSubject,
  assertStudentRegisteredForSubject,
  assertTeacherAssigned,
  authorizeRoles,
  getStudentRegisteredSubjectIds,
  getTeacherAssignedPairs,
} from '../../middleware/authorize';
import { validateBody } from '../../middleware/validate';
import { cleanupTempFile, diskTempUpload } from '../../middleware/upload';
import { notifyAdmins, notifyUsers } from '../notifications/notifications.service';
import { notifyMaterialPublishedOnce } from './materialNotification.service';
import { recordAuditLog } from '../audit/audit.service';
import { getMaterialFileTypeForExtension } from '../storage/filePolicy';
import { b2PresignDownloadUrl, isB2DriverEnabled } from '../storage/b2Client';
import { isR2DriverEnabled, r2PresignDownloadUrl } from '../storage/r2S3Client';
import { deleteStoredObject, getAuthorizedDownloadUrl, storeUploadedFile } from '../storage/storage.service';
import { uploadAcademicImageToCloudinary } from '../profile/cloudinary.service';

const router = Router();
router.use(authenticate);

const imageUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
});

const MATERIAL_NOTIFY_INCLUDE = {
  files: true,
  grade: { select: { nameEn: true, nameTa: true } },
  subject: { select: { nameEn: true, nameTa: true } },
  unit: { select: { titleEn: true, titleTa: true } },
  module: { select: { titleEn: true, titleTa: true } },
  topic: { select: { titleEn: true, titleTa: true } },
} as const;

const httpsVideoUrlSchema = z
  .string()
  .trim()
  .url('Video URL must be a valid URL')
  .refine((val) => {
    try {
      return new URL(val).protocol === 'https:';
    } catch {
      return false;
    }
  }, 'Video URL must use https://');

const materialBaseObjectSchema = z.object({
  gradeId: z.string().min(1),
  subjectId: z.string().min(1),
  moduleId: z.string().optional().nullable(),
  topicId: z.string().optional().nullable(),
  unitId: z.string().optional().nullable(),
  chapterId: z.string().optional().nullable(),
  lessonId: z.string().optional().nullable(),
  title: z.string().trim().min(2).max(200).optional(),
  titleEn: z.string().trim().min(2).max(200).optional(),
  titleTa: z.string().trim().min(2).max(260).optional(),
  description: z.string().optional().nullable(),
  descriptionEn: z.string().optional().nullable(),
  descriptionTa: z.string().optional().nullable(),
  body: z.string().optional().nullable(),
  bodyEn: z.string().optional().nullable(),
  bodyTa: z.string().optional().nullable(),
  category: z.nativeEnum(MaterialCategory),
  customCategoryName: z.string().trim().max(100).optional().nullable(),
  resourceFormat: z.nativeEnum(MaterialResourceFormat).optional().nullable(),
  marks: z.number().positive().max(1000).optional().nullable(),
  language: z.nativeEnum(ContentLanguage).default(ContentLanguage.BOTH),
  isPublished: z.boolean().default(true),
  videoUrl: httpsVideoUrlSchema.optional().nullable(),
  videoTitleEn: z.string().max(180).optional(),
  videoTitleTa: z.string().max(220).optional(),
  submitForApproval: z.boolean().default(true),
});

const createMaterialSchema = materialBaseObjectSchema.superRefine((data, ctx) => {
  if (!data.title && !data.titleEn && !data.titleTa) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['title'],
      message: 'Material title is required',
    });
  }
  if (data.category === MaterialCategory.OTHER) {
    if (!data.customCategoryName || data.customCategoryName.trim().length < 2) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['customCategoryName'],
        message: 'Specify Material Type is required when category is OTHER',
      });
    }
  }
  if (data.resourceFormat === MaterialResourceFormat.VIDEO && !data.videoUrl) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['videoUrl'],
      message: 'A valid https:// videoUrl is required when resourceFormat is VIDEO',
    });
  }
});

const updateMaterialSchema = materialBaseObjectSchema.partial();

const recordViewSchema = z.object({
  markCompleted: z.boolean().optional(),
});

const approvalDecisionSchema = z.object({
  decision: z.enum(['APPROVE', 'REJECT']),
  rejectionReason: z.string().max(1000).optional(),
});

async function validateMaterialHierarchy(
  gradeId: string,
  subjectId: string,
  moduleId?: string | null,
  topicId?: string | null,
  unitId?: string | null,
  chapterId?: string | null,
  lessonId?: string | null,
): Promise<void> {
  await assertGradeHasSubject(gradeId, subjectId);

  if (moduleId) {
    const mod = await prisma.learningModule.findUnique({ where: { id: moduleId } });
    if (!mod || !mod.isActive || mod.gradeId !== gradeId || mod.subjectId !== subjectId) {
      throw new AppError(400, 'VALIDATION_ERROR', 'moduleId must belong to the same grade and subject');
    }
  }

  if (topicId) {
    const topic = await prisma.topic.findUnique({ where: { id: topicId } });
    if (!topic || !topic.isActive || topic.gradeId !== gradeId || topic.subjectId !== subjectId) {
      throw new AppError(400, 'VALIDATION_ERROR', 'topicId must belong to the same grade and subject');
    }
    if (moduleId && topic.moduleId && topic.moduleId !== moduleId) {
      throw new AppError(400, 'VALIDATION_ERROR', 'topicId does not belong to the specified moduleId');
    }
  }

  if (unitId && typeof prisma.syllabusUnit?.findUnique === 'function') {
    const unit = await prisma.syllabusUnit.findUnique({
      where: { id: unitId },
      include: { syllabus: { select: { gradeId: true, subjectId: true, isActive: true } } },
    });
    if (
      !unit ||
      !unit.isActive ||
      unit.archivedAt ||
      !unit.syllabus?.isActive ||
      unit.syllabus.gradeId !== gradeId ||
      unit.syllabus.subjectId !== subjectId
    ) {
      throw new AppError(400, 'VALIDATION_ERROR', 'unitId must belong to the same grade and subject');
    }
  }

  if (chapterId && typeof prisma.syllabusChapter?.findUnique === 'function') {
    const chapter = await prisma.syllabusChapter.findUnique({
      where: { id: chapterId },
      include: {
        unit: {
          include: { syllabus: { select: { gradeId: true, subjectId: true, isActive: true } } },
        },
      },
    });
    if (
      !chapter ||
      !chapter.isActive ||
      chapter.archivedAt ||
      !chapter.unit?.isActive ||
      !chapter.unit.syllabus?.isActive ||
      chapter.unit.syllabus.gradeId !== gradeId ||
      chapter.unit.syllabus.subjectId !== subjectId
    ) {
      throw new AppError(400, 'VALIDATION_ERROR', 'chapterId must belong to the same grade and subject');
    }
    if (unitId && chapter.unitId !== unitId) {
      throw new AppError(400, 'VALIDATION_ERROR', 'chapterId does not belong to the specified unitId');
    }
  }

  if (lessonId && typeof prisma.lesson?.findUnique === 'function') {
    const lesson = await prisma.lesson.findUnique({ where: { id: lessonId } });
    if (!lesson || lesson.archivedAt || lesson.gradeId !== gradeId || lesson.subjectId !== subjectId) {
      throw new AppError(400, 'VALIDATION_ERROR', 'lessonId must belong to the same grade and subject');
    }
    if (unitId && lesson.unitId !== unitId) {
      throw new AppError(400, 'VALIDATION_ERROR', 'lessonId does not belong to the specified unitId');
    }
    if (chapterId && lesson.chapterId !== chapterId) {
      throw new AppError(400, 'VALIDATION_ERROR', 'lessonId does not belong to the specified chapterId');
    }
  }
}

const publishMaterialSchema = z.object({
  isPublished: z.boolean(),
});

// Cross-hierarchy Learning Search (must appear before GET /:id)
router.get('/search', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    if (!q) {
      return sendSuccess(res, { subjects: [], modules: [], topics: [], materials: [] });
    }
    const gradeId = typeof req.query.gradeId === 'string' ? req.query.gradeId : undefined;
    const subjectId = typeof req.query.subjectId === 'string' ? req.query.subjectId : undefined;

    let effectiveGradeId = gradeId;
    let allowedSubjectIds: string[] | undefined;
    let teacherPairs: Array<{ gradeId: string; subjectId: string }> | undefined;

    if (req.user!.role === UserRole.STUDENT) {
      if (gradeId && gradeId !== req.user!.studentGradeId) {
        throw new AppError(403, 'FORBIDDEN', 'You do not have access to this grade');
      }
      effectiveGradeId = req.user!.studentGradeId;
      const registeredSubjectIds = await getStudentRegisteredSubjectIds(req.user!);
      if (subjectId && !registeredSubjectIds.includes(subjectId)) {
        throw new AppError(403, 'FORBIDDEN', 'You are not registered for this subject');
      }
      allowedSubjectIds = subjectId ? [subjectId] : registeredSubjectIds;
      if (allowedSubjectIds.length === 0) {
        return sendSuccess(res, { subjects: [], modules: [], topics: [], materials: [] });
      }
    } else if (req.user!.role === UserRole.TEACHER) {
      const pairs = await getTeacherAssignedPairs(req.user!);
      teacherPairs = pairs.filter((p) => (!gradeId || p.gradeId === gradeId) && (!subjectId || p.subjectId === subjectId));
      if (teacherPairs.length === 0) {
        if (gradeId || subjectId) {
          throw new AppError(403, 'FORBIDDEN', 'You are not assigned to this grade and subject');
        }
        return sendSuccess(res, { subjects: [], modules: [], topics: [], materials: [] });
      }
    }

    const pairScope = teacherPairs
      ? { OR: teacherPairs.map((p) => ({ gradeId: p.gradeId, subjectId: p.subjectId })) }
      : {
          ...(effectiveGradeId ? { gradeId: effectiveGradeId } : {}),
          ...(allowedSubjectIds
            ? { subjectId: { in: allowedSubjectIds } }
            : subjectId
              ? { subjectId }
              : {}),
        };

    const subjectIdScope = teacherPairs
      ? { id: { in: [...new Set(teacherPairs.map((p) => p.subjectId))] } }
      : allowedSubjectIds
        ? { id: { in: allowedSubjectIds } }
        : subjectId
          ? { id: subjectId }
          : {};

    const materialVisibility =
      req.user!.role === UserRole.STUDENT
        ? { isPublished: true, approvalStatus: ApprovalStatus.APPROVED }
        : {};

    const [subjects, modules, topics, materials] = await Promise.all([
      prisma.subject.findMany({
        where: {
          isActive: true,
          ...subjectIdScope,
          OR: [
            { code: { contains: q } },
            { nameEn: { contains: q } },
            { nameTa: { contains: q } },
            { descriptionEn: { contains: q } },
            { descriptionTa: { contains: q } },
          ],
        },
        take: 15,
        orderBy: { code: 'asc' },
      }),
      prisma.learningModule.findMany({
        where: {
          isActive: true,
          AND: [
            pairScope,
            {
              OR: [
                { titleEn: { contains: q } },
                { titleTa: { contains: q } },
                { descriptionEn: { contains: q } },
                { descriptionTa: { contains: q } },
              ],
            },
          ],
        },
        take: 20,
        orderBy: [{ sortOrder: 'asc' }, { createdAt: 'desc' }],
        include: {
          grade: { select: { id: true, code: true, nameEn: true, nameTa: true } },
          subject: { select: { id: true, code: true, nameEn: true, nameTa: true } },
        },
      }),
      prisma.topic.findMany({
        where: {
          isActive: true,
          AND: [
            pairScope,
            {
              OR: [
                { titleEn: { contains: q } },
                { titleTa: { contains: q } },
                { descriptionEn: { contains: q } },
                { descriptionTa: { contains: q } },
              ],
            },
          ],
        },
        take: 25,
        orderBy: [{ sortOrder: 'asc' }, { createdAt: 'desc' }],
        include: {
          grade: { select: { id: true, code: true, nameEn: true, nameTa: true } },
          subject: { select: { id: true, code: true, nameEn: true, nameTa: true } },
          module: { select: { id: true, titleEn: true, titleTa: true } },
        },
      }),
      prisma.learningMaterial.findMany({
        where: {
          isActive: true,
          ...materialVisibility,
          AND: [
            pairScope,
            {
              OR: [
                { titleEn: { contains: q } },
                { titleTa: { contains: q } },
                { descriptionEn: { contains: q } },
                { descriptionTa: { contains: q } },
                { bodyEn: { contains: q } },
                { bodyTa: { contains: q } },
              ],
            },
          ],
        },
        take: 30,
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
    ]);

    sendSuccess(res, { subjects, modules, topics, materials });
  } catch (err) {
    next(err);
  }
});

router.get('/', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { page, limit, skip } = parsePagination(req.query as Record<string, unknown>);
    const subjectId = typeof req.query.subjectId === 'string' ? req.query.subjectId : undefined;
    const moduleId = typeof req.query.moduleId === 'string' ? req.query.moduleId : undefined;
    const topicId = typeof req.query.topicId === 'string' ? req.query.topicId : undefined;
    const unitId = typeof req.query.unitId === 'string' ? req.query.unitId : undefined;
    const chapterId = typeof req.query.chapterId === 'string' ? req.query.chapterId : undefined;
    const lessonId = typeof req.query.lessonId === 'string' ? req.query.lessonId : undefined;
    const publisherId = typeof req.query.publisherId === 'string' ? req.query.publisherId : undefined;
    const fromDateRaw = typeof req.query.fromDate === 'string' ? req.query.fromDate.trim() : undefined;
    const toDateRaw = typeof req.query.toDate === 'string' ? req.query.toDate.trim() : undefined;
    const includeArchived =
      req.query.includeArchived === 'true' && req.user!.role !== UserRole.STUDENT;
    const category = typeof req.query.category === 'string' ? (req.query.category as MaterialCategory) : undefined;
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : undefined;
    const gradeIdQuery = typeof req.query.gradeId === 'string' ? req.query.gradeId : undefined;
    const statusQuery = typeof req.query.approvalStatus === 'string' ? (req.query.approvalStatus as ApprovalStatus) : undefined;
    const mineOnly = req.query.mine === 'true';

    const createdAtFilter: { gte?: Date; lte?: Date } = {};
    if (fromDateRaw) {
      const parsedFrom = new Date(fromDateRaw);
      if (Number.isNaN(parsedFrom.getTime())) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid fromDate query parameter');
      }
      createdAtFilter.gte = parsedFrom;
    }
    if (toDateRaw) {
      const parsedTo = new Date(toDateRaw);
      if (Number.isNaN(parsedTo.getTime())) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid toDate query parameter');
      }
      createdAtFilter.lte = parsedTo;
    }

    const andConditions: Array<Record<string, unknown>> = [];
    if (publisherId) {
      andConditions.push({
        OR: [{ publishedByUserId: publisherId }, { createdByUserId: publisherId }],
      });
    }
    if (q) {
      andConditions.push({
        OR: [
          { titleEn: { contains: q } },
          { titleTa: { contains: q } },
          { descriptionEn: { contains: q } },
          { descriptionTa: { contains: q } },
          { subject: { nameEn: { contains: q } } },
          { subject: { nameTa: { contains: q } } },
          { module: { titleEn: { contains: q } } },
          { module: { titleTa: { contains: q } } },
          { topic: { titleEn: { contains: q } } },
          { topic: { titleTa: { contains: q } } },
        ],
      });
    }

    const where: Record<string, unknown> = {
      ...(includeArchived ? {} : { isActive: true }),
      ...(subjectId ? { subjectId } : {}),
      ...(moduleId ? { moduleId } : {}),
      ...(topicId ? { topicId } : {}),
      ...(unitId ? { unitId } : {}),
      ...(chapterId ? { chapterId } : {}),
      ...(lessonId ? { lessonId } : {}),
      ...(category ? { category } : {}),
      ...(Object.keys(createdAtFilter).length > 0 ? { createdAt: createdAtFilter } : {}),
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
        andConditions.push({
          OR: scopedPairs.map((p) => ({ gradeId: p.gradeId, subjectId: p.subjectId })),
        });
      }
    } else {
      if (gradeIdQuery) where.gradeId = gradeIdQuery;
      if (statusQuery) where.approvalStatus = statusQuery;
    }

    if (andConditions.length > 0) {
      where.AND = andConditions;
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
          unit: { select: { id: true, titleEn: true, titleTa: true } },
          chapter: { select: { id: true, titleEn: true, titleTa: true } },
          lesson: { select: { id: true, titleEn: true, titleTa: true } },
          createdBy: { select: { id: true, fullName: true, role: true } },
          files: true,
          bookmarks: req.user!.studentId ? { where: { studentId: req.user!.studentId }, select: { id: true } } : false,
          views: req.user!.studentId
            ? {
                where: { studentId: req.user!.studentId },
                select: { id: true, viewCount: true, lastViewedAt: true, completedAt: true },
              }
            : false,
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
        module: true,
        topic: true,
        unit: true,
        chapter: true,
        lesson: true,
        files: true,
        createdBy: { select: { id: true, fullName: true } },
        bookmarks: req.user!.studentId ? { where: { studentId: req.user!.studentId }, select: { id: true } } : false,
        views: req.user!.studentId
          ? {
              where: { studentId: req.user!.studentId },
              select: { id: true, viewCount: true, lastViewedAt: true, completedAt: true },
            }
          : false,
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
      await validateMaterialHierarchy(
        data.gradeId,
        data.subjectId,
        data.moduleId,
        data.topicId,
        data.unitId,
        data.chapterId,
        data.lessonId,
      );

      const resolvedTitleEn = (data.titleEn || data.title || data.titleTa)!.trim();
      const resolvedTitleTa = (data.titleTa || data.title || data.titleEn)!.trim();
      const resolvedDescriptionEn =
        data.descriptionEn !== undefined ? data.descriptionEn : data.description;
      const resolvedDescriptionTa =
        data.descriptionTa !== undefined ? data.descriptionTa : data.description;
      const resolvedBodyEn = data.bodyEn !== undefined ? data.bodyEn : data.body;
      const resolvedBodyTa = data.bodyTa !== undefined ? data.bodyTa : data.body;
      const resolvedCustomCategory =
        data.category === MaterialCategory.OTHER ? data.customCategoryName?.trim() ?? null : null;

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
          unitId: data.unitId ?? null,
          chapterId: data.chapterId ?? null,
          lessonId: data.lessonId ?? null,
          createdByUserId: req.user!.id,
          titleEn: resolvedTitleEn,
          titleTa: resolvedTitleTa,
          descriptionEn: resolvedDescriptionEn ?? null,
          descriptionTa: resolvedDescriptionTa ?? null,
          bodyEn: resolvedBodyEn ?? null,
          bodyTa: resolvedBodyTa ?? null,
          category: data.category,
          customCategoryName: resolvedCustomCategory,
          resourceFormat: data.resourceFormat ?? null,
          marks: data.marks ?? null,
          language: data.language,
          isPublished: data.isPublished,
          approvalStatus,
          ...(approvalStatus === ApprovalStatus.APPROVED
            ? {
                approvedByUserId: req.user!.id,
                approvedAt: new Date(),
                publishedAt: new Date(),
                publishedByUserId: req.user!.id,
              }
            : {}),
          ...(data.videoUrl
            ? {
                files: {
                  create: {
                    fileType: MaterialFileType.VIDEO_LINK,
                    titleEn: data.videoTitleEn || resolvedTitleEn,
                    titleTa: data.videoTitleTa || resolvedTitleTa,
                    externalUrl: data.videoUrl,
                  },
                },
              }
            : {}),
        },
        include: MATERIAL_NOTIFY_INCLUDE,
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
        await notifyMaterialPublishedOnce(created, req.user!.fullName);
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
  validateBody(updateMaterialSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const id = String(req.params.id);
      const existing = await prisma.learningMaterial.findUnique({
        where: { id },
        include: {
          grade: { select: { nameEn: true, nameTa: true } },
          subject: { select: { nameEn: true, nameTa: true } },
          unit: { select: { titleEn: true, titleTa: true } },
          module: { select: { titleEn: true, titleTa: true } },
          topic: { select: { titleEn: true, titleTa: true } },
        },
      });
      if (!existing) throw new AppError(404, 'NOT_FOUND', 'Material not found');

      if (req.user!.role === UserRole.TEACHER && existing.createdByUserId !== req.user!.id) {
        throw new AppError(403, 'FORBIDDEN', 'Teachers can only edit their own materials');
      }

      const body = req.body as Partial<z.infer<typeof materialBaseObjectSchema>>;
      const nextCategory = body.category ?? existing.category;
      const nextCustomCategory =
        body.customCategoryName !== undefined ? body.customCategoryName : existing.customCategoryName;
      if (
        nextCategory === MaterialCategory.OTHER &&
        (!nextCustomCategory || nextCustomCategory.trim().length < 2)
      ) {
        throw new AppError(
          400,
          'VALIDATION_ERROR',
          'Specify Material Type is required when category is OTHER',
        );
      }

      if (
        body.moduleId !== undefined ||
        body.topicId !== undefined ||
        body.unitId !== undefined ||
        body.chapterId !== undefined ||
        body.lessonId !== undefined
      ) {
        await validateMaterialHierarchy(
          existing.gradeId,
          existing.subjectId,
          body.moduleId !== undefined ? body.moduleId : existing.moduleId,
          body.topicId !== undefined ? body.topicId : existing.topicId,
          body.unitId !== undefined ? body.unitId : existing.unitId,
          body.chapterId !== undefined ? body.chapterId : existing.chapterId,
          body.lessonId !== undefined ? body.lessonId : existing.lessonId,
        );
      }

      const nextTitleEn = body.titleEn !== undefined ? body.titleEn : body.title;
      const nextTitleTa = body.titleTa !== undefined ? body.titleTa : body.title;
      const nextDescEn = body.descriptionEn !== undefined ? body.descriptionEn : body.description;
      const nextDescTa = body.descriptionTa !== undefined ? body.descriptionTa : body.description;
      const nextBodyEn = body.bodyEn !== undefined ? body.bodyEn : body.body;
      const nextBodyTa = body.bodyTa !== undefined ? body.bodyTa : body.body;

      const updated = await prisma.learningMaterial.update({
        where: { id },
        data: {
          ...(nextTitleEn !== undefined ? { titleEn: nextTitleEn } : {}),
          ...(nextTitleTa !== undefined ? { titleTa: nextTitleTa } : {}),
          ...(nextDescEn !== undefined ? { descriptionEn: nextDescEn } : {}),
          ...(nextDescTa !== undefined ? { descriptionTa: nextDescTa } : {}),
          ...(nextBodyEn !== undefined ? { bodyEn: nextBodyEn } : {}),
          ...(nextBodyTa !== undefined ? { bodyTa: nextBodyTa } : {}),
          ...(body.category !== undefined ? { category: body.category } : {}),
          ...(body.category !== undefined || body.customCategoryName !== undefined
            ? {
                customCategoryName:
                  nextCategory === MaterialCategory.OTHER ? nextCustomCategory?.trim() ?? null : null,
              }
            : {}),
          ...(body.resourceFormat !== undefined ? { resourceFormat: body.resourceFormat } : {}),
          ...(body.marks !== undefined ? { marks: body.marks } : {}),
          ...(body.language !== undefined ? { language: body.language } : {}),
          ...(body.moduleId !== undefined ? { moduleId: body.moduleId } : {}),
          ...(body.topicId !== undefined ? { topicId: body.topicId } : {}),
          ...(body.unitId !== undefined ? { unitId: body.unitId } : {}),
          ...(body.chapterId !== undefined ? { chapterId: body.chapterId } : {}),
          ...(body.lessonId !== undefined ? { lessonId: body.lessonId } : {}),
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

router.patch(
  '/:id/publish',
  authorizeRoles(UserRole.ADMIN, UserRole.TEACHER),
  validateBody(publishMaterialSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const id = String(req.params.id);
      const { isPublished } = req.body as z.infer<typeof publishMaterialSchema>;
      const existing = await prisma.learningMaterial.findUnique({
        where: { id },
        include: {
          grade: { select: { nameEn: true, nameTa: true } },
          subject: { select: { nameEn: true, nameTa: true } },
          unit: { select: { titleEn: true, titleTa: true } },
          module: { select: { titleEn: true, titleTa: true } },
          topic: { select: { titleEn: true, titleTa: true } },
        },
      });
      if (!existing || !existing.isActive) {
        throw new AppError(404, 'NOT_FOUND', 'Learning material not found');
      }

      if (req.user!.role === UserRole.TEACHER) {
        if (existing.createdByUserId !== req.user!.id) {
          throw new AppError(403, 'FORBIDDEN', 'Teachers can only publish or unpublish their own materials');
        }
        await assertTeacherAssigned(req.user!, existing.gradeId, existing.subjectId);
      }

      if (isPublished && existing.approvalStatus !== ApprovalStatus.APPROVED) {
        if (req.user!.role === UserRole.ADMIN) {
          // Admins can approve + publish in one step if needed, or enforce approval explicitly
          throw new AppError(422, 'UNPROCESSABLE_ENTITY', 'Material must be approved before publishing');
        }
        throw new AppError(422, 'UNPROCESSABLE_ENTITY', 'Material must be approved before publishing');
      }

      const wasPublished = existing.isPublished;
      const alreadyHadPublishedAt = Boolean(existing.publishedAt);
      const updated = await prisma.learningMaterial.update({
        where: { id },
        data: {
          isPublished,
          ...(isPublished && !existing.publishedAt ? { publishedAt: new Date() } : {}),
          ...(isPublished ? { publishedByUserId: req.user!.id } : {}),
        },
        include: { files: true },
      });

      await recordAuditLog({
        actorUserId: req.user!.id,
        action: isPublished ? 'CONTENT_PUBLISHED' : 'CONTENT_UNPUBLISHED',
        entityType: 'LearningMaterial',
        entityId: id,
        ipAddress: req.ip,
      });

      if (isPublished && !wasPublished) {
        await notifyMaterialPublishedOnce(existing, req.user!.fullName, { alreadyHadPublishedAt });
      }

      sendSuccess(res, updated);
    } catch (err) {
      next(err);
    }
  },
);

async function archiveMaterialHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const id = String(req.params.id);
    const existing = await prisma.learningMaterial.findUnique({ where: { id } });
    if (!existing) throw new AppError(404, 'NOT_FOUND', 'Material not found');
    if (req.user!.role === UserRole.TEACHER) {
      if (existing.createdByUserId !== req.user!.id) {
        throw new AppError(403, 'FORBIDDEN', 'Teachers can only archive their own materials');
      }
      await assertTeacherAssigned(req.user!, existing.gradeId, existing.subjectId);
    }
    const updated = await prisma.learningMaterial.update({
      where: { id },
      data: { isActive: false, isPublished: false, archivedAt: new Date() },
    });
    await recordAuditLog({
      actorUserId: req.user!.id,
      action: 'CONTENT_ARCHIVED',
      entityType: 'LearningMaterial',
      entityId: id,
      ipAddress: req.ip,
    });
    sendSuccess(res, { archived: true, material: updated });
  } catch (err) {
    next(err);
  }
}

router.patch('/:id/archive', authorizeRoles(UserRole.ADMIN, UserRole.TEACHER), archiveMaterialHandler);
router.post('/:id/archive', authorizeRoles(UserRole.ADMIN, UserRole.TEACHER), archiveMaterialHandler);

router.post(
  '/:id/view',
  authorizeRoles(UserRole.STUDENT),
  validateBody(recordViewSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const id = String(req.params.id);
      const { markCompleted } = req.body as z.infer<typeof recordViewSchema>;
      const mat = await prisma.learningMaterial.findUnique({ where: { id } });
      if (
        !mat ||
        !mat.isActive ||
        mat.isPublished === false ||
        mat.approvalStatus !== ApprovalStatus.APPROVED
      ) {
        throw new AppError(404, 'NOT_FOUND', 'Learning material not available');
      }
      if (mat.gradeId !== req.user!.studentGradeId) {
        throw new AppError(403, 'FORBIDDEN', 'Material is not available for your grade');
      }
      await assertStudentRegisteredForSubject(req.user!, mat.gradeId, mat.subjectId);

      const now = new Date();
      const view = await prisma.learningMaterialView.upsert({
        where: {
          studentId_materialId: {
            studentId: req.user!.studentId!,
            materialId: id,
          },
        },
        create: {
          studentId: req.user!.studentId!,
          materialId: id,
          firstViewedAt: now,
          lastViewedAt: now,
          viewCount: 1,
          completedAt: markCompleted ? now : null,
        },
        update: {
          lastViewedAt: now,
          viewCount: { increment: 1 },
          ...(markCompleted ? { completedAt: now } : {}),
        },
      });

      sendSuccess(res, view);
    } catch (err) {
      next(err);
    }
  },
);

router.post(
  '/:id/images',
  authorizeRoles(UserRole.ADMIN, UserRole.TEACHER),
  imageUpload.single('image'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const id = String(req.params.id);
      const material = await prisma.learningMaterial.findUnique({ where: { id } });
      if (!material || !material.isActive) {
        throw new AppError(404, 'NOT_FOUND', 'Learning material not found');
      }
      if (req.user!.role === UserRole.TEACHER) {
        if (material.createdByUserId !== req.user!.id) {
          throw new AppError(403, 'FORBIDDEN', 'Teachers can only upload images to their own materials');
        }
        await assertTeacherAssigned(req.user!, material.gradeId, material.subjectId);
      }
      if (!req.file) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Image file is required');
      }

      const uploaded = await uploadAcademicImageToCloudinary(
        req.file.buffer,
        'lessons/resources',
        material.id,
        { declaredMime: req.file.mimetype, maxMb: 10 },
      );

      const fileRecord = await prisma.materialFile.create({
        data: {
          materialId: id,
          fileType: MaterialFileType.IMAGE,
          titleEn: req.body?.titleEn || req.body?.title || req.file.originalname,
          titleTa: req.body?.titleTa || req.body?.title || req.file.originalname,
          originalName: req.file.originalname,
          mimeType: req.file.mimetype,
          sizeBytes: req.file.size,
          sizeBytesBig: BigInt(req.file.size),
          externalUrl: uploaded.secureUrl,
        },
      });

      sendSuccess(res, { file: fileRecord, cloudinary: uploaded }, 201);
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

const attachFileSchema = z
  .object({
    storedObjectId: z.string().min(1).optional(),
    objectId: z.string().min(1).optional(),
    titleEn: z.string().trim().min(1).max(180).optional(),
    titleTa: z.string().trim().min(1).max(220).optional(),
    durationSeconds: z.number().int().positive().optional(),
  })
  .refine((data) => Boolean(data.storedObjectId || data.objectId), {
    message: 'storedObjectId is required',
    path: ['storedObjectId'],
  });

router.post(
  '/:id/files/attach',
  authorizeRoles(UserRole.ADMIN, UserRole.TEACHER),
  validateBody(attachFileSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const id = String(req.params.id);
      const data = req.body as z.infer<typeof attachFileSchema>;
      const resolvedObjectId = data.storedObjectId ?? data.objectId!;
      const material = await prisma.learningMaterial.findUnique({ where: { id } });
      if (!material) throw new AppError(404, 'NOT_FOUND', 'Material not found');
      await assertTeacherAssigned(req.user!, material.gradeId, material.subjectId);

      const obj = await prisma.storedObject.findUnique({ where: { id: resolvedObjectId } });
      if (!obj || obj.isDeleted || obj.scope !== StorageScope.MATERIAL) {
        throw new AppError(404, 'NOT_FOUND', 'Uploaded material object not found');
      }
      if (req.user!.role !== UserRole.ADMIN && obj.uploadedByUserId !== req.user!.id) {
        throw new AppError(403, 'FORBIDDEN', 'You cannot attach another user uploaded object');
      }

      const fileType = getMaterialFileTypeForExtension(obj.extension);
      const safeIntSize = obj.sizeBytes <= BigInt(2_000_000_000) ? Number(obj.sizeBytes) : null;

      const fileRecord = await prisma.materialFile.create({
        data: {
          materialId: id,
          storedObjectId: obj.id,
          fileType,
          titleEn: data.titleEn || obj.originalName,
          titleTa: data.titleTa || obj.originalName,
          storageKey: obj.storageKey,
          originalName: obj.originalName,
          mimeType: obj.mimeType,
          sizeBytes: safeIntSize,
          sizeBytesBig: obj.sizeBytes,
          durationSeconds: data.durationSeconds ?? null,
        },
      });

      sendSuccess(res, fileRecord, 201);
    } catch (err) {
      next(err);
    }
  },
);

router.post(
  '/:id/files',
  authorizeRoles(UserRole.ADMIN, UserRole.TEACHER),
  diskTempUpload.single('file'),
  async (req: Request, res: Response, next: NextFunction) => {
    const tempPath = req.file?.path;
    try {
      const id = String(req.params.id);
      const material = await prisma.learningMaterial.findUnique({ where: { id } });
      if (!material) throw new AppError(404, 'NOT_FOUND', 'Material not found');
      await assertTeacherAssigned(req.user!, material.gradeId, material.subjectId);

      if (!req.file) throw new AppError(400, 'VALIDATION_ERROR', 'File is required');
      const { storedObject, materialFileType } = await storeUploadedFile({
        filePath: req.file.path,
        originalName: req.file.originalname,
        mimeType: req.file.mimetype,
        sizeBytes: req.file.size,
        scope: StorageScope.MATERIAL,
        uploadedByUserId: req.user!.id,
        gradeId: material.gradeId,
        subjectId: material.subjectId,
      });

      const safeIntSize = storedObject.sizeBytes <= BigInt(2_000_000_000) ? Number(storedObject.sizeBytes) : null;

      const fileRecord = await prisma.materialFile.create({
        data: {
          materialId: id,
          storedObjectId: storedObject.id,
          fileType: materialFileType,
          titleEn: req.body.titleEn || storedObject.originalName,
          titleTa: req.body.titleTa || storedObject.originalName,
          storageKey: storedObject.storageKey,
          originalName: storedObject.originalName,
          mimeType: storedObject.mimeType,
          sizeBytes: safeIntSize,
          sizeBytesBig: storedObject.sizeBytes,
        },
      });

      sendSuccess(res, fileRecord, 201);
    } catch (err) {
      next(err);
    } finally {
      await cleanupTempFile(tempPath);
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
      await deleteStoredObject(file.storedObjectId, file.storageKey);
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
      include: { material: true, storedObject: true },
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
    } else if (req.user!.role === UserRole.TEACHER) {
      await assertTeacherAssigned(req.user!, file.material.gradeId, file.material.subjectId);
    }
    const baseUrl = `${req.protocol}://${req.get('host')}`;
    const disposition = req.query.disposition === 'inline' ? 'inline' : 'attachment';
    const wantJson = req.query.mode === 'json';

    if (!file.storageKey && !file.storedObject) {
      if (file.externalUrl) {
        if (wantJson) {
          return sendSuccess(res, {
            fileId: file.id,
            url: file.externalUrl,
            downloadUrl: file.externalUrl,
            expiresInSeconds: env.B2_SIGNED_URL_TTL_SECONDS,
            fileName: file.originalName || file.titleEn || `material-${file.id}`,
            mimeType: file.mimeType || 'application/octet-stream',
            sizeBytes: file.sizeBytesBig ?? file.sizeBytes,
          });
        }
        return res.redirect(302, file.externalUrl);
      }
      throw new AppError(400, 'VALIDATION_ERROR', 'This record is an external link rather than a stored file');
    }

    if (file.storedObject) {
      if (file.storedObject.driver === 'cloudinary' && file.externalUrl) {
        if (wantJson) {
          return sendSuccess(res, {
            fileId: file.id,
            url: file.externalUrl,
            downloadUrl: file.externalUrl,
            expiresInSeconds: env.B2_SIGNED_URL_TTL_SECONDS,
            fileName: file.originalName || file.storedObject.originalName,
            mimeType: file.mimeType || file.storedObject.mimeType,
            sizeBytes: file.sizeBytesBig ?? file.storedObject.sizeBytes,
          });
        }
        return res.redirect(302, file.externalUrl);
      }

      const signed = await getAuthorizedDownloadUrl(baseUrl, file.storedObject, disposition);
      if (wantJson) {
        return sendSuccess(res, {
          fileId: file.id,
          url: signed.url,
          downloadUrl: signed.url,
          expiresInSeconds: signed.expiresInSeconds,
          fileName: file.originalName || file.storedObject.originalName,
          mimeType: file.mimeType || file.storedObject.mimeType,
          sizeBytes: file.sizeBytesBig ?? file.storedObject.sizeBytes,
        });
      }
      if (
        file.storedObject.driver === 'b2' ||
        file.storedObject.driver === 'r2' ||
        file.storedObject.driver === 's3'
      ) {
        return res.redirect(302, signed.url);
      }
      const fullPath = resolveSafeFilePath(file.storedObject.storageKey);
      if (!fs.existsSync(fullPath)) {
        throw new AppError(404, 'NOT_FOUND', 'The requested file is unavailable in storage');
      }
      return res.download(fullPath, file.originalName || file.storedObject.originalName);
    }

    if (isB2DriverEnabled() && file.storageKey) {
      const downloadUrl = await b2PresignDownloadUrl(file.storageKey, {
        originalName: file.originalName || `material-${file.id}`,
        mimeType: file.mimeType || 'application/octet-stream',
        disposition,
      });
      if (wantJson) {
        return sendSuccess(res, {
          fileId: file.id,
          url: downloadUrl,
          downloadUrl,
          expiresInSeconds: env.B2_SIGNED_URL_TTL_SECONDS,
          fileName: file.originalName || `material-${file.id}`,
          mimeType: file.mimeType || 'application/octet-stream',
          sizeBytes: file.sizeBytesBig ?? file.sizeBytes,
        });
      }
      return res.redirect(302, downloadUrl);
    }

    if (isR2DriverEnabled() && file.storageKey) {
      const downloadUrl = r2PresignDownloadUrl(file.storageKey, {
        originalName: file.originalName || `material-${file.id}`,
        mimeType: file.mimeType || 'application/octet-stream',
        disposition,
      });
      if (wantJson) {
        return sendSuccess(res, {
          fileId: file.id,
          url: downloadUrl,
          downloadUrl,
          expiresInSeconds: env.R2_SIGNED_URL_TTL_SECONDS,
          fileName: file.originalName || `material-${file.id}`,
          mimeType: file.mimeType || 'application/octet-stream',
          sizeBytes: file.sizeBytesBig ?? file.sizeBytes,
        });
      }
      return res.redirect(302, downloadUrl);
    }

    if (wantJson && file.storageKey) {
      const signed = await getAuthorizedDownloadUrl(
        baseUrl,
        {
          id: file.id,
          driver: 'local',
          storageKey: file.storageKey,
          originalName: file.originalName || `material-${file.id}`,
          mimeType: file.mimeType || 'application/octet-stream',
          sizeBytes: file.sizeBytesBig ?? BigInt(file.sizeBytes ?? 0),
        },
        disposition,
      );
      return sendSuccess(res, {
        fileId: file.id,
        url: signed.url,
        downloadUrl: signed.url,
        expiresInSeconds: signed.expiresInSeconds,
        fileName: file.originalName || `material-${file.id}`,
        mimeType: file.mimeType || 'application/octet-stream',
        sizeBytes: file.sizeBytesBig ?? file.sizeBytes,
      });
    }

    const fullPath = resolveSafeFilePath(file.storageKey!);
    if (!fs.existsSync(fullPath)) {
      throw new AppError(404, 'NOT_FOUND', 'The requested file is unavailable in storage');
    }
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

      const existing = await prisma.learningMaterial.findUnique({
        where: { id: contentId },
        include: {
          grade: { select: { nameEn: true, nameTa: true } },
          subject: { select: { nameEn: true, nameTa: true } },
          unit: { select: { titleEn: true, titleTa: true } },
          module: { select: { titleEn: true, titleTa: true } },
          topic: { select: { titleEn: true, titleTa: true } },
          createdBy: { select: { fullName: true } },
        },
      });
      if (!existing) throw new AppError(404, 'NOT_FOUND', 'Learning material not found');

      if (decision === 'REJECT' && !rejectionReason) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Rejection reason is required when rejecting content');
      }

      const alreadyHadPublishedAt = Boolean(existing.publishedAt);
      const shouldPublishNow = decision === 'APPROVE' && existing.isPublished !== false;

      const updated = await prisma.learningMaterial.update({
        where: { id: contentId },
        data:
          decision === 'APPROVE'
            ? {
                approvalStatus: ApprovalStatus.APPROVED,
                approvedByUserId: req.user!.id,
                approvedAt: new Date(),
                publishedAt: existing.publishedAt ?? (shouldPublishNow ? new Date() : null),
                ...(shouldPublishNow ? { publishedByUserId: req.user!.id } : {}),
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

      if (decision === 'APPROVE' && shouldPublishNow) {
        await notifyMaterialPublishedOnce(
          existing,
          existing.createdBy?.fullName || req.user!.fullName,
          { alreadyHadPublishedAt },
        );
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
