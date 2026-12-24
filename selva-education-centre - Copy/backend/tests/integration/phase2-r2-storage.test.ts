import request from 'supertest';
import {
  ApprovalStatus,
  MaterialFileType,
  MultipartUploadStatus,
  StorageScope,
  UserRole,
} from '@prisma/client';
import { env } from '../../src/config/env';
import { createApp } from '../../src/app';
import { signAccessToken } from '../../src/utils/jwt';
import { prisma } from '../../src/config/prisma';

const mockTx = {
  multipartUploadSession: { update: jest.fn() },
  storedObject: { create: jest.fn() },
};

jest.mock('../../src/config/prisma', () => ({
  prisma: {
    $queryRaw: jest.fn().mockResolvedValue([1]),
    $transaction: jest.fn(async (cb: (tx: typeof mockTx) => unknown) => cb(mockTx)),
    user: { findUnique: jest.fn() },
    teacherAssignment: { findUnique: jest.fn(), findMany: jest.fn(), findFirst: jest.fn() },
    multipartUploadSession: {
      create: jest.fn(),
      findUnique: jest.fn(),
      findMany: jest.fn(),
      update: jest.fn(),
    },
    storedObject: { findUnique: jest.fn(), update: jest.fn() },
    learningMaterial: { findUnique: jest.fn() },
    materialFile: { create: jest.fn(), findUnique: jest.fn() },
    assignment: { findUnique: jest.fn(), update: jest.fn() },
    assignmentSubmission: { upsert: jest.fn(), findUnique: jest.fn() },
    auditLog: { create: jest.fn() },
  },
}));

describe('Phase 2 — Cloudflare R2 Multipart Uploads, Attach & Signed Downloads', () => {
  const app = createApp();
  const originalEnv = { ...env };
  const originalFetch = global.fetch;

  const teacherToken = signAccessToken({ sub: 'tch-user-1', role: UserRole.TEACHER });
  const adminToken = signAccessToken({ sub: 'adm-user-1', role: UserRole.ADMIN });
  const studentAToken = signAccessToken({ sub: 'stu-user-a', role: UserRole.STUDENT });

  beforeEach(() => {
    jest.clearAllMocks();
    (env as Record<string, unknown>).STORAGE_DRIVER = 'r2';
    (env as Record<string, unknown>).R2_ACCOUNT_ID = 'test-account';
    (env as Record<string, unknown>).R2_ACCESS_KEY_ID = 'TEST_ACCESS_KEY_ID';
    (env as Record<string, unknown>).R2_SECRET_ACCESS_KEY = 'SUPER_SECRET_R2_KEY_DO_NOT_LEAK';
    (env as Record<string, unknown>).R2_BUCKET_NAME = 'selva-r2-test';
    (env as Record<string, unknown>).R2_ENDPOINT = 'https://test-account.r2.cloudflarestorage.com';
    (env as Record<string, unknown>).R2_REGION = 'auto';
    (env as Record<string, unknown>).R2_SIGNED_URL_TTL_SECONDS = 900;
    (env as Record<string, unknown>).MULTIPART_THRESHOLD_MB = 10;
    (env as Record<string, unknown>).MULTIPART_PART_SIZE_MB = 10;
    (prisma.auditLog.create as jest.Mock).mockResolvedValue({});
  });

  afterAll(() => {
    Object.assign(env, originalEnv);
    global.fetch = originalFetch;
  });

  const mockTeacher = () => {
    (prisma.user.findUnique as jest.Mock).mockResolvedValue({
      id: 'tch-user-1',
      username: 'teacher.selva',
      fullName: 'K. Selvakumar',
      role: UserRole.TEACHER,
      preferredLanguage: 'EN',
      isActive: true,
      student: null,
      teacher: { id: 'tch-1', teacherAssignments: [{ gradeId: 'grade-10', subjectId: 'sub-math' }] },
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

  const mockStudentAMathOnly = () => {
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

  it('initiates, retries part URLs, checks status, completes a 35 MB MP4 multipart upload on R2, and attaches to material', async () => {
    mockTeacher();
    (prisma.teacherAssignment.findUnique as jest.Mock).mockResolvedValue({
      teacherId: 'tch-1',
      gradeId: 'grade-10',
      subjectId: 'sub-math',
    });

    const totalSize = 35 * 1024 * 1024;
    const mockFetch = jest.fn().mockImplementation(async (url: string, init?: RequestInit) => {
      if (init?.method === 'POST' && url.includes('uploads=')) {
        return new Response(
          '<InitiateMultipartUploadResult><UploadId>r2-mp-999</UploadId></InitiateMultipartUploadResult>',
          { status: 200 },
        );
      }
      if (init?.method === 'GET' && url.includes('uploadId=r2-mp-999')) {
        return new Response(
          '<ListPartsResult>' +
            '<Part><PartNumber>1</PartNumber><ETag>"e1"</ETag><Size>10485760</Size></Part>' +
            '<Part><PartNumber>2</PartNumber><ETag>"e2"</ETag><Size>10485760</Size></Part>' +
            '</ListPartsResult>',
          { status: 200 },
        );
      }
      if (init?.method === 'POST' && url.includes('uploadId=r2-mp-999')) {
        return new Response('<CompleteMultipartUploadResult><ETag>"final-etag"</ETag></CompleteMultipartUploadResult>', {
          status: 200,
        });
      }
      if (init?.method === 'HEAD') {
        return new Response(null, {
          status: 200,
          headers: { 'content-length': String(totalSize), 'content-type': 'video/mp4', etag: '"final-etag"' },
        });
      }
      return new Response('', { status: 404 });
    });
    global.fetch = mockFetch as unknown as typeof fetch;

    (prisma.multipartUploadSession.create as jest.Mock).mockImplementation(async ({ data }) => ({
      id: 'sess-1',
      ...data,
    }));

    // 1. Init 35 MB MP4 -> MULTIPART (4 parts)
    const initRes = await request(app)
      .post('/api/v1/files/upload-init')
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({
        originalName: 'Quadratic Lesson.mp4',
        mimeType: 'video/mp4',
        sizeBytes: totalSize,
        scope: StorageScope.MATERIAL,
        gradeId: 'grade-10',
        subjectId: 'sub-math',
      });

    expect(initRes.status).toBe(201);
    expect(initRes.body.data.mode).toBe('MULTIPART');
    expect(initRes.body.data.totalParts).toBe(4);
    expect(initRes.body.data.parts).toHaveLength(4);
    expect(initRes.body.data.parts[0].uploadUrl).toContain('X-Amz-Signature=');
    expect(JSON.stringify(initRes.body)).not.toContain('SUPER_SECRET_R2_KEY_DO_NOT_LEAK');

    const storedKey = initRes.body.data.storageKey;
    (prisma.multipartUploadSession.findUnique as jest.Mock).mockResolvedValue({
      id: 'sess-1',
      uploadId: 'r2-mp-999',
      bucket: 'selva-r2-test',
      storageKey: storedKey,
      originalName: 'Quadratic Lesson.mp4',
      mimeType: 'video/mp4',
      extension: '.mp4',
      totalSizeBytes: BigInt(totalSize),
      partSizeBytes: 10 * 1024 * 1024,
      totalParts: 4,
      scope: StorageScope.MATERIAL,
      status: MultipartUploadStatus.INITIATED,
      initiatedByUserId: 'tch-user-1',
      gradeId: 'grade-10',
      subjectId: 'sub-math',
      expiresAt: new Date(Date.now() + 3600_000),
    });

    // 2. Retry presigned URL for part 3
    const retryRes = await request(app)
      .post('/api/v1/files/multipart/sess-1/part-url')
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({ partNumbers: [3] });
    expect(retryRes.status).toBe(200);
    expect(retryRes.body.data.parts[0].partNumber).toBe(3);

    // 3. Resume status check
    const statusRes = await request(app)
      .get('/api/v1/files/multipart/sess-1/status')
      .set('Authorization', `Bearer ${teacherToken}`);
    expect(statusRes.status).toBe(200);
    expect(statusRes.body.data.uploadedParts).toHaveLength(2);

    // 4. Complete multipart upload
    mockTx.multipartUploadSession.update.mockResolvedValue({});
    mockTx.storedObject.create.mockResolvedValue({
      id: 'obj-video-1',
      driver: 'r2',
      bucket: 'selva-r2-test',
      storageKey: storedKey,
      originalName: 'Quadratic Lesson.mp4',
      mimeType: 'video/mp4',
      extension: '.mp4',
      sizeBytes: BigInt(totalSize),
      scope: StorageScope.MATERIAL,
      uploadedByUserId: 'tch-user-1',
    });

    const completeRes = await request(app)
      .post('/api/v1/files/multipart/sess-1/complete')
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({
        parts: [
          { partNumber: 1, etag: '"e1"' },
          { partNumber: 2, etag: '"e2"' },
          { partNumber: 3, etag: '"e3"' },
          { partNumber: 4, etag: '"e4"' },
        ],
      });

    expect(completeRes.status).toBe(201);
    expect(completeRes.body.data.id).toBe('obj-video-1');
    expect(completeRes.body.data.sizeBytes).toBe(totalSize);

    // 5. Attach Completed StoredObject to LearningMaterial
    (prisma.learningMaterial.findUnique as jest.Mock).mockResolvedValue({
      id: 'mat-math-1',
      gradeId: 'grade-10',
      subjectId: 'sub-math',
    });
    (prisma.storedObject.findUnique as jest.Mock).mockResolvedValue({
      id: 'obj-video-1',
      isDeleted: false,
      scope: StorageScope.MATERIAL,
      uploadedByUserId: 'tch-user-1',
      storageKey: storedKey,
      originalName: 'Quadratic Lesson.mp4',
      mimeType: 'video/mp4',
      extension: '.mp4',
      sizeBytes: BigInt(totalSize),
    });
    (prisma.materialFile.create as jest.Mock).mockImplementation(async ({ data }) => ({ id: 'mf-1', ...data }));

    const attachRes = await request(app)
      .post('/api/v1/content/mat-math-1/files/attach')
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({ storedObjectId: 'obj-video-1', durationSeconds: 1840 });

    expect(attachRes.status).toBe(201);
    expect(attachRes.body.data.fileType).toBe(MaterialFileType.VIDEO_FILE);
    expect(attachRes.body.data.sizeBytesBig).toBe(totalSize);
  });

  it('aborts multipart upload and runs Admin cleanup for expired sessions', async () => {
    const mockFetch = jest.fn().mockResolvedValue(new Response(null, { status: 204 }));
    global.fetch = mockFetch as unknown as typeof fetch;

    mockTeacher();
    (prisma.multipartUploadSession.findUnique as jest.Mock).mockResolvedValue({
      id: 'sess-abort',
      uploadId: 'r2-mp-abort',
      bucket: 'selva-r2-test',
      storageKey: 'material/g10/abort.mp4',
      status: MultipartUploadStatus.INITIATED,
      initiatedByUserId: 'tch-user-1',
    });
    (prisma.multipartUploadSession.update as jest.Mock).mockResolvedValue({});

    const abortRes = await request(app)
      .delete('/api/v1/files/multipart/sess-abort/abort')
      .set('Authorization', `Bearer ${teacherToken}`);
    expect(abortRes.status).toBe(200);
    expect(abortRes.body.data.aborted).toBe(true);

    mockAdmin();
    (prisma.multipartUploadSession.findMany as jest.Mock).mockResolvedValue([
      {
        id: 'sess-exp-1',
        uploadId: 'r2-mp-exp',
        bucket: 'selva-r2-test',
        storageKey: 'material/g10/exp.pdf',
        status: MultipartUploadStatus.INITIATED,
      },
    ]);

    const cleanRes = await request(app)
      .post('/api/v1/files/multipart/cleanup-expired')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(cleanRes.status).toBe(200);
    expect(cleanRes.body.data.abortedCount).toBe(1);
  });

  it('forbids unassigned teacher from initiating R2 upload', async () => {
    mockTeacher();
    (prisma.teacherAssignment.findUnique as jest.Mock).mockResolvedValue(null);

    const res = await request(app)
      .post('/api/v1/files/upload-init')
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({
        originalName: 'Secret Science.pdf',
        mimeType: 'application/pdf',
        sizeBytes: 2 * 1024 * 1024,
        scope: StorageScope.MATERIAL,
        gradeId: 'grade-10',
        subjectId: 'sub-sci',
      });

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
  });

  it('enforces dynamic subject isolation on R2 signed download URLs for Student A', async () => {
    mockStudentAMathOnly();

    // Unregistered Science R2 object -> 403
    (prisma.storedObject.findUnique as jest.Mock).mockResolvedValue({
      id: 'obj-sci',
      driver: 'r2',
      storageKey: 'material/g10/sci.pdf',
      originalName: 'Science.pdf',
      mimeType: 'application/pdf',
      sizeBytes: BigInt(1024000),
      isDeleted: false,
      uploadedByUserId: 'tch-user-1',
      materialFiles: [
        {
          material: {
            isActive: true,
            isPublished: true,
            approvalStatus: ApprovalStatus.APPROVED,
            gradeId: 'grade-10',
            subjectId: 'sub-sci',
          },
        },
      ],
      assignmentAttachments: [],
      submissionFiles: [],
    });

    const denyRes = await request(app)
      .get('/api/v1/files/obj-sci/signed-url')
      .set('Authorization', `Bearer ${studentAToken}`);
    expect(denyRes.status).toBe(403);

    // Registered Math R2 object -> 200 signed URL without secret key
    (prisma.storedObject.findUnique as jest.Mock).mockResolvedValue({
      id: 'obj-math',
      driver: 'r2',
      storageKey: 'material/g10/math.pdf',
      originalName: 'Math Notes.pdf',
      mimeType: 'application/pdf',
      sizeBytes: BigInt(2048000),
      isDeleted: false,
      uploadedByUserId: 'tch-user-1',
      materialFiles: [
        {
          material: {
            isActive: true,
            isPublished: true,
            approvalStatus: ApprovalStatus.APPROVED,
            gradeId: 'grade-10',
            subjectId: 'sub-math',
          },
        },
      ],
      assignmentAttachments: [],
      submissionFiles: [],
    });

    const allowRes = await request(app)
      .get('/api/v1/files/obj-math/signed-url')
      .set('Authorization', `Bearer ${studentAToken}`);
    expect(allowRes.status).toBe(200);
    expect(allowRes.body.data.url).toContain('X-Amz-Signature=');
    expect(allowRes.body.data.url).not.toContain('SUPER_SECRET_R2_KEY_DO_NOT_LEAK');
  });

  it('supports student R2 assignment submission via fileObjectId and blocks other students from downloading it', async () => {
    mockStudentAMathOnly();
    (prisma.assignment.findUnique as jest.Mock).mockResolvedValue({
      id: 'asg-math-1',
      gradeId: 'grade-10',
      subjectId: 'sub-math',
      isPublished: true,
      dueDate: new Date(Date.now() + 86_400_000),
    });
    (prisma.storedObject.findUnique as jest.Mock).mockResolvedValue({
      id: 'obj-sub-1',
      isDeleted: false,
      scope: StorageScope.ASSIGNMENT_SUBMISSION,
      uploadedByUserId: 'stu-user-a',
      storageKey: 'assignment_submission/grade-10/answer.pdf',
      originalName: 'My Answer.pdf',
      mimeType: 'application/pdf',
      sizeBytes: BigInt(12_000_000),
    });
    (prisma.assignmentSubmission.upsert as jest.Mock).mockImplementation(async ({ create }) => ({
      id: 'subm-1',
      ...create,
    }));

    const submitRes = await request(app)
      .post('/api/v1/assignments/asg-math-1/submit')
      .set('Authorization', `Bearer ${studentAToken}`)
      .send({ fileObjectId: 'obj-sub-1', answerText: 'See attached 12 MB PDF' });
    expect(submitRes.status).toBe(201);
    expect(submitRes.body.data.sizeBytesBig).toBe(12_000_000);

    // Downloading another student's submission -> 403
    (prisma.assignmentSubmission.findUnique as jest.Mock).mockResolvedValue({
      id: 'subm-other',
      studentId: 'stu-b',
      fileKey: 'assignment_submission/grade-10/other.pdf',
      assignment: { gradeId: 'grade-10', subjectId: 'sub-math' },
      fileObject: null,
    });
    const denyDownload = await request(app)
      .get('/api/v1/assignments/submissions/subm-other/file?mode=json')
      .set('Authorization', `Bearer ${studentAToken}`);
    expect(denyDownload.status).toBe(403);
  });

  it('normalizes scheme-less R2_ENDPOINT during PDF upload-init and returns 503 (never 500 or orphaned session) on malformed endpoint', async () => {
    mockTeacher();
    (prisma.teacherAssignment.findUnique as jest.Mock).mockResolvedValue({
      teacherId: 'tch-1',
      gradeId: 'grade-10',
      subjectId: 'sub-math',
    });

    // 1) Scheme-less endpoint auto-normalizes to https:// and succeeds with valid presigned URL
    (env as Record<string, unknown>).R2_ENDPOINT = 'test-account.r2.cloudflarestorage.com';
    (prisma.multipartUploadSession.create as jest.Mock).mockImplementation(async ({ data }) => ({
      id: 'sess-pdf-ok',
      ...data,
    }));

    const okInit = await request(app)
      .post('/api/v1/files/upload-init')
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({
        scope: StorageScope.MATERIAL,
        originalName: 'Unit06.pdf',
        mimeType: 'application/pdf',
        sizeBytes: 2 * 1024 * 1024,
        gradeId: 'grade-10',
        subjectId: 'sub-math',
      });

    expect(okInit.status).toBe(201);
    expect(okInit.body.data.mode).toBe('SINGLE');
    expect(() => new URL(okInit.body.data.uploadUrl)).not.toThrow();
    expect(okInit.body.data.uploadUrl).toMatch(/^https:\/\/test-account\.r2\.cloudflarestorage\.com\//);
    expect(okInit.body.data.uploadUrl).not.toContain('SUPER_SECRET_R2_KEY_DO_NOT_LEAK');

    // 2) Malformed/placeholder endpoint returns 503 STORAGE_CONFIG_INVALID and does NOT create orphaned DB session
    (prisma.multipartUploadSession.create as jest.Mock).mockClear();
    (env as Record<string, unknown>).R2_ENDPOINT = 'https://<your-account-id>.r2.cloudflarestorage.com';

    const badInit = await request(app)
      .post('/api/v1/files/upload-init')
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({
        scope: StorageScope.MATERIAL,
        originalName: 'Unit06.pdf',
        mimeType: 'application/pdf',
        sizeBytes: 2 * 1024 * 1024,
        gradeId: 'grade-10',
        subjectId: 'sub-math',
      });

    expect(badInit.status).toBe(503);
    expect(badInit.body.error.code).toBe('STORAGE_CONFIG_INVALID');
    expect(badInit.body.error.message).not.toContain('SUPER_SECRET_R2_KEY_DO_NOT_LEAK');
    expect(prisma.multipartUploadSession.create).not.toHaveBeenCalled();
  });
});
