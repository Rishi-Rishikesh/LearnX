import { Router, Request, Response, NextFunction } from 'express';
import multer from 'multer';
import {
  ApprovalPolicyMode,
  AssessmentEntityType,
  LessonDifficulty,
  LessonPublishStatus,
  LessonSectionType,
  NotificationPriority,
  NotificationType,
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
import { recordAuditLog } from '../audit/audit.service';
import { notifyAdmins, notifySubjectStudents, notifyUsers } from '../notifications/notifications.service';
import { resolveApprovalPolicy } from '../assessments/approvalPolicy.service';
import {
  destroyCloudinaryAsset,
  uploadAcademicImageToCloudinary,
} from '../profile/cloudinary.service';
import {
  buildLessonPerformanceAnalytics,
  buildStudentRecommendations,
  getLessonRelatedAssessments,
} from './lessonCoverage.service';
import { getLessonRelatedMaterials } from './lessonMaterials.service';

const router = Router();
router.use(authenticate);

const imageUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
});

function serializeResource<T extends { sizeBytes?: bigint | number | null }>(res: T) {
  return {
    ...res,
    sizeBytes: res.sizeBytes != null ? Number(res.sizeBytes) : null,
  };
}

// =========================================================================
// ZOD SCHEMAS
// =========================================================================

const createSyllabusSchema = z.object({
  gradeId: z.string().min(1),
  subjectId: z.string().min(1),
  versionLabel: z.string().trim().min(1).max(40).default('v1'),
  title: z.string().trim().min(2).max(260).optional(),
  titleEn: z.string().trim().min(2).max(200).optional(),
  titleTa: z.string().trim().min(2).max(260).optional(),
  description: z.string().max(4000).optional().nullable(),
});

const patchSyllabusSchema = z.object({
  versionLabel: z.string().trim().min(1).max(40).optional(),
  titleEn: z.string().trim().min(2).max(200).optional(),
  titleTa: z.string().trim().min(2).max(260).optional(),
  description: z.string().max(4000).optional().nullable(),
  isActive: z.boolean().optional(),
  archive: z.boolean().optional(),
});

const createUnitSchema = z.object({
  syllabusId: z.string().min(1),
  title: z.string().trim().min(2).max(260).optional(),
  titleEn: z.string().trim().min(2).max(200).optional(),
  titleTa: z.string().trim().min(2).max(260).optional(),
  sortOrder: z.number().int().min(0).default(0),
});

const patchUnitSchema = z.object({
  titleEn: z.string().trim().min(2).max(200).optional(),
  titleTa: z.string().trim().min(2).max(260).optional(),
  sortOrder: z.number().int().min(0).optional(),
  isActive: z.boolean().optional(),
  archive: z.boolean().optional(),
});

const createChapterSchema = z.object({
  unitId: z.string().min(1),
  title: z.string().trim().min(2).max(260).optional(),
  titleEn: z.string().trim().min(2).max(200).optional(),
  titleTa: z.string().trim().min(2).max(260).optional(),
  sortOrder: z.number().int().min(0).default(0),
});

const patchChapterSchema = z.object({
  titleEn: z.string().trim().min(2).max(200).optional(),
  titleTa: z.string().trim().min(2).max(260).optional(),
  sortOrder: z.number().int().min(0).optional(),
  isActive: z.boolean().optional(),
  archive: z.boolean().optional(),
});

const lessonSectionInputSchema = z.object({
  sectionType: z.nativeEnum(LessonSectionType).default(LessonSectionType.EXPLANATION),
  title: z.string().trim().min(1).max(220),
  content: z.string().min(1),
  mathOrScienceMetaJson: z.unknown().optional(),
  sortOrder: z.number().int().min(0).default(0),
  isPractice: z.boolean().default(false),
});

const createLessonSchema = z.object({
  gradeId: z.string().min(1),
  subjectId: z.string().min(1),
  syllabusId: z.string().min(1),
  unitId: z.string().min(1),
  chapterId: z.string().min(1),
  topicId: z.string().optional().nullable(),
  title: z.string().trim().min(2).max(280).optional(),
  titleEn: z.string().trim().min(2).max(220).optional(),
  titleTa: z.string().trim().min(2).max(280).optional(),
  description: z.string().max(4000).optional().nullable(),
  descriptionEn: z.string().max(4000).optional().nullable(),
  descriptionTa: z.string().max(4000).optional().nullable(),
  objectivesJson: z.array(z.string().min(1)).optional(),
  outcomesJson: z.array(z.string().min(1)).optional(),
  prerequisitesText: z.string().max(2000).optional().nullable(),
  estimatedMinutes: z.number().int().min(1).max(600).default(30),
  sortOrder: z.number().int().min(0).default(0),
  difficulty: z.nativeEnum(LessonDifficulty).default(LessonDifficulty.BEGINNER),
  isPublished: z.boolean().default(false),
  sections: z.array(lessonSectionInputSchema).optional(),
});

const patchLessonSchema = z.object({
  title: z.string().trim().min(2).max(280).optional(),
  titleEn: z.string().trim().min(2).max(220).optional(),
  titleTa: z.string().trim().min(2).max(280).optional(),
  description: z.string().max(4000).optional().nullable(),
  descriptionEn: z.string().max(4000).optional().nullable(),
  descriptionTa: z.string().max(4000).optional().nullable(),
  objectivesJson: z.array(z.string().min(1)).optional(),
  outcomesJson: z.array(z.string().min(1)).optional(),
  prerequisitesText: z.string().max(2000).optional().nullable(),
  estimatedMinutes: z.number().int().min(1).max(600).optional(),
  sortOrder: z.number().int().min(0).optional(),
  difficulty: z.nativeEnum(LessonDifficulty).optional(),
  topicId: z.string().optional().nullable(),
});

const lessonDecisionSchema = z.object({
  decision: z.enum(['APPROVE', 'REQUEST_CHANGES', 'PUBLISH', 'ARCHIVE']),
  comment: z.string().max(2000).optional(),
  autoPublish: z.boolean().default(false),
});

const attachResourceSchema = z.object({
  storedObjectId: z.string().min(1).optional(),
  externalUrl: z.string().url().optional(),
  fileName: z.string().trim().min(1).max(255).optional(),
  mimeType: z.string().trim().max(140).optional(),
  resourceType: z.string().trim().max(40).default('DOCUMENT'),
  sortOrder: z.number().int().min(0).default(0),
});

const progressUpdateSchema = z.object({
  lastSectionId: z.string().optional().nullable(),
  completedSectionIds: z.array(z.string().min(1)).optional(),
  practiceCompleted: z.boolean().optional(),
  markCompleted: z.boolean().optional(),
});

async function writeLessonRevision(input: {
  lessonId: string;
  version: number;
  fromStatus: LessonPublishStatus | null;
  toStatus: LessonPublishStatus;
  actorUserId: string;
  actorRole: UserRole;
  comment?: string | null;
}) {
  if (typeof prisma.lessonRevisionLog?.create === 'function') {
    await prisma.lessonRevisionLog.create({
      data: {
        lessonId: input.lessonId,
        version: input.version,
        fromStatus: input.fromStatus,
        toStatus: input.toStatus,
        actorUserId: input.actorUserId,
        actorRole: input.actorRole,
        comment: input.comment ?? null,
      },
    });
  }
}

// =========================================================================
// 1. SYLLABUS -> UNIT -> CHAPTER HIERARCHY (static routes before /:id)
// =========================================================================

router.get('/hierarchy', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const gradeId = typeof req.query.gradeId === 'string' ? req.query.gradeId : undefined;
    const subjectId = typeof req.query.subjectId === 'string' ? req.query.subjectId : undefined;
    const includeArchived = req.query.includeArchived === 'true' && req.user!.role === UserRole.ADMIN;

    let scopeWhere: Record<string, unknown> = {};
    if (req.user!.role === UserRole.STUDENT) {
      const registeredSubjectIds = await getStudentRegisteredSubjectIds(req.user!);
      if (subjectId && !registeredSubjectIds.includes(subjectId)) {
        throw new AppError(403, 'FORBIDDEN', 'You are not registered for this subject');
      }
      if (registeredSubjectIds.length === 0) {
        return sendSuccess(res, []);
      }
      scopeWhere = {
        gradeId: req.user!.studentGradeId,
        subjectId: subjectId ?? { in: registeredSubjectIds },
      };
    } else if (req.user!.role === UserRole.TEACHER) {
      const pairs = await getTeacherAssignedPairs(req.user!);
      const filtered = pairs.filter(
        (p) => (!gradeId || p.gradeId === gradeId) && (!subjectId || p.subjectId === subjectId),
      );
      if (filtered.length === 0) {
        return sendSuccess(res, []);
      }
      scopeWhere = { OR: filtered.map((p) => ({ gradeId: p.gradeId, subjectId: p.subjectId })) };
    } else {
      scopeWhere = {
        ...(gradeId ? { gradeId } : {}),
        ...(subjectId ? { subjectId } : {}),
      };
    }

    const isStudent = req.user!.role === UserRole.STUDENT;
    const syllabi = await prisma.syllabus.findMany({
      where: {
        ...scopeWhere,
        ...(includeArchived ? {} : { isActive: true }),
      },
      orderBy: [{ createdAt: 'desc' }],
      include: {
        grade: true,
        subject: true,
        units: {
          where: includeArchived ? {} : { isActive: true },
          orderBy: { sortOrder: 'asc' },
          include: {
            chapters: {
              where: includeArchived ? {} : { isActive: true },
              orderBy: { sortOrder: 'asc' },
              include: {
                lessons: {
                  where: {
                    ...(isStudent ? { isPublished: true, status: LessonPublishStatus.PUBLISHED } : {}),
                    ...(includeArchived ? {} : { archivedAt: null }),
                  },
                  orderBy: { sortOrder: 'asc' },
                  select: {
                    id: true,
                    titleEn: true,
                    titleTa: true,
                    difficulty: true,
                    estimatedMinutes: true,
                    sortOrder: true,
                    status: true,
                    isPublished: true,
                    version: true,
                    topicId: true,
                  },
                },
              },
            },
          },
        },
      },
    });

    sendSuccess(res, syllabi);
  } catch (err) {
    next(err);
  }
});

router.post(
  '/syllabi',
  authorizeRoles(UserRole.ADMIN),
  validateBody(createSyllabusSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const data = req.body as z.infer<typeof createSyllabusSchema>;
      const titleEn = (data.titleEn ?? data.title ?? data.titleTa ?? '').trim();
      const titleTa = (data.titleTa ?? data.title ?? data.titleEn ?? '').trim();
      if (titleEn.length < 2) throw new AppError(400, 'VALIDATION_ERROR', 'Syllabus title is required');

      const created = await prisma.syllabus.create({
        data: {
          gradeId: data.gradeId,
          subjectId: data.subjectId,
          versionLabel: data.versionLabel,
          titleEn,
          titleTa,
          description: data.description ?? null,
        },
      });
      await recordAuditLog({
        actorUserId: req.user!.id,
        action: 'SYLLABUS_CREATED',
        entityType: 'Syllabus',
        entityId: created.id,
        details: { gradeId: created.gradeId, subjectId: created.subjectId, versionLabel: created.versionLabel },
        ipAddress: req.ip,
      });
      sendSuccess(res, created, 201);
    } catch (err) {
      next(err);
    }
  },
);

router.patch(
  '/syllabi/:id',
  authorizeRoles(UserRole.ADMIN),
  validateBody(patchSyllabusSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const id = String(req.params.id);
      const data = req.body as z.infer<typeof patchSyllabusSchema>;
      const existing = await prisma.syllabus.findUnique({ where: { id } });
      if (!existing) throw new AppError(404, 'NOT_FOUND', 'Syllabus not found');

      // Safe archiving NEVER deletes historical lessons or assessment records
      const updated = await prisma.syllabus.update({
        where: { id },
        data: {
          ...(data.versionLabel !== undefined ? { versionLabel: data.versionLabel } : {}),
          ...(data.titleEn !== undefined ? { titleEn: data.titleEn } : {}),
          ...(data.titleTa !== undefined ? { titleTa: data.titleTa } : {}),
          ...(data.description !== undefined ? { description: data.description } : {}),
          ...(data.archive
            ? { isActive: false, archivedAt: new Date() }
            : data.isActive !== undefined
              ? { isActive: data.isActive, archivedAt: data.isActive ? null : new Date() }
              : {}),
        },
      });

      await recordAuditLog({
        actorUserId: req.user!.id,
        action: data.archive ? 'SYLLABUS_ARCHIVED' : 'SYLLABUS_UPDATED',
        entityType: 'Syllabus',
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
  '/units',
  authorizeRoles(UserRole.ADMIN, UserRole.TEACHER),
  validateBody(createUnitSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const data = req.body as z.infer<typeof createUnitSchema>;
      const syllabus = await prisma.syllabus.findUnique({ where: { id: data.syllabusId } });
      if (!syllabus) throw new AppError(404, 'NOT_FOUND', 'Syllabus not found');
      await assertTeacherAssigned(req.user!, syllabus.gradeId, syllabus.subjectId);

      const titleEn = (data.titleEn ?? data.title ?? data.titleTa ?? '').trim();
      const titleTa = (data.titleTa ?? data.title ?? data.titleEn ?? '').trim();
      if (titleEn.length < 2) throw new AppError(400, 'VALIDATION_ERROR', 'Unit title is required');

      const created = await prisma.syllabusUnit.create({
        data: {
          syllabusId: data.syllabusId,
          titleEn,
          titleTa,
          sortOrder: data.sortOrder,
        },
      });
      sendSuccess(res, created, 201);
    } catch (err) {
      next(err);
    }
  },
);

router.patch(
  '/units/:id',
  authorizeRoles(UserRole.ADMIN, UserRole.TEACHER),
  validateBody(patchUnitSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const id = String(req.params.id);
      const data = req.body as z.infer<typeof patchUnitSchema>;
      const existing = await prisma.syllabusUnit.findUnique({
        where: { id },
        include: { syllabus: true },
      });
      if (!existing) throw new AppError(404, 'NOT_FOUND', 'Unit not found');
      await assertTeacherAssigned(req.user!, existing.syllabus.gradeId, existing.syllabus.subjectId);

      const updated = await prisma.syllabusUnit.update({
        where: { id },
        data: {
          ...(data.titleEn !== undefined ? { titleEn: data.titleEn } : {}),
          ...(data.titleTa !== undefined ? { titleTa: data.titleTa } : {}),
          ...(data.sortOrder !== undefined ? { sortOrder: data.sortOrder } : {}),
          ...(data.archive
            ? { isActive: false, archivedAt: new Date() }
            : data.isActive !== undefined
              ? { isActive: data.isActive, archivedAt: data.isActive ? null : new Date() }
              : {}),
        },
      });
      sendSuccess(res, updated);
    } catch (err) {
      next(err);
    }
  },
);

router.post(
  '/chapters',
  authorizeRoles(UserRole.ADMIN, UserRole.TEACHER),
  validateBody(createChapterSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const data = req.body as z.infer<typeof createChapterSchema>;
      const unit = await prisma.syllabusUnit.findUnique({
        where: { id: data.unitId },
        include: { syllabus: true },
      });
      if (!unit) throw new AppError(404, 'NOT_FOUND', 'Unit not found');
      await assertTeacherAssigned(req.user!, unit.syllabus.gradeId, unit.syllabus.subjectId);

      const titleEn = (data.titleEn ?? data.title ?? data.titleTa ?? '').trim();
      const titleTa = (data.titleTa ?? data.title ?? data.titleEn ?? '').trim();
      if (titleEn.length < 2) throw new AppError(400, 'VALIDATION_ERROR', 'Chapter title is required');

      const created = await prisma.syllabusChapter.create({
        data: {
          unitId: data.unitId,
          titleEn,
          titleTa,
          sortOrder: data.sortOrder,
        },
      });
      sendSuccess(res, created, 201);
    } catch (err) {
      next(err);
    }
  },
);

router.patch(
  '/chapters/:id',
  authorizeRoles(UserRole.ADMIN, UserRole.TEACHER),
  validateBody(patchChapterSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const id = String(req.params.id);
      const data = req.body as z.infer<typeof patchChapterSchema>;
      const existing = await prisma.syllabusChapter.findUnique({
        where: { id },
        include: { unit: { include: { syllabus: true } } },
      });
      if (!existing) throw new AppError(404, 'NOT_FOUND', 'Chapter not found');
      await assertTeacherAssigned(req.user!, existing.unit.syllabus.gradeId, existing.unit.syllabus.subjectId);

      const updated = await prisma.syllabusChapter.update({
        where: { id },
        data: {
          ...(data.titleEn !== undefined ? { titleEn: data.titleEn } : {}),
          ...(data.titleTa !== undefined ? { titleTa: data.titleTa } : {}),
          ...(data.sortOrder !== undefined ? { sortOrder: data.sortOrder } : {}),
          ...(data.archive
            ? { isActive: false, archivedAt: new Date() }
            : data.isActive !== undefined
              ? { isActive: data.isActive, archivedAt: data.isActive ? null : new Date() }
              : {}),
        },
      });
      sendSuccess(res, updated);
    } catch (err) {
      next(err);
    }
  },
);

// =========================================================================
// 2. BOOKMARKS LIST (static route before /:id)
// =========================================================================

router.get('/bookmarks/mine', authorizeRoles(UserRole.STUDENT), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const bookmarks = await prisma.lessonBookmark.findMany({
      where: {
        studentId: req.user!.studentId!,
        lesson: { isPublished: true, status: LessonPublishStatus.PUBLISHED },
      },
      orderBy: { createdAt: 'desc' },
      include: {
        lesson: {
          include: { grade: true, subject: true, unit: true, chapter: true },
        },
      },
    });
    sendSuccess(res, bookmarks);
  } catch (err) {
    next(err);
  }
});

// Transparent rule-based learning recommendations (static route before /:id)
router.get(
  '/recommendations/mine',
  authorizeRoles(UserRole.STUDENT),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const registeredSubjectIds = await getStudentRegisteredSubjectIds(req.user!);
      const recommendations = await buildStudentRecommendations(
        req.user!.studentId!,
        req.user!.studentGradeId!,
        registeredSubjectIds,
      );
      sendSuccess(res, recommendations);
    } catch (err) {
      next(err);
    }
  },
);

// Lesson / Chapter / Unit performance analytics (static route before /:id)
router.get(
  '/analytics/performance',
  authorizeRoles(UserRole.ADMIN, UserRole.TEACHER),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const gradeId = typeof req.query.gradeId === 'string' ? req.query.gradeId : undefined;
      const subjectId = typeof req.query.subjectId === 'string' ? req.query.subjectId : undefined;
      const unitId = typeof req.query.unitId === 'string' ? req.query.unitId : undefined;
      const chapterId = typeof req.query.chapterId === 'string' ? req.query.chapterId : undefined;
      const lessonId = typeof req.query.lessonId === 'string' ? req.query.lessonId : undefined;

      if (req.user!.role === UserRole.TEACHER && gradeId && subjectId) {
        await assertTeacherAssigned(req.user!, gradeId, subjectId);
      }

      const analytics = await buildLessonPerformanceAnalytics({
        gradeId,
        subjectId,
        unitId,
        chapterId,
        lessonId,
      });
      sendSuccess(res, analytics);
    } catch (err) {
      next(err);
    }
  },
);

// =========================================================================
// 3. LESSONS CRUD, APPROVAL WORKFLOW & REVISION HISTORY
// =========================================================================

router.get('/', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const gradeId = typeof req.query.gradeId === 'string' ? req.query.gradeId : undefined;
    const subjectId = typeof req.query.subjectId === 'string' ? req.query.subjectId : undefined;
    const syllabusId = typeof req.query.syllabusId === 'string' ? req.query.syllabusId : undefined;
    const unitId = typeof req.query.unitId === 'string' ? req.query.unitId : undefined;
    const chapterId = typeof req.query.chapterId === 'string' ? req.query.chapterId : undefined;
    const status = typeof req.query.status === 'string' ? (req.query.status as LessonPublishStatus) : undefined;
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : undefined;

    let scopeWhere: Record<string, unknown> = {};
    if (req.user!.role === UserRole.STUDENT) {
      const registeredSubjectIds = await getStudentRegisteredSubjectIds(req.user!);
      if (subjectId && !registeredSubjectIds.includes(subjectId)) {
        throw new AppError(403, 'FORBIDDEN', 'You are not registered for this subject');
      }
      if (registeredSubjectIds.length === 0) return sendSuccess(res, []);
      scopeWhere = {
        gradeId: req.user!.studentGradeId,
        subjectId: subjectId ?? { in: registeredSubjectIds },
        isPublished: true,
        status: LessonPublishStatus.PUBLISHED,
        archivedAt: null,
      };
    } else if (req.user!.role === UserRole.TEACHER) {
      const pairs = await getTeacherAssignedPairs(req.user!);
      const filtered = pairs.filter(
        (p) => (!gradeId || p.gradeId === gradeId) && (!subjectId || p.subjectId === subjectId),
      );
      if (filtered.length === 0) return sendSuccess(res, []);
      scopeWhere = {
        OR: filtered.map((p) => ({ gradeId: p.gradeId, subjectId: p.subjectId })),
        ...(status ? { status } : {}),
      };
    } else {
      scopeWhere = {
        ...(gradeId ? { gradeId } : {}),
        ...(subjectId ? { subjectId } : {}),
        ...(status ? { status } : {}),
      };
    }

    const lessons = await prisma.lesson.findMany({
      where: {
        ...scopeWhere,
        ...(syllabusId ? { syllabusId } : {}),
        ...(unitId ? { unitId } : {}),
        ...(chapterId ? { chapterId } : {}),
        ...(q
          ? {
              AND: [
                {
                  OR: [
                    { titleEn: { contains: q } },
                    { titleTa: { contains: q } },
                  ],
                },
              ],
            }
          : {}),
      },
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'desc' }],
      include: {
        grade: true,
        subject: true,
        unit: { select: { id: true, titleEn: true, titleTa: true } },
        chapter: { select: { id: true, titleEn: true, titleTa: true } },
        createdBy: { select: { id: true, fullName: true } },
        _count: { select: { sections: true, resources: true } },
      },
    });
    sendSuccess(res, lessons);
  } catch (err) {
    next(err);
  }
});

router.get('/:id', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const id = String(req.params.id);
    const lesson = await prisma.lesson.findUnique({
      where: { id },
      include: {
        grade: true,
        subject: true,
        syllabus: { select: { id: true, versionLabel: true, titleEn: true, titleTa: true } },
        unit: { select: { id: true, titleEn: true, titleTa: true, sortOrder: true } },
        chapter: { select: { id: true, titleEn: true, titleTa: true, sortOrder: true } },
        topic: { select: { id: true, titleEn: true, titleTa: true } },
        createdBy: { select: { id: true, fullName: true } },
        sections: { orderBy: { sortOrder: 'asc' } },
        resources: { orderBy: { sortOrder: 'asc' } },
      },
    });
    if (!lesson) throw new AppError(404, 'NOT_FOUND', 'Lesson not found');

    if (req.user!.role === UserRole.STUDENT) {
      if (!lesson.isPublished || lesson.status !== LessonPublishStatus.PUBLISHED || lesson.gradeId !== req.user!.studentGradeId) {
        throw new AppError(404, 'NOT_FOUND', 'Lesson not available');
      }
      await assertStudentRegisteredForSubject(req.user!, lesson.gradeId, lesson.subjectId);
    } else if (req.user!.role === UserRole.TEACHER) {
      await assertTeacherAssigned(req.user!, lesson.gradeId, lesson.subjectId);
    }

    // Sibling prev/next lesson navigation inside the same chapter
    const isStudent = req.user!.role === UserRole.STUDENT;
    const chapterLessons =
      typeof prisma.lesson.findMany === 'function'
        ? await prisma.lesson.findMany({
            where: {
              chapterId: lesson.chapterId,
              archivedAt: null,
              ...(isStudent ? { isPublished: true, status: LessonPublishStatus.PUBLISHED } : {}),
            },
            orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
            select: { id: true, titleEn: true, titleTa: true },
          })
        : [];
    const curIdx = chapterLessons.findIndex((l) => l.id === lesson.id);
    const prevLesson = curIdx > 0 ? chapterLessons[curIdx - 1] : null;
    const nextLesson = curIdx >= 0 && curIdx < chapterLessons.length - 1 ? chapterLessons[curIdx + 1] : null;

    let studentProgress = null;
    let isBookmarked = false;
    if (req.user!.studentId) {
      if (typeof prisma.studentLessonProgress?.findUnique === 'function') {
        studentProgress = await prisma.studentLessonProgress.findUnique({
          where: { studentId_lessonId: { studentId: req.user!.studentId, lessonId: lesson.id } },
        });
      }
      if (typeof prisma.lessonBookmark?.findUnique === 'function') {
        const bm = await prisma.lessonBookmark.findUnique({
          where: { studentId_lessonId: { studentId: req.user!.studentId, lessonId: lesson.id } },
        });
        isBookmarked = Boolean(bm);
      }
    }

    const [relatedAssessments, relatedMaterials] = await Promise.all([
      getLessonRelatedAssessments(lesson, req.user!.studentId ?? null),
      getLessonRelatedMaterials(lesson, req.user!.studentId ?? null, isStudent),
    ]);

    sendSuccess(res, {
      ...lesson,
      resources: lesson.resources.map(serializeResource),
      prevLesson,
      nextLesson,
      studentProgress,
      isBookmarked,
      relatedMaterials,
      relatedAssessments,
    });
  } catch (err) {
    next(err);
  }
});

router.post(
  '/',
  authorizeRoles(UserRole.ADMIN, UserRole.TEACHER),
  validateBody(createLessonSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const data = req.body as z.infer<typeof createLessonSchema>;
      await assertTeacherAssigned(req.user!, data.gradeId, data.subjectId);

      const titleEn = (data.titleEn ?? data.title ?? data.titleTa ?? '').trim();
      const titleTa = (data.titleTa ?? data.title ?? data.titleEn ?? '').trim();
      if (titleEn.length < 2) throw new AppError(400, 'VALIDATION_ERROR', 'Lesson title is required');

      const descriptionEn = data.descriptionEn ?? data.description ?? null;
      const descriptionTa = data.descriptionTa ?? data.description ?? null;

      // Validate chapter belongs to unit -> syllabus -> grade/subject
      const chapter = await prisma.syllabusChapter.findUnique({
        where: { id: data.chapterId },
        include: { unit: { include: { syllabus: true } } },
      });
      if (
        !chapter ||
        chapter.unitId !== data.unitId ||
        chapter.unit.syllabusId !== data.syllabusId ||
        chapter.unit.syllabus.gradeId !== data.gradeId ||
        chapter.unit.syllabus.subjectId !== data.subjectId
      ) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Lesson hierarchy (syllabus/unit/chapter/grade/subject) mismatch');
      }

      const policyMode = await resolveApprovalPolicy(AssessmentEntityType.LESSON, 'LESSON');
      const isAdmin = req.user!.role === UserRole.ADMIN;
      const canDirectPublish = isAdmin || policyMode === ApprovalPolicyMode.DIRECT_PUBLISH;
      const shouldPublish = Boolean(data.isPublished) && canDirectPublish;

      const created = await prisma.lesson.create({
        data: {
          gradeId: data.gradeId,
          subjectId: data.subjectId,
          syllabusId: data.syllabusId,
          unitId: data.unitId,
          chapterId: data.chapterId,
          topicId: data.topicId ?? null,
          createdByUserId: req.user!.id,
          titleEn,
          titleTa,
          descriptionEn,
          descriptionTa,
          objectivesJson: data.objectivesJson ?? undefined,
          outcomesJson: data.outcomesJson ?? undefined,
          prerequisitesText: data.prerequisitesText ?? null,
          estimatedMinutes: data.estimatedMinutes,
          sortOrder: data.sortOrder,
          difficulty: data.difficulty,
          status: shouldPublish ? LessonPublishStatus.PUBLISHED : LessonPublishStatus.DRAFT,
          isPublished: shouldPublish,
          version: 1,
          ...(data.sections?.length
            ? {
                sections: {
                  create: data.sections.map((s, idx) => ({
                    sectionType: s.sectionType,
                    title: s.title,
                    content: s.content,
                    mathOrScienceMetaJson: (s.mathOrScienceMetaJson as any) ?? undefined,
                    sortOrder: s.sortOrder ?? idx,
                    isPractice: s.isPractice ?? false,
                  })),
                },
              }
            : {}),
        },
        include: { sections: { orderBy: { sortOrder: 'asc' } } },
      });

      await writeLessonRevision({
        lessonId: created.id,
        version: 1,
        fromStatus: null,
        toStatus: created.status,
        actorUserId: req.user!.id,
        actorRole: req.user!.role,
        comment: shouldPublish
          ? isAdmin
            ? 'Published by Administrator'
            : 'Direct-published by Teacher under LESSON policy'
          : `Saved as DRAFT (policy: ${policyMode})`,
      });

      if (created.isPublished) {
        await notifySubjectStudents(created.gradeId, created.subjectId, {
          type: NotificationType.MATERIAL,
          priority: NotificationPriority.MEDIUM,
          titleEn: 'New Lesson Published',
          titleTa: 'புதிய பாடம் வெளியிடப்பட்டது',
          bodyEn: created.titleEn,
          bodyTa: created.titleTa,
          referenceType: 'Lesson',
          referenceId: created.id,
        });
      }

      sendSuccess(res, { ...created, appliedPolicy: policyMode }, 201);
    } catch (err) {
      next(err);
    }
  },
);

router.patch(
  '/:id',
  authorizeRoles(UserRole.ADMIN, UserRole.TEACHER),
  validateBody(patchLessonSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const id = String(req.params.id);
      const data = req.body as z.infer<typeof patchLessonSchema>;
      const existing = await prisma.lesson.findUnique({ where: { id } });
      if (!existing) throw new AppError(404, 'NOT_FOUND', 'Lesson not found');
      await assertTeacherAssigned(req.user!, existing.gradeId, existing.subjectId);

      const isTeacher = req.user!.role === UserRole.TEACHER;
      const policyMode = await resolveApprovalPolicy(AssessmentEntityType.LESSON, 'LESSON');
      const wasApprovedOrPublished =
        existing.status === LessonPublishStatus.APPROVED || existing.status === LessonPublishStatus.PUBLISHED;
      const mustReapprove =
        isTeacher && wasApprovedOrPublished && policyMode === ApprovalPolicyMode.MANDATORY_ADMIN_APPROVAL;
      const nextVersion = wasApprovedOrPublished ? existing.version + 1 : existing.version;

      const updated = await prisma.lesson.update({
        where: { id },
        data: {
          ...(data.titleEn !== undefined || data.title !== undefined ? { titleEn: (data.titleEn ?? data.title)!.trim() } : {}),
          ...(data.titleTa !== undefined || data.title !== undefined ? { titleTa: (data.titleTa ?? data.title)!.trim() } : {}),
          ...(data.descriptionEn !== undefined || data.description !== undefined
            ? { descriptionEn: data.descriptionEn ?? data.description ?? null }
            : {}),
          ...(data.descriptionTa !== undefined || data.description !== undefined
            ? { descriptionTa: data.descriptionTa ?? data.description ?? null }
            : {}),
          ...(data.objectivesJson !== undefined ? { objectivesJson: data.objectivesJson } : {}),
          ...(data.outcomesJson !== undefined ? { outcomesJson: data.outcomesJson } : {}),
          ...(data.prerequisitesText !== undefined ? { prerequisitesText: data.prerequisitesText } : {}),
          ...(data.estimatedMinutes !== undefined ? { estimatedMinutes: data.estimatedMinutes } : {}),
          ...(data.sortOrder !== undefined ? { sortOrder: data.sortOrder } : {}),
          ...(data.difficulty !== undefined ? { difficulty: data.difficulty } : {}),
          ...(data.topicId !== undefined ? { topicId: data.topicId } : {}),
          version: nextVersion,
          ...(mustReapprove
            ? {
                status: LessonPublishStatus.DRAFT,
                isPublished: false,
                reviewComment: 'Edited after publication — reapproval required under policy',
              }
            : {}),
        },
      });

      if (wasApprovedOrPublished) {
        await writeLessonRevision({
          lessonId: id,
          version: nextVersion,
          fromStatus: existing.status,
          toStatus: updated.status,
          actorUserId: req.user!.id,
          actorRole: req.user!.role,
          comment: mustReapprove
            ? 'Edited published lesson — returned to DRAFT for reapproval'
            : 'Edited approved/published lesson (revision recorded)',
        });
      }

      sendSuccess(res, updated);
    } catch (err) {
      next(err);
    }
  },
);

router.post(
  '/:id/submit-review',
  authorizeRoles(UserRole.ADMIN, UserRole.TEACHER),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const id = String(req.params.id);
      const existing = await prisma.lesson.findUnique({ where: { id } });
      if (!existing) throw new AppError(404, 'NOT_FOUND', 'Lesson not found');
      await assertTeacherAssigned(req.user!, existing.gradeId, existing.subjectId);

      const updated = await prisma.lesson.update({
        where: { id },
        data: { status: LessonPublishStatus.SUBMITTED_FOR_REVIEW, isPublished: false },
      });

      await writeLessonRevision({
        lessonId: id,
        version: updated.version,
        fromStatus: existing.status,
        toStatus: LessonPublishStatus.SUBMITTED_FOR_REVIEW,
        actorUserId: req.user!.id,
        actorRole: req.user!.role,
        comment: typeof req.body?.comment === 'string' ? req.body.comment : 'Submitted for review',
      });

      await notifyAdmins({
        type: NotificationType.MATERIAL,
        priority: NotificationPriority.IMPORTANT,
        titleEn: 'Lesson Pending Review',
        titleTa: 'பாடம் பரிசீலனைக்காகக் காத்திருக்கிறது',
        bodyEn: `${updated.titleEn} was submitted for review.`,
        bodyTa: `${updated.titleTa} பரிசீலனைக்காக சமர்ப்பிக்கப்பட்டது.`,
        referenceType: 'Lesson',
        referenceId: id,
      });

      sendSuccess(res, updated);
    } catch (err) {
      next(err);
    }
  },
);

router.post(
  '/:id/decision',
  authorizeRoles(UserRole.ADMIN),
  validateBody(lessonDecisionSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const id = String(req.params.id);
      const { decision, comment, autoPublish } = req.body as z.infer<typeof lessonDecisionSchema>;
      const existing = await prisma.lesson.findUnique({ where: { id } });
      if (!existing) throw new AppError(404, 'NOT_FOUND', 'Lesson not found');

      if (decision === 'REQUEST_CHANGES' && (!comment || !comment.trim())) {
        throw new AppError(400, 'VALIDATION_ERROR', 'A comment is required when requesting changes');
      }

      let nextStatus: LessonPublishStatus = existing.status;
      let isPublished = existing.isPublished;
      let archivedAt = existing.archivedAt;

      if (decision === 'APPROVE') {
        nextStatus = autoPublish ? LessonPublishStatus.PUBLISHED : LessonPublishStatus.APPROVED;
        isPublished = Boolean(autoPublish);
      } else if (decision === 'REQUEST_CHANGES') {
        nextStatus = LessonPublishStatus.CHANGES_REQUESTED;
        isPublished = false;
      } else if (decision === 'PUBLISH') {
        nextStatus = LessonPublishStatus.PUBLISHED;
        isPublished = true;
      } else if (decision === 'ARCHIVE') {
        nextStatus = LessonPublishStatus.ARCHIVED;
        isPublished = false;
        archivedAt = new Date();
      }

      const updated = await prisma.lesson.update({
        where: { id },
        data: {
          status: nextStatus,
          isPublished,
          archivedAt,
          reviewComment: comment ?? null,
          reviewedByUserId: req.user!.id,
          reviewedAt: new Date(),
        },
      });

      await writeLessonRevision({
        lessonId: id,
        version: updated.version,
        fromStatus: existing.status,
        toStatus: nextStatus,
        actorUserId: req.user!.id,
        actorRole: req.user!.role,
        comment: comment ?? `Admin decision: ${decision}`,
      });

      await notifyUsers({
        userIds: [existing.createdByUserId],
        type: NotificationType.MATERIAL,
        priority: decision === 'REQUEST_CHANGES' ? NotificationPriority.IMPORTANT : NotificationPriority.MEDIUM,
        titleEn: `Lesson ${nextStatus.replace(/_/g, ' ')}`,
        titleTa: 'பாட நிலை புதுப்பிக்கப்பட்டது',
        bodyEn: `${updated.titleEn}${comment ? ` — ${comment}` : ''}`,
        bodyTa: `${updated.titleTa}`,
        referenceType: 'Lesson',
        referenceId: id,
      });

      if (isPublished && !existing.isPublished) {
        await notifySubjectStudents(updated.gradeId, updated.subjectId, {
          type: NotificationType.MATERIAL,
          priority: NotificationPriority.MEDIUM,
          titleEn: 'New Lesson Published',
          titleTa: 'புதிய பாடம் வெளியிடப்பட்டது',
          bodyEn: updated.titleEn,
          bodyTa: updated.titleTa,
          referenceType: 'Lesson',
          referenceId: id,
        });
      }

      sendSuccess(res, updated);
    } catch (err) {
      next(err);
    }
  },
);

router.get('/:id/history', authorizeRoles(UserRole.ADMIN, UserRole.TEACHER), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const id = String(req.params.id);
    const lesson = await prisma.lesson.findUnique({ where: { id } });
    if (!lesson) throw new AppError(404, 'NOT_FOUND', 'Lesson not found');
    await assertTeacherAssigned(req.user!, lesson.gradeId, lesson.subjectId);

    const logs = await prisma.lessonRevisionLog.findMany({
      where: { lessonId: id },
      orderBy: { createdAt: 'desc' },
      include: { actor: { select: { id: true, fullName: true, role: true } } },
    });
    sendSuccess(res, logs);
  } catch (err) {
    next(err);
  }
});

// =========================================================================
// 4. LESSON SECTIONS & CLOUDINARY DIAGRAMS (`lessons/diagrams`)
// =========================================================================

router.post(
  '/:id/sections',
  authorizeRoles(UserRole.ADMIN, UserRole.TEACHER),
  validateBody(lessonSectionInputSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const lessonId = String(req.params.id);
      const lesson = await prisma.lesson.findUnique({ where: { id: lessonId } });
      if (!lesson) throw new AppError(404, 'NOT_FOUND', 'Lesson not found');
      await assertTeacherAssigned(req.user!, lesson.gradeId, lesson.subjectId);

      const data = req.body as z.infer<typeof lessonSectionInputSchema>;
      const section = await prisma.lessonSection.create({
        data: {
          lessonId,
          sectionType: data.sectionType,
          title: data.title,
          content: data.content,
          mathOrScienceMetaJson: (data.mathOrScienceMetaJson as any) ?? undefined,
          sortOrder: data.sortOrder,
          isPractice: data.isPractice,
        },
      });
      sendSuccess(res, section, 201);
    } catch (err) {
      next(err);
    }
  },
);

router.patch(
  '/:id/sections/:sectionId',
  authorizeRoles(UserRole.ADMIN, UserRole.TEACHER),
  validateBody(lessonSectionInputSchema.partial()),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const lessonId = String(req.params.id);
      const sectionId = String(req.params.sectionId);
      const lesson = await prisma.lesson.findUnique({ where: { id: lessonId } });
      if (!lesson) throw new AppError(404, 'NOT_FOUND', 'Lesson not found');
      await assertTeacherAssigned(req.user!, lesson.gradeId, lesson.subjectId);

      const existing = await prisma.lessonSection.findUnique({ where: { id: sectionId } });
      if (!existing || existing.lessonId !== lessonId) throw new AppError(404, 'NOT_FOUND', 'Section not found');

      const data = req.body as Partial<z.infer<typeof lessonSectionInputSchema>>;
      const updated = await prisma.lessonSection.update({
        where: { id: sectionId },
        data: {
          ...(data.sectionType !== undefined ? { sectionType: data.sectionType } : {}),
          ...(data.title !== undefined ? { title: data.title } : {}),
          ...(data.content !== undefined ? { content: data.content } : {}),
          ...(data.mathOrScienceMetaJson !== undefined
            ? { mathOrScienceMetaJson: data.mathOrScienceMetaJson as any }
            : {}),
          ...(data.sortOrder !== undefined ? { sortOrder: data.sortOrder } : {}),
          ...(data.isPractice !== undefined ? { isPractice: data.isPractice } : {}),
        },
      });
      sendSuccess(res, updated);
    } catch (err) {
      next(err);
    }
  },
);

router.delete(
  '/:id/sections/:sectionId',
  authorizeRoles(UserRole.ADMIN, UserRole.TEACHER),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const lessonId = String(req.params.id);
      const sectionId = String(req.params.sectionId);
      const lesson = await prisma.lesson.findUnique({ where: { id: lessonId } });
      if (!lesson) throw new AppError(404, 'NOT_FOUND', 'Lesson not found');
      await assertTeacherAssigned(req.user!, lesson.gradeId, lesson.subjectId);

      const existing = await prisma.lessonSection.findUnique({ where: { id: sectionId } });
      if (!existing || existing.lessonId !== lessonId) throw new AppError(404, 'NOT_FOUND', 'Section not found');

      await prisma.lessonSection.delete({ where: { id: sectionId } });
      if (existing.diagramPublicId) {
        await destroyCloudinaryAsset(existing.diagramPublicId);
      }
      sendSuccess(res, { deleted: true });
    } catch (err) {
      next(err);
    }
  },
);

router.post(
  '/:id/sections/:sectionId/diagram',
  authorizeRoles(UserRole.ADMIN, UserRole.TEACHER),
  imageUpload.single('file'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const lessonId = String(req.params.id);
      const sectionId = String(req.params.sectionId);
      const lesson = await prisma.lesson.findUnique({ where: { id: lessonId } });
      if (!lesson) throw new AppError(404, 'NOT_FOUND', 'Lesson not found');
      await assertTeacherAssigned(req.user!, lesson.gradeId, lesson.subjectId);

      const existing = await prisma.lessonSection.findUnique({ where: { id: sectionId } });
      if (!existing || existing.lessonId !== lessonId) throw new AppError(404, 'NOT_FOUND', 'Section not found');

      const file = req.file;
      if (!file) throw new AppError(400, 'VALIDATION_ERROR', 'Diagram image file is required (field name: "file")');

      const uploaded = await uploadAcademicImageToCloudinary(
        file.buffer,
        'lessons/diagrams',
        `${lessonId}_${sectionId}`,
        { declaredMime: file.mimetype, maxMb: 10 },
      );

      let updated;
      try {
        updated = await prisma.lessonSection.update({
          where: { id: sectionId },
          data: { diagramUrl: uploaded.secureUrl, diagramPublicId: uploaded.publicId },
        });
      } catch (dbErr) {
        await destroyCloudinaryAsset(uploaded.publicId);
        throw dbErr;
      }

      if (existing.diagramPublicId && existing.diagramPublicId !== uploaded.publicId) {
        await destroyCloudinaryAsset(existing.diagramPublicId);
      }

      sendSuccess(res, updated);
    } catch (err) {
      next(err);
    }
  },
);

// =========================================================================
// 5. LESSON RESOURCES (Private B2 + Cloudinary `lessons/resources` + Links)
// =========================================================================

router.post(
  '/:id/resources',
  authorizeRoles(UserRole.ADMIN, UserRole.TEACHER),
  validateBody(attachResourceSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const lessonId = String(req.params.id);
      const lesson = await prisma.lesson.findUnique({ where: { id: lessonId } });
      if (!lesson) throw new AppError(404, 'NOT_FOUND', 'Lesson not found');
      await assertTeacherAssigned(req.user!, lesson.gradeId, lesson.subjectId);

      const data = req.body as z.infer<typeof attachResourceSchema>;
      if (!data.storedObjectId && !data.externalUrl) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Provide either storedObjectId or externalUrl');
      }

      let resourceData: Record<string, unknown>;
      if (data.storedObjectId) {
        const obj = await prisma.storedObject.findUnique({ where: { id: data.storedObjectId } });
        if (!obj || obj.isDeleted || obj.scope !== StorageScope.MATERIAL) {
          throw new AppError(404, 'NOT_FOUND', 'Stored material object not found');
        }
        if (req.user!.role !== UserRole.ADMIN && obj.uploadedByUserId !== req.user!.id) {
          throw new AppError(403, 'FORBIDDEN', 'Cannot attach another user uploaded object');
        }
        resourceData = {
          storageProvider: 'b2',
          storedObjectId: obj.id,
          fileName: data.fileName || obj.originalName,
          mimeType: data.mimeType || obj.mimeType,
          sizeBytes: obj.sizeBytes,
        };
      } else {
        resourceData = {
          storageProvider: 'external',
          externalUrl: data.externalUrl,
          fileName: data.fileName || 'External Resource',
          mimeType: data.mimeType || 'text/html',
        };
      }

      const created = await prisma.lessonResource.create({
        data: {
          lessonId,
          resourceType: data.resourceType,
          sortOrder: data.sortOrder,
          ...(resourceData as any),
        },
      });
      sendSuccess(res, serializeResource(created), 201);
    } catch (err) {
      next(err);
    }
  },
);

router.post(
  '/:id/resources/image',
  authorizeRoles(UserRole.ADMIN, UserRole.TEACHER),
  imageUpload.single('file'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const lessonId = String(req.params.id);
      const lesson = await prisma.lesson.findUnique({ where: { id: lessonId } });
      if (!lesson) throw new AppError(404, 'NOT_FOUND', 'Lesson not found');
      await assertTeacherAssigned(req.user!, lesson.gradeId, lesson.subjectId);

      const file = req.file;
      if (!file) throw new AppError(400, 'VALIDATION_ERROR', 'Image file is required (field name: "file")');

      const uploaded = await uploadAcademicImageToCloudinary(
        file.buffer,
        'lessons/resources',
        lessonId,
        { declaredMime: file.mimetype, maxMb: 10 },
      );

      let created;
      try {
        created = await prisma.lessonResource.create({
          data: {
            lessonId,
            storageProvider: 'cloudinary',
            cloudinaryUrl: uploaded.secureUrl,
            cloudinaryPublicId: uploaded.publicId,
            fileName: file.originalname || `resource-${Date.now()}.jpg`,
            mimeType: file.mimetype || 'image/jpeg',
            sizeBytes: BigInt(file.size || file.buffer.length),
            resourceType: 'IMAGE',
            sortOrder: Number(req.body?.sortOrder ?? 0) || 0,
          },
        });
      } catch (dbErr) {
        await destroyCloudinaryAsset(uploaded.publicId);
        throw dbErr;
      }

      sendSuccess(res, serializeResource(created), 201);
    } catch (err) {
      next(err);
    }
  },
);

router.delete(
  '/:id/resources/:resourceId',
  authorizeRoles(UserRole.ADMIN, UserRole.TEACHER),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const lessonId = String(req.params.id);
      const resourceId = String(req.params.resourceId);
      const lesson = await prisma.lesson.findUnique({ where: { id: lessonId } });
      if (!lesson) throw new AppError(404, 'NOT_FOUND', 'Lesson not found');
      await assertTeacherAssigned(req.user!, lesson.gradeId, lesson.subjectId);

      const existing = await prisma.lessonResource.findUnique({ where: { id: resourceId } });
      if (!existing || existing.lessonId !== lessonId) throw new AppError(404, 'NOT_FOUND', 'Resource not found');

      await prisma.lessonResource.delete({ where: { id: resourceId } });
      if (existing.storageProvider === 'cloudinary' && existing.cloudinaryPublicId) {
        await destroyCloudinaryAsset(existing.cloudinaryPublicId);
      }
      sendSuccess(res, { deleted: true });
    } catch (err) {
      next(err);
    }
  },
);

// =========================================================================
// 6. STUDENT PROGRESS & BOOKMARKS (Independent of Assessments!)
// =========================================================================

router.post(
  '/:id/progress',
  authorizeRoles(UserRole.STUDENT),
  validateBody(progressUpdateSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const lessonId = String(req.params.id);
      const data = req.body as z.infer<typeof progressUpdateSchema>;

      const lesson = await prisma.lesson.findUnique({ where: { id: lessonId } });
      if (!lesson || !lesson.isPublished || lesson.status !== LessonPublishStatus.PUBLISHED || lesson.gradeId !== req.user!.studentGradeId) {
        throw new AppError(404, 'NOT_FOUND', 'Lesson not available');
      }
      await assertStudentRegisteredForSubject(req.user!, lesson.gradeId, lesson.subjectId);

      const existing = await prisma.studentLessonProgress.findUnique({
        where: { studentId_lessonId: { studentId: req.user!.studentId!, lessonId } },
      });

      const mergedCompletedSections =
        data.completedSectionIds !== undefined
          ? [...new Set(data.completedSectionIds)]
          : Array.isArray(existing?.completedSectionIdsJson)
            ? (existing.completedSectionIdsJson as string[])
            : [];

      const completedAt =
        data.markCompleted === true
          ? existing?.completedAt ?? new Date()
          : data.markCompleted === false
            ? null
            : existing?.completedAt ?? null;

      // IMPORTANT: Completing a lesson NEVER auto-completes related assignments or exams.
      const progress = await prisma.studentLessonProgress.upsert({
        where: { studentId_lessonId: { studentId: req.user!.studentId!, lessonId } },
        update: {
          ...(data.lastSectionId !== undefined ? { lastSectionId: data.lastSectionId } : {}),
          completedSectionIdsJson: mergedCompletedSections,
          ...(data.practiceCompleted !== undefined ? { practiceCompleted: data.practiceCompleted } : {}),
          completedAt,
        },
        create: {
          studentId: req.user!.studentId!,
          lessonId,
          lastSectionId: data.lastSectionId ?? null,
          completedSectionIdsJson: mergedCompletedSections,
          practiceCompleted: Boolean(data.practiceCompleted),
          completedAt,
        },
      });

      sendSuccess(res, progress);
    } catch (err) {
      next(err);
    }
  },
);

router.post('/:id/bookmark', authorizeRoles(UserRole.STUDENT), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const lessonId = String(req.params.id);
    const lesson = await prisma.lesson.findUnique({ where: { id: lessonId } });
    if (!lesson || !lesson.isPublished || lesson.gradeId !== req.user!.studentGradeId) {
      throw new AppError(404, 'NOT_FOUND', 'Lesson not available');
    }
    await assertStudentRegisteredForSubject(req.user!, lesson.gradeId, lesson.subjectId);

    const bm = await prisma.lessonBookmark.upsert({
      where: { studentId_lessonId: { studentId: req.user!.studentId!, lessonId } },
      update: {},
      create: { studentId: req.user!.studentId!, lessonId },
    });
    sendSuccess(res, bm, 201);
  } catch (err) {
    next(err);
  }
});

router.delete('/:id/bookmark', authorizeRoles(UserRole.STUDENT), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const lessonId = String(req.params.id);
    await prisma.lessonBookmark.deleteMany({
      where: { studentId: req.user!.studentId!, lessonId },
    });
    sendSuccess(res, { bookmarked: false });
  } catch (err) {
    next(err);
  }
});

export default router;
