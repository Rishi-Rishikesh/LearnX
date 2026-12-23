import request from 'supertest';
import {
  ProfileChangeRequestStatus,
  ProfileChangeRequestType,
  RegistrationApplicationStatus,
  UserAccountStatus,
  UserRole,
} from '@prisma/client';
import { createApp } from '../../src/app';
import { prisma } from '../../src/config/prisma';
import { signAccessToken } from '../../src/utils/jwt';

const mockTx: any = {
  user: { update: jest.fn(), findMany: jest.fn() },
  student: { update: jest.fn(), findUniqueOrThrow: jest.fn() },
  studentSubject: { updateMany: jest.fn(), upsert: jest.fn(), findMany: jest.fn() },
  studentEnrollmentHistory: { create: jest.fn() },
  teacherAssignment: { deleteMany: jest.fn(), create: jest.fn() },
  registrationApplication: { update: jest.fn() },
  registrationApplicationEvent: { create: jest.fn() },
  blockedEmail: { upsert: jest.fn(), update: jest.fn() },
  blockedEmailEvent: { create: jest.fn() },
  profileChangeRequest: { update: jest.fn() },
};

jest.mock('../../src/config/prisma', () => ({
  prisma: {
    $queryRaw: jest.fn().mockResolvedValue([1]),
    $transaction: jest.fn(async (arg: any) => {
      if (typeof arg === 'function') return arg(mockTx);
      return Promise.all(arg);
    }),
    user: {
      findUnique: jest.fn(),
      findUniqueOrThrow: jest.fn(),
      findMany: jest.fn(),
      update: jest.fn(),
    },
    student: { findUnique: jest.fn(), update: jest.fn() },
    teacher: { findUnique: jest.fn(), update: jest.fn() },
    grade: { findUnique: jest.fn() },
    gradeSubject: { findMany: jest.fn() },
    registrationApplication: {
      findMany: jest.fn(),
      findUnique: jest.fn(),
      count: jest.fn(),
      update: jest.fn(),
    },
    blockedEmail: {
      findUnique: jest.fn(),
      findMany: jest.fn(),
      count: jest.fn(),
    },
    profileChangeRequest: {
      create: jest.fn(),
      findMany: jest.fn(),
      findUnique: jest.fn(),
      update: jest.fn(),
    },
    adminUserChangeLog: { createMany: jest.fn(), findMany: jest.fn() },
    refreshToken: { updateMany: jest.fn() },
    notificationPreference: { findMany: jest.fn() },
    notification: { createMany: jest.fn() },
    auditLog: { create: jest.fn() },
  },
}));

describe('Phase A3 — Admin Registration Approval/Rejection, Email Block/Unblock, Change Requests & Field Audit', () => {
  const app = createApp();
  const adminToken = signAccessToken({ sub: 'adm-1', role: UserRole.ADMIN });
  const studentToken = signAccessToken({ sub: 'stu-usr-1', role: UserRole.STUDENT });

  beforeEach(() => {
    jest.clearAllMocks();
    (prisma.notificationPreference.findMany as jest.Mock).mockResolvedValue([]);
    (prisma.notification.createMany as jest.Mock).mockResolvedValue({ count: 1 });
    (prisma.adminUserChangeLog.createMany as jest.Mock).mockResolvedValue({ count: 1 });
    (prisma.refreshToken.updateMany as jest.Mock).mockResolvedValue({ count: 1 });
    (prisma.auditLog.create as jest.Mock).mockResolvedValue({});
    (prisma.blockedEmail.findUnique as jest.Mock).mockResolvedValue(null);
    (prisma.user.findMany as jest.Mock).mockResolvedValue([]);
  });

  const mockAdminAuth = () => {
    (prisma.user.findUnique as jest.Mock).mockResolvedValue({
      id: 'adm-1',
      username: 'admin.selva',
      fullName: 'Selva Principal',
      role: UserRole.ADMIN,
      preferredLanguage: 'EN',
      accountStatus: UserAccountStatus.ACTIVE,
      isActive: true,
      student: null,
      teacher: null,
      administrator: { id: 'a-1' },
    });
  };

  const mockStudentAuth = () => {
    (prisma.user.findUnique as jest.Mock).mockResolvedValue({
      id: 'stu-usr-1',
      username: 'student.kavin',
      fullName: 'Kavin Raj',
      role: UserRole.STUDENT,
      preferredLanguage: 'EN',
      accountStatus: UserAccountStatus.ACTIVE,
      isActive: true,
      student: { id: 'stu-1', gradeId: 'g-10', studentSubjects: [{ gradeId: 'g-10', subjectId: 'sub-math' }] },
      teacher: null,
      administrator: null,
    });
  };

  it('1. prevents non-Admin access, blocks approving unverified Teacher, and approves verified applicant with notification + audit log', async () => {
    // Student attempting Admin registration list -> 403
    mockStudentAuth();
    const forbidRes = await request(app)
      .get('/api/v1/users/registrations')
      .set('Authorization', `Bearer ${studentToken}`);
    expect(forbidRes.status).toBe(403);

    // Unverified Teacher cannot be approved -> 400 TEACHER_EMAIL_UNVERIFIED
    mockAdminAuth();
    (prisma.registrationApplication.findUnique as jest.Mock).mockResolvedValueOnce({
      id: 'app-tch-1',
      userId: 'tch-usr-1',
      role: UserRole.TEACHER,
      status: RegistrationApplicationStatus.PENDING_EMAIL_VERIFICATION,
      resubmissionCount: 0,
      user: {
        id: 'tch-usr-1',
        email: 'tch@school.lk',
        emailVerifiedAt: null,
        accountStatus: UserAccountStatus.PENDING_EMAIL_VERIFICATION,
      },
    });

    const unverifiedRes = await request(app)
      .post('/api/v1/users/registrations/app-tch-1/approve')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ comment: 'Looks good' });
    expect(unverifiedRes.status).toBe(400);
    expect(unverifiedRes.body.error.code).toBe('TEACHER_EMAIL_UNVERIFIED');

    // Verified Teacher -> approved -> ACTIVE + notified + AdminUserChangeLog recorded
    (prisma.registrationApplication.findUnique as jest.Mock).mockResolvedValueOnce({
      id: 'app-tch-1',
      userId: 'tch-usr-1',
      role: UserRole.TEACHER,
      status: RegistrationApplicationStatus.PENDING_ADMIN_APPROVAL,
      resubmissionCount: 0,
      user: {
        id: 'tch-usr-1',
        email: 'tch@school.lk',
        emailVerifiedAt: new Date(),
        accountStatus: UserAccountStatus.PENDING_ADMIN_APPROVAL,
      },
    });
    mockTx.registrationApplication.update.mockResolvedValue({
      id: 'app-tch-1',
      status: RegistrationApplicationStatus.APPROVED,
    });

    const okRes = await request(app)
      .post('/api/v1/users/registrations/app-tch-1/approve')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ comment: 'Welcome aboard' });
    expect(okRes.status).toBe(200);
    expect(mockTx.user.update).toHaveBeenCalledWith({
      where: { id: 'tch-usr-1' },
      data: { accountStatus: UserAccountStatus.ACTIVE, isActive: true },
    });
    expect(prisma.notification.createMany).toHaveBeenCalled();
    expect(prisma.adminUserChangeLog.createMany).toHaveBeenCalled();
  });

  it('2. rejects application with reason, locks after 3 resubmissions, and handles email block/unblock with immutable history', async () => {
    mockAdminAuth();
    (prisma.registrationApplication.findUnique as jest.Mock).mockResolvedValueOnce({
      id: 'app-stu-3',
      userId: 'stu-usr-3',
      role: UserRole.STUDENT,
      status: RegistrationApplicationStatus.PENDING_ADMIN_APPROVAL,
      resubmissionCount: 3,
      maxResubmissions: 3,
      user: {
        id: 'stu-usr-3',
        email: null,
        accountStatus: UserAccountStatus.PENDING_ADMIN_APPROVAL,
      },
    });
    mockTx.registrationApplication.update.mockImplementation(async ({ data }: any) => ({
      id: 'app-stu-3',
      ...data,
    }));

    const rejRes = await request(app)
      .post('/api/v1/users/registrations/app-stu-3/reject')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reason: 'Invalid guardian contact number', fieldsToCorrect: ['guardianPhone'] });

    expect(rejRes.status).toBe(200);
    expect(rejRes.body.data.status).toBe(RegistrationApplicationStatus.LOCKED_MAX_RESUBMISSIONS);
    expect(rejRes.body.data.isLockedAfterMax).toBe(true);

    // Email block revokes sessions & logs BlockedEmailEvent
    (prisma.user.findMany as jest.Mock).mockResolvedValueOnce([
      {
        id: 'bad-usr-1',
        role: UserRole.TEACHER,
        email: 'bad@example.com',
        accountStatus: UserAccountStatus.ACTIVE,
        registrationApplication: null,
      },
    ]);
    mockTx.blockedEmail.upsert.mockResolvedValue({
      id: 'blk-99',
      emailNormalized: 'bad@example.com',
      isBlocked: true,
    });

    const blockRes = await request(app)
      .post('/api/v1/users/email-blocks')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ email: 'Bad@Example.com', reason: 'Repeated fraudulent documents' });
    expect(blockRes.status).toBe(201);
    expect(mockTx.blockedEmailEvent.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ action: 'BLOCKED', adminUserId: 'adm-1' }),
      }),
    );
    expect(prisma.refreshToken.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { userId: 'bad-usr-1', revokedAt: null } }),
    );

    // Unblock preserves record & appends UNBLOCKED event
    (prisma.blockedEmail.findUnique as jest.Mock).mockResolvedValueOnce({
      id: 'blk-99',
      emailNormalized: 'bad@example.com',
      isBlocked: true,
    });
    mockTx.blockedEmail.update.mockResolvedValue({
      id: 'blk-99',
      emailNormalized: 'bad@example.com',
      isBlocked: false,
    });
    mockTx.user.findMany.mockResolvedValueOnce([]);

    const unblockRes = await request(app)
      .post('/api/v1/users/email-blocks/blk-99/unblock')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reason: 'Identity verified in person' });
    expect(unblockRes.status).toBe(200);
    expect(unblockRes.body.data.isBlocked).toBe(false);
    expect(mockTx.blockedEmailEvent.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ action: 'UNBLOCKED', adminUserId: 'adm-1' }),
      }),
    );
  });

  it('3. revokes active sessions immediately on account suspension and notifies user with Admin attribution', async () => {
    mockAdminAuth();
    (prisma.user.findUnique as jest.Mock)
      .mockResolvedValueOnce({
        id: 'adm-1',
        username: 'admin.selva',
        fullName: 'Selva Principal',
        role: UserRole.ADMIN,
        preferredLanguage: 'EN',
        accountStatus: UserAccountStatus.ACTIVE,
        isActive: true,
        administrator: { id: 'a-1' },
      })
      .mockResolvedValueOnce({
        id: 'stu-usr-1',
        email: 'kavin@example.com',
        accountStatus: UserAccountStatus.ACTIVE,
        isActive: true,
      });

    const suspendRes = await request(app)
      .patch('/api/v1/users/stu-usr-1/account-status')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'SUSPENDED', reason: 'Disciplinary review' });

    expect(suspendRes.status).toBe(200);
    expect(suspendRes.body.data.accountStatus).toBe(UserAccountStatus.SUSPENDED);
    expect(prisma.refreshToken.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { userId: 'stu-usr-1', revokedAt: null } }),
    );
    expect(prisma.notification.createMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: [
          expect.objectContaining({
            recipientUserId: 'stu-usr-1',
            titleEn: 'Account Suspended',
            bodyEn: expect.stringContaining('Selva Principal (Selva Education Centre Administration)'),
          }),
        ],
      }),
    );
  });

  it('4. queues Student academic change request without mutating assignments until Admin approves', async () => {
    mockStudentAuth();
    (prisma.user.findUniqueOrThrow as jest.Mock).mockResolvedValue({
      id: 'stu-usr-1',
      username: 'student.kavin',
      fullName: 'Kavin Raj',
      role: UserRole.STUDENT,
      preferredLanguage: 'EN',
      accountStatus: UserAccountStatus.ACTIVE,
      isActive: true,
      createdAt: new Date(),
      student: {
        id: 'stu-1',
        admissionNumber: 'SEC-STU-2026-0001',
        gradeId: 'g-10',
        grade: { id: 'g-10', code: 'GRADE_10', nameEn: 'Grade 10', nameTa: 'தரம் 10' },
        studentSubjects: [
          { gradeId: 'g-10', subject: { id: 'sub-math', code: 'MATH', nameEn: 'Mathematics', nameTa: 'கணிதம்' } },
        ],
      },
      teacher: null,
      administrator: null,
    });
    (prisma.profileChangeRequest.create as jest.Mock).mockImplementation(async ({ data }: any) => ({
      id: 'cr-1',
      status: ProfileChangeRequestStatus.PENDING,
      ...data,
    }));
    (prisma.user.findMany as jest.Mock).mockResolvedValue([{ id: 'adm-1' }]);

    const reqRes = await request(app)
      .post('/api/v1/profile/me/change-requests')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({
        requestType: ProfileChangeRequestType.STUDENT_SUBJECT_CHANGE,
        subjectIds: ['sub-math', 'sub-sci'],
        reason: 'Joining Grade 10 Science class this term',
      });

    expect(reqRes.status).toBe(201);
    expect(reqRes.body.data.status).toBe(ProfileChangeRequestStatus.PENDING);
    // Assignments MUST NOT be touched on submission
    expect(mockTx.studentSubject.upsert).not.toHaveBeenCalled();

    // Admin approves -> atomically updates StudentSubject & notifies Student
    mockAdminAuth();
    (prisma.profileChangeRequest.findUnique as jest.Mock)
      .mockResolvedValueOnce({
        id: 'cr-1',
        userId: 'stu-usr-1',
        role: UserRole.STUDENT,
        requestType: ProfileChangeRequestType.STUDENT_SUBJECT_CHANGE,
        requestedValuesJson: { subjectIds: ['sub-math', 'sub-sci'] },
        status: ProfileChangeRequestStatus.PENDING,
        user: {
          id: 'stu-usr-1',
          role: UserRole.STUDENT,
          student: {
            id: 'stu-1',
            gradeId: 'g-10',
            grade: { id: 'g-10', nameEn: 'Grade 10' },
            studentSubjects: [{ subjectId: 'sub-math', subject: { nameEn: 'Mathematics' } }],
          },
          teacher: null,
        },
      })
      .mockResolvedValueOnce({
        id: 'cr-1',
        status: ProfileChangeRequestStatus.APPROVED,
      });
    (prisma.gradeSubject.findMany as jest.Mock).mockResolvedValue([
      { gradeId: 'g-10', subjectId: 'sub-math', subject: { nameEn: 'Mathematics' } },
      { gradeId: 'g-10', subjectId: 'sub-sci', subject: { nameEn: 'Science' } },
    ]);
    (prisma.grade.findUnique as jest.Mock).mockResolvedValue({ id: 'g-10', nameEn: 'Grade 10' });

    const decideRes = await request(app)
      .post('/api/v1/users/change-requests/cr-1/decision')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ decision: 'APPROVE', comment: 'Enrolled in Science batch' });

    expect(decideRes.status).toBe(200);
    expect(mockTx.studentSubject.upsert).toHaveBeenCalledTimes(2);
    expect(prisma.adminUserChangeLog.createMany).toHaveBeenCalled();
  });
});
