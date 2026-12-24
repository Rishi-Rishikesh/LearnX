import request from 'supertest';
import { UserRole } from '@prisma/client';
import { signAccessToken } from '../../src/utils/jwt';

jest.mock('../../src/config/prisma', () => ({
  prisma: {
    user: { findUnique: jest.fn() },
    student: { findMany: jest.fn(), count: jest.fn(), findUnique: jest.fn() },
    teacher: { findMany: jest.fn(), count: jest.fn(), findUnique: jest.fn() },
  },
}));

jest.mock('../../src/modules/users/userDirectoryPdf.service', () => ({
  generateStudentDirectoryPdf: jest.fn().mockResolvedValue(Buffer.from('%PDF-1.4 student-dir-mock')),
  generateTeacherDirectoryPdf: jest.fn().mockResolvedValue(Buffer.from('%PDF-1.4 teacher-dir-mock')),
  generateIndividualProfilePdf: jest.fn().mockResolvedValue(Buffer.from('%PDF-1.4 profile-mock')),
}));

import { prisma } from '../../src/config/prisma';
import { createApp } from '../../src/app';
import {
  generateIndividualProfilePdf,
  generateStudentDirectoryPdf,
  generateTeacherDirectoryPdf,
} from '../../src/modules/users/userDirectoryPdf.service';

const mockPrisma = prisma as any;
const app = createApp();
const adminToken = signAccessToken({ sub: 'admin-1', role: UserRole.ADMIN });
const studentToken = signAccessToken({ sub: 'stu-1', role: UserRole.STUDENT });

describe('Admin User Directory Filters, Profile & PDF Export APIs', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockPrisma.user.findUnique.mockImplementation(({ where }: any) => {
      if (where.id === 'admin-1') {
        return Promise.resolve({ id: 'admin-1', role: UserRole.ADMIN, isActive: true, accountStatus: 'ACTIVE' });
      }
      return Promise.resolve({
        id: 'stu-1',
        role: UserRole.STUDENT,
        isActive: true,
        accountStatus: 'ACTIVE',
        student: { id: 's-1', gradeId: 'g-10' },
      });
    });
  });

  it('filters teachers by q, gradeId, subjectId, employmentStatus, and accountStatus', async () => {
    mockPrisma.teacher.findMany.mockResolvedValue([]);
    mockPrisma.teacher.count.mockResolvedValue(0);

    const res = await request(app)
      .get('/api/v1/users/teachers?q=selva&gradeId=g-10&subjectId=sub-m&employmentStatus=FULL_TIME&accountStatus=ACTIVE')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(200);
    expect(mockPrisma.teacher.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          employmentStatus: 'FULL_TIME',
          user: { accountStatus: 'ACTIVE' },
        }),
      }),
    );
  });

  it('exports filtered Student directory PDF with application/pdf content type and blocks non-admins (403)', async () => {
    mockPrisma.student.findMany.mockResolvedValue([
      {
        admissionNumber: 'SEC-2026-0001',
        user: { username: 'student.arun', fullName: 'Arun Prakash', accountStatus: 'ACTIVE' },
        grade: { nameEn: 'Grade 10' },
        studentSubjects: [{ subject: { nameEn: 'Mathematics' } }],
      },
    ]);

    const forbidden = await request(app)
      .get('/api/v1/users/export/pdf?role=STUDENT')
      .set('Authorization', `Bearer ${studentToken}`);
    expect(forbidden.status).toBe(403);

    const res = await request(app)
      .get('/api/v1/users/export/pdf?role=STUDENT&gradeId=g-10&accountStatus=ACTIVE')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('application/pdf');
    expect(generateStudentDirectoryPdf).toHaveBeenCalledTimes(1);
  });

  it('exports Teacher directory PDF and Individual Profile PDF', async () => {
    mockPrisma.teacher.findMany.mockResolvedValue([]);
    const tRes = await request(app)
      .get('/api/v1/users/export/pdf?role=TEACHER')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(tRes.status).toBe(200);
    expect(generateTeacherDirectoryPdf).toHaveBeenCalledTimes(1);

    mockPrisma.student.findUnique.mockResolvedValue({
      id: 's-1',
      admissionNumber: 'SEC-2026-0001',
      schoolName: 'College',
      dateOfBirth: null,
      address: 'Road',
      guardianName: 'Parent',
      guardianPhone: '0771234567',
      emergencyContactName: 'Emg',
      emergencyContactPhone: '0779876543',
      academicYearId: 'ay-2026',
      user: {
        username: 'student.arun',
        email: 'a@b.com',
        fullName: 'Arun',
        phone: '077',
        accountStatus: 'ACTIVE',
        createdAt: new Date('2026-12-01T00:00:00Z'),
      },
      grade: { nameEn: 'Grade 10' },
      studentSubjects: [],
    });

    const pRes = await request(app)
      .get('/api/v1/users/export/pdf?studentId=s-1')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(pRes.status).toBe(200);
    expect(generateIndividualProfilePdf).toHaveBeenCalledTimes(1);
  });
});
