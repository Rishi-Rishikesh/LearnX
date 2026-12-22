import request from 'supertest';
import { ApprovalStatus, MaterialCategory, UserRole } from '@prisma/client';
import { createApp } from '../../src/app';
import { signAccessToken } from '../../src/utils/jwt';
import { prisma } from '../../src/config/prisma';

jest.mock('../../src/config/prisma', () => ({
  prisma: {
    $queryRaw: jest.fn().mockResolvedValue([1]),
    user: { findUnique: jest.fn(), findMany: jest.fn() },
    student: { findMany: jest.fn() },
    subject: { findMany: jest.fn() },
    gradeSubject: { findUnique: jest.fn() },
    learningModule: { findMany: jest.fn(), findUnique: jest.fn() },
    topic: { findMany: jest.fn(), findUnique: jest.fn(), create: jest.fn() },
    learningMaterial: { findMany: jest.fn(), findUnique: jest.fn(), update: jest.fn(), create: jest.fn() },
    teacherAssignment: { findUnique: jest.fn(), findMany: jest.fn() },
    notificationPreference: { findMany: jest.fn() },
    notification: { createMany: jest.fn() },
    auditLog: { create: jest.fn() },
  },
}));

describe('Phase 3 — Student Learning Tree, Cross-Hierarchy Search & Publish/Unpublish', () => {
  const app = createApp();

  const studentAToken = signAccessToken({ sub: 'stu-user-a', role: UserRole.STUDENT });
  const teacherToken = signAccessToken({ sub: 'tch-user-1', role: UserRole.TEACHER });
  const otherTeacherToken = signAccessToken({ sub: 'tch-user-2', role: UserRole.TEACHER });

  beforeEach(() => {
    jest.clearAllMocks();
    (prisma.auditLog.create as jest.Mock).mockResolvedValue({});
    (prisma.notificationPreference.findMany as jest.Mock).mockResolvedValue([]);
    (prisma.notification.createMany as jest.Mock).mockResolvedValue({ count: 0 });
    (prisma.user.findMany as jest.Mock).mockResolvedValue([]);
  });

  const mockStudentAMathOnly = () => {
    (prisma.user.findUnique as jest.Mock).mockResolvedValue({
      id: 'stu-user-a',
      username: 'student.kavin',
      fullName: 'Kavin Raj',
      role: UserRole.STUDENT,
      preferredLanguage: 'EN',
      isActive: true,
      student: {
        id: 'stu-a',
        gradeId: 'grade-10',
        studentSubjects: [{ gradeId: 'grade-10', subjectId: 'sub-math' }],
      },
      teacher: null,
      administrator: null,
    });
  };

  const mockTeacher = (userId = 'tch-user-1', teacherId = 'tch-1') => {
    (prisma.user.findUnique as jest.Mock).mockResolvedValue({
      id: userId,
      username: userId === 'tch-user-1' ? 'teacher.selva' : 'teacher.other',
      fullName: 'Teacher',
      role: UserRole.TEACHER,
      preferredLanguage: 'EN',
      isActive: true,
      student: null,
      teacher: { id: teacherId, teacherAssignments: [{ gradeId: 'grade-10', subjectId: 'sub-math' }] },
      administrator: null,
    });
  };

  it('GET /academics/learning-tree returns nested Subject -> Grade -> Module -> Topic -> Material for registered subject only', async () => {
    mockStudentAMathOnly();
    const g10 = { id: 'grade-10', code: 'GRADE_10', nameEn: 'Grade 10', nameTa: 'தரம் 10' };
    const math = { id: 'sub-math', code: 'MATH', nameEn: 'Mathematics', nameTa: 'கணிதம்' };

    (prisma.learningModule.findMany as jest.Mock).mockResolvedValue([
      { id: 'mod-1', gradeId: 'grade-10', subjectId: 'sub-math', titleEn: 'Algebra', titleTa: 'அட்சரகணிதம்', grade: g10, subject: math },
    ]);
    (prisma.topic.findMany as jest.Mock).mockResolvedValue([
      { id: 'top-1', gradeId: 'grade-10', subjectId: 'sub-math', moduleId: 'mod-1', titleEn: 'Quadratics', titleTa: 'இருபடி', grade: g10, subject: math },
      { id: 'top-ungrouped', gradeId: 'grade-10', subjectId: 'sub-math', moduleId: null, titleEn: 'General', titleTa: 'பொது', grade: g10, subject: math },
    ]);
    (prisma.learningMaterial.findMany as jest.Mock).mockResolvedValue([
      { id: 'mat-1', gradeId: 'grade-10', subjectId: 'sub-math', moduleId: 'mod-1', topicId: 'top-1', titleEn: 'Formula Sheet', grade: g10, subject: math, files: [] },
      { id: 'mat-loose', gradeId: 'grade-10', subjectId: 'sub-math', moduleId: null, topicId: null, titleEn: 'Syllabus PDF', grade: g10, subject: math, files: [] },
    ]);

    const res = await request(app)
      .get('/api/v1/academics/learning-tree')
      .set('Authorization', `Bearer ${studentAToken}`);

    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(1);
    const group = res.body.data[0];
    expect(group.subject.code).toBe('MATH');
    expect(group.modules[0].topics[0].materials[0].id).toBe('mat-1');
    expect(group.ungroupedTopics[0].id).toBe('top-ungrouped');
    expect(group.ungroupedMaterials[0].id).toBe('mat-loose');

    // Querying unregistered subject -> 403
    const denyRes = await request(app)
      .get('/api/v1/academics/learning-tree?subjectId=sub-sci')
      .set('Authorization', `Bearer ${studentAToken}`);
    expect(denyRes.status).toBe(403);
    expect(denyRes.body.error.code).toBe('FORBIDDEN');
  });

  it('GET /content/search searches across all 4 layers strictly scoped to student registered subjects', async () => {
    mockStudentAMathOnly();
    (prisma.subject.findMany as jest.Mock).mockResolvedValue([{ id: 'sub-math', code: 'MATH', nameEn: 'Mathematics' }]);
    (prisma.learningModule.findMany as jest.Mock).mockResolvedValue([{ id: 'mod-1', titleEn: 'Algebra Module' }]);
    (prisma.topic.findMany as jest.Mock).mockResolvedValue([{ id: 'top-1', titleEn: 'Algebraic Equations' }]);
    (prisma.learningMaterial.findMany as jest.Mock).mockResolvedValue([{ id: 'mat-1', titleEn: 'Algebra Notes' }]);

    const res = await request(app)
      .get('/api/v1/content/search?q=Algebra')
      .set('Authorization', `Bearer ${studentAToken}`);

    expect(res.status).toBe(200);
    expect(res.body.data.subjects).toHaveLength(1);
    expect(res.body.data.modules).toHaveLength(1);
    expect(res.body.data.topics).toHaveLength(1);
    expect(res.body.data.materials).toHaveLength(1);

    expect(prisma.learningMaterial.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          isPublished: true,
          approvalStatus: ApprovalStatus.APPROVED,
          AND: expect.arrayContaining([
            expect.objectContaining({ gradeId: 'grade-10', subjectId: { in: ['sub-math'] } }),
          ]),
        }),
      }),
    );

    const denyRes = await request(app)
      .get('/api/v1/content/search?q=Cell&subjectId=sub-sci')
      .set('Authorization', `Bearer ${studentAToken}`);
    expect(denyRes.status).toBe(403);
  });

  it('PATCH /content/:id/publish enforces ownership, approval state, notifies registered students, and logs audit', async () => {
    // 1. Different teacher -> 403
    mockTeacher('tch-user-2', 'tch-2');
    (prisma.learningMaterial.findUnique as jest.Mock).mockResolvedValue({
      id: 'mat-1',
      gradeId: 'grade-10',
      subjectId: 'sub-math',
      createdByUserId: 'tch-user-1',
      approvalStatus: ApprovalStatus.APPROVED,
      isPublished: false,
      isActive: true,
      titleEn: 'Trigonometry Notes',
      titleTa: 'திரிகோணமிதி குறிப்புகள்',
    });

    const otherRes = await request(app)
      .patch('/api/v1/content/mat-1/publish')
      .set('Authorization', `Bearer ${otherTeacherToken}`)
      .send({ isPublished: true });
    expect(otherRes.status).toBe(403);

    // 2. Owning teacher trying to publish PENDING material -> 422
    mockTeacher('tch-user-1', 'tch-1');
    (prisma.teacherAssignment.findUnique as jest.Mock).mockResolvedValue({
      teacherId: 'tch-1',
      gradeId: 'grade-10',
      subjectId: 'sub-math',
    });
    (prisma.learningMaterial.findUnique as jest.Mock).mockResolvedValue({
      id: 'mat-pending',
      gradeId: 'grade-10',
      subjectId: 'sub-math',
      createdByUserId: 'tch-user-1',
      approvalStatus: ApprovalStatus.PENDING,
      isPublished: false,
      isActive: true,
    });

    const pendingRes = await request(app)
      .patch('/api/v1/content/mat-pending/publish')
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({ isPublished: true });
    expect(pendingRes.status).toBe(422);

    // 3. Owning teacher publishing APPROVED material -> 200 + notifySubjectStudents + AuditLog
    (prisma.learningMaterial.findUnique as jest.Mock).mockResolvedValue({
      id: 'mat-approved',
      gradeId: 'grade-10',
      subjectId: 'sub-math',
      createdByUserId: 'tch-user-1',
      approvalStatus: ApprovalStatus.APPROVED,
      isPublished: false,
      publishedAt: null,
      isActive: true,
      titleEn: 'Trigonometry Notes',
      titleTa: 'திரிகோணமிதி குறிப்புகள்',
    });
    (prisma.learningMaterial.update as jest.Mock).mockResolvedValue({
      id: 'mat-approved',
      isPublished: true,
      files: [],
    });
    (prisma.student.findMany as jest.Mock).mockResolvedValue([{ userId: 'stu-user-a' }]);

    const pubRes = await request(app)
      .patch('/api/v1/content/mat-approved/publish')
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({ isPublished: true });

    expect(pubRes.status).toBe(200);
    expect(pubRes.body.data.isPublished).toBe(true);
    expect(prisma.student.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          gradeId: 'grade-10',
          studentSubjects: { some: { gradeId: 'grade-10', subjectId: 'sub-math', isActive: true } },
        }),
      }),
    );
    expect(prisma.notification.createMany).toHaveBeenCalled();
    expect(prisma.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ action: 'CONTENT_PUBLISHED', entityId: 'mat-approved' }),
      }),
    );
  });

  it('rejects mismatched moduleId / topicId when creating topics or learning materials', async () => {
    mockTeacher('tch-user-1', 'tch-1');
    (prisma.teacherAssignment.findUnique as jest.Mock).mockResolvedValue({
      teacherId: 'tch-1',
      gradeId: 'grade-10',
      subjectId: 'sub-math',
    });
    (prisma.gradeSubject.findUnique as jest.Mock).mockResolvedValue({ gradeId: 'grade-10', subjectId: 'sub-math' });
    (prisma.learningModule.findUnique as jest.Mock).mockResolvedValue({
      id: 'mod-wrong-subject',
      gradeId: 'grade-10',
      subjectId: 'sub-sci',
      isActive: true,
    });

    const badTopic = await request(app)
      .post('/api/v1/academics/topics')
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({
        gradeId: 'grade-10',
        subjectId: 'sub-math',
        moduleId: 'mod-wrong-subject',
        titleEn: 'Bad Topic',
        titleTa: 'தவறான தலைப்பு',
      });
    expect(badTopic.status).toBe(400);
    expect(badTopic.body.error.code).toBe('VALIDATION_ERROR');

    const badMat = await request(app)
      .post('/api/v1/content')
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({
        gradeId: 'grade-10',
        subjectId: 'sub-math',
        moduleId: 'mod-wrong-subject',
        titleEn: 'Bad Material',
        titleTa: 'தவறான பாடம்',
        category: MaterialCategory.NOTES,
      });
    expect(badMat.status).toBe(400);
    expect(badMat.body.error.code).toBe('VALIDATION_ERROR');
  });
});
