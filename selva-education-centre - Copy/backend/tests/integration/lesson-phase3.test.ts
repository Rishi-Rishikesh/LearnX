import request from 'supertest';
import {
  AssessmentCoverageType,
  AssessmentStatus,
  AssessmentVisibilityScope,
  AttemptStatus,
  ExamType,
  LessonPublishStatus,
  QuestionType,
  SubmissionStatus,
  UserRole,
} from '@prisma/client';
import { createApp } from '../../src/app';
import { signAccessToken } from '../../src/utils/jwt';
import { prisma } from '../../src/config/prisma';
import {
  buildLessonPerformanceAnalytics,
  buildStudentRecommendations,
  getLessonRelatedAssessments,
  validateCoverageTargets,
} from '../../src/modules/lessons/lessonCoverage.service';

jest.mock('../../src/config/prisma', () => ({
  prisma: {
    $queryRaw: jest.fn().mockResolvedValue([1]),
    user: { findUnique: jest.fn(), findMany: jest.fn() },
    student: { findMany: jest.fn() },
    teacherAssignment: { findUnique: jest.fn(), findFirst: jest.fn(), findMany: jest.fn() },
    approvalPolicyRule: { findUnique: jest.fn(), findMany: jest.fn() },
    lesson: { findMany: jest.fn(), findUnique: jest.fn() },
    syllabusChapter: { findMany: jest.fn() },
    syllabusUnit: { findMany: jest.fn() },
    studentLessonProgress: { findMany: jest.fn() },
    question: { create: jest.fn(), findMany: jest.fn() },
    assignment: { create: jest.fn(), findMany: jest.fn() },
    examination: { create: jest.fn(), findMany: jest.fn() },
    examAttempt: { findMany: jest.fn() },
    assessmentApprovalLog: { create: jest.fn() },
    notificationPreference: { findMany: jest.fn() },
    notification: { createMany: jest.fn() },
    auditLog: { create: jest.fn() },
  },
}));

describe('Phase L3 — Coverage Linking, Question-Lesson Mapping, Recommendations & Analytics', () => {
  const app = createApp();
  const teacherToken = signAccessToken({ sub: 'tch-1', role: UserRole.TEACHER });

  beforeEach(() => {
    jest.clearAllMocks();
    (prisma.auditLog.create as jest.Mock).mockResolvedValue({});
    (prisma.assessmentApprovalLog.create as jest.Mock).mockResolvedValue({});
    (prisma.notificationPreference.findMany as jest.Mock).mockResolvedValue([]);
    (prisma.notification.createMany as jest.Mock).mockResolvedValue({ count: 0 });
    (prisma.user.findMany as jest.Mock).mockResolvedValue([]);
    (prisma.student.findMany as jest.Mock).mockResolvedValue([]);
    (prisma.approvalPolicyRule.findUnique as jest.Mock).mockResolvedValue(null);
    (prisma.user.findUnique as jest.Mock).mockResolvedValue({
      id: 'tch-1',
      role: UserRole.TEACHER,
      fullName: 'K. Selvakumar',
      isActive: true,
      teacher: { id: 't-1', teacherAssignments: [{ gradeId: 'grade-10', subjectId: 'sub-math' }] },
      student: null,
      administrator: null,
    });
    (prisma.teacherAssignment.findUnique as jest.Mock).mockResolvedValue({
      teacherId: 't-1',
      gradeId: 'grade-10',
      subjectId: 'sub-math',
    });
  });

  it('1. validates coverage targets against grade/subject and persists shared assignment/exam links without duplication', async () => {
    // Mismatched lesson grade/subject -> throws 400
    (prisma.lesson.findMany as jest.Mock).mockResolvedValue([
      { id: 'les-sci', gradeId: 'grade-10', subjectId: 'sub-science' },
    ]);
    await expect(
      validateCoverageTargets({
        gradeId: 'grade-10',
        subjectId: 'sub-math',
        coverageType: AssessmentCoverageType.SINGLE_LESSON,
        lessonIds: ['les-sci'],
      }),
    ).rejects.toMatchObject({ statusCode: 400 });

    // SINGLE_LESSON with 2 lessonIds -> throws 400
    await expect(
      validateCoverageTargets({
        gradeId: 'grade-10',
        subjectId: 'sub-math',
        coverageType: AssessmentCoverageType.SINGLE_LESSON,
        lessonIds: ['l1', 'l2'],
      }),
    ).rejects.toMatchObject({ statusCode: 400 });

    // Valid CHAPTER coverage exam creation links chapter without duplicating records
    (prisma.syllabusChapter.findMany as jest.Mock).mockResolvedValue([
      { id: 'ch-1', unit: { syllabus: { gradeId: 'grade-10', subjectId: 'sub-math' } } },
    ]);
    (prisma.question.findMany as jest.Mock).mockResolvedValue([
      { id: 'q-1', gradeId: 'grade-10', subjectId: 'sub-math', questionType: QuestionType.MCQ, marks: 5 },
    ]);
    (prisma.examination.create as jest.Mock).mockImplementation(async ({ data }) => ({
      id: 'ex-ch-1',
      ...data,
    }));

    const examRes = await request(app)
      .post('/api/v1/exams')
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({
        gradeId: 'grade-10',
        subjectId: 'sub-math',
        title: 'Chapter 1 Exam',
        examType: ExamType.UNIT_EXAM,
        policyCategoryKey: 'WEEKLY',
        coverageType: AssessmentCoverageType.CHAPTER,
        visibilityScope: AssessmentVisibilityScope.BOTH,
        chapterIds: ['ch-1'],
        durationMinutes: 45,
        passMarks: 2,
        startTime: '2026-12-25T09:00:00.000Z',
        endTime: '2026-12-25T10:00:00.000Z',
        questionIds: ['q-1'],
      });
    expect(examRes.status).toBe(201);
    expect(prisma.examination.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          coverageType: AssessmentCoverageType.CHAPTER,
          visibilityScope: AssessmentVisibilityScope.BOTH,
          chapterLinks: { create: [{ chapterId: 'ch-1' }] },
        }),
      }),
    );
  });

  it('2. persists multi-lesson QuestionLessonLink mappings when creating a question', async () => {
    (prisma.question.create as jest.Mock).mockImplementation(async ({ data }) => ({
      id: 'q-multi-1',
      ...data,
    }));

    const res = await request(app)
      .post('/api/v1/exams/questions')
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({
        gradeId: 'grade-10',
        subjectId: 'sub-math',
        questionType: QuestionType.SHORT_ANSWER,
        prompt: 'Combine concepts from lessons 1 and 2.',
        marks: 4,
        topicId: 'top-1',
        lessonIds: ['les-1', 'les-2', 'les-1'],
      });

    expect(res.status).toBe(201);
    expect(prisma.question.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          lessonLinks: {
            create: [
              { lessonId: 'les-1', topicId: 'top-1' },
              { lessonId: 'les-2', topicId: 'top-1' },
            ],
          },
        }),
      }),
    );
  });

  it('3. deduplicates lesson-related assignments and exams and computes availability statuses', async () => {
    const future = new Date(Date.now() + 86_400_000);
    (prisma.assignment.findMany as jest.Mock).mockResolvedValue([
      {
        id: 'asg-dup',
        titleEn: 'Shared HW',
        titleTa: 'Shared HW',
        coverageType: AssessmentCoverageType.CHAPTER,
        visibilityScope: AssessmentVisibilityScope.BOTH,
        workCategory: 'HOMEWORK',
        isGraded: true,
        maxMarks: 20,
        dueDate: future,
        submissions: [{ status: SubmissionStatus.SUBMITTED, marks: null, feedback: null }],
      },
      {
        id: 'asg-dup', // duplicate link row
        titleEn: 'Shared HW',
        titleTa: 'Shared HW',
        coverageType: AssessmentCoverageType.CHAPTER,
        visibilityScope: AssessmentVisibilityScope.BOTH,
        workCategory: 'HOMEWORK',
        isGraded: true,
        maxMarks: 20,
        dueDate: future,
        submissions: [{ status: SubmissionStatus.SUBMITTED, marks: null, feedback: null }],
      },
    ]);
    (prisma.examination.findMany as jest.Mock).mockResolvedValue([
      {
        id: 'ex-upcoming',
        titleEn: 'Unit Test',
        titleTa: 'Unit Test',
        examType: ExamType.UNIT_EXAM,
        coverageType: AssessmentCoverageType.UNIT,
        visibilityScope: AssessmentVisibilityScope.BOTH,
        durationMinutes: 60,
        totalMarks: 50,
        startTime: future,
        endTime: new Date(future.getTime() + 3600_000),
        resultsPublished: true,
        attempts: [],
      },
      {
        id: 'ex-unpub',
        titleEn: 'Held Result Exam',
        titleTa: 'Held',
        examType: ExamType.TERM_EXAM,
        coverageType: AssessmentCoverageType.UNIT,
        visibilityScope: AssessmentVisibilityScope.BOTH,
        durationMinutes: 60,
        totalMarks: 50,
        startTime: new Date(Date.now() - 7200_000),
        endTime: new Date(Date.now() - 3600_000),
        resultsPublished: false,
        attempts: [{ status: AttemptStatus.GRADED, totalMarks: 45, percentage: 90 }],
      },
    ]);

    const related = await getLessonRelatedAssessments(
      { id: 'les-1', gradeId: 'grade-10', subjectId: 'sub-math', chapterId: 'ch-1', unitId: 'u-1' },
      'stu-1',
    );
    expect(related.assignments).toHaveLength(1);
    expect(related.assignments[0].availabilityStatus).toBe('SUBMITTED');
    expect(related.examinations[0].availabilityStatus).toBe('UPCOMING');
    expect(related.examinations[1].availabilityStatus).toBe('AWAITING_RESULTS');
    expect(related.examinations[1].totalMarksObtained).toBeNull();
  });

  it('4. enforces transparent recommendation rules: NEVER recommends revision from a single graded assessment', async () => {
    (prisma.lesson.findMany as jest.Mock).mockResolvedValue([
      {
        id: 'les-done',
        titleEn: 'Algebra Basics',
        titleTa: 'அட்சரகணிதம்',
        status: LessonPublishStatus.PUBLISHED,
        subject: { nameEn: 'Mathematics' },
        sections: [{ id: 'sec-p1' }],
      },
    ]);
    (prisma.studentLessonProgress.findMany as jest.Mock).mockResolvedValue([
      { lessonId: 'les-done', completedAt: new Date(), practiceCompleted: false },
    ]);
    (prisma.assignment.findMany as jest.Mock).mockResolvedValue([]);

    // Case A: ONLY 1 low graded attempt -> MUST NOT trigger REVISION_RECOMMENDED
    (prisma.examAttempt.findMany as jest.Mock).mockResolvedValueOnce([
      {
        id: 'att-1',
        answers: [
          {
            marksAwarded: 0,
            question: {
              marks: 10,
              lessonLinks: [
                { lessonId: 'les-done', lesson: { id: 'les-done', titleEn: 'Algebra Basics', titleTa: 'அட்சரகணிதம்', subject: { nameEn: 'Mathematics' } } },
              ],
            },
          },
        ],
      },
    ]);
    const recOne = await buildStudentRecommendations('stu-1', 'grade-10', ['sub-math']);
    expect(recOne.some((r) => r.type === 'INCOMPLETE_PRACTICE')).toBe(true);
    expect(recOne.some((r) => r.type === 'REVISION_RECOMMENDED')).toBe(false);

    // Case B: 2 low graded attempts (< 60%) -> triggers REVISION_RECOMMENDED
    (prisma.examAttempt.findMany as jest.Mock).mockResolvedValueOnce([
      {
        id: 'att-1',
        answers: [
          {
            marksAwarded: 2,
            question: {
              marks: 10,
              lessonLinks: [
                { lessonId: 'les-done', lesson: { id: 'les-done', titleEn: 'Algebra Basics', titleTa: 'அட்சரகணிதம்', subject: { nameEn: 'Mathematics' } } },
              ],
            },
          },
        ],
      },
      {
        id: 'att-2',
        answers: [
          {
            marksAwarded: 4,
            question: {
              marks: 10,
              lessonLinks: [
                { lessonId: 'les-done', lesson: { id: 'les-done', titleEn: 'Algebra Basics', titleTa: 'அட்சரகணிதம்', subject: { nameEn: 'Mathematics' } } },
              ],
            },
          },
        ],
      },
    ]);
    const recTwo = await buildStudentRecommendations('stu-1', 'grade-10', ['sub-math']);
    expect(recTwo.some((r) => r.type === 'REVISION_RECOMMENDED')).toBe(true);
  });

  it('5. aggregates lesson, chapter, and unit performance strictly from GRADED mapped answers', async () => {
    (prisma.lesson.findMany as jest.Mock).mockResolvedValue([
      {
        id: 'les-1',
        titleEn: 'Lesson 1',
        titleTa: 'பாடம் 1',
        unitId: 'u-1',
        chapterId: 'ch-1',
        unit: { id: 'u-1', titleEn: 'Unit 1', titleTa: 'அலகு 1' },
        chapter: { id: 'ch-1', titleEn: 'Chapter 1', titleTa: 'அத்தியாயம் 1' },
        studentProgress: [{ studentId: 's1', completedAt: new Date(), practiceCompleted: true }],
        questionLinks: [
          {
            question: {
              id: 'q1',
              marks: 10,
              studentAnswers: [
                { marksAwarded: 8, isCorrect: false },
                { marksAwarded: null, isCorrect: null }, // ungraded -> excluded
              ],
            },
          },
        ],
      },
    ]);

    const analytics = await buildLessonPerformanceAnalytics({ gradeId: 'grade-10', subjectId: 'sub-math' });
    expect(analytics.byLesson[0].averagePercentage).toBe(80);
    expect(analytics.byLesson[0].evaluatedAnswers).toBe(1);
    expect(analytics.byChapter[0].averagePercentage).toBe(80);
    expect(analytics.byUnit[0].averagePercentage).toBe(80);
    expect(analytics.byLesson[0].completedStudents).toBe(1);
  });
});
