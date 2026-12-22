import request from 'supertest';
import {
  ApprovalPolicyMode,
  LessonDifficulty,
  LessonPublishStatus,
  LessonSectionType,
  UserRole,
} from '@prisma/client';
import { v2 as cloudinary } from 'cloudinary';
import { createApp } from '../../src/app';
import { env } from '../../src/config/env';
import { signAccessToken } from '../../src/utils/jwt';
import { prisma } from '../../src/config/prisma';

jest.mock('../../src/config/prisma', () => ({
  prisma: {
    $queryRaw: jest.fn().mockResolvedValue([1]),
    user: { findUnique: jest.fn(), findMany: jest.fn() },
    student: { findMany: jest.fn() },
    teacherAssignment: { findUnique: jest.fn(), findMany: jest.fn() },
    approvalPolicyRule: { findUnique: jest.fn(), findMany: jest.fn() },
    syllabus: { create: jest.fn(), findUnique: jest.fn(), findMany: jest.fn(), update: jest.fn() },
    syllabusUnit: { create: jest.fn(), findUnique: jest.fn(), update: jest.fn() },
    syllabusChapter: { create: jest.fn(), findUnique: jest.fn(), update: jest.fn() },
    lesson: { create: jest.fn(), findUnique: jest.fn(), findMany: jest.fn(), update: jest.fn() },
    lessonSection: { create: jest.fn(), findUnique: jest.fn(), update: jest.fn(), delete: jest.fn() },
    lessonResource: { create: jest.fn(), findUnique: jest.fn(), delete: jest.fn() },
    lessonRevisionLog: { create: jest.fn(), findMany: jest.fn() },
    studentLessonProgress: { findUnique: jest.fn(), upsert: jest.fn() },
    lessonBookmark: { findUnique: jest.fn(), findMany: jest.fn(), upsert: jest.fn(), deleteMany: jest.fn() },
    notificationPreference: { findMany: jest.fn() },
    notification: { createMany: jest.fn() },
    auditLog: { create: jest.fn() },
  },
}));

const VALID_PNG = Buffer.from(
  '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082',
  'hex',
);

describe('Phase L2 — Syllabus Hierarchy, Lessons, Sections, Resources, Approval & Progress', () => {
  const app = createApp();
  const adminToken = signAccessToken({ sub: 'adm-1', role: UserRole.ADMIN });
  const teacherToken = signAccessToken({ sub: 'tch-1', role: UserRole.TEACHER });
  const studentToken = signAccessToken({ sub: 'stu-1', role: UserRole.STUDENT });
  const originalEnv = { ...env };

  beforeEach(() => {
    jest.clearAllMocks();
    (prisma.auditLog.create as jest.Mock).mockResolvedValue({});
    (prisma.lessonRevisionLog.create as jest.Mock).mockResolvedValue({});
    (prisma.notificationPreference.findMany as jest.Mock).mockResolvedValue([]);
    (prisma.notification.createMany as jest.Mock).mockResolvedValue({ count: 1 });
    (prisma.user.findMany as jest.Mock).mockResolvedValue([]);
    (prisma.student.findMany as jest.Mock).mockResolvedValue([]);
    (prisma.approvalPolicyRule.findUnique as jest.Mock).mockResolvedValue(null);
  });

  afterAll(() => {
    Object.assign(env, originalEnv);
  });

  const mockAdmin = () => {
    (prisma.user.findUnique as jest.Mock).mockResolvedValue({
      id: 'adm-1',
      role: UserRole.ADMIN,
      fullName: 'Selva Admin',
      isActive: true,
      teacher: null,
      student: null,
      administrator: { id: 'a-1' },
    });
  };

  const mockTeacher = () => {
    (prisma.user.findUnique as jest.Mock).mockResolvedValue({
      id: 'tch-1',
      role: UserRole.TEACHER,
      fullName: 'K. Selvakumar',
      isActive: true,
      teacher: { id: 't-1', teacherAssignments: [{ gradeId: 'grade-10', subjectId: 'sub-math' }] },
      student: null,
      administrator: null,
    });
    (prisma.teacherAssignment.findUnique as jest.Mock).mockResolvedValue({
      teacherId: 't-1',
      gradeId: 'grade-10',
      subjectId: 'sub-math',
    });
  };

  const mockStudent = (subjectIds = ['sub-math']) => {
    (prisma.user.findUnique as jest.Mock).mockResolvedValue({
      id: 'stu-1',
      role: UserRole.STUDENT,
      fullName: 'Arun Prakash',
      isActive: true,
      student: {
        id: 's-1',
        gradeId: 'grade-10',
        studentSubjects: subjectIds.map((subjectId) => ({ gradeId: 'grade-10', subjectId })),
      },
      teacher: null,
      administrator: null,
    });
  };

  it('1. creates and safely archives a syllabus without deleting lessons', async () => {
    mockAdmin();
    (prisma.syllabus.create as jest.Mock).mockImplementation(async ({ data }) => ({
      id: 'syl-1',
      ...data,
    }));
    const createRes = await request(app)
      .post('/api/v1/lessons/syllabi')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        gradeId: 'grade-10',
        subjectId: 'sub-math',
        versionLabel: '2026-v1',
        title: 'Grade 10 Mathematics Syllabus',
      });
    expect(createRes.status).toBe(201);
    expect(createRes.body.data.versionLabel).toBe('2026-v1');

    (prisma.syllabus.findUnique as jest.Mock).mockResolvedValue({ id: 'syl-1' });
    (prisma.syllabus.update as jest.Mock).mockImplementation(async ({ data }) => ({
      id: 'syl-1',
      ...data,
    }));
    const archRes = await request(app)
      .patch('/api/v1/lessons/syllabi/syl-1')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ archive: true });
    expect(archRes.status).toBe(200);
    expect(archRes.body.data.isActive).toBe(false);
    expect(archRes.body.data.archivedAt).toBeTruthy();
  });

  it('2. enforces lesson approval policy, requires comment on REQUEST_CHANGES, and logs revision on Admin approve+publish', async () => {
    mockTeacher();
    (prisma.approvalPolicyRule.findUnique as jest.Mock).mockResolvedValue({
      policyMode: ApprovalPolicyMode.MANDATORY_ADMIN_APPROVAL,
    });
    (prisma.syllabusChapter.findUnique as jest.Mock).mockResolvedValue({
      id: 'ch-1',
      unitId: 'u-1',
      unit: { syllabusId: 'syl-1', syllabus: { gradeId: 'grade-10', subjectId: 'sub-math' } },
    });
    (prisma.lesson.create as jest.Mock).mockImplementation(async ({ data }) => ({
      id: 'les-1',
      ...data,
    }));

    const teacherCreate = await request(app)
      .post('/api/v1/lessons')
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({
        gradeId: 'grade-10',
        subjectId: 'sub-math',
        syllabusId: 'syl-1',
        unitId: 'u-1',
        chapterId: 'ch-1',
        title: 'இருபடிச் சமன்பாடுகள் (Quadratic Equations)',
        difficulty: LessonDifficulty.INTERMEDIATE,
        isPublished: true,
        sections: [
          {
            sectionType: LessonSectionType.FORMULA,
            title: 'Quadratic Formula',
            content: 'x = (-b ± √(b² - 4ac)) / 2a',
            sortOrder: 0,
          },
        ],
      });
    expect(teacherCreate.status).toBe(201);
    expect(teacherCreate.body.data.status).toBe(LessonPublishStatus.DRAFT);
    expect(teacherCreate.body.data.isPublished).toBe(false);

    // Admin REQUEST_CHANGES without comment -> 400
    mockAdmin();
    (prisma.lesson.findUnique as jest.Mock).mockResolvedValue({
      id: 'les-1',
      gradeId: 'grade-10',
      subjectId: 'sub-math',
      titleEn: 'Quadratic Equations',
      titleTa: 'இருபடிச் சமன்பாடுகள்',
      createdByUserId: 'tch-1',
      status: LessonPublishStatus.SUBMITTED_FOR_REVIEW,
      isPublished: false,
      version: 1,
    });
    const badChange = await request(app)
      .post('/api/v1/lessons/les-1/decision')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ decision: 'REQUEST_CHANGES' });
    expect(badChange.status).toBe(400);

    // Admin APPROVE + autoPublish -> PUBLISHED
    (prisma.lesson.update as jest.Mock).mockImplementation(async ({ data }) => ({
      id: 'les-1',
      gradeId: 'grade-10',
      subjectId: 'sub-math',
      titleEn: 'Quadratic Equations',
      titleTa: 'இருபடிச் சமன்பாடுகள்',
      version: 1,
      ...data,
    }));
    const approveRes = await request(app)
      .post('/api/v1/lessons/les-1/decision')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ decision: 'APPROVE', autoPublish: true, comment: 'Clear examples' });
    expect(approveRes.status).toBe(200);
    expect(approveRes.body.data.status).toBe(LessonPublishStatus.PUBLISHED);
    expect(approveRes.body.data.isPublished).toBe(true);
    expect(prisma.lessonRevisionLog.create).toHaveBeenCalled();
  });

  it('3. uploads lesson section diagram (`lessons/diagrams`) and resource image (`lessons/resources`) to Cloudinary', async () => {
    env.CLOUDINARY_CLOUD_NAME = 'selva-test';
    env.CLOUDINARY_API_KEY = 'key12345';
    env.CLOUDINARY_API_SECRET = 'secret-never-leaked';

    const spy = jest.spyOn(cloudinary.uploader, 'upload_stream').mockImplementation(((options: any, cb: any) => ({
      end: () => {
        cb(null, {
          secure_url: `https://res.cloudinary.com/selva-test/image/upload/${options.folder}/${options.public_id}.png`,
          public_id: `${options.folder}/${options.public_id}`,
          width: 900,
          height: 600,
          bytes: VALID_PNG.length,
          format: 'png',
        });
      },
    })) as any);

    mockTeacher();
    (prisma.lesson.findUnique as jest.Mock).mockResolvedValue({
      id: 'les-1',
      gradeId: 'grade-10',
      subjectId: 'sub-math',
    });
    (prisma.lessonSection.findUnique as jest.Mock).mockResolvedValue({
      id: 'sec-1',
      lessonId: 'les-1',
      diagramPublicId: null,
    });
    (prisma.lessonSection.update as jest.Mock).mockImplementation(async ({ data }) => ({
      id: 'sec-1',
      ...data,
    }));

    const diagRes = await request(app)
      .post('/api/v1/lessons/les-1/sections/sec-1/diagram')
      .set('Authorization', `Bearer ${teacherToken}`)
      .attach('file', VALID_PNG, { filename: 'triangle.png', contentType: 'image/png' });
    expect(diagRes.status).toBe(200);
    expect(diagRes.body.data.diagramUrl).toContain('lessons/diagrams/');

    (prisma.lessonResource.create as jest.Mock).mockImplementation(async ({ data }) => ({
      id: 'res-1',
      ...data,
    }));
    const imgRes = await request(app)
      .post('/api/v1/lessons/les-1/resources/image')
      .set('Authorization', `Bearer ${teacherToken}`)
      .attach('file', VALID_PNG, { filename: 'chart.png', contentType: 'image/png' });
    expect(imgRes.status).toBe(201);
    expect(imgRes.body.data.cloudinaryUrl).toContain('lessons/resources/');

    spy.mockRestore();
  });

  it('4. tracks student lesson progress independently and blocks unregistered subject students (403)', async () => {
    mockStudent(['sub-math']);
    (prisma.lesson.findUnique as jest.Mock).mockResolvedValue({
      id: 'les-1',
      gradeId: 'grade-10',
      subjectId: 'sub-math',
      isPublished: true,
      status: LessonPublishStatus.PUBLISHED,
    });
    (prisma.studentLessonProgress.findUnique as jest.Mock).mockResolvedValue(null);
    (prisma.studentLessonProgress.upsert as jest.Mock).mockImplementation(async ({ create }) => ({
      id: 'prog-1',
      ...create,
    }));

    const okRes = await request(app)
      .post('/api/v1/lessons/les-1/progress')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({
        lastSectionId: 'sec-2',
        completedSectionIds: ['sec-1', 'sec-2'],
        practiceCompleted: true,
        markCompleted: true,
      });
    expect(okRes.status).toBe(200);
    expect(okRes.body.data.practiceCompleted).toBe(true);
    expect(okRes.body.data.completedAt).toBeTruthy();

    // Unregistered subject (Science) -> 403
    (prisma.lesson.findUnique as jest.Mock).mockResolvedValue({
      id: 'les-sci',
      gradeId: 'grade-10',
      subjectId: 'sub-science',
      isPublished: true,
      status: LessonPublishStatus.PUBLISHED,
    });
    const denyRes = await request(app)
      .post('/api/v1/lessons/les-sci/progress')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ markCompleted: true });
    expect(denyRes.status).toBe(403);
  });

  it('5. bookmarks and unbookmarks a published lesson for a student', async () => {
    mockStudent(['sub-math']);
    (prisma.lesson.findUnique as jest.Mock).mockResolvedValue({
      id: 'les-1',
      gradeId: 'grade-10',
      subjectId: 'sub-math',
      isPublished: true,
    });
    (prisma.lessonBookmark.upsert as jest.Mock).mockResolvedValue({
      id: 'bm-1',
      studentId: 's-1',
      lessonId: 'les-1',
    });
    (prisma.lessonBookmark.deleteMany as jest.Mock).mockResolvedValue({ count: 1 });

    const addBm = await request(app)
      .post('/api/v1/lessons/les-1/bookmark')
      .set('Authorization', `Bearer ${studentToken}`);
    expect(addBm.status).toBe(201);

    const rmBm = await request(app)
      .delete('/api/v1/lessons/les-1/bookmark')
      .set('Authorization', `Bearer ${studentToken}`);
    expect(rmBm.status).toBe(200);
    expect(rmBm.body.data.bookmarked).toBe(false);
  });
});
