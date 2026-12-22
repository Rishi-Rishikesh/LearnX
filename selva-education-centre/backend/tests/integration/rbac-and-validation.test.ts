import request from 'supertest';
import { UserRole } from '@prisma/client';
import { createApp } from '../../src/app';
import { signAccessToken } from '../../src/utils/jwt';
import { prisma } from '../../src/config/prisma';

jest.mock('../../src/config/prisma', () => ({
  prisma: {
    $queryRaw: jest.fn().mockResolvedValue([1]),
    user: { findUnique: jest.fn(), findFirst: jest.fn(), findMany: jest.fn() },
    auditLog: { findMany: jest.fn(), count: jest.fn(), create: jest.fn() },
    learningMaterial: { findMany: jest.fn(), count: jest.fn(), findUnique: jest.fn() },
  },
}));

describe('API RBAC & Validation Integration', () => {
  const app = createApp();

  it('GET /api/v1/health returns ok when DB is connected', async () => {
    const res = await request(app).get('/api/v1/health');
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.status).toBe('ok');
  });

  it('rejects unauthenticated requests to protected endpoints', async () => {
    const res = await request(app).get('/api/v1/audit-logs');
    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
  });

  it('forbids STUDENT from accessing ADMIN-only audit logs', async () => {
    (prisma.user.findUnique as jest.Mock).mockResolvedValue({
      id: 'stu-user-1',
      username: 'student.arun',
      fullName: 'Arun Prakash',
      role: UserRole.STUDENT,
      preferredLanguage: 'EN',
      isActive: true,
      student: { id: 'stu-1', gradeId: 'grade-10' },
      teacher: null,
      administrator: null,
    });

    const token = signAccessToken({ sub: 'stu-user-1', role: UserRole.STUDENT });
    const res = await request(app).get('/api/v1/audit-logs').set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
  });

  it('forbids TEACHER from creating institution-wide announcements', async () => {
    (prisma.user.findUnique as jest.Mock).mockResolvedValue({
      id: 'tch-user-1',
      username: 'teacher.selva',
      fullName: 'K. Selvakumar',
      role: UserRole.TEACHER,
      preferredLanguage: 'EN',
      isActive: true,
      student: null,
      teacher: { id: 'tch-1' },
      administrator: null,
    });

    const token = signAccessToken({ sub: 'tch-user-1', role: UserRole.TEACHER });
    const res = await request(app)
      .post('/api/v1/announcements')
      .set('Authorization', `Bearer ${token}`)
      .send({
        titleEn: 'Holiday Notice',
        titleTa: 'விடுமுறை அறிவிப்பு',
        bodyEn: 'School closed tomorrow',
        bodyTa: 'நாளை விடுமுறை',
        scope: 'INSTITUTION',
      });

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
  });

  it('validates login payload and returns 400 on missing fields', async () => {
    const res = await request(app).post('/api/v1/auth/login').send({ identifier: '' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });
});
