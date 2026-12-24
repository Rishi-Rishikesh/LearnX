import request from 'supertest';
import {
  ApprovalStatus,
  LessonPublishStatus,
  MaterialCategory,
  MaterialResourceFormat,
  UserRole,
} from '@prisma/client';
import { createApp } from '../../src/app';
import { signAccessToken } from '../../src/utils/jwt';
import { prisma } from '../../src/config/prisma';

jest.mock('../../src/config/prisma', () => ({
  prisma: {
    $queryRaw: jest.fn().mockResolvedValue([1]),
    user: { findUnique: jest.fn(), findMany: jest.fn() },
    lesson: { findUnique: jest.fn(), findMany: jest.fn() },
    studentLessonProgress: { findUnique: jest.fn(), upsert: jest.fn() },
    lessonBookmark: { findUnique: jest.fn() },
    assignment: { findMany: jest.fn() },
    examination: { findMany: jest.fn() },
    learningMaterial: { findMany: jest.fn(), findUnique: jest.fn() },
    learningMaterialView: { upsert: jest.fn() },
    assignmentSubmission: { upsert: jest.fn(), update: jest.fn() },
    examAttempt: { upsert: jest.fn(), update: jest.fn() },
    auditLog: { create: jest.fn() },
  },
}));

describe('Phase 7 — Lesson & Assessment Integration with Learning Materials', () => {
  const app = createApp();
  const studentToken = signAccessToken({ sub: 'stu-user-1', role: UserRole.STUDENT });

  beforeEach(() => {
    jest.clearAllMocks();
    (prisma.assignment.findMany as jest.Mock).mockResolvedValue([]);
    (prisma.examination.findMany as jest.Mock).mockResolvedValue([]);
    (prisma.lesson.findMany as jest.Mock).mockResolvedValue([]);
    (prisma.studentLessonProgress.findUnique as jest.Mock).mockResolvedValue(null);
    (prisma.lessonBookmark.findUnique as jest.Mock).mockResolvedValue(null);
  });

  const mockStudent = (subjectIds = ['sub-math']) => {
    (prisma.user.findUnique as jest.Mock).mockResolvedValue({
      id: 'stu-user-1',
      username: 'student.arun',
      fullName: 'Arun Prakash',
      role: UserRole.STUDENT,
      preferredLanguage: 'EN',
      isActive: true,
      student: {
        id: 'stu-1',
        gradeId: 'grade-10',
        studentSubjects: subjectIds.map((subjectId) => ({ gradeId: 'grade-10', subjectId })),
      },
      teacher: null,
      administrator: null,
    });
  };

  it('GET /lessons/:id returns deduplicated relatedMaterials sorted LESSON -> TOPIC -> CHAPTER -> UNIT', async () => {
    mockStudent(['sub-math']);
    (prisma.lesson.findUnique as jest.Mock).mockResolvedValue({
      id: 'les-1',
      gradeId: 'grade-10',
      subjectId: 'sub-math',
      unitId: 'unit-6',
      chapterId: 'ch-6',
      topicId: 'top-6',
      isPublished: true,
      status: LessonPublishStatus.PUBLISHED,
      titleEn: 'Quadratic Formula',
      titleTa: 'இருபடிச் சூத்திரம்',
      sections: [],
      resources: [],
    });

    (prisma.learningMaterial.findMany as jest.Mock).mockResolvedValue([
      {
        id: 'mat-unit',
        gradeId: 'grade-10',
        subjectId: 'sub-math',
        unitId: 'unit-6',
        chapterId: null,
        lessonId: null,
        topicId: null,
        titleEn: 'Unit 06 Overview',
        titleTa: 'அலகு 06 அறிமுகம்',
        category: MaterialCategory.IMPORTANT_NOTES,
        resourceFormat: MaterialResourceFormat.WRITTEN,
        marks: null,
        files: [],
        views: [],
        createdAt: new Date('2026-12-23T01:00:00Z'),
      },
      {
        id: 'mat-ch',
        gradeId: 'grade-10',
        subjectId: 'sub-math',
        unitId: 'unit-6',
        chapterId: 'ch-6',
        lessonId: null,
        topicId: null,
        titleEn: 'Chapter 6 Model Paper',
        titleTa: 'அத்தியாயம் 6 மாதிரி வினாத்தாள்',
        category: MaterialCategory.MODEL_PAPER,
        resourceFormat: MaterialResourceFormat.FILE,
        marks: 50,
        files: [],
        views: [],
        createdAt: new Date('2026-12-23T02:00:00Z'),
      },
      {
        id: 'mat-lesson',
        gradeId: 'grade-10',
        subjectId: 'sub-math',
        unitId: 'unit-6',
        chapterId: 'ch-6',
        lessonId: 'les-1',
        topicId: 'top-6',
        titleEn: 'Lesson Video Walkthrough',
        titleTa: 'பாட காணொளி',
        category: MaterialCategory.LESSON,
        resourceFormat: MaterialResourceFormat.VIDEO,
        marks: null,
        files: [{ id: 'f-1', fileType: 'VIDEO_LINK', externalUrl: 'https://youtu.be/abc12345678' }],
        views: [{ id: 'v-1', viewCount: 2, completedAt: '2026-12-23T03:00:00Z' }],
        createdAt: new Date('2026-12-23T03:00:00Z'),
      },
      // Duplicate ID must be deduplicated
      {
        id: 'mat-lesson',
        gradeId: 'grade-10',
        subjectId: 'sub-math',
        unitId: 'unit-6',
        chapterId: 'ch-6',
        lessonId: 'les-1',
        topicId: 'top-6',
        titleEn: 'Lesson Video Walkthrough',
        titleTa: 'பாட காணொளி',
        category: MaterialCategory.LESSON,
        resourceFormat: MaterialResourceFormat.VIDEO,
        marks: null,
        files: [],
        views: [],
        createdAt: new Date('2026-12-23T03:00:00Z'),
      },
      {
        id: 'mat-topic',
        gradeId: 'grade-10',
        subjectId: 'sub-math',
        unitId: 'unit-6',
        chapterId: null,
        lessonId: null,
        topicId: 'top-6',
        titleEn: 'Topic Practical',
        titleTa: 'தலைப்பு செய்முறை',
        category: MaterialCategory.PRACTICAL,
        resourceFormat: MaterialResourceFormat.WRITTEN,
        marks: 10,
        files: [],
        views: [],
        createdAt: new Date('2026-12-23T02:30:00Z'),
      },
    ]);

    const res = await request(app)
      .get('/api/v1/lessons/les-1')
      .set('Authorization', `Bearer ${studentToken}`);

    expect(res.status).toBe(200);
    expect(res.body.data.relatedMaterials.map((m: any) => `${m.id}:${m.linkScope}`)).toEqual([
      'mat-lesson:LESSON',
      'mat-topic:TOPIC',
      'mat-ch:CHAPTER',
      'mat-unit:UNIT',
    ]);
    expect(prisma.learningMaterial.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          gradeId: 'grade-10',
          subjectId: 'sub-math',
          isActive: true,
          isPublished: true,
          approvalStatus: ApprovalStatus.APPROVED,
        }),
      }),
    );
  });

  it('blocks unregistered-subject student from GET /lessons/:id (403)', async () => {
    mockStudent(['sub-math']);
    (prisma.lesson.findUnique as jest.Mock).mockResolvedValue({
      id: 'les-sci',
      gradeId: 'grade-10',
      subjectId: 'sub-sci',
      unitId: 'unit-s1',
      chapterId: 'ch-s1',
      isPublished: true,
      status: LessonPublishStatus.PUBLISHED,
      sections: [],
      resources: [],
    });

    const res = await request(app)
      .get('/api/v1/lessons/les-sci')
      .set('Authorization', `Bearer ${studentToken}`);

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
  });

  it('completing a learning material NEVER auto-completes lessons, assignments, or exams', async () => {
    mockStudent(['sub-math']);
    (prisma.learningMaterial.findUnique as jest.Mock).mockResolvedValue({
      id: 'mat-lesson',
      gradeId: 'grade-10',
      subjectId: 'sub-math',
      lessonId: 'les-1',
      isActive: true,
      isPublished: true,
      approvalStatus: ApprovalStatus.APPROVED,
    });
    (prisma.learningMaterialView.upsert as jest.Mock).mockResolvedValue({
      id: 'view-1',
      studentId: 'stu-1',
      materialId: 'mat-lesson',
      viewCount: 1,
      completedAt: new Date().toISOString(),
    });

    const res = await request(app)
      .post('/api/v1/content/mat-lesson/view')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ markCompleted: true });

    expect(res.status).toBe(200);
    expect(prisma.learningMaterialView.upsert).toHaveBeenCalledTimes(1);
    expect(prisma.studentLessonProgress.upsert).not.toHaveBeenCalled();
    expect(prisma.assignmentSubmission.upsert).not.toHaveBeenCalled();
    expect(prisma.assignmentSubmission.update).not.toHaveBeenCalled();
    expect(prisma.examAttempt.upsert).not.toHaveBeenCalled();
    expect(prisma.examAttempt.update).not.toHaveBeenCalled();
  });
});
