import request from 'supertest';
import {
  AnswerReviewPolicy,
  ApprovalPolicyMode,
  AssessmentEntityType,
  AssessmentStatus,
  AttemptStatus,
  ExamType,
  ExtensionRequestStatus,
  QuestionType,
  ResultReleaseMode,
  UserRole,
} from '@prisma/client';
import { createApp } from '../../src/app';
import { signAccessToken } from '../../src/utils/jwt';
import { prisma } from '../../src/config/prisma';
import {
  applyAttemptOrdering,
  buildAttemptOrdering,
  buildExamAnalytics,
  calculateQuestionEffectiveMarks,
  computeExamTotalMarks,
  evaluateStudentResultVisibility,
} from '../../src/modules/exams/examAnalytics.service';

jest.mock('../../src/config/prisma', () => ({
  prisma: {
    $queryRaw: jest.fn().mockResolvedValue([1]),
    $transaction: jest.fn(),
    user: { findUnique: jest.fn(), findMany: jest.fn() },
    teacher: { findFirst: jest.fn() },
    student: { findMany: jest.fn() },
    teacherAssignment: { findUnique: jest.fn(), findFirst: jest.fn(), findMany: jest.fn() },
    approvalPolicyRule: { findUnique: jest.fn(), findMany: jest.fn() },
    question: { create: jest.fn(), findMany: jest.fn(), findUnique: jest.fn(), update: jest.fn() },
    examination: { create: jest.fn(), findUnique: jest.fn(), findMany: jest.fn(), update: jest.fn() },
    examAttempt: { findFirst: jest.fn(), findUnique: jest.fn(), create: jest.fn(), count: jest.fn(), update: jest.fn() },
    examExtensionRequest: { create: jest.fn(), findFirst: jest.fn(), findMany: jest.fn(), findUnique: jest.fn(), update: jest.fn() },
    assessmentApprovalLog: { create: jest.fn() },
    notificationPreference: { findMany: jest.fn() },
    notification: { createMany: jest.fn() },
    auditLog: { create: jest.fn() },
  },
}));

describe('Exam Module Phase 2 — Policies, Unicode, Preview, Shuffle, Extensions, Release & Analytics', () => {
  const app = createApp();
  const teacherToken = signAccessToken({ sub: 'tch-user-1', role: UserRole.TEACHER });
  const adminToken = signAccessToken({ sub: 'adm-user-1', role: UserRole.ADMIN });
  const studentToken = signAccessToken({ sub: 'stu-user-1', role: UserRole.STUDENT });

  beforeEach(() => {
    jest.clearAllMocks();
    (prisma.auditLog.create as jest.Mock).mockResolvedValue({});
    (prisma.assessmentApprovalLog.create as jest.Mock).mockResolvedValue({});
    (prisma.notificationPreference.findMany as jest.Mock).mockResolvedValue([]);
    (prisma.notification.createMany as jest.Mock).mockResolvedValue({ count: 1 });
    (prisma.student.findMany as jest.Mock).mockResolvedValue([{ userId: 'stu-user-1' }]);
    (prisma.user.findMany as jest.Mock).mockResolvedValue([{ id: 'adm-user-1' }]);
    (prisma.approvalPolicyRule.findUnique as jest.Mock).mockResolvedValue(null);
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

  it('1. supports single Unicode (Tamil/mixed) prompt, sums structured subpart marks without double-counting, and blocks invalid/missing marks', async () => {
    mockTeacher();
    (prisma.question.create as jest.Mock).mockImplementation(async ({ data }) => ({
      id: 'q-struct-1',
      ...data,
    }));

    // Single mixed Unicode prompt + structured subparts (4 + 6 = 10, even though parent marks passed as 99)
    const createRes = await request(app)
      .post('/api/v1/exams/questions')
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({
        gradeId: 'grade-10',
        subjectId: 'sub-math',
        questionType: QuestionType.STRUCTURED,
        prompt: 'சமன்பாடு x^2 - 9 = 0 ஐத் தீர்க்க (Solve):',
        marks: 99,
        subQuestionsJson: [
          { label: '(a)', prompt: 'காரணிப்படுத்துக (Factor)', marks: 4 },
          { label: '(b)', prompt: 'x மதிப்பைக் காண்க (Find x)', marks: 6 },
        ],
      });

    expect(createRes.status).toBe(201);
    expect(createRes.body.data.promptEn).toBe('சமன்பாடு x^2 - 9 = 0 ஐத் தீர்க்க (Solve):');
    expect(createRes.body.data.promptTa).toBe('சமன்பாடு x^2 - 9 = 0 ஐத் தீர்க்க (Solve):');
    expect(Number(createRes.body.data.marks)).toBe(10);

    // Direct helper verification
    expect(
      calculateQuestionEffectiveMarks({
        id: 'q-struct-1',
        questionType: QuestionType.STRUCTURED,
        marks: 99,
        subQuestionsJson: [
          { label: '(a)', marks: 4 },
          { label: '(b)', marks: 6 },
        ],
      }),
    ).toBe(10);

    // Missing/zero marks MUST block exam creation
    const invalidCalc = computeExamTotalMarks([
      { questionId: 'q1', question: { id: 'q1', questionType: QuestionType.MCQ, marks: 0 } },
      { questionId: 'q2', question: { id: 'q2', questionType: QuestionType.SHORT_ANSWER, marks: null } },
    ]);
    expect(invalidCalc.invalidQuestionIds).toEqual(['q1', 'q2']);

    (prisma.question.findMany as jest.Mock).mockResolvedValue([
      { id: 'q-zero', gradeId: 'grade-10', subjectId: 'sub-math', questionType: QuestionType.MCQ, marks: 0 },
    ]);
    const blockedExamRes = await request(app)
      .post('/api/v1/exams')
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({
        gradeId: 'grade-10',
        subjectId: 'sub-math',
        title: 'Invalid Mark Exam',
        examType: ExamType.UNIT_EXAM,
        durationMinutes: 30,
        passMarks: 10,
        startTime: '2026-12-25T09:00:00.000Z',
        endTime: '2026-12-25T10:00:00.000Z',
        questionIds: ['q-zero'],
      });
    expect(blockedExamRes.status).toBe(400);
    expect(blockedExamRes.body.error.details.invalidQuestionIds).toEqual(['q-zero']);
  });

  it('2. allows teacher direct publish for WEEKLY policy exam and blocks bypass for TERM mandatory approval', async () => {
    mockTeacher();
    (prisma.question.findMany as jest.Mock).mockResolvedValue([
      { id: 'q-1', gradeId: 'grade-10', subjectId: 'sub-math', questionType: QuestionType.MCQ, marks: 2 },
    ]);
    (prisma.examination.create as jest.Mock).mockImplementation(async ({ data }) => ({
      id: 'ex-1',
      ...data,
    }));

    // WEEKLY -> DIRECT_PUBLISH
    const weeklyRes = await request(app)
      .post('/api/v1/exams')
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({
        gradeId: 'grade-10',
        subjectId: 'sub-math',
        title: 'Weekly Quiz 1',
        examType: ExamType.UNIT_EXAM,
        policyCategoryKey: 'WEEKLY',
        defaultMarkPerQuestion: 5,
        durationMinutes: 20,
        passMarks: 2,
        startTime: '2026-12-25T09:00:00.000Z',
        endTime: '2026-12-25T10:00:00.000Z',
        isPublished: true,
        questionIds: ['q-1'],
      });

    expect(weeklyRes.status).toBe(201);
    expect(weeklyRes.body.data.isPublished).toBe(true);
    expect(weeklyRes.body.data.approvalStatus).toBe(AssessmentStatus.PUBLISHED);
    expect(Number(weeklyRes.body.data.totalMarks)).toBe(5);
    expect(weeklyRes.body.data.appliedPolicy.policyMode).toBe(ApprovalPolicyMode.DIRECT_PUBLISH);
    expect(prisma.assessmentApprovalLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          entityType: AssessmentEntityType.EXAMINATION,
          toStatus: AssessmentStatus.PUBLISHED,
        }),
      }),
    );

    // TERM -> MANDATORY_ADMIN_APPROVAL (teacher tries isPublished: true -> forced DRAFT)
    const termRes = await request(app)
      .post('/api/v1/exams')
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({
        gradeId: 'grade-10',
        subjectId: 'sub-math',
        title: 'Term 1 Final Exam',
        examType: ExamType.TERM_EXAM,
        durationMinutes: 120,
        passMarks: 40,
        startTime: '2026-12-28T09:00:00.000Z',
        endTime: '2026-12-28T11:00:00.000Z',
        isPublished: true,
        questionIds: ['q-1'],
      });

    expect(termRes.status).toBe(201);
    expect(termRes.body.data.isPublished).toBe(false);
    expect(termRes.body.data.approvalStatus).toBe(AssessmentStatus.DRAFT);
    expect(termRes.body.data.appliedPolicy.policyMode).toBe(ApprovalPolicyMode.MANDATORY_ADMIN_APPROVAL);
  });

  it('3. returns 3-page student preview strictly stripping correctOption, explanations, sampleAnswer, and isCorrect', async () => {
    mockTeacher();
    (prisma.examination.findUnique as jest.Mock).mockResolvedValue({
      id: 'ex-prev-1',
      gradeId: 'grade-10',
      subjectId: 'sub-math',
      titleEn: 'Algebra Preview Test',
      titleTa: 'அட்சரகணிதம்',
      descriptionEn: 'Desc',
      descriptionTa: 'Desc TA',
      instructions: 'Answer all questions.',
      category: 'EXAMINATION',
      customCategory: null,
      examType: ExamType.UNIT_EXAM,
      grade: { id: 'grade-10', nameEn: 'Grade 10' },
      subject: { id: 'sub-math', nameEn: 'Mathematics' },
      startTime: new Date('2026-12-25T09:00:00.000Z'),
      endTime: new Date('2026-12-25T10:00:00.000Z'),
      durationMinutes: 60,
      totalMarks: 2,
      passMarks: 1,
      maxAttempts: 1,
      approvalStatus: AssessmentStatus.DRAFT,
      resultReleaseMode: ResultReleaseMode.IMMEDIATE,
      examQuestions: [
        {
          questionId: 'q-1',
          marksOverride: null,
          question: {
            id: 'q-1',
            questionType: QuestionType.MCQ,
            promptEn: 'What is 3 x 3?',
            promptTa: '3 x 3?',
            diagramUrl: 'https://res.cloudinary.com/demo/image/upload/exams/diagrams/q1.png',
            optionsJson: [
              { key: 'A', textEn: '6', textTa: '6', isCorrect: false },
              { key: 'B', textEn: '9', textTa: '9', isCorrect: true },
            ],
            correctOption: 'B',
            explanationEn: 'Secret explanation',
            explanationTa: 'Secret TA',
            sampleAnswerEn: 'Secret sample',
            subQuestionsJson: null,
            marks: 2,
            topic: null,
          },
        },
      ],
    });

    const res = await request(app)
      .get('/api/v1/exams/ex-prev-1/preview')
      .set('Authorization', `Bearer ${teacherToken}`);

    expect(res.status).toBe(200);
    expect(res.body.data.page1.titleEn).toBe('Algebra Preview Test');
    expect(res.body.data.page3.totalQuestions).toBe(1);

    const serialized = JSON.stringify(res.body.data.page2);
    expect(serialized).not.toContain('correctOption');
    expect(serialized).not.toContain('explanationEn');
    expect(serialized).not.toContain('sampleAnswerEn');
    expect(serialized).not.toContain('isCorrect');
    expect(res.body.data.page2[0].diagramUrl).toContain('exams/diagrams/q1.png');
  });

  it('4. shuffles question order and MCQ options while preserving exact option key mapping', () => {
    const questions = [
      {
        questionId: 'q-1',
        question: {
          id: 'q-1',
          questionType: QuestionType.MCQ,
          optionsJson: [
            { key: 'A', textEn: 'Alpha' },
            { key: 'B', textEn: 'Beta' },
            { key: 'C', textEn: 'Gamma' },
            { key: 'D', textEn: 'Delta' },
          ],
        },
      },
      {
        questionId: 'q-2',
        question: {
          id: 'q-2',
          questionType: QuestionType.MCQ,
          optionsJson: [
            { key: 'A', textEn: '1' },
            { key: 'B', textEn: '2' },
          ],
        },
      },
    ];

    let seed = 0.7;
    const rng = () => {
      seed = (seed * 9301 + 49297) % 233280;
      return seed / 233280;
    };

    const ordering = buildAttemptOrdering(questions, true, true, rng);
    expect(ordering.questionOrder).toHaveLength(2);
    expect(new Set(ordering.questionOrder)).toEqual(new Set(['q-1', 'q-2']));
    expect(new Set(ordering.optionOrder['q-1'])).toEqual(new Set(['A', 'B', 'C', 'D']));

    const reordered = applyAttemptOrdering(
      questions.map((eq) => eq.question),
      ordering,
    );
    const q1 = reordered.find((q) => q.id === 'q-1')!;
    const optB = (q1.optionsJson as Array<{ key: string; textEn: string }>).find((o) => o.key === 'B');
    expect(optB?.textEn).toBe('Beta'); // Original key 'B' ALWAYS maps to 'Beta'
  });

  it('5. allows student extra-time request and applies approved extension ONLY to that student attempt', async () => {
    const origEnd = new Date('2026-12-25T10:00:00.000Z');
    const attemptExpiry = new Date('2026-12-25T09:45:00.000Z');

    mockStudent();
    (prisma.examination.findUnique as jest.Mock).mockResolvedValue({
      id: 'ex-ext-1',
      gradeId: 'grade-10',
      subjectId: 'sub-math',
      titleEn: 'Physics Unit Test',
      titleTa: 'இயற்பியல்',
      isPublished: true,
      endTime: origEnd,
      createdByTeacher: { userId: 'tch-user-1' },
    });
    (prisma.examExtensionRequest.create as jest.Mock).mockImplementation(async ({ data }) => ({
      id: 'ext-req-1',
      ...data,
    }));

    const reqRes = await request(app)
      .post('/api/v1/exams/ex-ext-1/extension-requests')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ reason: 'Lost internet connection for 15 minutes', requestedMinutes: 20 });

    expect(reqRes.status).toBe(201);
    expect(reqRes.body.data.status).toBe(ExtensionRequestStatus.PENDING);

    // Admin approves +20 min
    (prisma.user.findUnique as jest.Mock).mockResolvedValue({
      id: 'adm-user-1',
      role: UserRole.ADMIN,
      fullName: 'Selva Admin',
      isActive: true,
      teacher: null,
      student: null,
      administrator: { id: 'adm-1' },
    });
    (prisma.examExtensionRequest.findUnique as jest.Mock).mockResolvedValue({
      id: 'ext-req-1',
      examinationId: 'ex-ext-1',
      studentId: 'stu-1',
      requestedMinutes: 20,
      originalEndTime: origEnd,
      examination: {
        id: 'ex-ext-1',
        gradeId: 'grade-10',
        subjectId: 'sub-math',
        titleEn: 'Physics Unit Test',
        titleTa: 'இயற்பியல்',
      },
      student: { id: 'stu-1', userId: 'stu-user-1' },
    });
    (prisma.examExtensionRequest.update as jest.Mock).mockImplementation(async ({ data }) => ({
      id: 'ext-req-1',
      ...data,
    }));
    (prisma.examAttempt.findFirst as jest.Mock).mockResolvedValue({
      id: 'att-active-1',
      expiresAt: attemptExpiry,
      status: AttemptStatus.IN_PROGRESS,
    });
    (prisma.examAttempt.update as jest.Mock).mockResolvedValue({});

    const decideRes = await request(app)
      .patch('/api/v1/exams/extension-requests/ext-req-1')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ decision: 'APPROVE', approvedMinutes: 20, comment: 'Verified connectivity drop' });

    expect(decideRes.status).toBe(200);
    expect(decideRes.body.data.status).toBe(ExtensionRequestStatus.APPROVED);
    expect(new Date(decideRes.body.data.revisedEndTime).getTime()).toBe(origEnd.getTime() + 20 * 60_000);
    expect(prisma.examination.update).not.toHaveBeenCalled(); // Global exam.endTime MUST remain untouched
    expect(prisma.examAttempt.update).toHaveBeenCalledWith({
      where: { id: 'att-active-1' },
      data: { expiresAt: new Date(attemptExpiry.getTime() + 20 * 60_000) },
    });
  });

  it('6. enforces resultReleaseMode (DELAYED, SCHEDULED_AT, AFTER_ADMIN_APPROVAL) and marks PENDING_MANUAL_GRADING as provisional', () => {
    const now = new Date('2026-12-25T10:00:00.000Z');

    // DELAYED (30 min after submission) when only 10 min passed -> hidden
    const delayedHidden = evaluateStudentResultVisibility(
      {
        showInstantResults: true,
        showExplanations: true,
        resultsPublished: true,
        resultReleaseMode: ResultReleaseMode.DELAYED,
        resultReleaseDelayMinutes: 30,
        answerReviewPolicy: AnswerReviewPolicy.AFTER_SUBMIT,
      },
      { status: AttemptStatus.GRADED, submittedAt: new Date('2026-12-25T09:50:00.000Z') },
      now,
    );
    expect(delayedHidden.marksVisible).toBe(false);
    expect(delayedHidden.answersVisible).toBe(false);

    // SCHEDULED_AT in the future -> hidden
    const schedHidden = evaluateStudentResultVisibility(
      {
        showInstantResults: true,
        showExplanations: true,
        resultsPublished: true,
        resultReleaseMode: ResultReleaseMode.SCHEDULED_AT,
        resultReleaseAt: new Date('2026-12-26T08:00:00.000Z'),
      },
      { status: AttemptStatus.GRADED, submittedAt: new Date('2026-12-25T09:00:00.000Z') },
      now,
    );
    expect(schedHidden.marksVisible).toBe(false);

    // AFTER_ADMIN_APPROVAL when unpublished -> hidden
    const approvalHidden = evaluateStudentResultVisibility(
      {
        showInstantResults: true,
        showExplanations: true,
        resultsPublished: false,
        resultReleaseMode: ResultReleaseMode.AFTER_ADMIN_APPROVAL,
      },
      { status: AttemptStatus.GRADED, submittedAt: new Date('2026-12-25T09:00:00.000Z') },
      now,
    );
    expect(approvalHidden.marksVisible).toBe(false);

    // IMMEDIATE + PENDING_MANUAL_GRADING -> isProvisional: true
    const provisional = evaluateStudentResultVisibility(
      {
        showInstantResults: true,
        showExplanations: true,
        resultsPublished: true,
        resultReleaseMode: ResultReleaseMode.IMMEDIATE,
        answerReviewPolicy: AnswerReviewPolicy.AFTER_SUBMIT,
      },
      { status: AttemptStatus.PENDING_MANUAL_GRADING, submittedAt: new Date('2026-12-25T09:55:00.000Z') },
      now,
    );
    expect(provisional.isProvisional).toBe(true);
    expect(provisional.marksVisible).toBe(true);
  });

  it('7. computes accurate exam analytics excluding pending/in-progress from final average and mapping topics strictly', async () => {
    (prisma.examination.findUnique as jest.Mock).mockResolvedValue({
      id: 'ex-an-1',
      titleEn: 'Grade 10 Mid Exam',
      titleTa: 'இடைப் பரீட்சை',
      category: 'EXAMINATION',
      examType: ExamType.UNIT_EXAM,
      gradeId: 'grade-10',
      subjectId: 'sub-math',
      totalMarks: 10,
      passMarks: 5,
      durationMinutes: 45,
      startTime: new Date('2026-12-20T09:00:00.000Z'),
      endTime: new Date('2026-12-20T10:00:00.000Z'),
      resultsPublished: true,
      grade: { nameEn: 'Grade 10' },
      subject: { nameEn: 'Mathematics' },
      examQuestions: [
        {
          questionId: 'q1',
          marksOverride: null,
          question: {
            id: 'q1',
            questionType: QuestionType.MCQ,
            promptEn: 'Easy MCQ',
            marks: 5,
            topicId: 'top-alg',
            topic: { id: 'top-alg', titleEn: 'Algebra', titleTa: 'அட்சரகணிதம்' },
          },
        },
        {
          questionId: 'q2',
          marksOverride: null,
          question: {
            id: 'q2',
            questionType: QuestionType.MCQ,
            promptEn: 'Hard MCQ (unmapped topic)',
            marks: 5,
            topicId: null,
            topic: null,
          },
        },
      ],
      attempts: [
        {
          id: 'a1',
          studentId: 's1',
          attemptNumber: 1,
          status: AttemptStatus.GRADED,
          autoMarks: 10,
          manualMarks: 0,
          totalMarks: 10,
          percentage: 100,
          passed: true,
          submittedAt: new Date('2026-12-20T09:30:00.000Z'),
          student: { admissionNumber: 'SEC-001', user: { fullName: 'Student One' } },
          answers: [
            { questionId: 'q1', selectedOption: 'A', isCorrect: true, marksAwarded: 5, gradedAt: new Date() },
            { questionId: 'q2', selectedOption: 'B', isCorrect: true, marksAwarded: 5, gradedAt: new Date() },
          ],
        },
        {
          id: 'a2',
          studentId: 's2',
          attemptNumber: 1,
          status: AttemptStatus.GRADED,
          autoMarks: 5,
          manualMarks: 0,
          totalMarks: 5,
          percentage: 50,
          passed: true,
          submittedAt: new Date('2026-12-20T09:40:00.000Z'),
          student: { admissionNumber: 'SEC-002', user: { fullName: 'Student Two' } },
          answers: [
            { questionId: 'q1', selectedOption: 'A', isCorrect: true, marksAwarded: 5, gradedAt: new Date() },
            { questionId: 'q2', selectedOption: 'C', isCorrect: false, marksAwarded: 0, gradedAt: new Date() },
          ],
        },
        {
          id: 'a3',
          studentId: 's3',
          attemptNumber: 1,
          status: AttemptStatus.PENDING_MANUAL_GRADING,
          autoMarks: 0,
          manualMarks: 0,
          totalMarks: 0,
          percentage: 0,
          passed: null,
          submittedAt: new Date('2026-12-20T09:50:00.000Z'),
          student: { admissionNumber: 'SEC-003', user: { fullName: 'Student Three' } },
          answers: [],
        },
      ],
    });
    (prisma.student.findMany as jest.Mock).mockResolvedValue([
      { id: 's1', admissionNumber: 'SEC-001', user: { fullName: 'Student One' } },
      { id: 's2', admissionNumber: 'SEC-002', user: { fullName: 'Student Two' } },
      { id: 's3', admissionNumber: 'SEC-003', user: { fullName: 'Student Three' } },
      { id: 's4', admissionNumber: 'SEC-004', user: { fullName: 'Student Four' } },
    ]);

    const analytics = await buildExamAnalytics('ex-an-1');
    expect(analytics.counts).toEqual({
      eligibleCount: 4,
      startedCount: 3,
      submittedCount: 3,
      gradedCount: 2,
      absentCount: 1,
      incompleteCount: 0,
      pendingManualCount: 1,
    });
    expect(analytics.isProvisional).toBe(true);
    // Average MUST be (10 + 5) / 2 = 7.5 (NOT counting pending student s3 as 0!)
    expect(analytics.averageMarks).toBe(7.5);
    expect(analytics.highestMarks).toBe(10);
    expect(analytics.lowestMarks).toBe(5);
    expect(analytics.passRate).toBe(100);
    // Hardest question MUST be q2 (33.33% vs q1 66.67%)
    expect(analytics.hardestQuestions[0].questionId).toBe('q2');
    // Topic performance MUST only contain mapped topic `top-alg` (never unmapped q2)
    expect(analytics.topicPerformance).toHaveLength(1);
    expect(analytics.topicPerformance[0].topicId).toBe('top-alg');
    expect(analytics.topicPerformance[0].classification).toBe('STRONG');
  });
});
