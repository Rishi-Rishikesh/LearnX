import { PartSubmissionStatus, SubmissionStatus } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { AppError } from '../../utils/apiResponse';

export const COMPLETED_PART_STATUSES = new Set<PartSubmissionStatus>([
  PartSubmissionStatus.SUBMITTED,
  PartSubmissionStatus.ACCEPTED,
  PartSubmissionStatus.GRADED,
]);

export interface AssignmentPartLike {
  id: string;
  title: string;
  isRequired: boolean;
  sortOrder: number;
  maxMarks?: number | string | { toNumber?: () => number } | null;
}

export interface PartSubmissionLike {
  id: string;
  partId: string;
  version: number;
  status: PartSubmissionStatus;
  isLate?: boolean;
  marks?: number | string | { toNumber?: () => number } | null;
  feedback?: string | null;
  submittedAt?: Date | string | null;
  gradedAt?: Date | string | null;
}

export interface PartStatusSummary {
  partId: string;
  title: string;
  sortOrder: number;
  isRequired: boolean;
  status: PartSubmissionStatus;
  isCompleted: boolean;
  latestVersion: number;
  isLate: boolean;
  marks: number | null;
  feedback: string | null;
  submittedAt: string | null;
}

export interface StudentPartCompletionResult {
  applicable: boolean;
  completedRequired: number;
  totalRequired: number;
  percentage: number | null;
  label: string;
  optionalCompleted: number;
  totalOptional: number;
  partStatuses: PartStatusSummary[];
}

function toNumericOrNull(val: unknown): number | null {
  if (val == null) return null;
  if (typeof val === 'number') return Number.isFinite(val) ? val : null;
  if (typeof val === 'object' && val !== null && 'toNumber' in val && typeof (val as { toNumber: unknown }).toNumber === 'function') {
    const n = (val as { toNumber: () => number }).toNumber();
    return Number.isFinite(n) ? n : null;
  }
  const n = Number(val);
  return Number.isFinite(n) ? n : null;
}

/**
 * Computes mandatory part-based completion metric for a single student.
 * Formula: (completed required parts / total required parts) * 100
 * Rules:
 * - Only SUBMITTED, ACCEPTED, and GRADED count as complete.
 * - Drafts (IN_PROGRESS), NOT_STARTED, and NEEDS_CORRECTION do NOT count as complete.
 * - Optional parts never reduce the completion percentage.
 * - If total required parts === 0, returns applicable: false and label: "Not applicable" (no divide by zero).
 */
export function computeStudentPartCompletion(
  parts: AssignmentPartLike[],
  partSubmissions: PartSubmissionLike[],
): StudentPartCompletionResult {
  const sortedParts = [...parts].sort((a, b) => a.sortOrder - b.sortOrder);

  // Pick the latest version per partId
  const latestByPart = new Map<string, PartSubmissionLike>();
  for (const ps of partSubmissions) {
    const existing = latestByPart.get(ps.partId);
    if (!existing || ps.version > existing.version) {
      latestByPart.set(ps.partId, ps);
    }
  }

  let completedRequired = 0;
  let totalRequired = 0;
  let optionalCompleted = 0;
  let totalOptional = 0;

  const partStatuses: PartStatusSummary[] = sortedParts.map((p) => {
    const latest = latestByPart.get(p.id);
    const status = latest?.status ?? PartSubmissionStatus.NOT_STARTED;
    const isCompleted = COMPLETED_PART_STATUSES.has(status);

    if (p.isRequired) {
      totalRequired += 1;
      if (isCompleted) completedRequired += 1;
    } else {
      totalOptional += 1;
      if (isCompleted) optionalCompleted += 1;
    }

    return {
      partId: p.id,
      title: p.title,
      sortOrder: p.sortOrder,
      isRequired: p.isRequired,
      status,
      isCompleted,
      latestVersion: latest?.version ?? 0,
      isLate: Boolean(latest?.isLate),
      marks: toNumericOrNull(latest?.marks),
      feedback: latest?.feedback ?? null,
      submittedAt:
        latest?.submittedAt instanceof Date
          ? latest.submittedAt.toISOString()
          : typeof latest?.submittedAt === 'string'
            ? latest.submittedAt
            : null,
    };
  });

  if (totalRequired === 0) {
    return {
      applicable: false,
      completedRequired: 0,
      totalRequired: 0,
      percentage: null,
      label: 'Not applicable',
      optionalCompleted,
      totalOptional,
      partStatuses,
    };
  }

  const percentage = Number(((completedRequired / totalRequired) * 100).toFixed(2));
  return {
    applicable: true,
    completedRequired,
    totalRequired,
    percentage,
    label: `${completedRequired} of ${totalRequired} required parts completed — ${Math.round(percentage)}%`,
    optionalCompleted,
    totalOptional,
    partStatuses,
  };
}

export type AssignmentStudentFilterStatus =
  | 'NOT_STARTED'
  | 'IN_PROGRESS'
  | 'SUBMITTED'
  | 'NEEDS_CORRECTION'
  | 'COMPLETED';

function deriveOverallStudentStatus(
  submission: { status: SubmissionStatus; partSubmissions: PartSubmissionLike[] } | undefined,
  completion: StudentPartCompletionResult,
): AssignmentStudentFilterStatus {
  if (!submission) return 'NOT_STARTED';
  if (completion.partStatuses.some((ps) => ps.status === PartSubmissionStatus.NEEDS_CORRECTION)) {
    return 'NEEDS_CORRECTION';
  }
  if (completion.applicable) {
    if (completion.completedRequired === completion.totalRequired) {
      return 'COMPLETED';
    }
    if (completion.completedRequired > 0 || completion.partStatuses.some((ps) => ps.status === PartSubmissionStatus.IN_PROGRESS)) {
      return 'IN_PROGRESS';
    }
    return 'NOT_STARTED';
  }
  if (submission.status === SubmissionStatus.GRADED || submission.status === SubmissionStatus.REVIEWED) {
    return 'COMPLETED';
  }
  return 'SUBMITTED';
}

export async function buildAssignmentAnalytics(
  assignmentId: string,
  statusFilter?: string,
) {
  const assignment = await prisma.assignment.findUnique({
    where: { id: assignmentId },
    include: {
      grade: true,
      subject: true,
      parts: { orderBy: { sortOrder: 'asc' } },
      extensions: { orderBy: { createdAt: 'desc' } },
      submissions: {
        include: {
          student: {
            include: { user: { select: { fullName: true, username: true } } },
          },
          partSubmissions: true,
        },
      },
    },
  });

  if (!assignment) {
    throw new AppError(404, 'NOT_FOUND', 'Assignment not found');
  }

  const eligibleStudents = await prisma.student.findMany({
    where: {
      gradeId: assignment.gradeId,
      studentSubjects: {
        some: {
          gradeId: assignment.gradeId,
          subjectId: assignment.subjectId,
          isActive: true,
        },
      },
    },
    include: {
      user: { select: { fullName: true, username: true } },
    },
  });

  const subByStudent = new Map(assignment.submissions.map((s) => [s.studentId, s]));
  const extByStudent = new Map<string, (typeof assignment.extensions)[number]>();
  for (const ext of assignment.extensions) {
    if (!extByStudent.has(ext.studentId)) {
      extByStudent.set(ext.studentId, ext);
    }
  }

  const studentRoster = new Map<string, { id: string; admissionNumber: string; fullName: string }>();
  for (const s of eligibleStudents) {
    studentRoster.set(s.id, {
      id: s.id,
      admissionNumber: s.admissionNumber,
      fullName: s.user.fullName,
    });
  }
  for (const sub of assignment.submissions) {
    if (!studentRoster.has(sub.studentId)) {
      studentRoster.set(sub.studentId, {
        id: sub.studentId,
        admissionNumber: sub.student.admissionNumber,
        fullName: sub.student.user.fullName,
      });
    }
  }

  const incompleteCountsByPart = new Map<string, number>();
  for (const p of assignment.parts) {
    incompleteCountsByPart.set(p.id, 0);
  }

  const gradedMarks: number[] = [];
  let lateCount = 0;
  let completedCount = 0;
  let needsCorrectionCount = 0;
  let inProgressCount = 0;
  let notStartedCount = 0;
  let submittedCount = 0;

  const allStudents = [...studentRoster.values()].map((stu) => {
    const sub = subByStudent.get(stu.id);
    const ext = extByStudent.get(stu.id);
    const effectiveDueDate = ext?.revisedDueDate ?? assignment.dueDate;
    const completion = computeStudentPartCompletion(assignment.parts, sub?.partSubmissions ?? []);
    const overallStatus = deriveOverallStudentStatus(sub, completion);
    const isLate = Boolean(sub && (sub.status === SubmissionStatus.LATE || sub.partSubmissions.some((ps) => ps.isLate)));

    if (isLate) lateCount += 1;
    if (overallStatus === 'COMPLETED') completedCount += 1;
    else if (overallStatus === 'NEEDS_CORRECTION') needsCorrectionCount += 1;
    else if (overallStatus === 'IN_PROGRESS') inProgressCount += 1;
    else if (overallStatus === 'SUBMITTED') submittedCount += 1;
    else notStartedCount += 1;

    for (const ps of completion.partStatuses) {
      if (!ps.isCompleted) {
        incompleteCountsByPart.set(ps.partId, (incompleteCountsByPart.get(ps.partId) ?? 0) + 1);
      }
    }

    const marks = assignment.isGraded ? toNumericOrNull(sub?.marks) : null;
    if (assignment.isGraded && marks != null) {
      gradedMarks.push(marks);
    }

    return {
      studentId: stu.id,
      admissionNumber: stu.admissionNumber,
      studentName: stu.fullName,
      overallStatus,
      isLate,
      effectiveDueDate: effectiveDueDate.toISOString(),
      hasExtension: Boolean(ext),
      completion,
      marks,
      submissionStatus: sub?.status ?? null,
      submittedAt: sub?.submittedAt ? sub.submittedAt.toISOString() : null,
    };
  });

  const normalizedFilter = statusFilter?.trim().toUpperCase();
  const filteredStudents =
    normalizedFilter && normalizedFilter !== 'ALL'
      ? allStudents.filter((s) => s.overallStatus === normalizedFilter)
      : allStudents;

  const maxMarksNum = Number(assignment.maxMarks) || 0;
  // Non-graded assignments strictly do not produce academic averages.
  const averageMarks =
    assignment.isGraded && gradedMarks.length > 0
      ? Number((gradedMarks.reduce((a, b) => a + b, 0) / gradedMarks.length).toFixed(2))
      : null;
  const averagePercentage =
    assignment.isGraded && averageMarks != null && maxMarksNum > 0
      ? Number(((averageMarks / maxMarksNum) * 100).toFixed(2))
      : null;

  const commonlyIncompleteParts = assignment.parts
    .map((p) => ({
      partId: p.id,
      title: p.title,
      isRequired: p.isRequired,
      incompleteCount: incompleteCountsByPart.get(p.id) ?? 0,
      eligibleCount: studentRoster.size,
    }))
    .sort((a, b) => b.incompleteCount - a.incompleteCount);

  return {
    generatedAt: new Date().toISOString(),
    assignment: {
      id: assignment.id,
      titleEn: assignment.titleEn,
      titleTa: assignment.titleTa,
      workCategory: assignment.workCategory,
      isGraded: assignment.isGraded,
      maxMarks: assignment.isGraded ? maxMarksNum : null,
      dueDate: assignment.dueDate.toISOString(),
      gradeName: assignment.grade.nameEn,
      subjectName: assignment.subject.nameEn,
      totalParts: assignment.parts.length,
      requiredParts: assignment.parts.filter((p) => p.isRequired).length,
    },
    counts: {
      eligibleCount: studentRoster.size,
      completedCount,
      submittedCount,
      inProgressCount,
      needsCorrectionCount,
      notStartedCount,
      lateCount,
    },
    // Completion percentage and marks are reported strictly separately.
    marksSummary: {
      isGraded: assignment.isGraded,
      gradedCount: assignment.isGraded ? gradedMarks.length : 0,
      averageMarks,
      averagePercentage,
      note: assignment.isGraded
        ? 'Completion percentage is separate from academic marks.'
        : 'Non-graded practice assignment — excluded from academic averages.',
    },
    commonlyIncompleteParts,
    students: filteredStudents,
  };
}
