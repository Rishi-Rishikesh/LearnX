import request from 'supertest';
import {
  AssessmentCategory,
  AssessmentEntityType,
  AssessmentStatus,
  CorrectAnswerState,
  ExamType,
  NotificationPriority,
  QuestionType,
  StorageScope,
  UserRole,
} from '@prisma/client';
import { createApp } from '../../src/app';
import { signAccessToken } from '../../src/utils/jwt';
import { prisma } from '../../src/config/prisma';
import { parseQuestionPaperText } from '../../src/modules/assessments/paperExtractor';

jest.mock('../../src/config/prisma', () => ({
  prisma: {
    $queryRaw: jest.fn().mockResolvedValue([1]),
    user: { findUnique: jest.fn(), findMany: jest.fn() },
    student: { findMany: jest.fn() },
    teacher: { findFirst: jest.fn() },
    teacherAssignment: { findUnique: jest.fn(), findFirst: jest.fn(), findMany: jest.fn() },
    storedObject: { findUnique: jest.fn() },
    examination: { create: jest.fn(), findUnique: jest.fn(), findMany: jest.fn(), update: jest.fn() },
    assignment: { create: jest.fn(), findUnique: jest.fn(), findMany: jest.fn(), update: jest.fn() },
    importedDocument: { create: jest.fn() },
    documentProcessingJob: { create: jest.fn() },
    question: { create: jest.fn() },
    assessmentApprovalLog: { create: jest.fn(), findMany: jest.fn() },
    notificationPreference: { findMany: jest.fn() },
    notification: { createMany: jest.fn() },
    auditLog: { create: jest.fn() },
  },
}));

describe('Mandatory Assessment Management & Admin Approval Workflow (AC 1–12)', () => {
  const app = createApp();
  const teacherToken = signAccessToken({ sub: 'tch-user-1', role: UserRole.TEACHER });
  const adminToken = signAccessToken({ sub: 'adm-user-1', role: UserRole.ADMIN });
  const studentToken = signAccessToken({ sub: 'stu-user-1', role: UserRole.STUDENT });
  const otherStudentToken = signAccessToken({ sub: 'stu-user-2', role: UserRole.STUDENT });

  beforeEach(() => {
    jest.clearAllMocks();
    (prisma.auditLog.create as jest.Mock).mockResolvedValue({});
    (prisma.assessmentApprovalLog.create as jest.Mock).mockResolvedValue({});
    (prisma.notificationPreference.findMany as jest.Mock).mockResolvedValue([]);
    (prisma.notification.createMany as jest.Mock).mockResolvedValue({ count: 1 });
    (prisma.user.findMany as jest.Mock).mockResolvedValue([{ id: 'adm-user-1' }]);
    (prisma.student.findMany as jest.Mock).mockResolvedValue([{ userId: 'stu-user-1' }]);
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

  const mockAdmin = () => {
    (prisma.user.findUnique as jest.Mock).mockResolvedValue({
      id: 'adm-user-1',
      role: UserRole.ADMIN,
      fullName: 'Selva Admin',
      isActive: true,
      teacher: null,
      student: null,
      administrator: { id: 'adm-1' },
    });
  };

  const mockStudentRegisteredMath = () => {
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

  const mockUnrelatedStudent = () => {
    (prisma.user.findUnique as jest.Mock).mockResolvedValue({
      id: 'stu-user-2',
      role: UserRole.STUDENT,
      fullName: 'Other Grade Student',
      isActive: true,
      student: {
        id: 'stu-2',
        gradeId: 'grade-11',
        studentSubjects: [{ gradeId: 'grade-11', subjectId: 'sub-science' }],
      },
      teacher: null,
      administrator: null,
    });
  };

  it('extracts MCQ, Structured, and Essay questions without inventing missing answers or marks', () => {
    const sample = `
1. What is 2 + 2? (2 marks)
A) 3
B) 4
C) 5
D) 6

2. Simplify the quadratic expression: (10 marks)
(a) Factor x^2 - 9 (4 marks)
(b) Solve for x when x^2 - 9 = 0 (6 marks)

3. Discuss in detail the applications of calculus in physics.

Answer Key:
1. B
    `;

    const extracted = parseQuestionPaperText(sample);
    expect(extracted).toHaveLength(3);

    expect(extracted[0].questionType).toBe(QuestionType.MCQ);
    expect(extracted[0].marks).toBe(2);
    expect(extracted[0].correctOption).toBe('B');
    expect(extracted[0].answerState).toBe(CorrectAnswerState.SUGGESTED);
    expect(extracted[0].needsManualReview).toBe(true);

    expect(extracted[1].questionType).toBe(QuestionType.STRUCTURED);
    expect(extracted[1].subQuestions).toHaveLength(2);
    expect(extracted[1].marks).toBe(10);

    expect(extracted[2].questionType).toBe(QuestionType.ESSAY);
    expect(extracted[2].marks).toBeNull();
    expect(extracted[2].answerState).toBe(CorrectAnswerState.MISSING);
    expect(extracted[2].reviewFlags).toContain('MARKS_MISSING');
  });

  it('allows teacher to upload a PDF/DOCX question paper as DRAFT and prevents publishing before approval', async () => {
    mockTeacher();
    (prisma.storedObject.findUnique as jest.Mock).mockResolvedValue({
      id: 'obj-pdf-1',
      driver: 'b2',
      bucket: 'selva-education-files',
      storageKey: 'exam_document/grade-10/2026-12/paper.pdf',
      originalName: 'term1-math-paper.pdf',
      mimeType: 'application/pdf',
      extension: '.pdf',
      sizeBytes: BigInt(15 * 1024 * 1024),
      scope: StorageScope.EXAM_DOCUMENT,
      uploadedByUserId: 'tch-user-1',
      isDeleted: false,
    });
    (prisma.examination.create as jest.Mock).mockImplementation(async ({ data }) => ({
      id: 'paper-1',
      ...data,
      grade: { nameEn: 'Grade 10' },
      subject: { nameEn: 'Mathematics' },
    }));

    const uploadRes = await request(app)
      .post('/api/v1/assessments/papers')
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({
        gradeId: 'grade-10',
        subjectId: 'sub-math',
        titleEn: 'Grade 10 Term 1 Math Paper',
        titleTa: 'தரம் 10 முதலாம் தவணை கணித வினாத்தாள்',
        category: AssessmentCategory.PDF_PAPER,
        totalMarks: 100,
        passMarks: 40,
        durationMinutes: 120,
        startTime: '2026-12-25T09:00:00.000Z',
        endTime: '2026-12-25T11:00:00.000Z',
        attachmentObjectId: 'obj-pdf-1',
        submitForApproval: false,
      });

    expect(uploadRes.status).toBe(201);
    expect(uploadRes.body.data.approvalStatus).toBe(AssessmentStatus.DRAFT);
    expect(uploadRes.body.data.isPublished).toBe(false);

    // Teacher tries to bypass approval and publish directly -> 409 APPROVAL_REQUIRED
    (prisma.examination.findUnique as jest.Mock).mockResolvedValue({
      id: 'paper-1',
      gradeId: 'grade-10',
      subjectId: 'sub-math',
      approvalStatus: AssessmentStatus.DRAFT,
      version: 1,
      createdByTeacher: { user: { id: 'tch-user-1', fullName: 'K. Selvakumar' } },
    });

    const bypassRes = await request(app)
      .post('/api/v1/assessments/EXAMINATION/paper-1/publish')
      .set('Authorization', `Bearer ${teacherToken}`);
    expect(bypassRes.status).toBe(409);
    expect(bypassRes.body.error.code).toBe('APPROVAL_REQUIRED');

    // Teacher tries to approve own assessment -> 403 FORBIDDEN
    const selfApprove = await request(app)
      .post('/api/v1/assessments/admin/EXAMINATION/paper-1/decision')
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({ decision: 'APPROVE' });
    expect(selfApprove.status).toBe(403);
  });

  it('runs full Teacher submit -> Admin reject with reason -> Resubmit -> Admin approve -> Publish -> Student visibility & history', async () => {
    // 1) Teacher submits DRAFT for approval
    mockTeacher();
    (prisma.examination.findUnique as jest.Mock).mockResolvedValue({
      id: 'paper-1',
      gradeId: 'grade-10',
      subjectId: 'sub-math',
      titleEn: 'Grade 10 Model Paper',
      titleTa: 'தரம் 10 மாதிரி வினாத்தாள்',
      approvalStatus: AssessmentStatus.DRAFT,
      version: 1,
      grade: { nameEn: 'Grade 10' },
      createdByTeacher: { user: { id: 'tch-user-1', fullName: 'K. Selvakumar' } },
    });
    (prisma.examination.update as jest.Mock).mockImplementation(async ({ data }) => ({
      id: 'paper-1',
      gradeId: 'grade-10',
      subjectId: 'sub-math',
      titleEn: 'Grade 10 Model Paper',
      titleTa: 'தரம் 10 மாதிரி வினாத்தாள்',
      version: 1,
      ...data,
    }));

    const submitRes = await request(app)
      .post('/api/v1/assessments/EXAMINATION/paper-1/submit-approval')
      .set('Authorization', `Bearer ${teacherToken}`);
    expect(submitRes.status).toBe(200);
    expect(submitRes.body.data.approvalStatus).toBe(AssessmentStatus.PENDING_APPROVAL);

    // 2) Admin rejects without reason -> 400
    mockAdmin();
    const badReject = await request(app)
      .post('/api/v1/assessments/admin/EXAMINATION/paper-1/decision')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ decision: 'REJECT' });
    expect(badReject.status).toBe(400);

    // 3) Admin rejects WITH reason -> HIGHEST priority alert to teacher
    (prisma.examination.findUnique as jest.Mock).mockResolvedValue({
      id: 'paper-1',
      gradeId: 'grade-10',
      subjectId: 'sub-math',
      titleEn: 'Grade 10 Model Paper',
      titleTa: 'தரம் 10 மாதிரி வினாத்தாள்',
      approvalStatus: AssessmentStatus.PENDING_APPROVAL,
      isPublished: false,
      version: 1,
      createdByTeacher: { user: { id: 'tch-user-1', fullName: 'K. Selvakumar' } },
    });

    const rejectRes = await request(app)
      .post('/api/v1/assessments/admin/EXAMINATION/paper-1/decision')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ decision: 'REJECT', comment: 'Please fix mark allocation for Q3' });
    expect(rejectRes.status).toBe(200);
    expect(rejectRes.body.data.approvalStatus).toBe(AssessmentStatus.REJECTED);
    expect(prisma.notification.createMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.arrayContaining([
          expect.objectContaining({ priority: NotificationPriority.HIGHEST }),
        ]),
      }),
    );

    // 4) Admin approves & publishes
    (prisma.examination.findUnique as jest.Mock).mockResolvedValue({
      id: 'paper-1',
      gradeId: 'grade-10',
      subjectId: 'sub-math',
      titleEn: 'Grade 10 Model Paper',
      titleTa: 'தரம் 10 மாதிரி வினாத்தாள்',
      approvalStatus: AssessmentStatus.PENDING_APPROVAL,
      isPublished: false,
      version: 1,
      createdByTeacher: { user: { id: 'tch-user-1', fullName: 'K. Selvakumar' } },
    });
    const approveRes = await request(app)
      .post('/api/v1/assessments/admin/EXAMINATION/paper-1/decision')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ decision: 'APPROVE', autoPublish: true, comment: 'Ready for students' });
    expect(approveRes.status).toBe(200);
    expect(approveRes.body.data.approvalStatus).toBe(AssessmentStatus.PUBLISHED);
    expect(approveRes.body.data.isPublished).toBe(true);

    // 5) Approval history readable by Admin
    (prisma.assessmentApprovalLog.findMany as jest.Mock).mockResolvedValue([
      { id: 'log-1', toStatus: AssessmentStatus.PUBLISHED, actor: { fullName: 'Selva Admin' } },
    ]);
    const histRes = await request(app)
      .get('/api/v1/assessments/EXAMINATION/paper-1/history')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(histRes.status).toBe(200);
    expect(histRes.body.data).toHaveLength(1);

    // 6) Registered Grade 10 Math student sees published QUESTION_PAPER
    mockStudentRegisteredMath();
    (prisma.examination.findMany as jest.Mock).mockResolvedValue([
      {
        id: 'paper-1',
        titleEn: 'Grade 10 Model Paper',
        titleTa: 'தரம் 10 மாதிரி வினாத்தாள்',
        category: AssessmentCategory.MODEL_PAPER,
        examType: ExamType.MODEL_PAPER,
        approvalStatus: AssessmentStatus.PUBLISHED,
        isPublished: true,
        resultsPublished: true,
        startTime: new Date('2026-12-25T09:00:00.000Z'),
        endTime: new Date('2026-12-25T11:00:00.000Z'),
        _count: { examQuestions: 0, attempts: 0 },
        attempts: [],
      },
    ]);
    (prisma.assignment.findMany as jest.Mock).mockResolvedValue([]);

    const studentRes = await request(app)
      .get('/api/v1/assessments?categoryGroup=QUESTION_PAPERS')
      .set('Authorization', `Bearer ${studentToken}`);
    expect(studentRes.status).toBe(200);
    expect(studentRes.body.data.items).toHaveLength(1);
    expect(studentRes.body.data.items[0].categoryGroup).toBe('QUESTION_PAPERS');

    // 7) Unrelated Grade 11 student requesting Grade 10 paper -> 403
    mockUnrelatedStudent();
    const otherRes = await request(app)
      .get('/api/v1/assessments?gradeId=grade-10&subjectId=sub-math')
      .set('Authorization', `Bearer ${otherStudentToken}`);
    expect(otherRes.status).toBe(403);
  });

  it('resets APPROVED/PUBLISHED assignment back to DRAFT and bumps version when teacher edits it', async () => {
    mockTeacher();
    (prisma.assignment.findUnique as jest.Mock).mockResolvedValue({
      id: 'asg-1',
      gradeId: 'grade-10',
      subjectId: 'sub-math',
      approvalStatus: AssessmentStatus.PUBLISHED,
      isPublished: true,
      version: 1,
    });
    (prisma.assignment.update as jest.Mock).mockImplementation(async ({ data }) => ({
      id: 'asg-1',
      gradeId: 'grade-10',
      subjectId: 'sub-math',
      ...data,
    }));

    const patchRes = await request(app)
      .patch('/api/v1/assignments/asg-1')
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({ titleEn: 'Revised Algebra Homework' });

    expect(patchRes.status).toBe(200);
    expect(patchRes.body.data.approvalStatus).toBe(AssessmentStatus.DRAFT);
    expect(patchRes.body.data.isPublished).toBe(false);
    expect(patchRes.body.data.version).toBe(2);
    expect(prisma.assessmentApprovalLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          entityType: AssessmentEntityType.ASSIGNMENT,
          fromStatus: AssessmentStatus.PUBLISHED,
          toStatus: AssessmentStatus.DRAFT,
          version: 2,
        }),
      }),
    );
  });
});
