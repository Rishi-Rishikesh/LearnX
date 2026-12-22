import request from 'supertest';
import { UserAccountStatus, UserRole } from '@prisma/client';
import { createApp } from '../../src/app';
import { signAccessToken } from '../../src/utils/jwt';
import { prisma } from '../../src/config/prisma';
import { calculateAssessmentPercentage, calculateWeightedAverage } from '../../src/modules/reports/reports.service';

jest.mock('../../src/config/prisma', () => ({
  prisma: {
    $queryRaw: jest.fn().mockResolvedValue([1]),
    $transaction: jest.fn(async (arg: any) => {
      if (typeof arg === 'function') return arg(prisma);
      return Promise.all(arg);
    }),
    user: { findUnique: jest.fn(), update: jest.fn() },
    student: { findUnique: jest.fn(), findMany: jest.fn(), update: jest.fn(), count: jest.fn() },
    studentEnrollmentHistory: { create: jest.fn(), findMany: jest.fn() },
    grade: { findUnique: jest.fn(), findMany: jest.fn() },
    subject: { create: jest.fn(), update: jest.fn() },
    teacher: { count: jest.fn() },
    learningMaterial: { count: jest.fn() },
    learningModule: { findUnique: jest.fn(), update: jest.fn() },
    examination: { findMany: jest.fn() },
    assignment: { findMany: jest.fn() },
    examAttempt: { findMany: jest.fn() },
    attendanceRecord: { findMany: jest.fn() },
    storedObject: { findUnique: jest.fn(), update: jest.fn() },
    auditLog: { create: jest.fn() },
  },
}));

describe('Additional Functional Requirements (Promotion, Suspend, Dynamic Subject, Versioning, Reports)', () => {
  const app = createApp();
  const adminToken = signAccessToken({ sub: 'adm-1', role: UserRole.ADMIN });

  beforeEach(() => {
    jest.clearAllMocks();
    (prisma.auditLog.create as jest.Mock).mockResolvedValue({});
    (prisma.user.findUnique as jest.Mock).mockResolvedValue({
      id: 'adm-1',
      role: UserRole.ADMIN,
      fullName: 'Selva Admin',
      isActive: true,
      teacher: null,
      student: null,
      administrator: { id: 'adm-prof' },
    });
  });

  it('computes exact weighted subject averages (SUM obtained / SUM max * 100) and excludes zero-max pending entries', () => {
    expect(calculateAssessmentPercentage(45, 50)).toBe(90);
    expect(
      calculateWeightedAverage([
        { obtained: 45, max: 50 },
        { obtained: 30, max: 50 },
        { obtained: 0, max: 0 }, // ignored pending/invalid
      ]),
    ).toBe(75);
    expect(calculateWeightedAverage([])).toBe(0);
  });

  it('supports SUSPENDED account status on PATCH /users/students/:id/status', async () => {
    (prisma.student.findUnique as jest.Mock).mockResolvedValue({ id: 'stu-1', userId: 'stu-u-1' });
    (prisma.user.update as jest.Mock).mockResolvedValue({});

    const res = await request(app)
      .patch('/api/v1/users/students/stu-1/status')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ accountStatus: UserAccountStatus.SUSPENDED });

    expect(res.status).toBe(200);
    expect(res.body.data.accountStatus).toBe(UserAccountStatus.SUSPENDED);
    expect(res.body.data.isActive).toBe(false);
  });

  it('promotes students to a new grade while recording StudentEnrollmentHistory', async () => {
    (prisma.grade.findUnique as jest.Mock).mockResolvedValue({ id: 'grade-11', nameEn: 'Grade 11' });
    (prisma.student.findMany as jest.Mock).mockResolvedValue([{ id: 'stu-1', gradeId: 'grade-10' }]);
    (prisma.studentEnrollmentHistory.create as jest.Mock).mockResolvedValue({});
    (prisma.student.update as jest.Mock).mockResolvedValue({});

    const res = await request(app)
      .post('/api/v1/users/students/promote')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ studentIds: ['stu-1'], toGradeId: 'grade-11', notes: '2027 academic promotion' });

    expect(res.status).toBe(200);
    expect(res.body.data.promotedCount).toBe(1);
    expect(prisma.studentEnrollmentHistory.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ studentId: 'stu-1', fromGradeId: 'grade-10', toGradeId: 'grade-11' }),
      }),
    );
  });

  it('replaces a stored file version safely while preserving historical object references', async () => {
    (prisma.storedObject.findUnique as jest.Mock)
      .mockResolvedValueOnce({ id: 'old-1', version: 1, isDeleted: false, uploadedByUserId: 'adm-1' })
      .mockResolvedValueOnce({ id: 'new-2', version: 1, isDeleted: false, uploadedByUserId: 'adm-1' });
    (prisma.storedObject.update as jest.Mock).mockResolvedValue({});

    const res = await request(app)
      .post('/api/v1/files/old-1/replace')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ replacementObjectId: 'new-2' });

    expect(res.status).toBe(200);
    expect(res.body.data.version).toBe(2);
    expect(prisma.storedObject.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'old-1' },
        data: expect.objectContaining({ replacedByObjectId: 'new-2', visibility: 'ARCHIVED' }),
      }),
    );
  });

  it('returns detailed Admin monthly report with trends and approval counts', async () => {
    (prisma.student.count as jest.Mock)
      .mockResolvedValueOnce(100) // total
      .mockResolvedValueOnce(92) // active
      .mockResolvedValueOnce(3); // suspended
    (prisma.teacher.count as jest.Mock).mockResolvedValue(8);
    (prisma.learningMaterial.count as jest.Mock).mockResolvedValue(14);
    (prisma.examination.findMany as jest.Mock).mockResolvedValue([
      { id: 'ex-1', approvalStatus: 'PUBLISHED', totalMarks: 100, gradeId: 'g10', subjectId: 'math' },
    ]);
    (prisma.assignment.findMany as jest.Mock).mockResolvedValue([
      { id: 'asg-1', approvalStatus: 'PENDING_APPROVAL', maxMarks: 50, gradeId: 'g10', subjectId: 'math' },
    ]);
    (prisma.examAttempt.findMany as jest.Mock)
      .mockResolvedValueOnce([{ totalMarks: 80, examination: { totalMarks: 100, gradeId: 'g10', subjectId: 'math' } }])
      .mockResolvedValueOnce([{ totalMarks: 70, examination: { totalMarks: 100 } }]);
    (prisma.attendanceRecord.findMany as jest.Mock).mockResolvedValue([
      { status: 'PRESENT' },
      { status: 'ABSENT' },
    ]);
    (prisma.grade.findMany as jest.Mock).mockResolvedValue([
      { id: 'g10', code: 'G10', nameEn: 'Grade 10', _count: { students: 40 } },
    ]);

    const res = await request(app)
      .get('/api/v1/reports/monthly-detailed?year=2026&month=12')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(200);
    expect(res.body.data.students.total).toBe(100);
    expect(res.body.data.students.inactive).toBe(8);
    expect(res.body.data.students.suspended).toBe(3);
    expect(res.body.data.performance.averagePercentage).toBe(80);
    expect(res.body.data.performance.previousAveragePercentage).toBe(70);
    expect(res.body.data.performance.trendDelta).toBe(10);
    expect(res.body.data.assessments.approvalCounts.PENDING_APPROVAL).toBe(1);
    expect(res.body.data.assessments.approvalCounts.PUBLISHED).toBe(1);
    expect(res.body.data.attendance.rate).toBe(50);
  });
});
