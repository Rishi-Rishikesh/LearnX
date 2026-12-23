import request from 'supertest';
import { ApprovalStatus, UserRole } from '@prisma/client';
import { signAccessToken } from '../../src/utils/jwt';

jest.mock('../../src/config/prisma', () => ({
  prisma: {
    user: { findUnique: jest.fn() },
    materialFile: { findUnique: jest.fn() },
    studentSubject: { findUnique: jest.fn(), findFirst: jest.fn(), findMany: jest.fn() },
    gradeSubject: { findUnique: jest.fn(), findFirst: jest.fn() },
  },
}));

jest.mock('../../src/modules/storage/b2Client', () => ({
  isB2DriverEnabled: jest.fn().mockReturnValue(true),
  b2PresignDownloadUrl: jest
    .fn()
    .mockResolvedValue('https://s3.us-east-005.backblazeb2.com/selva-education-files/material/test.pdf?X-Amz-Signature=ok'),
  b2UploadStream: jest.fn(),
  b2DeleteObject: jest.fn(),
  b2AbortMultipartUpload: jest.fn(),
}));

import { prisma } from '../../src/config/prisma';
import { createApp } from '../../src/app';

const app = createApp();

const mockPrisma = prisma as any;

const studentToken = signAccessToken({ sub: 'stu-user-1', role: UserRole.STUDENT });
const adminToken = signAccessToken({ sub: 'admin-user-1', role: UserRole.ADMIN });

describe('Learning Material PDF Download — Backblaze B2 & 404/403 Handling', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockPrisma.user.findUnique.mockImplementation(({ where }: any) => {
      if (where.id === 'stu-user-1') {
        return Promise.resolve({
          id: 'stu-user-1',
          role: UserRole.STUDENT,
          isActive: true,
          accountStatus: 'ACTIVE',
          student: { id: 'stu-1', gradeId: 'grade-10' },
          teacher: null,
        });
      }
      return Promise.resolve({
        id: 'admin-user-1',
        role: UserRole.ADMIN,
        isActive: true,
        accountStatus: 'ACTIVE',
        student: null,
        teacher: null,
      });
    });
    mockPrisma.studentSubject.findUnique.mockResolvedValue({ id: 'ss-1', isActive: true });
    mockPrisma.studentSubject.findFirst.mockResolvedValue({ id: 'ss-1', isActive: true, subjectId: 'subj-math' });
    mockPrisma.studentSubject.findMany.mockResolvedValue([{ subjectId: 'subj-math' }]);
    mockPrisma.gradeSubject.findUnique.mockResolvedValue({ id: 'gs-1', isActive: true });
    mockPrisma.gradeSubject.findFirst.mockResolvedValue({ id: 'gs-1', isActive: true });
  });

  const makeB2MaterialFile = () => ({
    id: 'file-b2-1',
    materialId: 'mat-1',
    fileType: 'PDF',
    originalName: 'general_knowledge_mcq_questionnaire.pdf',
    mimeType: 'application/pdf',
    storageKey: 'material/g10/2026-12/265842ea-690f-4775-a3f4-f3b6f6fd6734.pdf',
    sizeBytes: 30571,
    sizeBytesBig: BigInt(30571),
    material: {
      id: 'mat-1',
      gradeId: 'grade-10',
      subjectId: 'subj-math',
      approvalStatus: ApprovalStatus.APPROVED,
      isPublished: true,
    },
    storedObject: {
      id: 'obj-b2-1',
      driver: 'b2',
      bucket: 'selva-education-files',
      storageKey: 'material/g10/2026-12/265842ea-690f-4775-a3f4-f3b6f6fd6734.pdf',
      originalName: 'general_knowledge_mcq_questionnaire.pdf',
      mimeType: 'application/pdf',
      sizeBytes: BigInt(30571),
    },
  });

  it('returns signed Backblaze B2 URL (both downloadUrl and url) in ?mode=json without touching local disk', async () => {
    mockPrisma.materialFile.findUnique.mockResolvedValue(makeB2MaterialFile());

    const res = await request(app)
      .get('/api/v1/content/mat-1/files/file-b2-1/download?mode=json')
      .set('Authorization', `Bearer ${studentToken}`);

    expect(res.status).toBe(200);
    expect(res.body.data.downloadUrl).toContain('backblazeb2.com');
    expect(res.body.data.url).toBe(res.body.data.downloadUrl);
    expect(res.body.data.mimeType).toBe('application/pdf');
  });

  it('redirects (302) to signed Backblaze B2 URL in direct download mode without ENOENT', async () => {
    mockPrisma.materialFile.findUnique.mockResolvedValue(makeB2MaterialFile());

    const res = await request(app)
      .get('/api/v1/content/mat-1/files/file-b2-1/download')
      .set('Authorization', `Bearer ${studentToken}`);

    expect(res.status).toBe(302);
    expect(res.headers.location).toContain('backblazeb2.com');
  });

  it('returns clean 404 NOT_FOUND instead of 500 when a local-driver file is missing on disk', async () => {
    mockPrisma.materialFile.findUnique.mockResolvedValue({
      ...makeB2MaterialFile(),
      storedObject: {
        ...makeB2MaterialFile().storedObject,
        driver: 'local',
        storageKey: 'material/missing/does-not-exist.pdf',
      },
    });

    const res = await request(app)
      .get('/api/v1/content/mat-1/files/file-b2-1/download')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });

  it('blocks unauthorized student from downloading material from another grade (403)', async () => {
    mockPrisma.materialFile.findUnique.mockResolvedValue({
      ...makeB2MaterialFile(),
      material: {
        id: 'mat-1',
        gradeId: 'grade-11',
        subjectId: 'subj-math',
        approvalStatus: ApprovalStatus.APPROVED,
        isPublished: true,
      },
    });

    const res = await request(app)
      .get('/api/v1/content/mat-1/files/file-b2-1/download?mode=json')
      .set('Authorization', `Bearer ${studentToken}`);

    expect(res.status).toBe(403);
  });
});
