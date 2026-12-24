import request from 'supertest';
import { AnnouncementScope, AttemptStatus, UserRole } from '@prisma/client';
import { createApp } from '../../src/app';
import { signAccessToken } from '../../src/utils/jwt';
import { prisma } from '../../src/config/prisma';

jest.mock('../../src/config/prisma', () => ({
  prisma: {
    $queryRaw: jest.fn().mockResolvedValue([1]),
    user: { findUnique: jest.fn() },
    student: { findUniqueOrThrow: jest.fn() },
    studentSubject: { findMany: jest.fn() },
    notification: { count: jest.fn() },
    announcement: { findMany: jest.fn() },
    assignment: { count: jest.fn(), findMany: jest.fn() },
    examination: { findMany: jest.fn() },
    examAttempt: { findMany: jest.fn() },
    learningMaterial: { findMany: jest.fn() },
    learningModule: { findMany: jest.fn() },
    topic: { findMany: jest.fn() },
    auditLog: { create: jest.fn() },
  },
}));

describe('Phase 7 — End-to-End Cross-Role Isolation & Masking Workflows', () => {
  const app = createApp();
  const studentAToken = signAccessToken({ sub: 'stu-a-user', role: UserRole.STUDENT });
  const teacherToken = signAccessToken({ sub: 'tch-1-user', role: UserRole.TEACHER });

  beforeEach(() => {
    jest.clearAllMocks();
    (prisma.auditLog.create as jest.Mock).mockResolvedValue({});
  });

  const mockStudentAMathOnly = () => {
    (prisma.user.findUnique as jest.Mock).mockResolvedValue({
      id: 'stu-a-user',
      username: 'student.a',
      fullName: 'Student A',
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

  it('GET /student/dashboard includes SUBJECT announcements strictly scoped to registered subjects', async () => {
    mockStudentAMathOnly();
    (prisma.student.findUniqueOrThrow as jest.Mock).mockResolvedValue({
      id: 'stu-a',
      gradeId: 'grade-10',
      grade: { id: 'grade-10', code: 'G10', nameEn: 'Grade 10', nameTa: 'தரம் 10' },
      user: { fullName: 'Student A', username: 'student.a', preferredLanguage: 'EN' },
    });
    (prisma.studentSubject.findMany as jest.Mock).mockResolvedValue([
      { subjectId: 'sub-math', subject: { id: 'sub-math', code: 'MATH', nameEn: 'Mathematics', nameTa: 'கணிதம்' } },
    ]);
    (prisma.notification.count as jest.Mock).mockResolvedValue(2);
    (prisma.announcement.findMany as jest.Mock).mockResolvedValue([
      { id: 'ann-math', scope: AnnouncementScope.SUBJECT, subjectId: 'sub-math', titleEn: 'Math Quiz Tomorrow' },
    ]);
    (prisma.assignment.count as jest.Mock).mockResolvedValue(1);
    (prisma.examination.findMany as jest.Mock).mockResolvedValue([]);
    (prisma.examAttempt.findMany as jest.Mock).mockResolvedValue([]);

    const res = await request(app)
      .get('/api/v1/student/dashboard')
      .set('Authorization', `Bearer ${studentAToken}`);

    expect(res.status).toBe(200);
    expect(res.body.data.subjects).toHaveLength(1);
    expect(res.body.data.subjects[0].code).toBe('MATH');
    expect(prisma.announcement.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          OR: expect.arrayContaining([
            expect.objectContaining({
              scope: AnnouncementScope.SUBJECT,
              gradeId: 'grade-10',
              subjectId: { in: ['sub-math'] },
            }),
          ]),
        },
      }),
    );
  });

  it('GET /exams masks student attempt marks when resultsPublished is false and reveals when true', async () => {
    mockStudentAMathOnly();
    (prisma.examination.findMany as jest.Mock).mockResolvedValue([
      {
        id: 'ex-hidden',
        titleEn: 'Term 1 Math Exam',
        resultsPublished: false,
        attempts: [
          {
            id: 'att-1',
            attemptNumber: 1,
            status: AttemptStatus.GRADED,
            autoMarks: 30,
            manualMarks: 15,
            totalMarks: 45,
            percentage: 90,
            passed: true,
          },
        ],
      },
      {
        id: 'ex-published',
        titleEn: 'Published Math Quiz',
        resultsPublished: true,
        attempts: [
          {
            id: 'att-2',
            attemptNumber: 1,
            status: AttemptStatus.GRADED,
            autoMarks: 18,
            manualMarks: 0,
            totalMarks: 18,
            percentage: 90,
            passed: true,
          },
        ],
      },
    ]);

    const res = await request(app).get('/api/v1/exams').set('Authorization', `Bearer ${studentAToken}`);

    expect(res.status).toBe(200);
    const hidden = res.body.data.find((e: any) => e.id === 'ex-hidden');
    const published = res.body.data.find((e: any) => e.id === 'ex-published');

    expect(hidden.attempts[0].totalMarks).toBeNull();
    expect(hidden.attempts[0].autoMarks).toBeNull();
    expect(hidden.attempts[0].manualMarks).toBeNull();
    expect(hidden.attempts[0].percentage).toBeNull();
    expect(hidden.attempts[0].passed).toBeNull();

    expect(published.attempts[0].totalMarks).toBe(18);
    expect(published.attempts[0].percentage).toBe(90);
  });

  it('blocks student from querying assessments or learning content for an unregistered subject', async () => {
    mockStudentAMathOnly();

    const assessRes = await request(app)
      .get('/api/v1/assessments?subjectId=sub-science')
      .set('Authorization', `Bearer ${studentAToken}`);
    expect(assessRes.status).toBe(403);

    const searchRes = await request(app)
      .get('/api/v1/content/search?q=cells&subjectId=sub-science')
      .set('Authorization', `Bearer ${studentAToken}`);
    expect(searchRes.status).toBe(403);

    const treeRes = await request(app)
      .get('/api/v1/academics/learning-tree?subjectId=sub-science')
      .set('Authorization', `Bearer ${studentAToken}`);
    expect(treeRes.status).toBe(403);
  });

  it('prevents teacher from accessing learning-tree or assessments for unassigned subjects', async () => {
    (prisma.user.findUnique as jest.Mock).mockResolvedValue({
      id: 'tch-1-user',
      username: 'teacher.math',
      fullName: 'Math Teacher',
      role: UserRole.TEACHER,
      preferredLanguage: 'EN',
      isActive: true,
      student: null,
      teacher: { id: 'tch-1', teacherAssignments: [{ gradeId: 'grade-10', subjectId: 'sub-math' }] },
      administrator: null,
    });

    const treeRes = await request(app)
      .get('/api/v1/academics/learning-tree?gradeId=grade-10&subjectId=sub-science')
      .set('Authorization', `Bearer ${teacherToken}`);
    expect(treeRes.status).toBe(403);

    const assessRes = await request(app)
      .get('/api/v1/assessments?gradeId=grade-10&subjectId=sub-science')
      .set('Authorization', `Bearer ${teacherToken}`);
    expect(assessRes.status).toBe(403);
  });
});
