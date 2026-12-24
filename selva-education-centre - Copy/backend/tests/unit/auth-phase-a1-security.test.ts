import request from 'supertest';
import { UserAccountStatus, UserRole } from '@prisma/client';
import { createApp } from '../../src/app';
import { prisma } from '../../src/config/prisma';
import {
  signAccessToken,
  signApplicationToken,
  verifyAccessToken,
  verifyApplicationToken,
} from '../../src/utils/jwt';
import { strongPasswordSchema, validatePasswordStrength } from '../../src/utils/password';

jest.mock('../../src/config/prisma', () => ({
  prisma: {
    $queryRaw: jest.fn().mockResolvedValue([1]),
    user: { findUnique: jest.fn(), findUniqueOrThrow: jest.fn() },
  },
}));

describe('Phase A1 — Password Complexity, Scoped Application Tokens & Status Enforcement', () => {
  const app = createApp();

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('enforces password strength rules (8+ chars, upper, lower, digit, special)', () => {
    expect(validatePasswordStrength('short1!').valid).toBe(false);
    expect(validatePasswordStrength('nouppercase1!').valid).toBe(false);
    expect(validatePasswordStrength('NOLOWERCASE1!').valid).toBe(false);
    expect(validatePasswordStrength('NoDigitsHere!').valid).toBe(false);
    expect(validatePasswordStrength('NoSpecialChar12').valid).toBe(false);

    const ok = validatePasswordStrength('Selva@2026!');
    expect(ok.valid).toBe(true);
    expect(ok.issues).toHaveLength(0);
    expect(strongPasswordSchema.safeParse('Selva@2026!').success).toBe(true);
    expect(strongPasswordSchema.safeParse('weakpass').success).toBe(false);
  });

  it('strictly isolates scoped applicationToken from protected API routes', async () => {
    const appToken = signApplicationToken({
      sub: 'usr-pending-1',
      applicationId: 'app-1',
      role: UserRole.STUDENT,
    });

    const verifiedApp = verifyApplicationToken(appToken);
    expect(verifiedApp.purpose).toBe('REGISTRATION_FLOW');
    expect(verifiedApp.applicationId).toBe('app-1');

    // Must fail verifyAccessToken
    expect(() => verifyAccessToken(appToken)).toThrow(/Scoped token/);

    // Must fail authenticate middleware on protected routes
    const res = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${appToken}`);
    expect(res.status).toBe(401);

    // Normal access token must NOT pass verifyApplicationToken
    const accessToken = signAccessToken({ sub: 'usr-active-1', role: UserRole.STUDENT });
    expect(() => verifyApplicationToken(accessToken)).toThrow(/Invalid registration application token/);
  });

  it.each([
    UserAccountStatus.PENDING_EMAIL_VERIFICATION,
    UserAccountStatus.PENDING_ADMIN_APPROVAL,
    UserAccountStatus.REJECTED,
    UserAccountStatus.DEACTIVATED,
    UserAccountStatus.INACTIVE,
    UserAccountStatus.SUSPENDED,
    UserAccountStatus.BLOCKED,
  ])('blocks protected API access when existing user accountStatus becomes %s', async (status) => {
    const token = signAccessToken({ sub: 'usr-1', role: UserRole.STUDENT });
    (prisma.user.findUnique as jest.Mock).mockResolvedValue({
      id: 'usr-1',
      username: 'student.kavin',
      fullName: 'Kavin Raj',
      role: UserRole.STUDENT,
      preferredLanguage: 'EN',
      isActive: true, // Even if isActive hadn't been flipped yet, non-ACTIVE status blocks access
      accountStatus: status,
      student: { id: 'stu-1', gradeId: 'grade-10', studentSubjects: [] },
      teacher: null,
      administrator: null,
    });

    const res = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(401);
  });
});
