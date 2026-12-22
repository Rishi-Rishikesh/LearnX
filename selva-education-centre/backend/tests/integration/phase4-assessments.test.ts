import request from 'supertest';
import {
  AnswerReviewPolicy,
  AttemptStatus,
  ExamType,
  QuestionType,
  UserRole,
} from '@prisma/client';
import { createApp } from '../../src/app';
import { signAccessToken } from '../../src/utils/jwt';
import { prisma } from '../../src/config/prisma';

jest.mock('../../src/config/prisma', () => ({
  prisma: {
    $queryRaw: jest.fn().mockResolvedValue([1]),
    user: { findUnique: jest.fn(), findMany: jest.fn() },
    examination: { findMany: jest.fn(), findUnique: jest.fn(), update: jest.fn() },
    assignment: { findMany: jest.fn(), findUnique: jest.fn(), delete: jest.fn() },
    assignmentSubmission: { count: jest.fn() },
    examAttempt: { findUnique: jest.fn(), findMany: jest.fn() },
    question: { findUnique: jest.fn(), update: jest.fn() },
    teacherAssignment: { findUnique: jest.fn(), findMany: jest.fn() },
    notificationPreference: { findMany: jest.fn() },
    notification: { createMany: jest.fn() },
    auditLog: { create: jest.fn() },
  },
}));

describe('Phase 4 — Unified Assessments, AnswerReviewPolicy & Result Publication', () => {
  const app = createApp();

  const studentAToken = signAccessToken({ sub: 'stu-user-a', role: UserRole.STUDENT });
  const teacherToken = signAccessToken({ sub: 'tch-user-1', role: UserRole.TEACHER });

  beforeEach(() => {
    jest.clearAllMocks();
    (prisma.auditLog.create as jest.Mock).mockResolvedValue({});
    (prisma.notificationPreference.findMany as jest.Mock).mockResolvedValue([]);
    (prisma.notification.createMany as jest.Mock).mockResolvedValue({ count: 0 });
    (prisma.user.findMany as jest.Mock).mockResolvedValue([]);
  });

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

  it('GET /assessments returns unified MCQ_QUIZ, ASSIGNMENT, and EXAM scoped to registered subjects', async () => {
    mockStudentAMathOnly();
    const soon = new Date(Date.now() + 86_400_000);
    const later = new Date(Date.now() + 3 * 86_400_000);

    (prisma.examination.findMany as jest.Mock).mockResolvedValue([
      {
        id: 'quiz-1',
        examType: ExamType.PRACTICE_TEST,
        titleEn: 'Algebra MCQ Quiz',
        titleTa: 'அட்சரகணித MCQ',
        startTime: new Date(),
        endTime: soon,
        durationMinutes: 15,
        totalMarks: 10,
        passMarks: 5,
        isPublished: true,
        resultsPublished: true,
        answerReviewPolicy: AnswerReviewPolicy.AFTER_SUBMIT,
        _count: { examQuestions: 5, attempts: 0 },
        attempts: [],
      },
      {
        id: 'exam-1',
        examType: ExamType.TERM_EXAM,
        titleEn: 'Term 1 Math Exam',
        titleTa: 'தவணை 1 கணித பரீட்சை',
        startTime: new Date(),
        endTime: later,
        durationMinutes: 90,
        totalMarks: 100,
        passMarks: 40,
        isPublished: true,
        resultsPublished: false,
        answerReviewPolicy: AnswerReviewPolicy.AFTER_TEACHER_RELEASE,
        _count: { examQuestions: 20, attempts: 1 },
        attempts: [
          {
            id: 'att-term-1',
            attemptNumber: 1,
            status: AttemptStatus.GRADED,
            autoMarks: 60,
            manualMarks: 25,
            totalMarks: 85,
            percentage: 85,
            passed: true,
          },
        ],
      },
    ]);
    (prisma.assignment.findMany as jest.Mock).mockResolvedValue([
      {
        id: 'asg-1',
        titleEn: 'Quadratic Worksheet',
        titleTa: 'இருபடி பயிற்சித்தாள்',
        instructionsEn: 'Solve 1–10',
        instructionsTa: '1–10 தீர்க்கவும்',
        maxMarks: 20,
        dueDate: later,
        isPublished: true,
        attachmentKey: null,
        attachmentObjectId: null,
        submissions: [],
      },
    ]);

    const res = await request(app)
      .get('/api/v1/assessments')
      .set('Authorization', `Bearer ${studentAToken}`);

    expect(res.status).toBe(200);
    expect(res.body.data.summary).toEqual({
      mcqQuizzesCount: 1,
      assignmentsCount: 1,
      examsCount: 1,
      questionPapersCount: 0,
      pendingCount: 2,
    });

    // Unpublished exam marks must be masked on unified feed too
    const termExam = res.body.data.items.find((i: { id: string }) => i.id === 'exam-1');
    expect(termExam.latestAttempt.totalMarks).toBeNull();
    expect(termExam.latestAttempt.percentage).toBeNull();

    // Querying unregistered subject -> 403
    const denyRes = await request(app)
      .get('/api/v1/assessments?subjectId=sub-sci')
      .set('Authorization', `Bearer ${studentAToken}`);
    expect(denyRes.status).toBe(403);
  });

  it('enforces AnswerReviewPolicy.AFTER_EXAM_CLOSES and NEVER on exam results', async () => {
    mockStudentAMathOnly();
    const baseAttempt = {
      id: 'att-1',
      studentId: 'stu-a',
      status: AttemptStatus.GRADED,
      autoMarks: 2,
      manualMarks: 0,
      totalMarks: 2,
      percentage: 100,
      passed: true,
      answers: [{ questionId: 'q1', selectedOption: 'A', isCorrect: true, marksAwarded: 2 }],
    };

    // AFTER_EXAM_CLOSES while exam is still open -> marks shown, correct answers HIDDEN
    (prisma.examAttempt.findUnique as jest.Mock).mockResolvedValue({
      ...baseAttempt,
      examination: {
        id: 'ex-open',
        titleEn: 'Open Exam',
        titleTa: 'திறந்த பரீட்சை',
        gradeId: 'grade-10',
        subjectId: 'sub-math',
        totalMarks: 2,
        showInstantResults: true,
        showExplanations: true,
        resultsPublished: true,
        answerReviewPolicy: AnswerReviewPolicy.AFTER_EXAM_CLOSES,
        endTime: new Date(Date.now() + 3_600_000),
        examQuestions: [
          {
            questionId: 'q1',
            marksOverride: null,
            question: {
              id: 'q1',
              questionType: QuestionType.MCQ,
              promptEn: '2+2?',
              promptTa: '2+2?',
              marks: 2,
              correctOption: 'A',
              explanationEn: 'Basic addition',
              explanationTa: 'கூட்டல்',
              topic: null,
            },
          },
        ],
      },
    });

    const openRes = await request(app)
      .get('/api/v1/exams/attempts/att-1/result')
      .set('Authorization', `Bearer ${studentAToken}`);
    expect(openRes.status).toBe(200);
    expect(openRes.body.data.attempt.totalMarks).toBe(2);
    expect(openRes.body.data.questions[0].correctOption).toBeNull();
    expect(openRes.body.data.questions[0].explanationEn).toBeNull();
    expect(openRes.body.data.examination.answersVisible).toBe(false);

    // resultsPublished = false -> marks AND answers HIDDEN
    (prisma.examAttempt.findUnique as jest.Mock).mockResolvedValue({
      ...baseAttempt,
      examination: {
        id: 'ex-held',
        titleEn: 'Held Exam',
        titleTa: 'நிறுத்தப்பட்ட பரீட்சை',
        gradeId: 'grade-10',
        subjectId: 'sub-math',
        totalMarks: 2,
        showInstantResults: true,
        showExplanations: true,
        resultsPublished: false,
        answerReviewPolicy: AnswerReviewPolicy.AFTER_TEACHER_RELEASE,
        endTime: new Date(Date.now() - 3_600_000),
        examQuestions: [
          {
            questionId: 'q1',
            marksOverride: null,
            question: {
              id: 'q1',
              questionType: QuestionType.MCQ,
              promptEn: '2+2?',
              promptTa: '2+2?',
              marks: 2,
              correctOption: 'A',
              explanationEn: 'Basic addition',
              explanationTa: 'கூட்டல்',
              topic: null,
            },
          },
        ],
      },
    });

    const heldRes = await request(app)
      .get('/api/v1/exams/attempts/att-1/result')
      .set('Authorization', `Bearer ${studentAToken}`);
    expect(heldRes.status).toBe(200);
    expect(heldRes.body.data.attempt.totalMarks).toBeNull();
    expect(heldRes.body.data.attempt.percentage).toBeNull();
    expect(heldRes.body.data.questions[0].marksAwarded).toBeNull();
    expect(heldRes.body.data.questions[0].correctOption).toBeNull();
  });

  it('PATCH /exams/:id/publish-results publishes results, notifies students, and logs audit', async () => {
    mockTeacher();
    (prisma.examination.findUnique as jest.Mock).mockResolvedValue({
      id: 'ex-held',
      gradeId: 'grade-10',
      subjectId: 'sub-math',
      titleEn: 'Term Exam',
      titleTa: 'தவணைப் பரீட்சை',
      resultsPublished: false,
    });
    (prisma.teacherAssignment.findUnique as jest.Mock).mockResolvedValue({
      teacherId: 'tch-1',
      gradeId: 'grade-10',
      subjectId: 'sub-math',
    });
    (prisma.examination.update as jest.Mock).mockResolvedValue({
      id: 'ex-held',
      resultsPublished: true,
    });
    (prisma.examAttempt.findMany as jest.Mock).mockResolvedValue([
      { student: { userId: 'stu-user-a' } },
    ]);

    const res = await request(app)
      .patch('/api/v1/exams/ex-held/publish-results')
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({ resultsPublished: true });

    expect(res.status).toBe(200);
    expect(res.body.data.resultsPublished).toBe(true);
    expect(prisma.notification.createMany).toHaveBeenCalled();
    expect(prisma.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ action: 'EXAM_RESULTS_PUBLISHED', entityId: 'ex-held' }),
      }),
    );
  });

  it('DELETE /assignments/:id returns 409 when student submissions already exist', async () => {
    mockTeacher();
    (prisma.assignment.findUnique as jest.Mock).mockResolvedValue({
      id: 'asg-with-subs',
      gradeId: 'grade-10',
      subjectId: 'sub-math',
    });
    (prisma.teacherAssignment.findUnique as jest.Mock).mockResolvedValue({
      teacherId: 'tch-1',
      gradeId: 'grade-10',
      subjectId: 'sub-math',
    });
    (prisma.assignmentSubmission.count as jest.Mock).mockResolvedValue(3);

    const res = await request(app)
      .delete('/api/v1/assignments/asg-with-subs')
      .set('Authorization', `Bearer ${teacherToken}`);

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('CONFLICT');
    expect(prisma.assignment.delete).not.toHaveBeenCalled();
  });
});
