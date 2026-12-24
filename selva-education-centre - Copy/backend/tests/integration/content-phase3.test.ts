import request from 'supertest';
import {
  ApprovalStatus,
  MaterialCategory,
  MaterialFileType,
  MaterialResourceFormat,
  UserRole,
} from '@prisma/client';
import { createApp } from '../../src/app';
import { signAccessToken } from '../../src/utils/jwt';
import { prisma } from '../../src/config/prisma';
import { uploadAcademicImageToCloudinary } from '../../src/modules/profile/cloudinary.service';

jest.mock('../../src/config/prisma', () => ({
  prisma: {
    $queryRaw: jest.fn().mockResolvedValue([1]),
    user: { findUnique: jest.fn(), findMany: jest.fn() },
    student: { findMany: jest.fn() },
    gradeSubject: { findUnique: jest.fn() },
    teacherAssignment: { findUnique: jest.fn(), findMany: jest.fn() },
    institutionSetting: { findUnique: jest.fn() },
    learningModule: { findUnique: jest.fn() },
    topic: { findUnique: jest.fn() },
    syllabusUnit: { findUnique: jest.fn() },
    syllabusChapter: { findUnique: jest.fn() },
    lesson: { findUnique: jest.fn() },
    learningMaterial: { findMany: jest.fn(), findUnique: jest.fn(), create: jest.fn(), update: jest.fn(), count: jest.fn() },
    learningMaterialView: { upsert: jest.fn() },
    materialFile: { create: jest.fn() },
    notificationPreference: { findMany: jest.fn() },
    notification: { createMany: jest.fn() },
    auditLog: { create: jest.fn() },
  },
}));

jest.mock('../../src/modules/profile/cloudinary.service', () => ({
  uploadAcademicImageToCloudinary: jest.fn(),
  destroyCloudinaryAsset: jest.fn(),
}));

describe('Phase 3 — Learning Material Categories, Hierarchy Validation, Views & Archive', () => {
  const app = createApp();

  const adminToken = signAccessToken({ sub: 'adm-user-1', role: UserRole.ADMIN });
  const teacherToken = signAccessToken({ sub: 'tch-user-1', role: UserRole.TEACHER });
  const otherTeacherToken = signAccessToken({ sub: 'tch-user-2', role: UserRole.TEACHER });
  const studentToken = signAccessToken({ sub: 'stu-user-1', role: UserRole.STUDENT });

  beforeEach(() => {
    jest.clearAllMocks();
    (prisma.auditLog.create as jest.Mock).mockResolvedValue({});
    (prisma.notificationPreference.findMany as jest.Mock).mockResolvedValue([]);
    (prisma.notification.createMany as jest.Mock).mockResolvedValue({ count: 0 });
    (prisma.user.findMany as jest.Mock).mockResolvedValue([]);
    (prisma.student.findMany as jest.Mock).mockResolvedValue([]);
    (prisma.institutionSetting.findUnique as jest.Mock).mockResolvedValue({ requireContentApproval: true });
    (prisma.gradeSubject.findUnique as jest.Mock).mockResolvedValue({ gradeId: 'grade-10', subjectId: 'sub-math' });
  });

  const mockAdmin = () => {
    (prisma.user.findUnique as jest.Mock).mockResolvedValue({
      id: 'adm-user-1',
      username: 'admin.selva',
      fullName: 'Selva Admin',
      role: UserRole.ADMIN,
      preferredLanguage: 'EN',
      isActive: true,
      student: null,
      teacher: null,
      administrator: { id: 'adm-1' },
    });
  };

  const mockTeacher = (userId = 'tch-user-1', teacherId = 'tch-1') => {
    (prisma.user.findUnique as jest.Mock).mockResolvedValue({
      id: userId,
      username: userId === 'tch-user-1' ? 'teacher.math' : 'teacher.other',
      fullName: 'Math Teacher',
      role: UserRole.TEACHER,
      preferredLanguage: 'EN',
      isActive: true,
      student: null,
      teacher: { id: teacherId, teacherAssignments: [{ gradeId: 'grade-10', subjectId: 'sub-math' }] },
      administrator: null,
    });
  };

  const mockStudent = () => {
    (prisma.user.findUnique as jest.Mock).mockResolvedValue({
      id: 'stu-user-1',
      username: 'student.kavin',
      fullName: 'Kavin Raj',
      role: UserRole.STUDENT,
      preferredLanguage: 'EN',
      isActive: true,
      student: {
        id: 'stu-1',
        gradeId: 'grade-10',
        studentSubjects: [{ gradeId: 'grade-10', subjectId: 'sub-math' }],
      },
      teacher: null,
      administrator: null,
    });
  };

  it('validates 5 categories, OTHER customCategoryName, positive marks, and https:// videoUrl', async () => {
    mockAdmin();
    (prisma.learningMaterial.create as jest.Mock).mockImplementation(async ({ data }) => ({
      id: 'mat-new',
      ...data,
      files: data.files?.create ? [data.files.create] : [],
    }));

    // OTHER without customCategoryName -> 400
    const missingCustom = await request(app)
      .post('/api/v1/content')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        gradeId: 'grade-10',
        subjectId: 'sub-math',
        title: 'Revision Pack',
        description: 'End of unit summary',
        category: MaterialCategory.OTHER,
      });
    expect(missingCustom.status).toBe(400);

    // Negative / zero marks -> 400
    const badMarks = await request(app)
      .post('/api/v1/content')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        gradeId: 'grade-10',
        subjectId: 'sub-math',
        title: 'Unit 06 Model Paper',
        category: MaterialCategory.MODEL_PAPER,
        marks: 0,
      });
    expect(badMarks.status).toBe(400);

    // javascript: videoUrl -> 400
    const jsVideo = await request(app)
      .post('/api/v1/content')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        gradeId: 'grade-10',
        subjectId: 'sub-math',
        title: 'Bad Video',
        category: MaterialCategory.LESSON,
        resourceFormat: MaterialResourceFormat.VIDEO,
        videoUrl: 'javascript:alert(1)',
      });
    expect(jsVideo.status).toBe(400);

    // malformed videoUrl -> 400
    const malformedVideo = await request(app)
      .post('/api/v1/content')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        gradeId: 'grade-10',
        subjectId: 'sub-math',
        title: 'Bad Video 2',
        category: MaterialCategory.LESSON,
        resourceFormat: MaterialResourceFormat.VIDEO,
        videoUrl: 'not-a-url',
      });
    expect(malformedVideo.status).toBe(400);

    // VIDEO format missing videoUrl -> 400
    const missingVideo = await request(app)
      .post('/api/v1/content')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        gradeId: 'grade-10',
        subjectId: 'sub-math',
        title: 'Missing Video URL',
        category: MaterialCategory.LESSON,
        resourceFormat: MaterialResourceFormat.VIDEO,
      });
    expect(missingVideo.status).toBe(400);

    // Valid OTHER + single Unicode title + marks -> 201
    const okOther = await request(app)
      .post('/api/v1/content')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        gradeId: 'grade-10',
        subjectId: 'sub-math',
        title: 'அலகு 06 – Revision Guide',
        description: 'Key revision points',
        category: MaterialCategory.OTHER,
        customCategoryName: 'Revision Guide',
        resourceFormat: MaterialResourceFormat.WRITTEN,
        body: 'Step-by-step revision notes',
        marks: 25,
      });
    expect(okOther.status).toBe(201);
    expect(okOther.body.data.category).toBe(MaterialCategory.OTHER);
    expect(okOther.body.data.customCategoryName).toBe('Revision Guide');
    expect(okOther.body.data.titleEn).toBe('அலகு 06 – Revision Guide');
    expect(okOther.body.data.titleTa).toBe('அலகு 06 – Revision Guide');
    expect(okOther.body.data.marks).toBe(25);
    expect(okOther.body.data.publishedByUserId).toBe('adm-user-1');

    // Valid LESSON + VIDEO https:// -> 201
    const okVideo = await request(app)
      .post('/api/v1/content')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        gradeId: 'grade-10',
        subjectId: 'sub-math',
        title: 'Quadratic Equations Intro',
        category: MaterialCategory.LESSON,
        resourceFormat: MaterialResourceFormat.VIDEO,
        videoUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      });
    expect(okVideo.status).toBe(201);
    expect(okVideo.body.data.files).toHaveLength(1);
    expect(okVideo.body.data.files[0].fileType).toBe(MaterialFileType.VIDEO_LINK);
  });

  it('rejects mismatched unitId/chapterId/lessonId (400) and unassigned teacher (403)', async () => {
    mockTeacher('tch-user-1', 'tch-1');
    (prisma.teacherAssignment.findUnique as jest.Mock).mockResolvedValue(null);

    const unassignedRes = await request(app)
      .post('/api/v1/content')
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({
        gradeId: 'grade-10',
        subjectId: 'sub-sci',
        title: 'Physics Notes',
        category: MaterialCategory.IMPORTANT_NOTES,
      });
    expect(unassignedRes.status).toBe(403);

    // Assigned teacher with wrong unitId (belongs to Science) -> 400
    (prisma.teacherAssignment.findUnique as jest.Mock).mockResolvedValue({
      teacherId: 'tch-1',
      gradeId: 'grade-10',
      subjectId: 'sub-math',
    });
    (prisma.syllabusUnit.findUnique as jest.Mock).mockResolvedValue({
      id: 'unit-sci',
      isActive: true,
      archivedAt: null,
      syllabus: { gradeId: 'grade-10', subjectId: 'sub-sci', isActive: true },
    });

    const badUnit = await request(app)
      .post('/api/v1/content')
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({
        gradeId: 'grade-10',
        subjectId: 'sub-math',
        unitId: 'unit-sci',
        title: 'Algebra Unit Notes',
        category: MaterialCategory.IMPORTANT_NOTES,
      });
    expect(badUnit.status).toBe(400);
    expect(badUnit.body.error.code).toBe('VALIDATION_ERROR');

    // Valid unit, chapter belongs to different unit -> 400
    (prisma.syllabusUnit.findUnique as jest.Mock).mockResolvedValue({
      id: 'unit-math-1',
      isActive: true,
      archivedAt: null,
      syllabus: { gradeId: 'grade-10', subjectId: 'sub-math', isActive: true },
    });
    (prisma.syllabusChapter.findUnique as jest.Mock).mockResolvedValue({
      id: 'ch-other',
      unitId: 'unit-math-2',
      isActive: true,
      archivedAt: null,
      unit: {
        isActive: true,
        syllabus: { gradeId: 'grade-10', subjectId: 'sub-math', isActive: true },
      },
    });

    const badChapter = await request(app)
      .post('/api/v1/content')
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({
        gradeId: 'grade-10',
        subjectId: 'sub-math',
        unitId: 'unit-math-1',
        chapterId: 'ch-other',
        title: 'Chapter Mismatch',
        category: MaterialCategory.LESSON,
      });
    expect(badChapter.status).toBe(400);

    // Valid unit & chapter, lesson belongs to different chapter -> 400
    (prisma.syllabusChapter.findUnique as jest.Mock).mockResolvedValue({
      id: 'ch-math-1',
      unitId: 'unit-math-1',
      isActive: true,
      archivedAt: null,
      unit: {
        isActive: true,
        syllabus: { gradeId: 'grade-10', subjectId: 'sub-math', isActive: true },
      },
    });
    (prisma.lesson.findUnique as jest.Mock).mockResolvedValue({
      id: 'les-other',
      gradeId: 'grade-10',
      subjectId: 'sub-math',
      unitId: 'unit-math-1',
      chapterId: 'ch-math-2',
      archivedAt: null,
    });

    const badLesson = await request(app)
      .post('/api/v1/content')
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({
        gradeId: 'grade-10',
        subjectId: 'sub-math',
        unitId: 'unit-math-1',
        chapterId: 'ch-math-1',
        lessonId: 'les-other',
        title: 'Lesson Mismatch',
        category: MaterialCategory.PRACTICAL,
      });
    expect(badLesson.status).toBe(400);
  });

  it('POST /content/:id/view tracks student views/completion and blocks unregistered subject', async () => {
    mockStudent();
    (prisma.learningMaterial.findUnique as jest.Mock).mockResolvedValue({
      id: 'mat-math',
      gradeId: 'grade-10',
      subjectId: 'sub-math',
      isActive: true,
      isPublished: true,
      approvalStatus: ApprovalStatus.APPROVED,
    });
    (prisma.learningMaterialView.upsert as jest.Mock).mockResolvedValue({
      id: 'view-1',
      studentId: 'stu-1',
      materialId: 'mat-math',
      viewCount: 2,
      completedAt: new Date().toISOString(),
    });

    const okRes = await request(app)
      .post('/api/v1/content/mat-math/view')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ markCompleted: true });

    expect(okRes.status).toBe(200);
    expect(okRes.body.data.viewCount).toBe(2);
    expect(prisma.learningMaterialView.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { studentId_materialId: { studentId: 'stu-1', materialId: 'mat-math' } },
      }),
    );

    // Unregistered subject -> 403
    (prisma.learningMaterial.findUnique as jest.Mock).mockResolvedValue({
      id: 'mat-sci',
      gradeId: 'grade-10',
      subjectId: 'sub-sci',
      isActive: true,
      isPublished: true,
      approvalStatus: ApprovalStatus.APPROVED,
    });
    const denyRes = await request(app)
      .post('/api/v1/content/mat-sci/view')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({});
    expect(denyRes.status).toBe(403);
    expect(denyRes.body.error.code).toBe('FORBIDDEN');
  });

  it('PATCH /content/:id/archive archives safely, checks ownership, and writes audit log', async () => {
    (prisma.learningMaterial.findUnique as jest.Mock).mockResolvedValue({
      id: 'mat-1',
      gradeId: 'grade-10',
      subjectId: 'sub-math',
      createdByUserId: 'tch-user-1',
      isActive: true,
      isPublished: true,
    });

    // Non-owning teacher -> 403
    mockTeacher('tch-user-2', 'tch-2');
    const denyRes = await request(app)
      .patch('/api/v1/content/mat-1/archive')
      .set('Authorization', `Bearer ${otherTeacherToken}`);
    expect(denyRes.status).toBe(403);

    // Owning assigned teacher -> 200 + audit log
    mockTeacher('tch-user-1', 'tch-1');
    (prisma.teacherAssignment.findUnique as jest.Mock).mockResolvedValue({
      teacherId: 'tch-1',
      gradeId: 'grade-10',
      subjectId: 'sub-math',
    });
    (prisma.learningMaterial.update as jest.Mock).mockResolvedValue({
      id: 'mat-1',
      isActive: false,
      isPublished: false,
      archivedAt: new Date().toISOString(),
    });

    const okRes = await request(app)
      .patch('/api/v1/content/mat-1/archive')
      .set('Authorization', `Bearer ${teacherToken}`);
    expect(okRes.status).toBe(200);
    expect(okRes.body.data.archived).toBe(true);
    expect(prisma.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ action: 'CONTENT_ARCHIVED', entityId: 'mat-1' }),
      }),
    );
  });

  it('POST /content/:id/images uploads to Cloudinary lessons/resources folder', async () => {
    mockAdmin();
    (prisma.learningMaterial.findUnique as jest.Mock).mockResolvedValue({
      id: 'mat-img',
      gradeId: 'grade-10',
      subjectId: 'sub-math',
      isActive: true,
    });
    (uploadAcademicImageToCloudinary as jest.Mock).mockResolvedValue({
      secureUrl: 'https://res.cloudinary.com/demo/image/upload/lessons/resources/sample.png',
      publicId: 'lessons/resources/sample',
      folder: 'lessons/resources',
    });
    (prisma.materialFile.create as jest.Mock).mockImplementation(async ({ data }) => ({
      id: 'file-img-1',
      ...data,
      sizeBytesBig: data.sizeBytesBig?.toString(),
    }));

    const res = await request(app)
      .post('/api/v1/content/mat-img/images')
      .set('Authorization', `Bearer ${adminToken}`)
      .attach('image', Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), {
        filename: 'diagram.png',
        contentType: 'image/png',
      });

    expect(res.status).toBe(201);
    expect(uploadAcademicImageToCloudinary).toHaveBeenCalledWith(
      expect.any(Buffer),
      'lessons/resources',
      'mat-img',
      expect.objectContaining({ declaredMime: 'image/png' }),
    );
    expect(res.body.data.file.fileType).toBe(MaterialFileType.IMAGE);
    expect(res.body.data.file.externalUrl).toContain('lessons/resources');
  });
});
