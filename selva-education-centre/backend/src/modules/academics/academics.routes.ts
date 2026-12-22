import { Router, Request, Response, NextFunction } from 'express';
import { UserRole } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../../config/prisma';
import { AppError, sendSuccess } from '../../utils/apiResponse';
import { authenticate } from '../../middleware/authenticate';
import {
  assertTeacherAssigned,
  authorizeRoles,
  getStudentRegisteredSubjectIds,
  getTeacherAssignedPairs,
} from '../../middleware/authorize';
import { validateBody } from '../../middleware/validate';
import { recordAuditLog } from '../audit/audit.service';

const router = Router();
router.use(authenticate);

const gradeSchema = z.object({
  code: z.string().trim().min(2).max(32),
  nameEn: z.string().trim().min(2).max(80),
  nameTa: z.string().trim().min(2).max(120),
  levelOrder: z.number().int().positive(),
});

const subjectSchema = z.object({
  code: z.string().trim().min(2).max(32),
  nameEn: z.string().trim().min(2).max(80),
  nameTa: z.string().trim().min(2).max(120),
  descriptionEn: z.string().optional(),
  descriptionTa: z.string().optional(),
});

const moduleSchema = z.object({
  gradeId: z.string().min(1),
  subjectId: z.string().min(1),
  titleEn: z.string().trim().min(2).max(180),
  titleTa: z.string().trim().min(2).max(240),
  descriptionEn: z.string().optional(),
  descriptionTa: z.string().optional(),
  sortOrder: z.number().int().min(0).default(0),
});

const topicSchema = z.object({
  gradeId: z.string().min(1),
  subjectId: z.string().min(1),
  moduleId: z.string().optional().nullable(),
  titleEn: z.string().trim().min(2).max(160),
  titleTa: z.string().trim().min(2).max(220),
  descriptionEn: z.string().optional(),
  descriptionTa: z.string().optional(),
  sortOrder: z.number().int().min(0).default(0),
});

router.get('/grades', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const grades = await prisma.grade.findMany({
      where: { isActive: true },
      orderBy: { levelOrder: 'asc' },
      include: { gradeSubjects: { include: { subject: true } } },
    });
    sendSuccess(res, grades);
  } catch (err) {
    next(err);
  }
});

router.post('/grades', authorizeRoles(UserRole.ADMIN), validateBody(gradeSchema), async (req, res, next) => {
  try {
    const created = await prisma.grade.create({ data: req.body });
    await recordAuditLog({
      actorUserId: req.user!.id,
      action: 'GRADE_CREATED',
      entityType: 'Grade',
      entityId: created.id,
      ipAddress: req.ip,
    });
    sendSuccess(res, created, 201);
  } catch (err) {
    next(err);
  }
});

router.get('/subjects', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const gradeId = typeof req.query.gradeId === 'string' ? req.query.gradeId : undefined;

    if (req.user!.role === UserRole.STUDENT) {
      const registeredSubjectIds = await getStudentRegisteredSubjectIds(req.user!);
      if (registeredSubjectIds.length === 0) {
        return sendSuccess(res, []);
      }
      const subjects = await prisma.subject.findMany({
        where: {
          isActive: true,
          id: { in: registeredSubjectIds },
          gradeSubjects: { some: { gradeId: req.user!.studentGradeId } },
        },
        orderBy: { code: 'asc' },
        include: {
          gradeSubjects: {
            where: { gradeId: req.user!.studentGradeId },
            include: { grade: true },
          },
        },
      });
      return sendSuccess(res, subjects);
    }

    if (req.user!.role === UserRole.TEACHER) {
      const pairs = await getTeacherAssignedPairs(req.user!);
      const filteredPairs = gradeId ? pairs.filter((p) => p.gradeId === gradeId) : pairs;
      const subjectIds = [...new Set(filteredPairs.map((p) => p.subjectId))];
      if (subjectIds.length === 0) {
        return sendSuccess(res, []);
      }
      const subjects = await prisma.subject.findMany({
        where: { isActive: true, id: { in: subjectIds } },
        orderBy: { code: 'asc' },
        include: { gradeSubjects: { include: { grade: true } } },
      });
      return sendSuccess(res, subjects);
    }

    const subjects = await prisma.subject.findMany({
      where: {
        isActive: true,
        ...(gradeId ? { gradeSubjects: { some: { gradeId } } } : {}),
      },
      orderBy: { code: 'asc' },
      include: { gradeSubjects: { include: { grade: true } } },
    });
    sendSuccess(res, subjects);
  } catch (err) {
    next(err);
  }
});

router.post('/subjects', authorizeRoles(UserRole.ADMIN), validateBody(subjectSchema), async (req, res, next) => {
  try {
    const created = await prisma.subject.create({ data: req.body });
    await recordAuditLog({
      actorUserId: req.user!.id,
      action: 'SUBJECT_CREATED',
      entityType: 'Subject',
      entityId: created.id,
      ipAddress: req.ip,
    });
    sendSuccess(res, created, 201);
  } catch (err) {
    next(err);
  }
});

router.patch(
  '/subjects/:id',
  authorizeRoles(UserRole.ADMIN),
  validateBody(subjectSchema.partial()),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const id = String(req.params.id);
      const updated = await prisma.subject.update({ where: { id }, data: req.body });
      sendSuccess(res, updated);
    } catch (err) {
      next(err);
    }
  },
);

router.delete('/subjects/:id', authorizeRoles(UserRole.ADMIN), async (req: Request, res: Response, next: NextFunction) => {
  try {
    await prisma.subject.update({ where: { id: String(req.params.id) }, data: { isActive: false } });
    sendSuccess(res, { deleted: true });
  } catch (err) {
    next(err);
  }
});

router.put(
  '/grades/:gradeId/subjects',
  authorizeRoles(UserRole.ADMIN),
  validateBody(z.object({ subjectIds: z.array(z.string().min(1)) })),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const gradeId = String(req.params.gradeId);
      const { subjectIds } = req.body as { subjectIds: string[] };
      const uniqueIds = [...new Set(subjectIds)];

      const grade = await prisma.grade.findUnique({ where: { id: gradeId } });
      if (!grade) throw new AppError(404, 'NOT_FOUND', 'Grade not found');

      await prisma.$transaction([
        prisma.gradeSubject.deleteMany({
          where: {
            gradeId,
            ...(uniqueIds.length > 0 ? { subjectId: { notIn: uniqueIds } } : {}),
          },
        }),
        prisma.gradeSubject.createMany({
          data: uniqueIds.map((subjectId) => ({ gradeId, subjectId })),
          skipDuplicates: true,
        }),
      ]);

      const updated = await prisma.gradeSubject.findMany({
        where: { gradeId },
        include: { subject: true },
        orderBy: { subject: { code: 'asc' } },
      });

      await recordAuditLog({
        actorUserId: req.user!.id,
        action: 'GRADE_SUBJECTS_UPDATED',
        entityType: 'Grade',
        entityId: gradeId,
        details: { subjectIds: uniqueIds },
        ipAddress: req.ip,
      });

      sendSuccess(res, updated);
    } catch (err) {
      next(err);
    }
  },
);

// --- Learning Modules (Subject -> Grade -> Module -> Topic -> Material) ---
router.get('/modules', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const gradeId = typeof req.query.gradeId === 'string' ? req.query.gradeId : undefined;
    const subjectId = typeof req.query.subjectId === 'string' ? req.query.subjectId : undefined;

    if (req.user!.role === UserRole.STUDENT) {
      const registeredSubjectIds = await getStudentRegisteredSubjectIds(req.user!);
      if (subjectId && !registeredSubjectIds.includes(subjectId)) {
        throw new AppError(403, 'FORBIDDEN', 'You are not registered for this subject');
      }
      if (gradeId && gradeId !== req.user!.studentGradeId) {
        throw new AppError(403, 'FORBIDDEN', 'You do not have access to this grade');
      }
      if (registeredSubjectIds.length === 0) {
        return sendSuccess(res, []);
      }
      const modules = await prisma.learningModule.findMany({
        where: {
          isActive: true,
          gradeId: req.user!.studentGradeId,
          subjectId: subjectId ?? { in: registeredSubjectIds },
        },
        orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
        include: {
          grade: true,
          subject: true,
          _count: { select: { topics: true, materials: true } },
        },
      });
      return sendSuccess(res, modules);
    }

    if (req.user!.role === UserRole.TEACHER) {
      const pairs = await getTeacherAssignedPairs(req.user!);
      const scoped = pairs.filter((p) => (!gradeId || p.gradeId === gradeId) && (!subjectId || p.subjectId === subjectId));
      if (scoped.length === 0) {
        return sendSuccess(res, []);
      }
      const modules = await prisma.learningModule.findMany({
        where: {
          isActive: true,
          OR: scoped.map((p) => ({ gradeId: p.gradeId, subjectId: p.subjectId })),
        },
        orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
        include: {
          grade: true,
          subject: true,
          _count: { select: { topics: true, materials: true } },
        },
      });
      return sendSuccess(res, modules);
    }

    const modules = await prisma.learningModule.findMany({
      where: {
        isActive: true,
        ...(gradeId ? { gradeId } : {}),
        ...(subjectId ? { subjectId } : {}),
      },
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
      include: {
        grade: true,
        subject: true,
        _count: { select: { topics: true, materials: true } },
      },
    });
    sendSuccess(res, modules);
  } catch (err) {
    next(err);
  }
});

router.post(
  '/modules',
  authorizeRoles(UserRole.ADMIN, UserRole.TEACHER),
  validateBody(moduleSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const body = req.body as z.infer<typeof moduleSchema>;
      await assertTeacherAssigned(req.user!, body.gradeId, body.subjectId);
      const created = await prisma.learningModule.create({
        data: { ...body, createdByUserId: req.user!.id },
        include: { grade: true, subject: true },
      });
      sendSuccess(res, created, 201);
    } catch (err) {
      next(err);
    }
  },
);

router.patch(
  '/modules/:id',
  authorizeRoles(UserRole.ADMIN, UserRole.TEACHER),
  validateBody(moduleSchema.partial()),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const id = String(req.params.id);
      const existing = await prisma.learningModule.findUnique({ where: { id } });
      if (!existing) throw new AppError(404, 'NOT_FOUND', 'Module not found');
      await assertTeacherAssigned(req.user!, existing.gradeId, existing.subjectId);
      const updated = await prisma.learningModule.update({ where: { id }, data: req.body });
      sendSuccess(res, updated);
    } catch (err) {
      next(err);
    }
  },
);

router.delete(
  '/modules/:id',
  authorizeRoles(UserRole.ADMIN, UserRole.TEACHER),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const id = String(req.params.id);
      const existing = await prisma.learningModule.findUnique({ where: { id } });
      if (!existing) throw new AppError(404, 'NOT_FOUND', 'Module not found');
      await assertTeacherAssigned(req.user!, existing.gradeId, existing.subjectId);
      await prisma.learningModule.update({ where: { id }, data: { isActive: false } });
      sendSuccess(res, { deleted: true });
    } catch (err) {
      next(err);
    }
  },
);

router.get('/topics', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const gradeId = typeof req.query.gradeId === 'string' ? req.query.gradeId : undefined;
    const subjectId = typeof req.query.subjectId === 'string' ? req.query.subjectId : undefined;
    const moduleId = typeof req.query.moduleId === 'string' ? req.query.moduleId : undefined;

    if (req.user!.role === UserRole.STUDENT) {
      const registeredSubjectIds = await getStudentRegisteredSubjectIds(req.user!);
      if (subjectId && !registeredSubjectIds.includes(subjectId)) {
        throw new AppError(403, 'FORBIDDEN', 'You are not registered for this subject');
      }
      if (gradeId && gradeId !== req.user!.studentGradeId) {
        throw new AppError(403, 'FORBIDDEN', 'You do not have access to this grade');
      }
      if (registeredSubjectIds.length === 0) {
        return sendSuccess(res, []);
      }
      const topics = await prisma.topic.findMany({
        where: {
          isActive: true,
          gradeId: req.user!.studentGradeId,
          subjectId: subjectId ?? { in: registeredSubjectIds },
          ...(moduleId ? { moduleId } : {}),
        },
        orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
        include: { grade: true, subject: true, module: true },
      });
      return sendSuccess(res, topics);
    }

    if (req.user!.role === UserRole.TEACHER) {
      const pairs = await getTeacherAssignedPairs(req.user!);
      const scoped = pairs.filter((p) => (!gradeId || p.gradeId === gradeId) && (!subjectId || p.subjectId === subjectId));
      if (scoped.length === 0) {
        return sendSuccess(res, []);
      }
      const topics = await prisma.topic.findMany({
        where: {
          isActive: true,
          ...(moduleId ? { moduleId } : {}),
          OR: scoped.map((p) => ({ gradeId: p.gradeId, subjectId: p.subjectId })),
        },
        orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
        include: { grade: true, subject: true, module: true },
      });
      return sendSuccess(res, topics);
    }

    const topics = await prisma.topic.findMany({
      where: {
        isActive: true,
        ...(gradeId ? { gradeId } : {}),
        ...(subjectId ? { subjectId } : {}),
        ...(moduleId ? { moduleId } : {}),
      },
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
      include: { grade: true, subject: true, module: true },
    });
    sendSuccess(res, topics);
  } catch (err) {
    next(err);
  }
});

router.post(
  '/topics',
  authorizeRoles(UserRole.ADMIN, UserRole.TEACHER),
  validateBody(topicSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const body = req.body as z.infer<typeof topicSchema>;
      await assertTeacherAssigned(req.user!, body.gradeId, body.subjectId);
      const created = await prisma.topic.create({ data: body });
      sendSuccess(res, created, 201);
    } catch (err) {
      next(err);
    }
  },
);

router.patch(
  '/topics/:id',
  authorizeRoles(UserRole.ADMIN, UserRole.TEACHER),
  validateBody(topicSchema.partial()),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const id = String(req.params.id);
      const existing = await prisma.topic.findUnique({ where: { id } });
      if (!existing) throw new AppError(404, 'NOT_FOUND', 'Topic not found');
      await assertTeacherAssigned(req.user!, existing.gradeId, existing.subjectId);
      const updated = await prisma.topic.update({ where: { id }, data: req.body });
      sendSuccess(res, updated);
    } catch (err) {
      next(err);
    }
  },
);

router.delete(
  '/topics/:id',
  authorizeRoles(UserRole.ADMIN, UserRole.TEACHER),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const id = String(req.params.id);
      const existing = await prisma.topic.findUnique({ where: { id } });
      if (!existing) throw new AppError(404, 'NOT_FOUND', 'Topic not found');
      await assertTeacherAssigned(req.user!, existing.gradeId, existing.subjectId);
      await prisma.topic.update({ where: { id }, data: { isActive: false } });
      sendSuccess(res, { deleted: true });
    } catch (err) {
      next(err);
    }
  },
);

const academicYearSchema = z.object({
  name: z.string().trim().min(4).max(20),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  isCurrent: z.boolean().default(false),
});

const academicTermSchema = z.object({
  name: z.string().trim().min(2).max(40),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});

router.get('/years', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const years = await prisma.academicYear.findMany({
      orderBy: { startDate: 'desc' },
      include: { terms: { orderBy: { startDate: 'asc' } } },
    });
    sendSuccess(res, years);
  } catch (err) {
    next(err);
  }
});

router.post(
  '/years',
  authorizeRoles(UserRole.ADMIN),
  validateBody(academicYearSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const data = req.body as z.infer<typeof academicYearSchema>;
      const created = await prisma.$transaction(async (tx) => {
        if (data.isCurrent) {
          await tx.academicYear.updateMany({ where: { isCurrent: true }, data: { isCurrent: false } });
        }
        return tx.academicYear.create({
          data: {
            name: data.name,
            startDate: new Date(data.startDate),
            endDate: new Date(data.endDate),
            isCurrent: data.isCurrent,
          },
          include: { terms: true },
        });
      });
      sendSuccess(res, created, 201);
    } catch (err) {
      next(err);
    }
  },
);

router.post(
  '/years/:yearId/terms',
  authorizeRoles(UserRole.ADMIN),
  validateBody(academicTermSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const academicYearId = String(req.params.yearId);
      const data = req.body as z.infer<typeof academicTermSchema>;
      const year = await prisma.academicYear.findUnique({ where: { id: academicYearId } });
      if (!year) throw new AppError(404, 'NOT_FOUND', 'Academic year not found');

      const created = await prisma.academicTerm.create({
        data: {
          academicYearId,
          name: data.name,
          startDate: new Date(data.startDate),
          endDate: new Date(data.endDate),
        },
      });
      sendSuccess(res, created, 201);
    } catch (err) {
      next(err);
    }
  },
);

export default router;
