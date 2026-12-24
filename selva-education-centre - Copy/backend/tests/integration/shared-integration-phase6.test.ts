import request from 'supertest';
import {
  AttemptStatus,
  AttendanceStatus,
  PartSubmissionStatus,
  SubmissionStatus,
  UserRole,
} from '@prisma/client';
import { createApp } from '../../src/app';
import { signAccessToken } from '../../src/utils/jwt';
import { prisma } from '../../src/config/prisma';
import {
  buildAdminMonthlyReport,
  buildStudentAcademicReport,
} from '../../src/modules/reports/reports.service';

jest.mock('../../src/config/prisma', () => ({
  prisma: {
    $queryRaw: jest.fn().mockResolvedValue([1]),
    user: { findUnique: jest.fn() },
    student: { findUnique: jest.fn(), findUniqueOrThrow: jest.fn(), count: jest.fn() },
    teacher: { count: jest.fn() },
    grade: { findMany: jest.fn() },
    learningMaterial: { count: jest.fn() },
    examination: { findMany: jest.fn() },
    assignment: { findMany: jest.fn() },
    examAttempt: { findMany: jest.fn(), count: jest.fn() },
    assignmentSubmission: { findMany: jest.fn() },
    attendanceRecord: { findMany: jest.fn() },
    auditLog: { create: jest.fn() },
  },
}));

describe('Phase 6 — Shared Progress, Provisional Flags & Non-Graded Exclusion', () => {
  const app = createApp();
  const studentToken = signAccessToken({ sub: 'stu-user-1', role: UserRole.STUDENT });

  beforeEach(() => {
    jest.clearAllMocks();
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
  });

  it('1. GET /progress/student separates exams, graded assignments, practice, and part-completion while masking unpublished & provisional exams', async () => {
    (prisma.student.findUnique as jest.Mock).mockResolvedValue({
      id: 'stu-1',
      gradeId: 'grade-10',
      grade: { id: 'grade-10', nameEn: 'Grade 10' },
      user: { fullName: 'Arun Prakash', username: 'arun' },
    });

    (prisma.examAttempt.findMany as jest.Mock).mockResolvedValue([
      {
        id: 'att-final',
        status: AttemptStatus.GRADED,
        totalMarks: 80,
        percentage: 80,
        examination: { id: 'ex-1', titleEn: 'Unit 1', titleTa: 'Unit 1', totalMarks: 100, resultsPublished: true },
      },
      {
        id: 'att-pending',
        status: AttemptStatus.PENDING_MANUAL_GRADING,
        totalMarks: 10,
        percentage: 10,
        examination: { id: 'ex-2', titleEn: 'Essay Exam', titleTa: 'Essay', totalMarks: 100, resultsPublished: true },
      },
      {
        id: 'att-unpub',
        status: AttemptStatus.GRADED,
        totalMarks: 90,
        percentage: 90,
        examination: { id: 'ex-3', titleEn: 'Term Exam', titleTa: 'Term', totalMarks: 100, resultsPublished: false },
      },
    ]);

    (prisma.assignmentSubmission.findMany as jest.Mock).mockResolvedValue([
      {
        id: 'sub-graded',
        assignmentId: 'asg-1',
        status: SubmissionStatus.GRADED,
        marks: 18,
        assignment: {
          id: 'asg-1',
          titleEn: 'Algebra Lab',
          titleTa: 'Algebra Lab',
          isGraded: true,
          maxMarks: 20,
          parts: [
            { id: 'p1', title: 'Part 1', isRequired: true, sortOrder: 1 },
            { id: 'p2', title: 'Part 2', isRequired: true, sortOrder: 2 },
          ],
        },
        partSubmissions: [
          { id: 'ps1', partId: 'p1', version: 1, status: PartSubmissionStatus.GRADED, marks: 18 },
        ],
      },
      {
        id: 'sub-practice',
        assignmentId: 'asg-2',
        status: SubmissionStatus.GRADED,
        marks: 0,
        assignment: {
          id: 'asg-2',
          titleEn: 'Practice Drill',
          titleTa: 'Practice Drill',
          isGraded: false,
          maxMarks: 100,
          parts: [],
        },
        partSubmissions: [],
      },
    ]);

    (prisma.attendanceRecord.findMany as jest.Mock).mockResolvedValue([
      { status: AttendanceStatus.PRESENT },
      { status: AttendanceStatus.ABSENT },
    ]);

    const res = await request(app)
      .get('/api/v1/progress/student')
      .set('Authorization', `Bearer ${studentToken}`);

    expect(res.status).toBe(200);
    // Only finalized published exam (80/100 = 80%) enters averageExamPercentage
    expect(res.body.data.averageExamPercentage).toBe(80);
    expect(res.body.data.examSummary).toEqual({
      finalizedCount: 1,
      provisionalCount: 1,
      averagePercentage: 80,
    });
    // Graded assignment (18/20 = 90%) is strictly separate; non-graded 0/100 practice MUST be excluded
    expect(res.body.data.gradedAssignmentSummary).toEqual({
      gradedCount: 1,
      averagePercentage: 90,
    });
    expect(res.body.data.practiceSummary).toEqual({
      completedCount: 1,
      excludedFromAverages: true,
    });
    // Part completion (1 of 2 = 50%) is strictly separate from marks (18/20 = 90%)
    expect(res.body.data.assignmentPartProgress).toHaveLength(1);
    expect(res.body.data.assignmentPartProgress[0].completion.percentage).toBe(50);
    expect(res.body.data.assignmentPartProgress[0].marks).toBe(18);
    // Unpublished exam marks must be masked for student
    const unpub = res.body.data.recentExamScores.find((e: any) => e.id === 'att-unpub');
    expect(unpub.totalMarks).toBeNull();
    expect(unpub.isPublishedResult).toBe(false);
    // Pending manual exam flagged provisional
    const pending = res.body.data.recentExamScores.find((e: any) => e.id === 'att-pending');
    expect(pending.isProvisional).toBe(true);
    expect(res.body.data.attendanceRate).toBe(50);
  });

  it('2. buildStudentAcademicReport excludes non-graded assignments from overallPercentage and splits exam vs assignment averages', async () => {
    (prisma.student.findUniqueOrThrow as jest.Mock).mockResolvedValue({
      id: 'stu-1',
      admissionNumber: 'SEC-001',
      gradeId: 'grade-10',
      grade: { id: 'grade-10', nameEn: 'Grade 10' },
      user: { id: 'stu-user-1', fullName: 'Arun Prakash', username: 'arun', accountStatus: 'ACTIVE' },
      studentSubjects: [
        { subjectId: 'sub-math', subject: { id: 'sub-math', code: 'MATH', nameEn: 'Mathematics', nameTa: 'கணிதம்' } },
      ],
    });
    (prisma.examination.findMany as jest.Mock).mockResolvedValue([]);
    (prisma.assignment.findMany as jest.Mock).mockResolvedValue([]);
    (prisma.examAttempt.findMany as jest.Mock)
      .mockResolvedValueOnce([
        { examinationId: 'ex-1', totalMarks: 80, examination: { subjectId: 'sub-math', totalMarks: 100, titleEn: 'Exam 1', category: 'EXAMINATION' } },
      ])
      .mockResolvedValueOnce([]);
    (prisma.assignmentSubmission.findMany as jest.Mock).mockResolvedValue([
      {
        assignmentId: 'asg-1',
        status: SubmissionStatus.GRADED,
        marks: 40,
        assignment: { subjectId: 'sub-math', titleEn: 'Graded HW', isGraded: true, maxMarks: 50 },
      },
      {
        assignmentId: 'asg-2',
        status: SubmissionStatus.GRADED,
        marks: 0,
        assignment: { subjectId: 'sub-math', titleEn: 'Practice Drill', isGraded: false, maxMarks: 100 },
      },
    ]);
    (prisma.attendanceRecord.findMany as jest.Mock).mockResolvedValue([]);

    const report = await buildStudentAcademicReport({
      studentId: 'stu-1',
      start: new Date('2026-12-01T00:00:00.000Z'),
      end: new Date('2027-01-01T00:00:00.000Z'),
      prevStart: new Date('2026-11-01T00:00:00.000Z'),
      prevEnd: new Date('2026-12-01T00:00:00.000Z'),
    });

    // Overall weighted avg = (80 + 40) / (100 + 50) = 120 / 150 = 80% (non-graded 0/100 EXCLUDED!)
    expect(report.summary.overallPercentage).toBe(80);
    expect(report.summary.examAveragePercentage).toBe(80);
    expect(report.summary.gradedAssignmentAveragePercentage).toBe(80);
    expect(report.summary.nonGradedCompletedCount).toBe(1);
  });

  it('3. buildAdminMonthlyReport exposes pendingManualMarkingCount and isProvisional', async () => {
    (prisma.student.count as jest.Mock).mockResolvedValue(20);
    (prisma.teacher.count as jest.Mock).mockResolvedValue(5);
    (prisma.learningMaterial.count as jest.Mock).mockResolvedValue(12);
    (prisma.examination.findMany as jest.Mock).mockResolvedValue([]);
    (prisma.assignment.findMany as jest.Mock).mockResolvedValue([]);
    (prisma.examAttempt.findMany as jest.Mock).mockResolvedValue([]);
    (prisma.examAttempt.count as jest.Mock).mockResolvedValue(3);
    (prisma.attendanceRecord.findMany as jest.Mock).mockResolvedValue([]);
    (prisma.grade.findMany as jest.Mock).mockResolvedValue([]);

    const report = await buildAdminMonthlyReport({
      start: new Date('2026-12-01T00:00:00.000Z'),
      end: new Date('2027-01-01T00:00:00.000Z'),
      prevStart: new Date('2026-11-01T00:00:00.000Z'),
      prevEnd: new Date('2026-12-01T00:00:00.000Z'),
    });

    expect(report.isProvisional).toBe(true);
    expect(report.assessments.pendingManualMarkingCount).toBe(3);
  });
});
