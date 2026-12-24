import request from 'supertest';
import {
  ApprovalPolicyMode,
  AssessmentEntityType,
  AssessmentStatus,
  AssignmentWorkCategory,
  PartSubmissionStatus,
  SubmissionStatus,
  UserRole,
} from '@prisma/client';
import { v2 as cloudinary } from 'cloudinary';
import { createApp } from '../../src/app';
import { env } from '../../src/config/env';
import { signAccessToken } from '../../src/utils/jwt';
import { prisma } from '../../src/config/prisma';
import {
  buildAssignmentAnalytics,
  computeStudentPartCompletion,
} from '../../src/modules/assignments/assignmentMetrics.service';

jest.mock('../../src/config/prisma', () => ({
  prisma: {
    $queryRaw: jest.fn().mockResolvedValue([1]),
    user: { findUnique: jest.fn(), findMany: jest.fn() },
    student: { findUnique: jest.fn(), findMany: jest.fn() },
    teacher: { findFirst: jest.fn() },
    teacherAssignment: { findUnique: jest.fn(), findFirst: jest.fn(), findMany: jest.fn() },
    approvalPolicyRule: { findUnique: jest.fn(), findMany: jest.fn() },
    storedObject: { findUnique: jest.fn() },
    assignment: { create: jest.fn(), findUnique: jest.fn(), findMany: jest.fn(), update: jest.fn() },
    assignmentAttachment: { create: jest.fn(), findUnique: jest.fn(), delete: jest.fn() },
    assignmentPart: { create: jest.fn(), findUnique: jest.fn(), update: jest.fn(), delete: jest.fn() },
    assignmentSubmission: { findUnique: jest.fn(), upsert: jest.fn(), update: jest.fn(), count: jest.fn() },
    assignmentPartSubmission: {
      findMany: jest.fn(),
      findUnique: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      count: jest.fn(),
    },
    assignmentExtension: { create: jest.fn(), findFirst: jest.fn(), findMany: jest.fn() },
    assessmentApprovalLog: { create: jest.fn() },
    notificationPreference: { findMany: jest.fn() },
    notification: { createMany: jest.fn() },
    auditLog: { create: jest.fn() },
  },
}));

const VALID_PNG = Buffer.from(
  '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082',
  'hex',
);

describe('Assignment Module Phase 4 — Policies, Parts, Completion Metric, Hybrid Uploads, Extensions & Analytics', () => {
  const app = createApp();
  const teacherToken = signAccessToken({ sub: 'tch-user-1', role: UserRole.TEACHER });
  const studentToken = signAccessToken({ sub: 'stu-user-1', role: UserRole.STUDENT });
  const originalEnv = { ...env };

  beforeEach(() => {
    jest.clearAllMocks();
    (prisma.auditLog.create as jest.Mock).mockResolvedValue({});
    (prisma.assessmentApprovalLog.create as jest.Mock).mockResolvedValue({});
    (prisma.notificationPreference.findMany as jest.Mock).mockResolvedValue([]);
    (prisma.notification.createMany as jest.Mock).mockResolvedValue({ count: 1 });
    (prisma.student.findMany as jest.Mock).mockResolvedValue([{ userId: 'stu-user-1' }]);
    (prisma.user.findMany as jest.Mock).mockResolvedValue([]);
    (prisma.approvalPolicyRule.findUnique as jest.Mock).mockResolvedValue(null);
    (prisma.assignmentExtension.findFirst as jest.Mock).mockResolvedValue(null);
  });

  afterAll(() => {
    Object.assign(env, originalEnv);
  });

  const mockTeacher = () => {
    (prisma.user.findUnique as jest.Mock).mockResolvedValue({
      id: 'tch-user-1',
      role: UserRole.TEACHER,
      fullName: 'K. Selvakumar',
      isActive: true,
      teacher: { id: 'tch-1', teacherAssignments: [{ gradeId: 'grade-10', subjectId: 'sub-math' }] },
      student: null,
      administrator: null,
    });
    (prisma.teacherAssignment.findUnique as jest.Mock).mockResolvedValue({
      teacherId: 'tch-1',
      gradeId: 'grade-10',
      subjectId: 'sub-math',
    });
  };

  const mockStudent = () => {
    (prisma.user.findUnique as jest.Mock).mockResolvedValue({
      id: 'stu-user-1',
      role: UserRole.STUDENT,
      fullName: 'Arun Prakash',
      isActive: true,
      student: {
        id: 'stu-1',
        gradeId: 'grade-10',
        studentSubjects: [{ gradeId: 'grade-10', subjectId: 'sub-math' }],
      },
      teacher: null,
      administrator: null,
    });
  };

  it('1. enforces assignment approval policies (HOMEWORK direct publish vs PROJECT mandatory Admin approval)', async () => {
    mockTeacher();
    (prisma.assignment.create as jest.Mock).mockImplementation(async ({ data }) => ({
      id: 'asg-1',
      ...data,
    }));

    const hwRes = await request(app)
      .post('/api/v1/assignments')
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({
        gradeId: 'grade-10',
        subjectId: 'sub-math',
        title: 'Algebra Homework 1',
        instructions: 'Solve exercises 1 to 5.',
        workCategory: AssignmentWorkCategory.HOMEWORK,
        dueDate: '2026-12-30T17:00:00.000Z',
        isPublished: true,
      });

    expect(hwRes.status).toBe(201);
    expect(hwRes.body.data.isPublished).toBe(true);
    expect(hwRes.body.data.approvalStatus).toBe(AssessmentStatus.PUBLISHED);
    expect(hwRes.body.data.appliedPolicy.policyMode).toBe(ApprovalPolicyMode.DIRECT_PUBLISH);
    expect(prisma.assessmentApprovalLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          entityType: AssessmentEntityType.ASSIGNMENT,
          toStatus: AssessmentStatus.PUBLISHED,
        }),
      }),
    );

    const projectRes = await request(app)
      .post('/api/v1/assignments')
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({
        gradeId: 'grade-10',
        subjectId: 'sub-math',
        title: 'Geometry Research Project',
        instructions: 'Build and explain 3D polyhedra.',
        workCategory: AssignmentWorkCategory.PROJECT,
        dueDate: '2027-01-10T17:00:00.000Z',
        isPublished: true,
      });

    expect(projectRes.status).toBe(201);
    expect(projectRes.body.data.isPublished).toBe(false);
    expect(projectRes.body.data.approvalStatus).toBe(AssessmentStatus.DRAFT);
    expect(projectRes.body.data.appliedPolicy.policyMode).toBe(ApprovalPolicyMode.MANDATORY_ADMIN_APPROVAL);
  });

  it('2. calculates mandatory completion metric accurately (3/5 = 60%, excludes drafts/optional/NEEDS_CORRECTION, 0 required = N/A)', () => {
    const parts = [
      { id: 'p1', title: 'Part 1', isRequired: true, sortOrder: 1 },
      { id: 'p2', title: 'Part 2', isRequired: true, sortOrder: 2 },
      { id: 'p3', title: 'Part 3', isRequired: true, sortOrder: 3 },
      { id: 'p4', title: 'Part 4', isRequired: true, sortOrder: 4 },
      { id: 'p5', title: 'Part 5', isRequired: true, sortOrder: 5 },
      { id: 'p6', title: 'Bonus Optional', isRequired: false, sortOrder: 6 },
    ];

    const subs = [
      { id: 's1', partId: 'p1', version: 1, status: PartSubmissionStatus.SUBMITTED },
      { id: 's2', partId: 'p2', version: 1, status: PartSubmissionStatus.ACCEPTED },
      { id: 's3', partId: 'p3', version: 1, status: PartSubmissionStatus.GRADED, marks: 9 },
      // Draft must NOT count
      { id: 's4', partId: 'p4', version: 1, status: PartSubmissionStatus.IN_PROGRESS },
      // Returned for correction (latest version overrides prior submitted v1) must NOT count
      { id: 's5a', partId: 'p5', version: 1, status: PartSubmissionStatus.SUBMITTED },
      { id: 's5b', partId: 'p5', version: 2, status: PartSubmissionStatus.NEEDS_CORRECTION },
    ];

    const metric = computeStudentPartCompletion(parts, subs);
    expect(metric.applicable).toBe(true);
    expect(metric.completedRequired).toBe(3);
    expect(metric.totalRequired).toBe(5);
    expect(metric.percentage).toBe(60);
    expect(metric.label).toBe('3 of 5 required parts completed — 60%');
    expect(metric.totalOptional).toBe(1);
    expect(metric.optionalCompleted).toBe(0);

    // Zero required parts -> "Not applicable" (no divide by zero)
    const noReq = computeStudentPartCompletion(
      [{ id: 'opt1', title: 'Optional Only', isRequired: false, sortOrder: 1 }],
      [],
    );
    expect(noReq.applicable).toBe(false);
    expect(noReq.percentage).toBeNull();
    expect(noReq.label).toBe('Not applicable');
  });

  it('3. uploads teacher reference image and multiple student handwritten photos to exact hybrid Cloudinary folders', async () => {
    env.CLOUDINARY_CLOUD_NAME = 'selva-test';
    env.CLOUDINARY_API_KEY = 'key12345';
    env.CLOUDINARY_API_SECRET = 'secret-never-leaked';

    const spy = jest
      .spyOn(cloudinary.uploader, 'upload_stream')
      .mockImplementation(((options: any, cb: any) => ({
        end: () => {
          cb(null, {
            secure_url: `https://res.cloudinary.com/selva-test/image/upload/${options.folder}/${options.public_id}.png`,
            public_id: `${options.folder}/${options.public_id}`,
            width: 800,
            height: 600,
            bytes: VALID_PNG.length,
            format: 'png',
          });
        },
      })) as any);

    // Teacher reference image -> assignments/references
    mockTeacher();
    (prisma.assignment.findUnique as jest.Mock).mockResolvedValue({
      id: 'asg-img-1',
      gradeId: 'grade-10',
      subjectId: 'sub-math',
    });
    (prisma.assignmentAttachment.create as jest.Mock).mockImplementation(async ({ data }) => ({
      id: 'att-ref-1',
      ...data,
    }));

    const refRes = await request(app)
      .post('/api/v1/assignments/asg-img-1/reference-images')
      .set('Authorization', `Bearer ${teacherToken}`)
      .attach('file', VALID_PNG, { filename: 'diagram.png', contentType: 'image/png' });

    expect(refRes.status).toBe(201);
    expect(refRes.body.data.storageProvider).toBe('cloudinary');
    expect(refRes.body.data.cloudinaryUrl).toContain('assignments/references/');

    // Student multi-photo handwritten upload -> assignments/submissions
    mockStudent();
    (prisma.assignment.findUnique as jest.Mock).mockResolvedValue({
      id: 'asg-img-1',
      gradeId: 'grade-10',
      subjectId: 'sub-math',
      isPublished: true,
    });
    (prisma.assignmentPart.findUnique as jest.Mock).mockResolvedValue({
      id: 'part-1',
      assignmentId: 'asg-img-1',
    });

    const photoRes = await request(app)
      .post('/api/v1/assignments/asg-img-1/parts/part-1/photos')
      .set('Authorization', `Bearer ${studentToken}`)
      .attach('files', VALID_PNG, { filename: 'page1.png', contentType: 'image/png' })
      .attach('files', VALID_PNG, { filename: 'page2.png', contentType: 'image/png' });

    expect(photoRes.status).toBe(201);
    expect(photoRes.body.data.photos).toHaveLength(2);
    expect(photoRes.body.data.photos[0].folder).toBe('assignments/submissions');
    expect(photoRes.body.data.photos[1].folder).toBe('assignments/submissions');

    spy.mockRestore();
  });

  it('4. enforces late policy, retains resubmission versions, and grants individual extension without altering global dueDate', async () => {
    const pastDue = new Date(Date.now() - 3600_000);
    const futureExt = new Date(Date.now() + 86_400_000);

    // Late disallowed -> 422
    mockStudent();
    (prisma.assignment.findUnique as jest.Mock).mockResolvedValue({
      id: 'asg-late-1',
      gradeId: 'grade-10',
      subjectId: 'sub-math',
      isPublished: true,
      dueDate: pastDue,
      allowLateSubmission: false,
      allowResubmission: true,
      maxResubmissions: 2,
      parts: [{ id: 'p1', title: 'Part 1', isRequired: true, sortOrder: 1 }],
    });

    const blockedLate = await request(app)
      .post('/api/v1/assignments/asg-late-1/parts/p1/submit')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ mode: 'SUBMIT', answerText: 'Late answer' });
    expect(blockedLate.status).toBe(422);
    expect(blockedLate.body.error.code).toBe('LATE_SUBMISSION_NOT_ALLOWED');

    // Teacher grants individual extension (does NOT touch assignment.update)
    mockTeacher();
    (prisma.student.findUnique as jest.Mock).mockResolvedValue({ id: 'stu-1', userId: 'stu-user-1' });
    (prisma.assignmentExtension.create as jest.Mock).mockImplementation(async ({ data }) => ({
      id: 'ext-1',
      ...data,
    }));
    const extRes = await request(app)
      .post('/api/v1/assignments/asg-late-1/extensions')
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({ studentId: 'stu-1', revisedDueDate: futureExt.toISOString(), reason: 'Medical excuse' });
    expect(extRes.status).toBe(201);
    expect(prisma.assignment.update).not.toHaveBeenCalled();

    // Student resubmits WITH individual extension -> accepted as version 2 (retaining version 1)
    mockStudent();
    (prisma.assignmentExtension.findFirst as jest.Mock).mockResolvedValue({ revisedDueDate: futureExt });
    (prisma.assignmentSubmission.upsert as jest.Mock).mockResolvedValue({ id: 'sub-parent-1' });
    (prisma.assignmentPartSubmission.findMany as jest.Mock)
      .mockResolvedValueOnce([{ id: 'pv1', partId: 'p1', version: 1, status: PartSubmissionStatus.SUBMITTED }])
      .mockResolvedValueOnce([
        { id: 'pv1', partId: 'p1', version: 1, status: PartSubmissionStatus.SUBMITTED },
        { id: 'pv2', partId: 'p1', version: 2, status: PartSubmissionStatus.SUBMITTED },
      ]);
    (prisma.assignmentPartSubmission.create as jest.Mock).mockImplementation(async ({ data }) => ({
      id: 'pv2',
      ...data,
    }));

    const resubRes = await request(app)
      .post('/api/v1/assignments/asg-late-1/parts/p1/submit')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ mode: 'SUBMIT', answerText: 'Updated answer v2' });

    expect(resubRes.status).toBe(201);
    expect(resubRes.body.data.partSubmission.version).toBe(2);
    expect(resubRes.body.data.partSubmission.isLate).toBe(false);
    expect(resubRes.body.data.completion.percentage).toBe(100);
  });

  it('5. supports per-part grading and keeps non-graded assignment analytics strictly separate from academic averages', async () => {
    mockTeacher();
    (prisma.assignmentPartSubmission.findUnique as jest.Mock).mockResolvedValue({
      id: 'ps-1',
      partId: 'p1',
      submissionId: 'sub-1',
      part: { id: 'p1', title: 'Part 1', maxMarks: 10 },
      submission: {
        id: 'sub-1',
        assignmentId: 'asg-g1',
        assignment: {
          id: 'asg-g1',
          gradeId: 'grade-10',
          subjectId: 'sub-math',
          titleEn: 'Graded Lab',
          titleTa: 'ஆய்வகம்',
          isGraded: true,
          maxMarks: 20,
        },
        student: { id: 'stu-1', userId: 'stu-user-1' },
      },
    });
    (prisma.assignmentPartSubmission.update as jest.Mock).mockResolvedValue({
      id: 'ps-1',
      status: PartSubmissionStatus.GRADED,
      marks: 8,
    });
    (prisma.assignmentPartSubmission.findMany as jest.Mock).mockResolvedValue([
      { partId: 'p1', version: 1, marks: 8 },
    ]);
    (prisma.assignmentSubmission.update as jest.Mock).mockResolvedValue({});

    const gradeRes = await request(app)
      .patch('/api/v1/assignments/part-submissions/ps-1/grade')
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({ status: 'GRADED', marks: 8, feedback: 'Clear working' });

    expect(gradeRes.status).toBe(200);
    expect(prisma.assignmentSubmission.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ marks: 8, status: SubmissionStatus.GRADED }),
      }),
    );

    // Non-graded analytics must NEVER report averageMarks / averagePercentage
    (prisma.assignment.findUnique as jest.Mock).mockResolvedValue({
      id: 'asg-practice-1',
      titleEn: 'Practice Worksheet',
      titleTa: 'பயிற்சித்தாள்',
      workCategory: AssignmentWorkCategory.WORKSHEET,
      isGraded: false,
      maxMarks: 0,
      dueDate: new Date('2026-12-30T00:00:00.000Z'),
      gradeId: 'grade-10',
      subjectId: 'sub-math',
      grade: { nameEn: 'Grade 10' },
      subject: { nameEn: 'Mathematics' },
      parts: [
        { id: 'p1', title: 'Part 1', isRequired: true, sortOrder: 1 },
        { id: 'p2', title: 'Part 2', isRequired: true, sortOrder: 2 },
      ],
      extensions: [],
      submissions: [
        {
          id: 'sub-p1',
          studentId: 's1',
          status: SubmissionStatus.SUBMITTED,
          marks: null,
          submittedAt: new Date(),
          student: { admissionNumber: 'SEC-001', user: { fullName: 'Student One' } },
          partSubmissions: [
            { id: 'ps1', partId: 'p1', version: 1, status: PartSubmissionStatus.SUBMITTED, isLate: false },
          ],
        },
      ],
    });
    (prisma.student.findMany as jest.Mock).mockResolvedValue([
      { id: 's1', admissionNumber: 'SEC-001', user: { fullName: 'Student One' } },
      { id: 's2', admissionNumber: 'SEC-002', user: { fullName: 'Student Two' } },
    ]);

    const analytics = await buildAssignmentAnalytics('asg-practice-1');
    expect(analytics.marksSummary.isGraded).toBe(false);
    expect(analytics.marksSummary.averageMarks).toBeNull();
    expect(analytics.marksSummary.averagePercentage).toBeNull();
    expect(analytics.counts.inProgressCount).toBe(1);
    expect(analytics.counts.notStartedCount).toBe(1);
    // Part 2 is incomplete for both students (2), Part 1 only for s2 (1)
    expect(analytics.commonlyIncompleteParts[0].partId).toBe('p2');
    expect(analytics.commonlyIncompleteParts[0].incompleteCount).toBe(2);
  });
});
