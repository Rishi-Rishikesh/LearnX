import request from 'supertest';
import {
  ContentLanguage,
  RegistrationApplicationStatus,
  UserAccountStatus,
  UserRole,
} from '@prisma/client';
import { createApp } from '../../src/app';
import { prisma } from '../../src/config/prisma';
import { hashPassword } from '../../src/utils/password';
import { hashOtpCode } from '../../src/modules/auth/emailVerification.service';

const mockTx: any = {
  user: { findMany: jest.fn(), create: jest.fn(), update: jest.fn() },
  student: { count: jest.fn(), update: jest.fn() },
  studentSubject: { create: jest.fn(), updateMany: jest.fn(), upsert: jest.fn() },
  teacher: { count: jest.fn(), update: jest.fn() },
  teacherAssignment: { create: jest.fn(), findMany: jest.fn(), deleteMany: jest.fn() },
  gradeSubject: { findMany: jest.fn() },
  registrationApplication: { create: jest.fn(), update: jest.fn() },
  registrationApplicationEvent: { create: jest.fn() },
  emailVerificationToken: { update: jest.fn(), updateMany: jest.fn(), create: jest.fn() },
  refreshToken: { create: jest.fn(), update: jest.fn() },
};

jest.mock('../../src/config/prisma', () => ({
  prisma: {
    $queryRaw: jest.fn().mockResolvedValue([1]),
    $transaction: jest.fn(async (arg: any) => {
      if (typeof arg === 'function') return arg(mockTx);
      return Promise.all(arg);
    }),
    user: { findUnique: jest.fn(), findFirst: jest.fn(), findMany: jest.fn(), update: jest.fn() },
    grade: { findUnique: jest.fn(), findMany: jest.fn() },
    subject: { findMany: jest.fn() },
    gradeSubject: { findMany: jest.fn() },
    academicYear: { findMany: jest.fn() },
    institutionSetting: { findUnique: jest.fn() },
    blockedEmail: { findUnique: jest.fn() },
    registrationApplication: { findUnique: jest.fn(), update: jest.fn() },
    emailVerificationToken: {
      findFirst: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
      create: jest.fn(),
    },
    notificationPreference: { findMany: jest.fn() },
    notification: { createMany: jest.fn() },
    auditLog: { create: jest.fn() },
  },
}));

describe('Phase A2 — Student (4-Step) & Teacher (3-Step) Registration, Email OTP, Login Gates & Resubmissions', () => {
  const app = createApp();

  beforeEach(() => {
    jest.clearAllMocks();
    (prisma.blockedEmail.findUnique as jest.Mock).mockResolvedValue(null);
    (prisma.notificationPreference.findMany as jest.Mock).mockResolvedValue([]);
    (prisma.notification.createMany as jest.Mock).mockResolvedValue({ count: 1 });
    (prisma.user.findMany as jest.Mock).mockResolvedValue([{ id: 'adm-1' }]);
    (prisma.auditLog.create as jest.Mock).mockResolvedValue({});
    (prisma.institutionSetting.findUnique as jest.Mock).mockResolvedValue({
      institutionNameEn: 'Selva Education Centre',
      institutionNameTa: 'செல்வா கல்வி நிலையம்',
      contactEmail: 'info@selvaeducation.lk',
      contactPhone: '+94771234567',
    });
    mockTx.user.findMany.mockResolvedValue([]);
    mockTx.student.count.mockResolvedValue(12);
    mockTx.teacher.count.mockResolvedValue(4);
    mockTx.registrationApplicationEvent.create.mockResolvedValue({ id: 'evt-1' });
  });

  it('1. exposes public registration options (O/L & A/L classification) and live username availability', async () => {
    (prisma.grade.findMany as jest.Mock).mockResolvedValue([
      {
        id: 'g-10',
        code: 'GRADE_10',
        nameEn: 'Grade 10',
        nameTa: 'தரம் 10',
        levelOrder: 10,
        gradeSubjects: [{ subject: { id: 'sub-math', code: 'MATH', nameEn: 'Mathematics', nameTa: 'கணிதம்' } }],
      },
      {
        id: 'g-al',
        code: 'GCE_AL',
        nameEn: 'GCE A/L',
        nameTa: 'உயர்தரம்',
        levelOrder: 12,
        gradeSubjects: [{ subject: { id: 'sub-math', code: 'MATH', nameEn: 'Mathematics', nameTa: 'கணிதம்' } }],
      },
    ]);
    (prisma.subject.findMany as jest.Mock).mockResolvedValue([
      { id: 'sub-math', code: 'MATH', nameEn: 'Mathematics', nameTa: 'கணிதம்' },
    ]);
    (prisma.academicYear.findMany as jest.Mock).mockResolvedValue([
      { id: 'ay-2026', name: '2026', isCurrent: true },
    ]);

    const optRes = await request(app).get('/api/v1/auth/registration-options');
    expect(optRes.status).toBe(200);
    expect(optRes.body.data.grades[0].educationLevel).toBe('SECONDARY_OL');
    expect(optRes.body.data.grades[1].educationLevel).toBe('ADVANCED_AL');

    (prisma.user.findUnique as jest.Mock).mockResolvedValueOnce(null);
    const freeRes = await request(app).get('/api/v1/auth/check-username?username=kavin.2026');
    expect(freeRes.status).toBe(200);
    expect(freeRes.body.data.available).toBe(true);

    (prisma.user.findUnique as jest.Mock).mockResolvedValueOnce({
      id: 'u-existing',
      username: 'kavin.2026',
      accountStatus: UserAccountStatus.ACTIVE,
      registrationApplication: null,
    });
    const takenRes = await request(app).get('/api/v1/auth/check-username?username=kavin.2026');
    expect(takenRes.body.data.available).toBe(false);
  });

  it('2. registers a 4-step Student (no email OTP), sets PENDING_ADMIN_APPROVAL, notifies Admin, and issues zero app tokens', async () => {
    (prisma.grade.findUnique as jest.Mock).mockResolvedValue({
      id: 'g-10',
      nameEn: 'Grade 10',
      nameTa: 'தரம் 10',
      isActive: true,
    });
    (prisma.gradeSubject.findMany as jest.Mock).mockResolvedValue([
      { subjectId: 'sub-math' },
      { subjectId: 'sub-sci' },
    ]);
    mockTx.user.create.mockImplementation(async ({ data }: any) => ({
      id: 'stu-usr-1',
      ...data,
      student: { id: 'stu-1', ...data.student.create },
    }));
    mockTx.registrationApplication.create.mockResolvedValue({
      id: 'app-stu-1',
      status: RegistrationApplicationStatus.PENDING_ADMIN_APPROVAL,
    });

    const res = await request(app)
      .post('/api/v1/auth/register/student')
      .send({
        firstName: 'Kavin',
        lastName: 'Raj',
        dateOfBirth: '2011-05-14',
        address: '42 Temple Road, Jaffna',
        schoolName: 'Jaffna Hindu College',
        gender: 'MALE',
        cityTown: 'Jaffna',
        phone: '0771112233',
        gradeId: 'g-10',
        subjectIds: ['sub-math', 'sub-sci'],
        learningLanguage: ContentLanguage.BOTH,
        hasSiblings: true,
        siblings: [
          {
            fullName: 'Meera Raj',
            gradeName: 'Grade 8',
            subjects: ['Mathematics'],
            relationship: 'Sister',
          },
        ],
        guardianName: 'Rajendran',
        guardianRelationship: 'FATHER',
        guardianPhone: '0779998877',
        emergencyContactName: 'Lakshmi Rajendran',
        emergencyContactPhone: '0774445566',
        guardianConsentAccepted: true,
        username: 'kavin.raj',
        password: 'Strong@Password1',
        confirmPassword: 'Strong@Password1',
      });

    expect(res.status).toBe(201);
    expect(res.body.data.accountStatus).toBe(UserAccountStatus.PENDING_ADMIN_APPROVAL);
    expect(res.body.data.requiresEmailVerification).toBe(false);
    expect(res.body.data.applicationToken).toBeTruthy();
    expect(res.body.data.accessToken).toBeUndefined();
    expect(res.body.data.refreshToken).toBeUndefined();
    expect(prisma.notification.createMany).toHaveBeenCalledTimes(1);
  });

  it('3. registers a 3-step Teacher (enforcing School Name for SCHOOL_TEACHER), requires email OTP verification, and moves to PENDING_ADMIN_APPROVAL (NOT active!)', async () => {
    // Missing schoolName when teacherType is SCHOOL_TEACHER -> 400
    const badRes = await request(app)
      .post('/api/v1/auth/register/teacher')
      .send({
        firstName: 'Nimalan',
        lastName: 'Perera',
        email: 'nimalan@school.lk',
        address: '15 Main Street, Colombo',
        phone: '0772223344',
        teacherType: 'SCHOOL_TEACHER',
        employmentStatus: 'FULL_TIME',
        subjectIds: ['sub-math'],
        educationLevels: ['SECONDARY_OL'],
        gradeIds: ['g-10'],
        teachingExperience: 'YEARS_4_TO_6',
        username: 'nimalan.t',
        password: 'Teacher@Password1',
        confirmPassword: 'Teacher@Password1',
      });
    expect(badRes.status).toBe(400);

    (prisma.grade.findMany as jest.Mock).mockResolvedValue([
      { id: 'g-10', code: 'GRADE_10', nameEn: 'Grade 10', levelOrder: 10, isActive: true },
    ]);
    (prisma.subject.findMany as jest.Mock).mockResolvedValue([{ id: 'sub-math', isActive: true }]);
    (prisma.gradeSubject.findMany as jest.Mock).mockResolvedValue([
      { gradeId: 'g-10', subjectId: 'sub-math' },
    ]);
    mockTx.user.create.mockImplementation(async ({ data }: any) => ({
      id: 'tch-usr-1',
      ...data,
      teacher: { id: 'tch-1', ...data.teacher.create },
    }));
    mockTx.registrationApplication.create.mockResolvedValue({
      id: 'app-tch-1',
      status: RegistrationApplicationStatus.PENDING_EMAIL_VERIFICATION,
    });
    (prisma.emailVerificationToken.updateMany as jest.Mock).mockResolvedValue({ count: 0 });
    (prisma.emailVerificationToken.create as jest.Mock).mockResolvedValue({ id: 'otp-1' });

    const okRes = await request(app)
      .post('/api/v1/auth/register/teacher')
      .send({
        firstName: 'Nimalan',
        lastName: 'Perera',
        email: 'nimalan@school.lk',
        address: '15 Main Street, Colombo',
        phone: '0772223344',
        teacherType: 'SCHOOL_TEACHER',
        schoolName: 'Royal College',
        employmentStatus: 'FULL_TIME',
        subjectIds: ['sub-math'],
        educationLevels: ['SECONDARY_OL'],
        gradeIds: ['g-10'],
        teachingExperience: 'YEARS_4_TO_6',
        monthlySalaryScale: 'LKR 85,000',
        username: 'nimalan.t',
        password: 'Teacher@Password1',
        confirmPassword: 'Teacher@Password1',
      });

    expect(okRes.status).toBe(201);
    expect(okRes.body.data.accountStatus).toBe(UserAccountStatus.PENDING_EMAIL_VERIFICATION);
    expect(okRes.body.data.requiresEmailVerification).toBe(true);
    const appToken = okRes.body.data.applicationToken;

    // Verify monthlySalaryScale is stripped from applicant status endpoint
    (prisma.user.findUnique as jest.Mock).mockResolvedValueOnce({
      id: 'tch-usr-1',
      username: 'nimalan.t',
      email: 'nimalan@school.lk',
      fullName: 'Nimalan Perera',
      role: UserRole.TEACHER,
      accountStatus: UserAccountStatus.PENDING_EMAIL_VERIFICATION,
      emailVerifiedAt: null,
      registrationApplication: {
        id: 'app-tch-1',
        status: RegistrationApplicationStatus.PENDING_EMAIL_VERIFICATION,
        resubmissionCount: 0,
        maxResubmissions: 3,
        isLockedAfterMax: false,
        events: [],
      },
      student: null,
      teacher: {
        id: 'tch-1',
        teacherType: 'SCHOOL_TEACHER',
        monthlySalaryScale: 'LKR 85,000',
        teacherAssignments: [],
      },
    });
    const statusRes = await request(app)
      .get('/api/v1/auth/application/status')
      .set('Authorization', `Bearer ${appToken}`);
    expect(statusRes.status).toBe(200);
    expect(statusRes.body.data.applicant.teacher.monthlySalaryScale).toBeUndefined();

    // Verify OTP -> moves strictly to PENDING_ADMIN_APPROVAL (isActive remains false!)
    (prisma.user.findUnique as jest.Mock).mockResolvedValueOnce({
      id: 'tch-usr-1',
      fullName: 'Nimalan Perera',
      email: 'nimalan@school.lk',
      accountStatus: UserAccountStatus.PENDING_EMAIL_VERIFICATION,
      emailVerifiedAt: null,
      registrationApplication: {
        id: 'app-tch-1',
        resubmissionCount: 0,
      },
    });
    (prisma.emailVerificationToken.findFirst as jest.Mock).mockResolvedValue({
      id: 'otp-1',
      userId: 'tch-usr-1',
      otpHash: hashOtpCode('482915'),
      expiresAt: new Date(Date.now() + 10 * 60_000),
      attemptCount: 0,
      consumedAt: null,
    });

    const verifyRes = await request(app)
      .post('/api/v1/auth/verify-email')
      .set('Authorization', `Bearer ${appToken}`)
      .send({ otp: '482915' });

    expect(verifyRes.status).toBe(200);
    expect(verifyRes.body.data.accountStatus).toBe(UserAccountStatus.PENDING_ADMIN_APPROVAL);
    expect(mockTx.user.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          accountStatus: UserAccountStatus.PENDING_ADMIN_APPROVAL,
          isActive: false,
        }),
      }),
    );
  });

  it('4. blocks registration with a blocked email (403 EMAIL_BLOCKED)', async () => {
    (prisma.blockedEmail.findUnique as jest.Mock).mockResolvedValue({
      id: 'blk-1',
      emailNormalized: 'banned@spam.com',
      isBlocked: true,
    });

    const res = await request(app)
      .post('/api/v1/auth/register/teacher')
      .send({
        firstName: 'Spam',
        lastName: 'User',
        email: 'Banned@Spam.com',
        address: '123 Fake Rd',
        phone: '0770000000',
        teacherType: 'PRIVATE_TUTOR',
        employmentStatus: 'PART_TIME',
        subjectIds: ['sub-math'],
        educationLevels: ['SECONDARY_OL'],
        gradeIds: ['g-10'],
        teachingExperience: 'LESS_THAN_1_YEAR',
        username: 'spam.user',
        password: 'Teacher@Password1',
        confirmPassword: 'Teacher@Password1',
      });

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('EMAIL_BLOCKED');
  });

  it('5. returns structured 403 status codes on login for non-ACTIVE accounts and enforces the 3-resubmission limit', async () => {
    const pwdHash = await hashPassword('Strong@Password1');

    // Login while PENDING_ADMIN_APPROVAL -> 403 ACCOUNT_PENDING_APPROVAL + scoped applicationToken, NO accessToken
    (prisma.user.findFirst as jest.Mock).mockResolvedValueOnce({
      id: 'stu-usr-1',
      username: 'kavin.raj',
      email: null,
      passwordHash: pwdHash,
      role: UserRole.STUDENT,
      accountStatus: UserAccountStatus.PENDING_ADMIN_APPROVAL,
      isActive: false,
      failedLoginCount: 0,
      lockedUntil: null,
    });
    (prisma.registrationApplication.findUnique as jest.Mock).mockResolvedValueOnce({
      id: 'app-stu-1',
      status: RegistrationApplicationStatus.PENDING_ADMIN_APPROVAL,
    });

    const pendingLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ identifier: 'kavin.raj', password: 'Strong@Password1' });
    expect(pendingLogin.status).toBe(403);
    expect(pendingLogin.body.error.code).toBe('ACCOUNT_PENDING_APPROVAL');
    expect(pendingLogin.body.error.details.applicationToken).toBeTruthy();

    // Login while REJECTED -> 403 ACCOUNT_REJECTED + rejectionReason + applicationToken
    (prisma.user.findFirst as jest.Mock).mockResolvedValueOnce({
      id: 'stu-usr-1',
      username: 'kavin.raj',
      email: null,
      passwordHash: pwdHash,
      role: UserRole.STUDENT,
      accountStatus: UserAccountStatus.REJECTED,
      isActive: false,
      failedLoginCount: 0,
      lockedUntil: null,
    });
    (prisma.registrationApplication.findUnique as jest.Mock).mockResolvedValueOnce({
      id: 'app-stu-1',
      status: RegistrationApplicationStatus.REJECTED,
      rejectionReason: 'Please enter complete residential address',
      fieldsToCorrectJson: ['address'],
      resubmissionCount: 2,
      maxResubmissions: 3,
      isLockedAfterMax: false,
    });

    const rejectedLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ identifier: 'kavin.raj', password: 'Strong@Password1' });
    expect(rejectedLogin.status).toBe(403);
    expect(rejectedLogin.body.error.code).toBe('ACCOUNT_REJECTED');
    const appToken = rejectedLogin.body.error.details.applicationToken;

    // Resubmission #3 of 3 succeeds -> returns to PENDING_ADMIN_APPROVAL
    (prisma.user.findUnique as jest.Mock).mockResolvedValueOnce({
      id: 'stu-usr-1',
      username: 'kavin.raj',
      firstName: 'Kavin',
      lastName: 'Raj',
      fullName: 'Kavin Raj',
      email: null,
      role: UserRole.STUDENT,
      accountStatus: UserAccountStatus.REJECTED,
      student: { id: 'stu-1', gradeId: 'g-10' },
      teacher: null,
      registrationApplication: {
        id: 'app-stu-1',
        status: RegistrationApplicationStatus.REJECTED,
        rejectionReason: 'Please enter complete residential address',
        resubmissionCount: 2,
        maxResubmissions: 3,
        isLockedAfterMax: false,
      },
    });

    const resub3 = await request(app)
      .put('/api/v1/auth/application/resubmit')
      .set('Authorization', `Bearer ${appToken}`)
      .send({ address: '42B Temple Road, Nallur, Jaffna' });
    expect(resub3.status).toBe(200);
    expect(resub3.body.data.resubmissionCount).toBe(3);
    expect(resub3.body.data.remainingResubmissions).toBe(0);

    // Resubmission #4 (> 3) is blocked with 403 MAX_RESUBMISSIONS_EXCEEDED
    (prisma.user.findUnique as jest.Mock).mockResolvedValueOnce({
      id: 'stu-usr-1',
      username: 'kavin.raj',
      fullName: 'Kavin Raj',
      email: null,
      role: UserRole.STUDENT,
      accountStatus: UserAccountStatus.REJECTED,
      student: { id: 'stu-1', gradeId: 'g-10' },
      teacher: null,
      registrationApplication: {
        id: 'app-stu-1',
        status: RegistrationApplicationStatus.REJECTED,
        resubmissionCount: 3,
        maxResubmissions: 3,
        isLockedAfterMax: false,
      },
    });
    (prisma.registrationApplication.update as jest.Mock).mockResolvedValue({});

    const resub4 = await request(app)
      .put('/api/v1/auth/application/resubmit')
      .set('Authorization', `Bearer ${appToken}`)
      .send({ address: 'Another edit' });
    expect(resub4.status).toBe(403);
    expect(resub4.body.error.code).toBe('MAX_RESUBMISSIONS_EXCEEDED');
  });
});
