import request from 'supertest';
import { ApprovalPolicyMode, AssessmentEntityType, UserRole } from '@prisma/client';
import { v2 as cloudinary } from 'cloudinary';
import { createApp } from '../../src/app';
import { env } from '../../src/config/env';
import { signAccessToken } from '../../src/utils/jwt';
import { prisma } from '../../src/config/prisma';
import { resolveApprovalPolicy } from '../../src/modules/assessments/approvalPolicy.service';
import { uploadAcademicImageToCloudinary } from '../../src/modules/profile/cloudinary.service';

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

const VALID_PNG = Buffer.from(
  '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082',
  'hex',
);

describe('Phase L1 — Lesson Approval Policy & Cloudinary Lesson Folders', () => {
  const app = createApp();
  const adminToken = signAccessToken({ sub: 'adm-1', role: UserRole.ADMIN });
  const originalEnv = { ...env };

  beforeEach(() => {
    jest.clearAllMocks();
    (prisma.auditLog.create as jest.Mock).mockResolvedValue({});
    (prisma.approvalPolicyRule.findUnique as jest.Mock).mockResolvedValue(null);
    (prisma.approvalPolicyRule.findMany as jest.Mock).mockResolvedValue([]);
    (prisma.user.findUnique as jest.Mock).mockResolvedValue({
      id: 'adm-1',
      role: UserRole.ADMIN,
      fullName: 'Selva Admin',
      isActive: true,
      teacher: null,
      student: null,
      administrator: { id: 'a-1' },
    });
  });

  afterAll(() => {
    Object.assign(env, originalEnv);
  });

  it('resolves LESSON approval policy default (OPTIONAL_APPROVAL) and respects DB overrides', async () => {
    expect(await resolveApprovalPolicy(AssessmentEntityType.LESSON, 'LESSON')).toBe(
      ApprovalPolicyMode.OPTIONAL_APPROVAL,
    );

    (prisma.approvalPolicyRule.findUnique as jest.Mock).mockResolvedValueOnce({
      entityType: AssessmentEntityType.LESSON,
      categoryKey: 'LESSON',
      policyMode: ApprovalPolicyMode.MANDATORY_ADMIN_APPROVAL,
    });
    expect(await resolveApprovalPolicy(AssessmentEntityType.LESSON, 'lesson')).toBe(
      ApprovalPolicyMode.MANDATORY_ADMIN_APPROVAL,
    );
  });

  it('exposes lessons policy list in GET /assessments/policies and updates LESSON policy via PUT', async () => {
    const getRes = await request(app)
      .get('/api/v1/assessments/policies')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(getRes.status).toBe(200);
    expect(getRes.body.data.lessons).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          categoryKey: 'LESSON',
          policyMode: ApprovalPolicyMode.OPTIONAL_APPROVAL,
        }),
      ]),
    );

    (prisma.approvalPolicyRule.upsert as jest.Mock).mockResolvedValue({
      id: 'pol-lesson-1',
      entityType: AssessmentEntityType.LESSON,
      categoryKey: 'LESSON',
      policyMode: ApprovalPolicyMode.MANDATORY_ADMIN_APPROVAL,
    });
    const putRes = await request(app)
      .put('/api/v1/assessments/policies')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        entityType: AssessmentEntityType.LESSON,
        categoryKey: 'LESSON',
        policyMode: ApprovalPolicyMode.MANDATORY_ADMIN_APPROVAL,
      });

    expect(putRes.status).toBe(200);
    expect(putRes.body.data.entityType).toBe(AssessmentEntityType.LESSON);
  });

  it('uploads lesson diagrams and resources to dedicated Cloudinary folders without leaking secrets', async () => {
    env.CLOUDINARY_CLOUD_NAME = 'selva-test-cloud';
    env.CLOUDINARY_API_KEY = '1234567890';
    env.CLOUDINARY_API_SECRET = 'super-secret-lesson-value';

    const spy = jest.spyOn(cloudinary.uploader, 'upload_stream').mockImplementation(((options: any, cb: any) => ({
      end: () => {
        cb(null, {
          secure_url: `https://res.cloudinary.com/selva-test-cloud/image/upload/v1/${options.folder}/${options.public_id}.png`,
          public_id: `${options.folder}/${options.public_id}`,
          width: 1000,
          height: 800,
          bytes: VALID_PNG.length,
          format: 'png',
        });
      },
    })) as any);

    for (const folder of ['lessons/diagrams', 'lessons/resources'] as const) {
      const res = await uploadAcademicImageToCloudinary(VALID_PNG, folder, 'lesson-1', {
        declaredMime: 'image/png',
      });
      expect(res.folder).toBe(folder);
      expect(res.publicId.startsWith(`${folder}/lesson-1_`)).toBe(true);
      expect(JSON.stringify(res)).not.toContain(env.CLOUDINARY_API_SECRET);
    }

    expect(spy).toHaveBeenCalledTimes(2);
    spy.mockRestore();
  });
});
