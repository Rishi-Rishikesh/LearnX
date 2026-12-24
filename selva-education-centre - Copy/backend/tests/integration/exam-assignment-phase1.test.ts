import request from 'supertest';
import { ApprovalPolicyMode, AssessmentEntityType, UserRole } from '@prisma/client';
import { v2 as cloudinary } from 'cloudinary';
import { createApp } from '../../src/app';
import { env } from '../../src/config/env';
import { signAccessToken } from '../../src/utils/jwt';
import { prisma } from '../../src/config/prisma';
import {
  requiresMandatoryAdminApproval,
  resolveApprovalPolicy,
} from '../../src/modules/assessments/approvalPolicy.service';
import {
  uploadAcademicImageToCloudinary,
  validateAcademicImageBuffer,
} from '../../src/modules/profile/cloudinary.service';

jest.mock('../../src/config/prisma', () => ({
  prisma: {
    $queryRaw: jest.fn().mockResolvedValue([1]),
    user: { findUnique: jest.fn() },
    approvalPolicyRule: {
      findUnique: jest.fn(),
      findMany: jest.fn(),
      upsert: jest.fn(),
    },
    auditLog: { create: jest.fn() },
  },
}));

// Minimal valid magic-byte buffers for PNG, JPEG, and WEBP
const VALID_PNG = Buffer.from(
  '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082',
  'hex',
);
const VALID_JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]);
const VALID_WEBP = Buffer.concat([
  Buffer.from('RIFF', 'ascii'),
  Buffer.from([0x24, 0x00, 0x00, 0x00]),
  Buffer.from('WEBP', 'ascii'),
  Buffer.from([0x56, 0x50, 0x38, 0x20]),
]);

describe('Exam & Assignment Phase 1 — Policies & Hybrid Cloudinary Folders', () => {
  const app = createApp();
  const adminToken = signAccessToken({ sub: 'adm-1', role: UserRole.ADMIN });
  const teacherToken = signAccessToken({ sub: 'tch-1', role: UserRole.TEACHER });
  const studentToken = signAccessToken({ sub: 'stu-1', role: UserRole.STUDENT });
  const originalEnv = { ...env };

  beforeEach(() => {
    jest.clearAllMocks();
    (prisma.auditLog.create as jest.Mock).mockResolvedValue({});
    (prisma.approvalPolicyRule.findUnique as jest.Mock).mockResolvedValue(null);
    (prisma.approvalPolicyRule.findMany as jest.Mock).mockResolvedValue([]);
  });

  afterAll(() => {
    Object.assign(env, originalEnv);
  });

  const mockUser = (id: string, role: UserRole) => {
    (prisma.user.findUnique as jest.Mock).mockResolvedValue({
      id,
      role,
      fullName: `Test ${role}`,
      isActive: true,
      teacher: role === UserRole.TEACHER ? { id: 't-1', teacherAssignments: [] } : null,
      student: role === UserRole.STUDENT ? { id: 's-1', gradeId: 'g-10', studentSubjects: [] } : null,
      administrator: role === UserRole.ADMIN ? { id: 'a-1' } : null,
    });
  };

  it('resolves default approval policies and respects DB overrides', async () => {
    expect(await resolveApprovalPolicy(AssessmentEntityType.EXAMINATION, 'TERM')).toBe(
      ApprovalPolicyMode.MANDATORY_ADMIN_APPROVAL,
    );
    expect(await resolveApprovalPolicy(AssessmentEntityType.EXAMINATION, 'FINAL')).toBe(
      ApprovalPolicyMode.MANDATORY_ADMIN_APPROVAL,
    );
    expect(await resolveApprovalPolicy(AssessmentEntityType.EXAMINATION, 'WEEKLY')).toBe(
      ApprovalPolicyMode.DIRECT_PUBLISH,
    );
    expect(await resolveApprovalPolicy(AssessmentEntityType.EXAMINATION, 'MOCK')).toBe(
      ApprovalPolicyMode.DIRECT_PUBLISH,
    );
    expect(await resolveApprovalPolicy(AssessmentEntityType.EXAMINATION, 'PRACTICE')).toBe(
      ApprovalPolicyMode.DIRECT_PUBLISH,
    );
    expect(await resolveApprovalPolicy(AssessmentEntityType.EXAMINATION, 'MONTHLY')).toBe(
      ApprovalPolicyMode.OPTIONAL_APPROVAL,
    );
    expect(await resolveApprovalPolicy(AssessmentEntityType.ASSIGNMENT, 'HOMEWORK')).toBe(
      ApprovalPolicyMode.DIRECT_PUBLISH,
    );
    expect(await requiresMandatoryAdminApproval(AssessmentEntityType.EXAMINATION, 'TERM')).toBe(true);
    expect(await requiresMandatoryAdminApproval(AssessmentEntityType.EXAMINATION, 'WEEKLY')).toBe(false);

    // Override MONTHLY -> MANDATORY_ADMIN_APPROVAL from DB
    (prisma.approvalPolicyRule.findUnique as jest.Mock).mockResolvedValueOnce({
      entityType: AssessmentEntityType.EXAMINATION,
      categoryKey: 'MONTHLY',
      policyMode: ApprovalPolicyMode.MANDATORY_ADMIN_APPROVAL,
    });
    expect(await resolveApprovalPolicy(AssessmentEntityType.EXAMINATION, 'monthly')).toBe(
      ApprovalPolicyMode.MANDATORY_ADMIN_APPROVAL,
    );
  });

  it('serves GET /assessments/policies and restricts PUT /assessments/policies to ADMIN only', async () => {
    mockUser('stu-1', UserRole.STUDENT);
    const getRes = await request(app)
      .get('/api/v1/assessments/policies')
      .set('Authorization', `Bearer ${studentToken}`);

    expect(getRes.status).toBe(200);
    expect(getRes.body.data.examinations).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ categoryKey: 'TERM', policyMode: ApprovalPolicyMode.MANDATORY_ADMIN_APPROVAL }),
        expect.objectContaining({ categoryKey: 'WEEKLY', policyMode: ApprovalPolicyMode.DIRECT_PUBLISH }),
      ]),
    );
    expect(getRes.body.data.assignments).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ categoryKey: 'HOMEWORK', policyMode: ApprovalPolicyMode.DIRECT_PUBLISH }),
        expect.objectContaining({ categoryKey: 'PROJECT', policyMode: ApprovalPolicyMode.MANDATORY_ADMIN_APPROVAL }),
      ]),
    );

    // STUDENT forbidden
    const stuPut = await request(app)
      .put('/api/v1/assessments/policies')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({
        entityType: AssessmentEntityType.EXAMINATION,
        categoryKey: 'TERM',
        policyMode: ApprovalPolicyMode.DIRECT_PUBLISH,
      });
    expect(stuPut.status).toBe(403);

    // TEACHER forbidden
    mockUser('tch-1', UserRole.TEACHER);
    const tchPut = await request(app)
      .put('/api/v1/assessments/policies')
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({
        entityType: AssessmentEntityType.EXAMINATION,
        categoryKey: 'TERM',
        policyMode: ApprovalPolicyMode.DIRECT_PUBLISH,
      });
    expect(tchPut.status).toBe(403);

    // ADMIN allowed
    mockUser('adm-1', UserRole.ADMIN);
    (prisma.approvalPolicyRule.upsert as jest.Mock).mockResolvedValue({
      id: 'pol-1',
      entityType: AssessmentEntityType.EXAMINATION,
      categoryKey: 'MONTHLY',
      policyMode: ApprovalPolicyMode.MANDATORY_ADMIN_APPROVAL,
    });
    const admPut = await request(app)
      .put('/api/v1/assessments/policies')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        entityType: AssessmentEntityType.EXAMINATION,
        categoryKey: 'monthly',
        policyMode: ApprovalPolicyMode.MANDATORY_ADMIN_APPROVAL,
      });
    expect(admPut.status).toBe(200);
    expect(admPut.body.data.categoryKey).toBe('MONTHLY');
    expect(prisma.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ action: 'APPROVAL_POLICY_UPDATED' }),
      }),
    );
  });

  it('validates academic image buffers (PNG/JPEG/WEBP) and rejects non-images or oversized buffers', () => {
    expect(() => validateAcademicImageBuffer(VALID_PNG, 'image/png', 10)).not.toThrow();
    expect(() => validateAcademicImageBuffer(VALID_JPEG, 'image/jpeg', 10)).not.toThrow();
    expect(() => validateAcademicImageBuffer(VALID_WEBP, 'image/webp', 10)).not.toThrow();

    expect(() => validateAcademicImageBuffer(Buffer.alloc(0), 'image/png', 10)).toThrow();
    expect(() => validateAcademicImageBuffer(Buffer.from('plain text fake'), 'image/png', 10)).toThrow();
    expect(() => validateAcademicImageBuffer(VALID_PNG, 'application/pdf', 10)).toThrow();
    expect(() => validateAcademicImageBuffer(Buffer.alloc(2 * 1024 * 1024, 0xff), 'image/jpeg', 1)).toThrow(
      /maximum allowed size/,
    );
  });

  it('uploads academic images to the exact hybrid Cloudinary folders without exposing secrets', async () => {
    env.CLOUDINARY_CLOUD_NAME = 'selva-test-cloud';
    env.CLOUDINARY_API_KEY = '1234567890';
    env.CLOUDINARY_API_SECRET = 'super-secret-value-never-returned';

    const uploadStreamSpy = jest
      .spyOn(cloudinary.uploader, 'upload_stream')
      .mockImplementation(((options: any, cb: any) => {
        const mockStream = {
          end: () => {
            cb(null, {
              secure_url: `https://res.cloudinary.com/selva-test-cloud/image/upload/v1/${options.folder}/${options.public_id}.png`,
              public_id: `${options.folder}/${options.public_id}`,
              width: 1200,
              height: 900,
              bytes: VALID_PNG.length,
              format: 'png',
            });
          },
        };
        return mockStream as any;
      }) as any);

    for (const folder of ['exams/diagrams', 'assignments/references', 'assignments/submissions'] as const) {
      const result = await uploadAcademicImageToCloudinary(VALID_PNG, folder, 'owner-1', {
        declaredMime: 'image/png',
      });
      expect(result.folder).toBe(folder);
      expect(result.publicId.startsWith(`${folder}/owner-1_`)).toBe(true);
      expect(result.secureUrl).toContain(`/${folder}/`);
      expect(result.secureUrl).not.toContain(env.CLOUDINARY_API_SECRET);
      expect(JSON.stringify(result)).not.toContain(env.CLOUDINARY_API_SECRET);
    }

    expect(uploadStreamSpy).toHaveBeenCalledTimes(3);
    uploadStreamSpy.mockRestore();
  });
});
