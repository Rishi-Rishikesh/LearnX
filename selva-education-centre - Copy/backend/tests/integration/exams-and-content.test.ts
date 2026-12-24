import request from 'supertest';
import { ApprovalStatus, AttemptStatus, MarkingMode, QuestionType, UserRole } from '@prisma/client';
import { createApp } from '../../src/app';
import { signAccessToken } from '../../src/utils/jwt';
import { prisma } from '../../src/config/prisma';

const mockTx = {
  examAttempt: {
    findUnique: jest.fn(),
    update: jest.fn(),
  },
  studentAnswer: {
    upsert: jest.fn(),
  },
};

jest.mock('../../src/config/prisma', () => ({
  prisma: {
    $queryRaw: jest.fn().mockResolvedValue([1]),
    $transaction: jest.fn((cb: (tx: typeof mockTx) => unknown) => cb(mockTx)),
    user: { findUnique: jest.fn() },
    learningMaterial: { findUnique: jest.fn() },
  },
}));

describe('Exam Auto-Grading & Content Isolation Integration', () => {
  const app = createApp();

  beforeEach(() => {
    (prisma.user.findUnique as jest.Mock).mockResolvedValue({
      id: 'stu-user-1',
      username: 'student.arun',
      fullName: 'Arun Prakash',
      role: UserRole.STUDENT,
      preferredLanguage: 'EN',
      isActive: true,
      student: { id: 'stu-1', gradeId: 'grade-10' },
      teacher: null,
      administrator: null,
    });
  });

  it('auto-grades MCQs and sets PENDING_MANUAL_GRADING when short-answer questions exist', async () => {
    mockTx.examAttempt.findUnique.mockResolvedValue({
      id: 'att-1',
      studentId: 'stu-1',
      status: AttemptStatus.IN_PROGRESS,
      answers: [],
      examination: {
        id: 'exam-1',
        totalMarks: 5,
        passMarks: 2.5,
        examQuestions: [
          {
            questionId: 'q-mcq',
            marksOverride: null,
            question: {
              id: 'q-mcq',
              questionType: QuestionType.MCQ,
              correctOption: 'A',
              marks: 2,
            },
          },
          {
            questionId: 'q-sa',
            marksOverride: null,
            question: {
              id: 'q-sa',
              questionType: QuestionType.SHORT_ANSWER,
              correctOption: null,
              marks: 3,
            },
          },
        ],
      },
    });

    mockTx.studentAnswer.upsert.mockResolvedValue({});
    mockTx.examAttempt.update.mockImplementation(async ({ data }) => ({ id: 'att-1', ...data }));

    const token = signAccessToken({ sub: 'stu-user-1', role: UserRole.STUDENT });
    const res = await request(app)
      .post('/api/v1/exams/attempts/att-1/submit')
      .set('Authorization', `Bearer ${token}`)
      .send({
        answers: [
          { questionId: 'q-mcq', selectedOption: 'A' },
          { questionId: 'q-sa', shortAnswerText: 'x = -2' },
        ],
      });

    expect(res.status).toBe(200);
    expect(res.body.data.autoMarks).toBe(2);
    expect(res.body.data.status).toBe(AttemptStatus.PENDING_MANUAL_GRADING);
    expect(mockTx.studentAnswer.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({
          questionId: 'q-mcq',
          markingMode: MarkingMode.AUTO_MARKED,
          isCorrect: true,
          marksAwarded: 2,
        }),
      }),
    );
    expect(mockTx.studentAnswer.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({
          questionId: 'q-sa',
          markingMode: MarkingMode.TEACHER_MARKED,
        }),
      }),
    );
  });

  it('blocks student from viewing unapproved or different-grade material', async () => {
    (prisma.learningMaterial.findUnique as jest.Mock).mockResolvedValue({
      id: 'mat-1',
      gradeId: 'grade-10',
      subjectId: 'sub-math',
      approvalStatus: ApprovalStatus.PENDING,
      isActive: true,
      files: [],
    });

    const token = signAccessToken({ sub: 'stu-user-1', role: UserRole.STUDENT });
    const res = await request(app)
      .get('/api/v1/content/mat-1')
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
  });
});
