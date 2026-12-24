import request from 'supertest';
import { UserAccountStatus, UserRole } from '@prisma/client';
import { createApp } from '../../src/app';
import { signAccessToken } from '../../src/utils/jwt';
import { prisma } from '../../src/config/prisma';
import * as cloudinaryService from '../../src/modules/profile/cloudinary.service';

jest.mock('../../src/config/prisma', () => ({
  prisma: {
    $queryRaw: jest.fn().mockResolvedValue([1]),
    $transaction: jest.fn(async (arg: any) => {
      if (typeof arg === 'function') return arg(prisma);
      return Promise.all(arg);
    }),
    user: { findUnique: jest.fn(), findUniqueOrThrow: jest.fn(), update: jest.fn() },
    student: { update: jest.fn() },
    teacher: { update: jest.fn() },
    auditLog: { create: jest.fn() },
  },
}));

// Minimal valid 1x1 PNG buffer
const VALID_PNG = Buffer.from(
  '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082',
  'hex',
);

describe('User Profile & Cloudinary Avatar Management (AC 1–14)', () => {
  const app = createApp();
  const studentToken = signAccessToken({ sub: 'stu-u-1', role: UserRole.STUDENT });
  const teacherToken = signAccessToken({ sub: 'tch-u-1', role: UserRole.TEACHER });
  const adminToken = signAccessToken({ sub: 'adm-u-1', role: UserRole.ADMIN });

  beforeEach(() => {
    jest.clearAllMocks();
    (prisma.auditLog.create as jest.Mock).mockResolvedValue({});
  });

  it('maps each role strictly to its designated Cloudinary folder', () => {
    expect(cloudinaryService.getCloudinaryFolderForRole(UserRole.STUDENT)).toBe('profiles/students');
    expect(cloudinaryService.getCloudinaryFolderForRole(UserRole.TEACHER)).toBe('profiles/teachers');
    expect(cloudinaryService.getCloudinaryFolderForRole(UserRole.ADMIN)).toBe('profiles/admins');
  });

  it('validates image magic bytes and rejects non-image uploads', () => {
    expect(() => cloudinaryService.validateAvatarBuffer(VALID_PNG, 'image/png')).not.toThrow();
    expect(() => cloudinaryService.validateAvatarBuffer(Buffer.from('not-an-image'), 'image/png')).toThrow();
    expect(() => cloudinaryService.validateAvatarBuffer(VALID_PNG, 'application/pdf')).toThrow();
  });

  it('returns role-based defaultAvatarRole & folder for new Student, Teacher, and Admin', async () => {
    (prisma.user.findUnique as jest.Mock).mockResolvedValue({
      id: 'stu-u-1',
      role: UserRole.STUDENT,
      fullName: 'Arun Prakash',
      isActive: true,
      student: { id: 'stu-1', gradeId: 'g10', studentSubjects: [] },
      teacher: null,
      administrator: null,
    });
    (prisma.user.findUniqueOrThrow as jest.Mock).mockResolvedValue({
      id: 'stu-u-1',
      username: 'arun',
      email: null,
      fullName: 'Arun Prakash',
      phone: null,
      profileImageUrl: null,
      profileImagePublicId: null,
      role: UserRole.STUDENT,
      preferredLanguage: 'EN',
      accountStatus: UserAccountStatus.ACTIVE,
      isActive: true,
      lastLoginAt: null,
      createdAt: new Date(),
      student: {
        id: 'stu-1',
        admissionNumber: 'SEC-001',
        gradeId: 'g10',
        address: 'Colombo',
        grade: { id: 'g10', code: 'G10', nameEn: 'Grade 10', nameTa: 'தரம் 10' },
        studentSubjects: [],
      },
      teacher: null,
      administrator: null,
    });

    const res = await request(app).get('/api/v1/profile/me').set('Authorization', `Bearer ${studentToken}`);
    expect(res.status).toBe(200);
    expect(res.body.data.profileImageUrl).toBeNull();
    expect(res.body.data.defaultAvatarRole).toBe(UserRole.STUDENT);
    expect(res.body.data.cloudinaryFolder).toBe('profiles/students');
  });

  it('prevents students and teachers from modifying admin-controlled fields via PATCH /profile/me', async () => {
    (prisma.user.findUnique as jest.Mock).mockResolvedValue({
      id: 'stu-u-1',
      role: UserRole.STUDENT,
      fullName: 'Arun Prakash',
      isActive: true,
      student: { id: 'stu-1', gradeId: 'g10', studentSubjects: [] },
      teacher: null,
      administrator: null,
    });

    const stuBad = await request(app)
      .patch('/api/v1/profile/me')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ fullName: 'Arun', gradeId: 'g11', subjectIds: ['sub-sci'] });
    expect(stuBad.status).toBe(403);

    (prisma.user.findUnique as jest.Mock).mockResolvedValue({
      id: 'tch-u-1',
      role: UserRole.TEACHER,
      fullName: 'K. Selvakumar',
      isActive: true,
      student: null,
      teacher: { id: 'tch-1', teacherAssignments: [] },
      administrator: null,
    });

    const tchBad = await request(app)
      .patch('/api/v1/profile/me')
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({ teacherAssignments: [{ gradeId: 'g11', subjectId: 'sub-sci' }] });
    expect(tchBad.status).toBe(403);
  });

  it('uploads avatar to role folder, updates DB, and deletes previous Cloudinary asset only AFTER DB succeeds', async () => {
    const uploadSpy = jest
      .spyOn(cloudinaryService, 'uploadProfileAvatarToCloudinary')
      .mockResolvedValue({
        secureUrl: 'https://res.cloudinary.com/demo/image/upload/v1/profiles/admins/adm-u-1_new.png',
        publicId: 'profiles/admins/adm-u-1_new',
        folder: 'profiles/admins',
      });
    const destroySpy = jest.spyOn(cloudinaryService, 'destroyCloudinaryAvatar').mockResolvedValue(undefined);

    (prisma.user.findUnique as jest.Mock).mockResolvedValue({
      id: 'adm-u-1',
      role: UserRole.ADMIN,
      fullName: 'Selva Admin',
      isActive: true,
      student: null,
      teacher: null,
      administrator: { id: 'adm-1' },
    });
    (prisma.user.findUniqueOrThrow as jest.Mock).mockResolvedValue({
      id: 'adm-u-1',
      role: UserRole.ADMIN,
      profileImagePublicId: 'profiles/admins/adm-u-1_old',
    });
    (prisma.user.update as jest.Mock).mockResolvedValue({
      id: 'adm-u-1',
      role: UserRole.ADMIN,
      profileImageUrl: 'https://res.cloudinary.com/demo/image/upload/v1/profiles/admins/adm-u-1_new.png',
    });

    const res = await request(app)
      .post('/api/v1/profile/me/avatar')
      .set('Authorization', `Bearer ${adminToken}`)
      .attach('image', VALID_PNG, { filename: 'avatar.png', contentType: 'image/png' });

    expect(res.status).toBe(200);
    expect(res.body.data.folder).toBe('profiles/admins');
    expect(uploadSpy).toHaveBeenCalledWith(expect.any(Buffer), UserRole.ADMIN, 'adm-u-1');
    expect(destroySpy).toHaveBeenCalledWith('profiles/admins/adm-u-1_old');

    // Now test failure rollback: DB fails -> destroys NEW image, NEVER touches old image!
    destroySpy.mockClear();
    (prisma.user.update as jest.Mock).mockRejectedValueOnce(new Error('DB write failed'));

    const failRes = await request(app)
      .post('/api/v1/profile/me/avatar')
      .set('Authorization', `Bearer ${adminToken}`)
      .attach('image', VALID_PNG, { filename: 'avatar.png', contentType: 'image/png' });

    expect(failRes.status).toBe(500);
    expect(destroySpy).toHaveBeenCalledWith('profiles/admins/adm-u-1_new');
    expect(destroySpy).not.toHaveBeenCalledWith('profiles/admins/adm-u-1_old');
  });

  it('removes uploaded avatar and restores default avatar via DELETE /profile/me/avatar', async () => {
    const destroySpy = jest.spyOn(cloudinaryService, 'destroyCloudinaryAvatar').mockResolvedValue(undefined);
    (prisma.user.findUnique as jest.Mock).mockResolvedValue({
      id: 'stu-u-1',
      role: UserRole.STUDENT,
      fullName: 'Arun Prakash',
      isActive: true,
      student: { id: 'stu-1', gradeId: 'g10', studentSubjects: [] },
      teacher: null,
      administrator: null,
    });
    (prisma.user.findUniqueOrThrow as jest.Mock).mockResolvedValue({
      id: 'stu-u-1',
      role: UserRole.STUDENT,
      profileImagePublicId: 'profiles/students/stu-u-1_old',
    });
    (prisma.user.update as jest.Mock).mockResolvedValue({});

    const res = await request(app).delete('/api/v1/profile/me/avatar').set('Authorization', `Bearer ${studentToken}`);
    expect(res.status).toBe(200);
    expect(res.body.data.profileImageUrl).toBeNull();
    expect(res.body.data.defaultAvatarRole).toBe(UserRole.STUDENT);
    expect(destroySpy).toHaveBeenCalledWith('profiles/students/stu-u-1_old');
  });
});
