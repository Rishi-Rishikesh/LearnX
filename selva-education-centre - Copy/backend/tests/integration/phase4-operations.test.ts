import request from 'supertest';
import { DayOfWeek, FeeStatus, UserRole } from '@prisma/client';
import { createApp } from '../../src/app';
import { signAccessToken } from '../../src/utils/jwt';
import { prisma } from '../../src/config/prisma';

const mockTx = {
  attendanceRecord: { findUnique: jest.fn(), upsert: jest.fn() },
  attendanceCorrection: { create: jest.fn() },
  feeRecord: { findUnique: jest.fn(), update: jest.fn() },
  feePayment: { create: jest.fn(), aggregate: jest.fn() },
};

jest.mock('../../src/config/prisma', () => ({
  prisma: {
    $queryRaw: jest.fn().mockResolvedValue([1]),
    $transaction: jest.fn(async (cb: (tx: typeof mockTx) => unknown) => cb(mockTx)),
    user: { findUnique: jest.fn() },
    timetableEntry: { findFirst: jest.fn(), create: jest.fn() },
    feeRecord: { findUnique: jest.fn() },
    notificationPreference: { upsert: jest.fn() },
    auditLog: { create: jest.fn() },
  },
}));

describe('Phase 4 Core Operations Integration', () => {
  const app = createApp();

  const adminToken = signAccessToken({ sub: 'admin-1', role: UserRole.ADMIN });
  const studentToken = signAccessToken({ sub: 'stu-user-1', role: UserRole.STUDENT });

  beforeEach(() => {
    jest.clearAllMocks();
    (prisma.auditLog.create as jest.Mock).mockResolvedValue({});
  });

  const mockAdminUser = () => {
    (prisma.user.findUnique as jest.Mock).mockResolvedValue({
      id: 'admin-1',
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

  const mockStudentUser = (studentId = 'stu-1') => {
    (prisma.user.findUnique as jest.Mock).mockResolvedValue({
      id: 'stu-user-1',
      username: 'student.arun',
      fullName: 'Arun Prakash',
      role: UserRole.STUDENT,
      preferredLanguage: 'EN',
      isActive: true,
      student: { id: studentId, gradeId: 'grade-10' },
      teacher: null,
      administrator: null,
    });
  };

  it('POST /api/v1/timetable rejects endTime <= startTime with 400', async () => {
    mockAdminUser();
    const res = await request(app)
      .post('/api/v1/timetable')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        gradeId: 'grade-10',
        subjectId: 'sub-math',
        teacherId: 'tch-1',
        dayOfWeek: DayOfWeek.MONDAY,
        startTime: '10:00',
        endTime: '09:30',
      });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('POST /api/v1/timetable returns 409 SCHEDULE_CONFLICT on overlapping teacher/grade slot', async () => {
    mockAdminUser();
    (prisma.timetableEntry.findFirst as jest.Mock).mockResolvedValue({
      id: 'tt-existing',
      teacherId: 'tch-1',
      gradeId: 'grade-9',
      startTime: '09:00',
      endTime: '10:00',
    });

    const res = await request(app)
      .post('/api/v1/timetable')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        gradeId: 'grade-10',
        subjectId: 'sub-math',
        teacherId: 'tch-1',
        dayOfWeek: DayOfWeek.MONDAY,
        startTime: '09:30',
        endTime: '10:30',
      });

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('SCHEDULE_CONFLICT');
    expect(res.body.error.details.reason).toBe('teacher');
  });

  it('POST /api/v1/fees/:id/payments recalculates paidAmount and sets PAID status', async () => {
    mockAdminUser();
    mockTx.feeRecord.findUnique.mockResolvedValue({ id: 'fee-1', amount: 5000, paidAmount: 2000, paidAt: null });
    mockTx.feePayment.create.mockResolvedValue({ id: 'pay-1', amount: 3000, receiptNumber: 'SEC-RCP-TEST-123' });
    mockTx.feePayment.aggregate.mockResolvedValue({ _sum: { amount: 5000 } });
    mockTx.feeRecord.update.mockResolvedValue({
      id: 'fee-1',
      amount: 5000,
      paidAmount: 5000,
      status: FeeStatus.PAID,
      payments: [{ id: 'pay-1', amount: 3000 }],
    });

    const res = await request(app)
      .post('/api/v1/fees/fee-1/payments')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ amount: 3000, paidOn: '2026-12-21', method: 'CASH' });

    expect(res.status).toBe(201);
    expect(mockTx.feeRecord.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ paidAmount: 5000, status: FeeStatus.PAID }),
      }),
    );
  });

  it('GET /api/v1/fees/:id/receipt forbids student from viewing another student receipt', async () => {
    mockStudentUser('stu-1');
    (prisma.feeRecord.findUnique as jest.Mock).mockResolvedValue({
      id: 'fee-other',
      studentId: 'stu-2',
      amount: 5000,
      paidAmount: 0,
      payments: [],
    });

    const res = await request(app)
      .get('/api/v1/fees/fee-other/receipt')
      .set('Authorization', `Bearer ${studentToken}`);

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
  });

  it('POST /api/v1/attendance/bulk records AttendanceCorrection when status changes', async () => {
    mockAdminUser();
    mockTx.attendanceRecord.findUnique.mockResolvedValue({ id: 'att-1', status: 'ABSENT' });
    mockTx.attendanceRecord.upsert.mockResolvedValue({ id: 'att-1', status: 'PRESENT' });
    mockTx.attendanceCorrection.create.mockResolvedValue({ id: 'corr-1' });

    const res = await request(app)
      .post('/api/v1/attendance/bulk')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        gradeId: 'grade-10',
        date: '2026-12-21',
        records: [{ studentId: 'stu-1', status: 'PRESENT', remarks: 'Verified late arrival' }],
      });

    expect(res.status).toBe(201);
    expect(mockTx.attendanceCorrection.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          attendanceRecordId: 'att-1',
          oldStatus: 'ABSENT',
          newStatus: 'PRESENT',
          reason: 'Verified late arrival',
        }),
      }),
    );
  });

  it('GET /api/v1/settings/notification-preferences returns user preferences', async () => {
    mockStudentUser('stu-1');
    (prisma.notificationPreference.upsert as jest.Mock).mockResolvedValue({
      userId: 'stu-user-1',
      announcements: true,
      materials: true,
      exams: true,
      assignments: true,
      results: true,
      timetable: true,
      attendance: true,
      pushEnabled: true,
    });

    const res = await request(app)
      .get('/api/v1/settings/notification-preferences')
      .set('Authorization', `Bearer ${studentToken}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.pushEnabled).toBe(true);
  });
});
