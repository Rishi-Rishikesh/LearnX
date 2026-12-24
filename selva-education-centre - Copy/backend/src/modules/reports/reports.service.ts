import { AssessmentStatus, AttemptStatus, AttendanceStatus, SubmissionStatus, UserAccountStatus } from '@prisma/client';
import { prisma } from '../../config/prisma';

export interface ScorePair {
  obtained: number;
  max: number;
}

/**
 * Exact default institutional calculation method:
 *   Subject Average = (Total Marks Obtained / Total Maximum Marks) * 100
 * Pending or cancelled assessments MUST be excluded (never counted as zero).
 */
export function calculateWeightedAverage(pairs: ScorePair[]): number {
  let obtainedSum = 0;
  let maxSum = 0;
  for (const p of pairs) {
    if (!Number.isFinite(p.max) || p.max <= 0) continue;
    obtainedSum += Math.max(0, p.obtained);
    maxSum += p.max;
  }
  if (maxSum === 0) return 0;
  return Number(((obtainedSum / maxSum) * 100).toFixed(2));
}

export function calculateAssessmentPercentage(obtained: number, max: number): number {
  if (!Number.isFinite(max) || max <= 0) return 0;
  return Number(((Math.max(0, obtained) / max) * 100).toFixed(2));
}

export function computeDateRange(params: { year?: number; month?: number; fromDate?: string; toDate?: string }) {
  if (params.fromDate && params.toDate) {
    const start = new Date(params.fromDate);
    const end = new Date(params.toDate);
    const durationMs = Math.max(24 * 3600_000, end.getTime() - start.getTime());
    return {
      start,
      end,
      prevStart: new Date(start.getTime() - durationMs),
      prevEnd: start,
    };
  }
  const now = new Date();
  const year = params.year ?? now.getUTCFullYear();
  const month = params.month ?? now.getUTCMonth() + 1;
  const start = new Date(Date.UTC(year, month - 1, 1));
  const end = new Date(Date.UTC(year, month, 1));
  const prevStart = new Date(Date.UTC(year, month - 2, 1));
  const prevEnd = start;
  return { start, end, prevStart, prevEnd, year, month };
}

export async function buildStudentAcademicReport(opts: {
  studentId: string;
  start: Date;
  end: Date;
  prevStart: Date;
  prevEnd: Date;
  subjectId?: string;
}) {
  const student = await prisma.student.findUniqueOrThrow({
    where: { id: opts.studentId },
    include: {
      user: { select: { id: true, fullName: true, username: true, accountStatus: true } },
      grade: true,
      studentSubjects: {
        where: { isActive: true, ...(opts.subjectId ? { subjectId: opts.subjectId } : {}) },
        include: { subject: true },
      },
    },
  });

  const registeredSubjectIds = student.studentSubjects.map((ss) => ss.subjectId);
  const subjectFilter = registeredSubjectIds.length > 0 ? { in: registeredSubjectIds } : undefined;

  const [publishedExams, publishedAssignments, attempts, prevAttempts, submissions, attendance] = await Promise.all([
    subjectFilter
      ? prisma.examination.findMany({
          where: {
            gradeId: student.gradeId,
            subjectId: subjectFilter,
            isPublished: true,
            approvalStatus: AssessmentStatus.PUBLISHED,
            resultsPublished: true,
            startTime: { gte: opts.start, lt: opts.end },
          },
          include: { subject: true },
        })
      : [],
    subjectFilter
      ? prisma.assignment.findMany({
          where: {
            gradeId: student.gradeId,
            subjectId: subjectFilter,
            isPublished: true,
            approvalStatus: AssessmentStatus.PUBLISHED,
            dueDate: { gte: opts.start, lt: opts.end },
          },
          include: { subject: true },
        })
      : [],
    subjectFilter
      ? prisma.examAttempt.findMany({
          where: {
            studentId: student.id,
            status: AttemptStatus.GRADED,
            submittedAt: { gte: opts.start, lt: opts.end },
            examination: {
              subjectId: subjectFilter,
              isPublished: true,
              approvalStatus: AssessmentStatus.PUBLISHED,
              resultsPublished: true,
            },
          },
          include: { examination: { include: { subject: true } } },
        })
      : [],
    subjectFilter
      ? prisma.examAttempt.findMany({
          where: {
            studentId: student.id,
            status: AttemptStatus.GRADED,
            submittedAt: { gte: opts.prevStart, lt: opts.prevEnd },
            examination: {
              subjectId: subjectFilter,
              isPublished: true,
              approvalStatus: AssessmentStatus.PUBLISHED,
              resultsPublished: true,
            },
          },
          include: { examination: true },
        })
      : [],
    subjectFilter
      ? prisma.assignmentSubmission.findMany({
          where: {
            studentId: student.id,
            submittedAt: { gte: opts.start, lt: opts.end },
            assignment: {
              subjectId: subjectFilter,
              isPublished: true,
              approvalStatus: AssessmentStatus.PUBLISHED,
            },
          },
          include: { assignment: { include: { subject: true } } },
        })
      : [],
    prisma.attendanceRecord.findMany({
      where: { studentId: student.id, date: { gte: opts.start, lt: opts.end } },
    }),
  ]);

  const bySubject = new Map<
    string,
    {
      subjectId: string;
      code: string;
      nameEn: string;
      nameTa: string;
      scores: ScorePair[];
      assessmentsConducted: number;
      assessmentsCompleted: number;
      pendingCount: number;
      missingSubmissions: number;
      entries: Array<{ title: string; kind: string; obtained: number; max: number; percentage: number }>;
    }
  >();

  for (const ss of student.studentSubjects) {
    bySubject.set(ss.subjectId, {
      subjectId: ss.subjectId,
      code: ss.subject.code,
      nameEn: ss.subject.nameEn,
      nameTa: ss.subject.nameTa,
      scores: [],
      assessmentsConducted: 0,
      assessmentsCompleted: 0,
      pendingCount: 0,
      missingSubmissions: 0,
      entries: [],
    });
  }

  const now = new Date();
  const attemptedExamIds = new Set(attempts.map((a) => a.examinationId));
  for (const ex of publishedExams) {
    const bucket = bySubject.get(ex.subjectId);
    if (!bucket) continue;
    bucket.assessmentsConducted++;
    if (!attemptedExamIds.has(ex.id)) {
      if (new Date(ex.endTime) >= now) bucket.pendingCount++;
      else bucket.missingSubmissions++;
    }
  }

  const overallPairs: ScorePair[] = [];
  const examPairs: ScorePair[] = [];
  const gradedAssignmentPairs: ScorePair[] = [];
  let nonGradedCompletedCount = 0;

  for (const att of attempts) {
    const obtained = Number(att.totalMarks);
    const max = Number(att.examination.totalMarks);
    overallPairs.push({ obtained, max });
    examPairs.push({ obtained, max });
    const bucket = bySubject.get(att.examination.subjectId);
    if (bucket) {
      bucket.assessmentsCompleted++;
      bucket.scores.push({ obtained, max });
      bucket.entries.push({
        title: att.examination.titleEn,
        kind: att.examination.category,
        obtained,
        max,
        percentage: calculateAssessmentPercentage(obtained, max),
      });
    }
  }

  const submittedAsgIds = new Set(submissions.map((s) => s.assignmentId));
  for (const asg of publishedAssignments) {
    const bucket = bySubject.get(asg.subjectId);
    if (!bucket) continue;
    bucket.assessmentsConducted++;
    if (!submittedAsgIds.has(asg.id)) {
      if (new Date(asg.dueDate) >= now) bucket.pendingCount++;
      else bucket.missingSubmissions++;
    }
  }

  for (const sub of submissions) {
    if (sub.assignment.isGraded === false) {
      nonGradedCompletedCount++;
      continue; // Non-graded practice NEVER enters academic averages
    }
    if (sub.status === SubmissionStatus.GRADED && sub.marks != null) {
      const obtained = Number(sub.marks);
      const max = Number(sub.assignment.maxMarks);
      overallPairs.push({ obtained, max });
      gradedAssignmentPairs.push({ obtained, max });
      const bucket = bySubject.get(sub.assignment.subjectId);
      if (bucket) {
        bucket.assessmentsCompleted++;
        bucket.scores.push({ obtained, max });
        bucket.entries.push({
          title: sub.assignment.titleEn,
          kind: 'ASSIGNMENT',
          obtained,
          max,
          percentage: calculateAssessmentPercentage(obtained, max),
        });
      }
    }
  }

  const prevPairs: ScorePair[] = prevAttempts.map((a) => ({
    obtained: Number(a.totalMarks),
    max: Number(a.examination.totalMarks),
  }));

  const overallPercentage = calculateWeightedAverage(overallPairs);
  const previousPercentage = calculateWeightedAverage(prevPairs);
  const presentDays = attendance.filter(
    (r) => r.status === AttendanceStatus.PRESENT || r.status === AttendanceStatus.LATE,
  ).length;
  const attendancePercentage =
    attendance.length > 0 ? Number(((presentDays / attendance.length) * 100).toFixed(2)) : null;

  return {
    calculationMethod: 'SUM(Marks Obtained) / SUM(Maximum Marks) * 100 (completed & published only; pending excluded)',
    student: {
      id: student.id,
      admissionNumber: student.admissionNumber,
      fullName: student.user.fullName,
      grade: student.grade,
      accountStatus: student.user.accountStatus,
    },
    registeredSubjects: student.studentSubjects.map((ss) => ss.subject),
    period: { start: opts.start, end: opts.end },
    summary: {
      assessmentsAttempted: attempts.length + submissions.filter((s) => s.status === SubmissionStatus.GRADED).length,
      assessmentsPending: [...bySubject.values()].reduce((s, b) => s + b.pendingCount, 0),
      missingSubmissions: [...bySubject.values()].reduce((s, b) => s + b.missingSubmissions, 0),
      overallPercentage,
      examAveragePercentage: calculateWeightedAverage(examPairs),
      gradedAssignmentAveragePercentage: calculateWeightedAverage(gradedAssignmentPairs),
      nonGradedCompletedCount,
      previousPercentage,
      trendDelta: Number((overallPercentage - previousPercentage).toFixed(2)),
      attendanceTotalDays: attendance.length,
      attendancePercentage,
    },
    subjects: [...bySubject.values()].map((b) => ({
      subjectId: b.subjectId,
      code: b.code,
      nameEn: b.nameEn,
      nameTa: b.nameTa,
      assessmentsConducted: b.assessmentsConducted,
      assessmentsCompleted: b.assessmentsCompleted,
      pendingCount: b.pendingCount,
      missingSubmissions: b.missingSubmissions,
      averagePercentage: calculateWeightedAverage(b.scores),
      entries: b.entries,
    })),
  };
}

export async function buildAdminMonthlyReport(opts: {
  start: Date;
  end: Date;
  prevStart: Date;
  prevEnd: Date;
  gradeId?: string;
  subjectId?: string;
  teacherPairs?: Array<{ gradeId: string; subjectId: string }>;
}) {
  const gradeScope = opts.gradeId
    ? opts.gradeId
    : opts.teacherPairs
      ? { in: [...new Set(opts.teacherPairs.map((p) => p.gradeId))] }
      : undefined;
  const subjectScope = opts.subjectId
    ? opts.subjectId
    : opts.teacherPairs
      ? { in: [...new Set(opts.teacherPairs.map((p) => p.subjectId))] }
      : undefined;

  const [
    totalStudents,
    activeStudents,
    suspendedStudents,
    activeTeachers,
    materialsUploaded,
    exams,
    assignments,
    gradedAttempts,
    prevAttempts,
    attendance,
    gradesBreakdown,
  ] = await Promise.all([
    prisma.student.count({ where: gradeScope ? { gradeId: gradeScope } : {} }),
    prisma.student.count({ where: { ...(gradeScope ? { gradeId: gradeScope } : {}), user: { isActive: true } } }),
    prisma.student.count({
      where: {
        ...(gradeScope ? { gradeId: gradeScope } : {}),
        user: { accountStatus: UserAccountStatus.SUSPENDED },
      },
    }),
    prisma.teacher.count({ where: { user: { isActive: true } } }),
    prisma.learningMaterial.count({
      where: {
        createdAt: { gte: opts.start, lt: opts.end },
        ...(gradeScope ? { gradeId: gradeScope } : {}),
        ...(subjectScope ? { subjectId: subjectScope } : {}),
      },
    }),
    prisma.examination.findMany({
      where: {
        createdAt: { gte: opts.start, lt: opts.end },
        ...(gradeScope ? { gradeId: gradeScope } : {}),
        ...(subjectScope ? { subjectId: subjectScope } : {}),
      },
      select: { id: true, approvalStatus: true, totalMarks: true, gradeId: true, subjectId: true },
    }),
    prisma.assignment.findMany({
      where: {
        createdAt: { gte: opts.start, lt: opts.end },
        ...(gradeScope ? { gradeId: gradeScope } : {}),
        ...(subjectScope ? { subjectId: subjectScope } : {}),
      },
      select: { id: true, approvalStatus: true, maxMarks: true, gradeId: true, subjectId: true },
    }),
    prisma.examAttempt.findMany({
      where: {
        status: AttemptStatus.GRADED,
        submittedAt: { gte: opts.start, lt: opts.end },
        examination: {
          isPublished: true,
          approvalStatus: AssessmentStatus.PUBLISHED,
          resultsPublished: true,
          ...(gradeScope ? { gradeId: gradeScope } : {}),
          ...(subjectScope ? { subjectId: subjectScope } : {}),
        },
      },
      include: { examination: { select: { totalMarks: true, gradeId: true, subjectId: true } } },
    }),
    prisma.examAttempt.findMany({
      where: {
        status: AttemptStatus.GRADED,
        submittedAt: { gte: opts.prevStart, lt: opts.prevEnd },
        examination: {
          isPublished: true,
          approvalStatus: AssessmentStatus.PUBLISHED,
          resultsPublished: true,
          ...(gradeScope ? { gradeId: gradeScope } : {}),
          ...(subjectScope ? { subjectId: subjectScope } : {}),
        },
      },
      include: { examination: { select: { totalMarks: true } } },
    }),
    prisma.attendanceRecord.findMany({
      where: {
        date: { gte: opts.start, lt: opts.end },
        ...(gradeScope ? { gradeId: gradeScope } : {}),
      },
    }),
    prisma.grade.findMany({
      where: { isActive: true, ...(opts.gradeId ? { id: opts.gradeId } : {}) },
      orderBy: { levelOrder: 'asc' },
      select: { id: true, code: true, nameEn: true, _count: { select: { students: true } } },
    }),
  ]);

  const approvalCounts: Record<string, number> = {
    DRAFT: 0,
    PENDING_APPROVAL: 0,
    APPROVED: 0,
    REJECTED: 0,
    REVISION_REQUIRED: 0,
    PUBLISHED: 0,
    CLOSED: 0,
    ARCHIVED: 0,
  };
  for (const e of [...exams, ...assignments]) {
    approvalCounts[e.approvalStatus] = (approvalCounts[e.approvalStatus] ?? 0) + 1;
  }

  const avgPairs = gradedAttempts.map((a) => ({
    obtained: Number(a.totalMarks),
    max: Number(a.examination.totalMarks),
  }));
  const prevPairs = prevAttempts.map((a) => ({
    obtained: Number(a.totalMarks),
    max: Number(a.examination.totalMarks),
  }));

  const averagePerformance = calculateWeightedAverage(avgPairs);
  const previousAveragePerformance = calculateWeightedAverage(prevPairs);
  const presentCount = attendance.filter(
    (a) => a.status === AttendanceStatus.PRESENT || a.status === AttendanceStatus.LATE,
  ).length;
  const attendanceRate = attendance.length > 0 ? Number(((presentCount / attendance.length) * 100).toFixed(2)) : 0;

  const pendingManualMarkingCount =
    typeof prisma.examAttempt?.count === 'function'
      ? await prisma.examAttempt.count({
          where: {
            status: AttemptStatus.PENDING_MANUAL_GRADING,
            submittedAt: { gte: opts.start, lt: opts.end },
            examination: {
              ...(gradeScope ? { gradeId: gradeScope } : {}),
              ...(subjectScope ? { subjectId: subjectScope } : {}),
            },
          },
        })
      : 0;

  return {
    calculationMethod: 'SUM(Marks Obtained) / SUM(Maximum Marks) * 100 (completed & published only; pending excluded)',
    isProvisional: pendingManualMarkingCount > 0,
    period: { start: opts.start, end: opts.end },
    students: {
      total: totalStudents,
      active: activeStudents,
      inactive: Math.max(0, totalStudents - activeStudents),
      suspended: suspendedStudents,
      byGrade: gradesBreakdown.map((g) => ({ id: g.id, code: g.code, nameEn: g.nameEn, count: g._count.students })),
    },
    activeTeachers,
    materialsUploaded,
    assessments: {
      totalCreated: exams.length + assignments.length,
      examinations: exams.length,
      assignments: assignments.length,
      approvalCounts,
      completedAttempts: gradedAttempts.length,
      pendingManualMarkingCount,
    },
    performance: {
      averagePercentage: averagePerformance,
      previousAveragePercentage: previousAveragePerformance,
      trendDelta: Number((averagePerformance - previousAveragePerformance).toFixed(2)),
    },
    attendance: {
      totalRecords: attendance.length,
      rate: attendanceRate,
    },
  };
}
