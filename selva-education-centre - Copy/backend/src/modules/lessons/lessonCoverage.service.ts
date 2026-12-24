import {
  AssessmentCoverageType,
  AssessmentStatus,
  AssessmentVisibilityScope,
  AttemptStatus,
  LessonPublishStatus,
  SubmissionStatus,
} from '@prisma/client';
import { prisma } from '../../config/prisma';
import { AppError } from '../../utils/apiResponse';

export interface CoverageTargetInput {
  gradeId: string;
  subjectId: string;
  coverageType: AssessmentCoverageType;
  lessonIds?: string[];
  chapterIds?: string[];
  unitIds?: string[];
}

export interface ValidatedCoverageTargets {
  lessonIds: string[];
  chapterIds: string[];
  unitIds: string[];
}

function dedupe(ids?: string[]): string[] {
  if (!Array.isArray(ids)) return [];
  return [...new Set(ids.map((id) => id.trim()).filter(Boolean))];
}

/**
 * Validates assessment coverage selection against the target (gradeId, subjectId).
 * Never duplicates lessons or assessments — strictly verifies relational IDs.
 */
export async function validateCoverageTargets(
  input: CoverageTargetInput,
): Promise<ValidatedCoverageTargets> {
  const lessonIds = dedupe(input.lessonIds);
  const chapterIds = dedupe(input.chapterIds);
  const unitIds = dedupe(input.unitIds);

  if (input.coverageType === AssessmentCoverageType.SINGLE_LESSON && lessonIds.length !== 1) {
    throw new AppError(400, 'VALIDATION_ERROR', 'SINGLE_LESSON coverage requires exactly 1 lessonId');
  }
  if (input.coverageType === AssessmentCoverageType.MULTI_LESSON && lessonIds.length < 1) {
    throw new AppError(400, 'VALIDATION_ERROR', 'MULTI_LESSON coverage requires at least 1 lessonId');
  }
  if (input.coverageType === AssessmentCoverageType.CHAPTER && chapterIds.length < 1) {
    throw new AppError(400, 'VALIDATION_ERROR', 'CHAPTER coverage requires at least 1 chapterId');
  }
  if (input.coverageType === AssessmentCoverageType.UNIT && unitIds.length < 1) {
    throw new AppError(400, 'VALIDATION_ERROR', 'UNIT coverage requires at least 1 unitId');
  }

  if (lessonIds.length > 0 && typeof prisma.lesson?.findMany === 'function') {
    const found = await prisma.lesson.findMany({
      where: { id: { in: lessonIds } },
      select: { id: true, gradeId: true, subjectId: true },
    });
    if (found.length !== lessonIds.length) {
      throw new AppError(400, 'VALIDATION_ERROR', 'One or more lessonIds do not exist');
    }
    const mismatched = found.filter((l) => l.gradeId !== input.gradeId || l.subjectId !== input.subjectId);
    if (mismatched.length > 0) {
      throw new AppError(400, 'VALIDATION_ERROR', 'All selected lessons must belong to the same grade and subject', {
        mismatchedLessonIds: mismatched.map((l) => l.id),
      });
    }
  }

  if (chapterIds.length > 0 && typeof prisma.syllabusChapter?.findMany === 'function') {
    const found = await prisma.syllabusChapter.findMany({
      where: { id: { in: chapterIds } },
      include: { unit: { include: { syllabus: { select: { gradeId: true, subjectId: true } } } } },
    });
    if (found.length !== chapterIds.length) {
      throw new AppError(400, 'VALIDATION_ERROR', 'One or more chapterIds do not exist');
    }
    const mismatched = found.filter(
      (c) =>
        c.unit.syllabus.gradeId !== input.gradeId ||
        c.unit.syllabus.subjectId !== input.subjectId,
    );
    if (mismatched.length > 0) {
      throw new AppError(400, 'VALIDATION_ERROR', 'All selected chapters must belong to the same grade and subject', {
        mismatchedChapterIds: mismatched.map((c) => c.id),
      });
    }
  }

  if (unitIds.length > 0 && typeof prisma.syllabusUnit?.findMany === 'function') {
    const found = await prisma.syllabusUnit.findMany({
      where: { id: { in: unitIds } },
      include: { syllabus: { select: { gradeId: true, subjectId: true } } },
    });
    if (found.length !== unitIds.length) {
      throw new AppError(400, 'VALIDATION_ERROR', 'One or more unitIds do not exist');
    }
    const mismatched = found.filter(
      (u) => u.syllabus.gradeId !== input.gradeId || u.syllabus.subjectId !== input.subjectId,
    );
    if (mismatched.length > 0) {
      throw new AppError(400, 'VALIDATION_ERROR', 'All selected units must belong to the same grade and subject', {
        mismatchedUnitIds: mismatched.map((u) => u.id),
      });
    }
  }

  return { lessonIds, chapterIds, unitIds };
}

export type AssessmentAvailability =
  | 'UPCOMING'
  | 'AVAILABLE'
  | 'SUBMITTED'
  | 'AWAITING_RESULTS'
  | 'COMPLETED';

export function deriveAssessmentAvailability(
  input: {
    startTime?: Date | string | null;
    endTime?: Date | string | null;
    dueDate?: Date | string | null;
    attemptStatus?: AttemptStatus | string | null;
    submissionStatus?: SubmissionStatus | string | null;
    resultsPublished?: boolean | null;
  },
  now: Date = new Date(),
): AssessmentAvailability {
  if (input.attemptStatus) {
    if (input.attemptStatus === AttemptStatus.GRADED) {
      return input.resultsPublished === false ? 'AWAITING_RESULTS' : 'COMPLETED';
    }
    if (input.attemptStatus === AttemptStatus.PENDING_MANUAL_GRADING) {
      return 'AWAITING_RESULTS';
    }
    if (input.attemptStatus === AttemptStatus.SUBMITTED) {
      return 'SUBMITTED';
    }
  }

  if (input.submissionStatus) {
    if (input.submissionStatus === SubmissionStatus.GRADED || input.submissionStatus === SubmissionStatus.REVIEWED) {
      return 'COMPLETED';
    }
    if (input.submissionStatus === SubmissionStatus.SUBMITTED || input.submissionStatus === SubmissionStatus.LATE) {
      return 'SUBMITTED';
    }
  }

  if (input.startTime && now.getTime() < new Date(input.startTime).getTime()) {
    return 'UPCOMING';
  }

  return 'AVAILABLE';
}

/**
 * Returns deduplicated shared Assignments and Examinations linked to a lesson
 * directly (`lessonLinks`), via its chapter (`chapterLinks`), or via its unit (`unitLinks`).
 * Strictly excludes `GLOBAL_ONLY` assessments from the lesson page.
 */
export async function getLessonRelatedAssessments(
  lesson: { id: string; gradeId: string; subjectId: string; chapterId: string; unitId: string },
  studentId?: string | null,
) {
  const now = new Date();
  const isStudent = Boolean(studentId);

  const assignmentsRaw =
    typeof prisma.assignment?.findMany === 'function'
      ? await prisma.assignment.findMany({
          where: {
            gradeId: lesson.gradeId,
            subjectId: lesson.subjectId,
            visibilityScope: { not: AssessmentVisibilityScope.GLOBAL_ONLY },
            ...(isStudent ? { isPublished: true, approvalStatus: AssessmentStatus.PUBLISHED } : {}),
            OR: [
              { lessonLinks: { some: { lessonId: lesson.id } } },
              { chapterLinks: { some: { chapterId: lesson.chapterId } } },
              { unitLinks: { some: { unitId: lesson.unitId } } },
            ],
          },
          orderBy: { dueDate: 'asc' },
          include: {
            submissions: studentId ? { where: { studentId } } : false,
          },
        })
      : [];

  const examsRaw =
    typeof prisma.examination?.findMany === 'function'
      ? await prisma.examination.findMany({
          where: {
            gradeId: lesson.gradeId,
            subjectId: lesson.subjectId,
            visibilityScope: { not: AssessmentVisibilityScope.GLOBAL_ONLY },
            ...(isStudent ? { isPublished: true, approvalStatus: AssessmentStatus.PUBLISHED } : {}),
            OR: [
              { lessonLinks: { some: { lessonId: lesson.id } } },
              { chapterLinks: { some: { chapterId: lesson.chapterId } } },
              { unitLinks: { some: { unitId: lesson.unitId } } },
            ],
          },
          orderBy: { startTime: 'asc' },
          include: {
            attempts: studentId
              ? {
                  where: { studentId },
                  orderBy: { attemptNumber: 'desc' },
                  take: 1,
                }
              : false,
          },
        })
      : [];

  // Deduplicate by id in case an assessment is linked at multiple levels (e.g., lesson + chapter)
  const seenAsg = new Set<string>();
  const assignments = assignmentsRaw
    .filter((a) => {
      if (seenAsg.has(a.id)) return false;
      seenAsg.add(a.id);
      return true;
    })
    .map((a) => {
      const sub = Array.isArray(a.submissions) ? a.submissions[0] : undefined;
      return {
        id: a.id,
        titleEn: a.titleEn,
        titleTa: a.titleTa,
        coverageType: a.coverageType,
        visibilityScope: a.visibilityScope,
        workCategory: a.workCategory,
        isGraded: a.isGraded,
        maxMarks: a.isGraded ? Number(a.maxMarks) : null,
        dueDate: a.dueDate,
        submissionStatus: sub?.status ?? null,
        marks: a.isGraded && sub?.status === SubmissionStatus.GRADED && sub.marks != null ? Number(sub.marks) : null,
        feedback: sub?.feedback ?? null,
        availabilityStatus: deriveAssessmentAvailability(
          { dueDate: a.dueDate, submissionStatus: sub?.status },
          now,
        ),
      };
    });

  const seenExam = new Set<string>();
  const examinations = examsRaw
    .filter((ex) => {
      if (seenExam.has(ex.id)) return false;
      seenExam.add(ex.id);
      return true;
    })
    .map((ex) => {
      const att = Array.isArray(ex.attempts) ? ex.attempts[0] : undefined;
      const maskMarks = isStudent && ex.resultsPublished === false;
      return {
        id: ex.id,
        titleEn: ex.titleEn,
        titleTa: ex.titleTa,
        examType: ex.examType,
        coverageType: ex.coverageType,
        visibilityScope: ex.visibilityScope,
        durationMinutes: ex.durationMinutes,
        totalMarks: Number(ex.totalMarks),
        startTime: ex.startTime,
        endTime: ex.endTime,
        resultsPublished: ex.resultsPublished,
        attemptStatus: att?.status ?? null,
        totalMarksObtained: !maskMarks && att?.status === AttemptStatus.GRADED ? Number(att.totalMarks) : null,
        percentage: !maskMarks && att?.status === AttemptStatus.GRADED ? Number(att.percentage) : null,
        availabilityStatus: deriveAssessmentAvailability(
          {
            startTime: ex.startTime,
            endTime: ex.endTime,
            attemptStatus: att?.status,
            resultsPublished: ex.resultsPublished,
          },
          now,
        ),
      };
    });

  return { assignments, examinations };
}

export interface StudentRecommendation {
  type: 'INCOMPLETE_LESSON' | 'INCOMPLETE_PRACTICE' | 'PENDING_ASSIGNMENT' | 'REVISION_RECOMMENDED';
  titleEn: string;
  titleTa: string;
  reason: string;
  targetType: 'LESSON' | 'ASSIGNMENT';
  targetId: string;
  subjectName?: string;
}

/**
 * Transparent rule-based student recommendations.
 * IMPORTANT: REVISION_RECOMMENDED requires >= 2 GRADED exam attempts with average accuracy < 60%
 * for a lesson — NEVER labels a student weak from a single assessment!
 */
export async function buildStudentRecommendations(
  studentId: string,
  gradeId: string,
  registeredSubjectIds: string[],
): Promise<StudentRecommendation[]> {
  if (registeredSubjectIds.length === 0) return [];
  const recommendations: StudentRecommendation[] = [];

  const [lessons, progressList, assignments, gradedAttempts] = await Promise.all([
    typeof prisma.lesson?.findMany === 'function'
      ? prisma.lesson.findMany({
          where: {
            gradeId,
            subjectId: { in: registeredSubjectIds },
            isPublished: true,
            status: LessonPublishStatus.PUBLISHED,
            archivedAt: null,
          },
          orderBy: { sortOrder: 'asc' },
          include: {
            subject: { select: { nameEn: true } },
            sections: { where: { isPractice: true }, select: { id: true } },
          },
        })
      : [],
    typeof prisma.studentLessonProgress?.findMany === 'function'
      ? prisma.studentLessonProgress.findMany({ where: { studentId } })
      : [],
    typeof prisma.assignment?.findMany === 'function'
      ? prisma.assignment.findMany({
          where: {
            gradeId,
            subjectId: { in: registeredSubjectIds },
            isPublished: true,
            approvalStatus: AssessmentStatus.PUBLISHED,
          },
          orderBy: { dueDate: 'asc' },
          include: {
            subject: { select: { nameEn: true } },
            submissions: { where: { studentId }, select: { id: true, status: true } },
          },
        })
      : [],
    typeof prisma.examAttempt?.findMany === 'function'
      ? prisma.examAttempt.findMany({
          where: {
            studentId,
            status: AttemptStatus.GRADED,
            examination: {
              gradeId,
              subjectId: { in: registeredSubjectIds },
              resultsPublished: true,
            },
          },
          include: {
            answers: {
              include: {
                question: {
                  select: {
                    marks: true,
                    lessonLinks: {
                      include: {
                        lesson: { select: { id: true, titleEn: true, titleTa: true, subject: { select: { nameEn: true } } } },
                      },
                    },
                  },
                },
              },
            },
          },
        })
      : [],
  ]);

  const progressMap = new Map(progressList.map((p) => [p.lessonId, p]));

  for (const lesson of lessons) {
    const prog = progressMap.get(lesson.id);
    if (!prog || !prog.completedAt) {
      recommendations.push({
        type: 'INCOMPLETE_LESSON',
        titleEn: lesson.titleEn,
        titleTa: lesson.titleTa,
        reason: prog ? 'Resume where you left off to finish this lesson.' : 'This published lesson has not been started yet.',
        targetType: 'LESSON',
        targetId: lesson.id,
        subjectName: lesson.subject?.nameEn,
      });
    } else if (lesson.sections?.length > 0 && !prog.practiceCompleted) {
      recommendations.push({
        type: 'INCOMPLETE_PRACTICE',
        titleEn: lesson.titleEn,
        titleTa: lesson.titleTa,
        reason: 'Lesson completed — finish the practice section to reinforce understanding.',
        targetType: 'LESSON',
        targetId: lesson.id,
        subjectName: lesson.subject?.nameEn,
      });
    }
  }

  for (const asg of assignments) {
    if (!asg.submissions || asg.submissions.length === 0) {
      recommendations.push({
        type: 'PENDING_ASSIGNMENT',
        titleEn: asg.titleEn,
        titleTa: asg.titleTa,
        reason: `Assignment due ${new Date(asg.dueDate).toISOString().slice(0, 10)}.`,
        targetType: 'ASSIGNMENT',
        targetId: asg.id,
        subjectName: asg.subject?.nameEn,
      });
    }
  }

  // Track graded attempt accuracy per lesson (requires >= 2 DISTINCT attempts)
  const lessonPerf = new Map<
    string,
    { titleEn: string; titleTa: string; subjectName?: string; attemptIds: Set<string>; earned: number; possible: number }
  >();
  for (const att of gradedAttempts) {
    for (const ans of att.answers ?? []) {
      const qMarks = Number(ans.question?.marks ?? 1);
      const earned = Number(ans.marksAwarded ?? 0);
      for (const link of ans.question?.lessonLinks ?? []) {
        const cur = lessonPerf.get(link.lessonId) ?? {
          titleEn: link.lesson.titleEn,
          titleTa: link.lesson.titleTa,
          subjectName: link.lesson.subject?.nameEn,
          attemptIds: new Set<string>(),
          earned: 0,
          possible: 0,
        };
        cur.attemptIds.add(att.id);
        cur.earned += earned;
        cur.possible += qMarks;
        lessonPerf.set(link.lessonId, cur);
      }
    }
  }

  for (const [lessonId, agg] of lessonPerf.entries()) {
    // STRICT RULE: Never recommend revision based on only 1 assessment attempt
    if (agg.attemptIds.size >= 2 && agg.possible > 0) {
      const pct = (agg.earned / agg.possible) * 100;
      if (pct < 60) {
        recommendations.push({
          type: 'REVISION_RECOMMENDED',
          titleEn: agg.titleEn,
          titleTa: agg.titleTa,
          reason: `Average accuracy is ${pct.toFixed(0)}% across ${agg.attemptIds.size} graded assessments — consider revising this lesson.`,
          targetType: 'LESSON',
          targetId: lessonId,
          subjectName: agg.subjectName,
        });
      }
    }
  }

  return recommendations;
}

/**
 * Lesson, Chapter & Unit performance analytics from QuestionLessonLink + StudentLessonProgress.
 * Excludes unattempted, IN_PROGRESS, and PENDING_MANUAL_GRADING answers (never counted as 0).
 */
export async function buildLessonPerformanceAnalytics(filter: {
  gradeId?: string;
  subjectId?: string;
  unitId?: string;
  chapterId?: string;
  lessonId?: string;
}) {
  const lessons =
    typeof prisma.lesson?.findMany === 'function'
      ? await prisma.lesson.findMany({
          where: {
            ...(filter.gradeId ? { gradeId: filter.gradeId } : {}),
            ...(filter.subjectId ? { subjectId: filter.subjectId } : {}),
            ...(filter.unitId ? { unitId: filter.unitId } : {}),
            ...(filter.chapterId ? { chapterId: filter.chapterId } : {}),
            ...(filter.lessonId ? { id: filter.lessonId } : {}),
          },
          include: {
            unit: { select: { id: true, titleEn: true, titleTa: true } },
            chapter: { select: { id: true, titleEn: true, titleTa: true } },
            studentProgress: { select: { studentId: true, completedAt: true, practiceCompleted: true } },
            questionLinks: {
              include: {
                question: {
                  select: {
                    id: true,
                    marks: true,
                    studentAnswers: {
                      where: { attempt: { status: AttemptStatus.GRADED } },
                      select: { marksAwarded: true, isCorrect: true },
                    },
                  },
                },
              },
            },
          },
        })
      : [];

  const chapterAgg = new Map<string, { id: string; titleEn: string; titleTa: string; earned: number; possible: number; lessons: number }>();
  const unitAgg = new Map<string, { id: string; titleEn: string; titleTa: string; earned: number; possible: number; lessons: number }>();

  const byLesson = lessons.map((l) => {
    let earned = 0;
    let possible = 0;
    let evaluatedAnswers = 0;

    for (const ql of l.questionLinks ?? []) {
      const maxM = Number(ql.question.marks ?? 0);
      if (maxM <= 0) continue;
      for (const ans of ql.question.studentAnswers ?? []) {
        if (ans.marksAwarded == null) continue;
        earned += Number(ans.marksAwarded);
        possible += maxM;
        evaluatedAnswers += 1;
      }
    }

    const avgPct = possible > 0 ? Number(((earned / possible) * 100).toFixed(2)) : null;
    const completedStudents = (l.studentProgress ?? []).filter((p) => p.completedAt != null).length;

    if (l.chapter) {
      const cur = chapterAgg.get(l.chapter.id) ?? { ...l.chapter, earned: 0, possible: 0, lessons: 0 };
      cur.earned += earned;
      cur.possible += possible;
      cur.lessons += 1;
      chapterAgg.set(l.chapter.id, cur);
    }
    if (l.unit) {
      const cur = unitAgg.get(l.unit.id) ?? { ...l.unit, earned: 0, possible: 0, lessons: 0 };
      cur.earned += earned;
      cur.possible += possible;
      cur.lessons += 1;
      unitAgg.set(l.unit.id, cur);
    }

    return {
      lessonId: l.id,
      titleEn: l.titleEn,
      titleTa: l.titleTa,
      unitId: l.unitId,
      chapterId: l.chapterId,
      completedStudents,
      startedStudents: (l.studentProgress ?? []).length,
      evaluatedAnswers,
      averagePercentage: avgPct,
    };
  });

  const byChapter = [...chapterAgg.values()].map((c) => ({
    chapterId: c.id,
    titleEn: c.titleEn,
    titleTa: c.titleTa,
    lessonCount: c.lessons,
    averagePercentage: c.possible > 0 ? Number(((c.earned / c.possible) * 100).toFixed(2)) : null,
  }));

  const byUnit = [...unitAgg.values()].map((u) => ({
    unitId: u.id,
    titleEn: u.titleEn,
    titleTa: u.titleTa,
    lessonCount: u.lessons,
    averagePercentage: u.possible > 0 ? Number(((u.earned / u.possible) * 100).toFixed(2)) : null,
  }));

  return {
    metricDefinition: 'Aggregated strictly from GRADED ExamAttempt answers mapped via QuestionLessonLink. Unattempted and pending marking are excluded.',
    byLesson,
    byChapter,
    byUnit,
  };
}
