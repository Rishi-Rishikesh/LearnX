import request from 'supertest';
import { ApprovalStatus, AttemptStatus, UserRole } from '@prisma/client';
import { createApp } from '../../src/app';
import { signAccessToken } from '../../src/utils/jwt';
import { prisma } from '../../src/config/prisma';

const mockTx = {
  gradeSubject: { findMany: jest.fn() },
  studentSubject: { updateMany: jest.fn(), upsert: jest.fn(), findMany: jest.fn() },
  examAttempt: { findUnique: jest.fn(), update: jest.fn() },
  studentAnswer: { upsert: jest.fn() },
};

jest.mock('../../src/config/prisma', () => ({
  prisma: {
    $queryRaw: jest.fn().mockResolvedValue([1]),
    $transaction: jest.fn(async (cb: (tx: typeof mockTx) => unknown) => cb(mockTx)),
    user: { findUnique: jest.fn() },
    student: { findUnique: jest.fn() },
    subject: { findMany: jest.fn() },
    gradeSubject: { findMany: jest.fn() },
    studentSubject: { findMany: jest.fn() },
    teacherAssignment: { findMany: jest.fn(), findUnique: jest.fn(), findFirst: jest.fn() },
    learningMaterial: { findUnique: jest.fn() },
    assignment: { findUnique: jest.fn() },
    examination: { findUnique: jest.fn() },
    question: { findMany: jest.fn() },
    attendanceRecord: { findMany: jest.fn() },
    auditLog: { create: jest.fn() },
  },
}));

describe('Phase 1 — Dynamic Subject Registration & RBAC Security Hardening', () => {
  const app = createApp();

  const studentAToken = signAccessToken({ sub: 'stu-user-a', role: UserRole.STUDENT });
  const studentBToken = signAccessToken({ sub: 'stu-user-b', role: UserRole.STUDENT });
  const teacherToken = signAccessToken({ sub: 'tch-user-1', role: UserRole.TEACHER });
  const adminToken = signAccessToken({ sub: 'adm-user-1', role: UserRole.ADMIN });

  beforeEach(() => {
    jest.clearAllMocks();
    (prisma.auditLog.create as jest.Mock).mockResolvedValue({});
  });

  const mockStudentA = () => {
    // Grade 10 student registered ONLY for Mathematics (sub-math)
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

  const mockStudentB = () => {
    // Grade 11 student registered for 4 dynamic subjects
    (prisma.user.findUnique as jest.Mock).mockResolvedValue({
      id: 'stu-user-b',
      username: 'student.maya',
      fullName: 'Maya Devi',
      role: UserRole.STUDENT,
      preferredLanguage: 'EN',
      isActive: true,
      student: {
        id: 'stu-b',
        gradeId: 'grade-11',
        studentSubjects: [
          { gradeId: 'grade-11', subjectId: 'sub-math' },
          { gradeId: 'grade-11', subjectId: 'sub-sci' },
          { gradeId: 'grade-11', subjectId: 'sub-eng' },
          { gradeId: 'grade-11', subjectId: 'sub-his' },
        ],
      },
      teacher: null,
      administrator: null,
    });
  };

  const mockTeacher = () => {
    (prisma.user.findUnique as jest.Mock).mockResolvedValue({
      id: 'tch-user-1',
      username: 'teacher.selva',
      fullName: 'K. Selvakumar',
      role: UserRole.TEACHER,
      preferredLanguage: 'EN',
      isActive: true,
      student: null,
      teacher: {
        id: 'tch-1',
        teacherAssignments: [{ gradeId: 'grade-10', subjectId: 'sub-math' }],
      },
      administrator: null,
    });
  };

  const mockAdmin = () => {
    (prisma.user.findUnique as jest.Mock).mockResolvedValue({
      id: 'adm-user-1',
      username: 'admin',
      fullName: 'Selva Admin',
      role: UserRole.ADMIN,
      preferredLanguage: 'EN',
      isActive: true,
      student: null,
      teacher: null,
      administrator: { id: 'adm-1' },
    });
  };

  it('Student A (Grade 10, Math only) receives only registered subjects from GET /academics/subjects', async () => {
    mockStudentA();
    (prisma.subject.findMany as jest.Mock).mockResolvedValue([
      { id: 'sub-math', code: 'MATH', nameEn: 'Mathematics', nameTa: 'கணிதம்' },
    ]);

    const res = await request(app)
      .get('/api/v1/academics/subjects')
      .set('Authorization', `Bearer ${studentAToken}`);

    expect(res.status).toBe(200);
    expect(prisma.subject.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ id: { in: ['sub-math'] } }),
      }),
    );
    expect(res.body.data).toHaveLength(1);
    expect(res.body.data[0].code).toBe('MATH');
  });

  it('Student A is forbidden from accessing APPROVED Grade 10 Science learning material', async () => {
    mockStudentA();
    (prisma.learningMaterial.findUnique as jest.Mock).mockResolvedValue({
      id: 'mat-sci-1',
      gradeId: 'grade-10',
      subjectId: 'sub-sci',
      approvalStatus: ApprovalStatus.APPROVED,
      isPublished: true,
      isActive: true,
      files: [],
    });

    const res = await request(app)
      .get('/api/v1/content/mat-sci-1')
      .set('Authorization', `Bearer ${studentAToken}`);

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
  });

  it('Student A is forbidden from starting a published Grade 10 Science exam', async () => {
    mockStudentA();
    (prisma.examination.findUnique as jest.Mock).mockResolvedValue({
      id: 'exam-sci-1',
      gradeId: 'grade-10',
      subjectId: 'sub-sci',
      isPublished: true,
      startTime: new Date(Date.now() - 60_000),
      endTime: new Date(Date.now() + 600_000),
      examQuestions: [],
    });

    const res = await request(app)
      .post('/api/v1/exams/exam-sci-1/start')
      .set('Authorization', `Bearer ${studentAToken}`);

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
  });

  it('Student A is forbidden from submitting a published Grade 10 Science assignment', async () => {
    mockStudentA();
    (prisma.assignment.findUnique as jest.Mock).mockResolvedValue({
      id: 'asg-sci-1',
      gradeId: 'grade-10',
      subjectId: 'sub-sci',
      isPublished: true,
      dueDate: new Date(Date.now() + 86_400_000),
    });

    const res = await request(app)
      .post('/api/v1/assignments/asg-sci-1/submit')
      .set('Authorization', `Bearer ${studentAToken}`)
      .send({ answerText: 'Attempt on unregistered subject' });

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
  });

  it('Student B (Grade 11, 4 subjects) dynamically receives all 4 registered subjects', async () => {
    mockStudentB();
    (prisma.subject.findMany as jest.Mock).mockResolvedValue([
      { id: 'sub-eng', code: 'ENG', nameEn: 'English', nameTa: 'ஆங்கிலம்' },
      { id: 'sub-his', code: 'HIS', nameEn: 'History', nameTa: 'வரலாறு' },
      { id: 'sub-math', code: 'MATH', nameEn: 'Mathematics', nameTa: 'கணிதம்' },
      { id: 'sub-sci', code: 'SCIENCE', nameEn: 'Science', nameTa: 'விஞ்ஞானம்' },
    ]);

    const res = await request(app)
      .get('/api/v1/academics/subjects')
      .set('Authorization', `Bearer ${studentBToken}`);

    expect(res.status).toBe(200);
    expect(prisma.subject.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: { in: ['sub-math', 'sub-sci', 'sub-eng', 'sub-his'] },
        }),
      }),
    );
    expect(res.body.data).toHaveLength(4);
  });

  it('Admin PUT /users/students/:id/subjects rejects subjects not offered in the grade', async () => {
    mockAdmin();
    (prisma.student.findUnique as jest.Mock).mockResolvedValue({ id: 'stu-1', gradeId: 'grade-10' });
    mockTx.gradeSubject.findMany.mockResolvedValue([{ subjectId: 'sub-math' }]);

    const res = await request(app)
      .put('/api/v1/users/students/stu-1/subjects')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ subjectIds: ['sub-math', 'sub-invalid'] });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('Admin PUT /users/students/:id/subjects updates registrations and records audit log', async () => {
    mockAdmin();
    (prisma.student.findUnique as jest.Mock).mockResolvedValue({ id: 'stu-1', gradeId: 'grade-10' });
    mockTx.gradeSubject.findMany.mockResolvedValue([{ subjectId: 'sub-math' }, { subjectId: 'sub-sci' }]);
    mockTx.studentSubject.updateMany.mockResolvedValue({ count: 0 });
    mockTx.studentSubject.upsert.mockResolvedValue({});
    mockTx.studentSubject.findMany.mockResolvedValue([
      { subjectId: 'sub-math', subject: { id: 'sub-math', code: 'MATH', nameEn: 'Mathematics' } },
      { subjectId: 'sub-sci', subject: { id: 'sub-sci', code: 'SCIENCE', nameEn: 'Science' } },
    ]);

    const res = await request(app)
      .put('/api/v1/users/students/stu-1/subjects')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ subjectIds: ['sub-math', 'sub-sci'] });

    expect(res.status).toBe(200);
    expect(res.body.data.subjects).toHaveLength(2);
    expect(prisma.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ action: 'STUDENT_SUBJECTS_UPDATED', entityId: 'stu-1' }),
      }),
    );
  });

  it('GET /exams/questions scopes Teacher strictly to assigned (gradeId, subjectId) pairs', async () => {
    mockTeacher();
    (prisma.question.findMany as jest.Mock).mockResolvedValue([]);

    const res = await request(app)
      .get('/api/v1/exams/questions')
      .set('Authorization', `Bearer ${teacherToken}`);

    expect(res.status).toBe(200);
    expect(prisma.question.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          OR: [{ gradeId: 'grade-10', subjectId: 'sub-math' }],
        }),
      }),
    );
  });

  it('POST /exams rejects questions belonging to a different subject', async () => {
    mockTeacher();
    (prisma.teacherAssignment.findUnique as jest.Mock).mockResolvedValue({
      teacherId: 'tch-1',
      gradeId: 'grade-10',
      subjectId: 'sub-math',
    });
    (prisma.question.findMany as jest.Mock).mockResolvedValue([
      { id: 'q-wrong', gradeId: 'grade-10', subjectId: 'sub-sci', marks: 2 },
    ]);

    const res = await request(app)
      .post('/api/v1/exams')
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({
        gradeId: 'grade-10',
        subjectId: 'sub-math',
        titleEn: 'Math Unit Test',
        titleTa: 'கணித அலகு பரீட்சை',
        durationMinutes: 30,
        passMarks: 1,
        startTime: new Date().toISOString(),
        endTime: new Date(Date.now() + 3_600_000).toISOString(),
        questionIds: ['q-wrong'],
      });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('POST /exams/attempts/:id/submit rejects expired attempt with 422 ATTEMPT_EXPIRED', async () => {
    mockStudentA();
    mockTx.examAttempt.findUnique.mockResolvedValue({
      id: 'att-expired',
      studentId: 'stu-a',
      status: AttemptStatus.IN_PROGRESS,
      expiresAt: new Date(Date.now() - 5 * 60_000),
      answers: [],
      examination: { examQuestions: [] },
    });

    const res = await request(app)
      .post('/api/v1/exams/attempts/att-expired/submit')
      .set('Authorization', `Bearer ${studentAToken}`)
      .send({ answers: [] });

    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('ATTEMPT_EXPIRED');
  });

  it('GET /attendance without gradeId restricts Teacher to assigned gradeIds', async () => {
    mockTeacher();
    (prisma.attendanceRecord.findMany as jest.Mock).mockResolvedValue([]);

    const res = await request(app)
      .get('/api/v1/attendance')
      .set('Authorization', `Bearer ${teacherToken}`);

    expect(res.status).toBe(200);
    expect(prisma.attendanceRecord.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          gradeId: { in: ['grade-10'] },
        }),
      }),
    );
  });
});
