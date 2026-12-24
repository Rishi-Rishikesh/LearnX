import {
  AnswerReviewPolicy,
  AttemptStatus,
  QuestionType,
  ResultReleaseMode,
} from '@prisma/client';
import type { Response } from 'express';
import { prisma } from '../../config/prisma';
import { AppError } from '../../utils/apiResponse';

export interface QuestionLikeForMarks {
  id: string;
  questionType: QuestionType;
  marks: number | string | { toNumber?: () => number } | null | undefined;
  subQuestionsJson?: unknown;
}

export interface ExamQuestionLikeForMarks {
  questionId: string;
  marksOverride?: number | string | { toNumber?: () => number } | null;
  question: QuestionLikeForMarks;
}

function toNumeric(val: unknown): number | null {
  if (val == null) return null;
  if (typeof val === 'number') return Number.isFinite(val) ? val : null;
  if (typeof val === 'string') {
    const trimmed = val.trim();
    if (!trimmed) return null;
    const n = Number(trimmed);
    return Number.isFinite(n) ? n : null;
  }
  if (typeof val === 'object' && val !== null && 'toNumber' in val && typeof (val as { toNumber: unknown }).toNumber === 'function') {
    const n = (val as { toNumber: () => number }).toNumber();
    return Number.isFinite(n) ? n : null;
  }
  const n = Number(val);
  return Number.isFinite(n) ? n : null;
}

/**
 * Calculates the effective mark value for a question inside an exam.
 * For STRUCTURED questions with subQuestionsJson containing numeric subpart marks,
 * returns the SUM of the subparts (preventing parent/child double-counting).
 * Returns null if required marks are missing or invalid (<= 0).
 */
export function calculateQuestionEffectiveMarks(
  question: QuestionLikeForMarks,
  marksOverride?: number | string | { toNumber?: () => number } | null,
): number | null {
  if (question.questionType === QuestionType.STRUCTURED && Array.isArray(question.subQuestionsJson) && question.subQuestionsJson.length > 0) {
    let sum = 0;
    let hasInvalidSubpart = false;
    for (const part of question.subQuestionsJson) {
      const m = toNumeric((part as Record<string, unknown>)?.marks);
      if (m == null || m <= 0) {
        hasInvalidSubpart = true;
      } else {
        sum += m;
      }
    }
    if (!hasInvalidSubpart && sum > 0) {
      return Number(sum.toFixed(2));
    }
    // If subparts exist but lack valid marks, do not silently fall back unless override is explicit
    if (hasInvalidSubpart) {
      const overrideVal = toNumeric(marksOverride);
      if (overrideVal != null && overrideVal > 0) return Number(overrideVal.toFixed(2));
      return null;
    }
  }

  const raw = marksOverride != null ? marksOverride : question.marks;
  const numeric = toNumeric(raw);
  if (numeric == null || numeric <= 0) {
    return null;
  }
  return Number(numeric.toFixed(2));
}

export function computeExamTotalMarks(
  examQuestions: ExamQuestionLikeForMarks[],
  defaultMarkPerQuestion?: number | null,
): { totalMarks: number; invalidQuestionIds: string[]; perQuestionMarks: Map<string, number> } {
  let total = 0;
  const invalidQuestionIds: string[] = [];
  const perQuestionMarks = new Map<string, number>();

  for (const eq of examQuestions) {
    let effective: number | null;
    const hasExplicitOverride = toNumeric(eq.marksOverride) != null;

    if (
      !hasExplicitOverride &&
      eq.question.questionType !== QuestionType.STRUCTURED &&
      defaultMarkPerQuestion != null &&
      Number.isFinite(defaultMarkPerQuestion) &&
      defaultMarkPerQuestion > 0
    ) {
      // Examiner's defaultMarkPerQuestion applies to all applicable (non-structured) questions
      // unless the examiner explicitly set an individual marksOverride for this question.
      effective = Number(defaultMarkPerQuestion.toFixed(2));
    } else {
      effective = calculateQuestionEffectiveMarks(eq.question, eq.marksOverride);
    }

    if (effective == null || effective <= 0) {
      invalidQuestionIds.push(eq.questionId);
    } else {
      perQuestionMarks.set(eq.questionId, effective);
      total += effective;
    }
  }

  return {
    totalMarks: Number(total.toFixed(2)),
    invalidQuestionIds,
    perQuestionMarks,
  };
}

/**
 * Fisher-Yates shuffle returning a new array without mutating the input.
 */
export function shuffleArray<T>(items: readonly T[], rng: () => number = Math.random): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export interface AttemptOrdering {
  questionOrder: string[];
  optionOrder: Record<string, string[]>;
}

export function buildAttemptOrdering(
  examQuestions: Array<{
    questionId: string;
    question: { id: string; questionType: QuestionType; optionsJson?: unknown };
  }>,
  randomizeQuestions: boolean,
  randomizeOptions: boolean,
  rng: () => number = Math.random,
): AttemptOrdering {
  const baseIds = examQuestions.map((eq) => eq.questionId);
  const questionOrder = randomizeQuestions ? shuffleArray(baseIds, rng) : baseIds;

  const optionOrder: Record<string, string[]> = {};
  if (randomizeOptions) {
    for (const eq of examQuestions) {
      if (eq.question.questionType === QuestionType.MCQ && Array.isArray(eq.question.optionsJson)) {
        const keys = (eq.question.optionsJson as Array<{ key?: string }>)
          .map((o) => String(o.key ?? '').trim())
          .filter(Boolean);
        if (keys.length >= 2) {
          // Only option display order is shuffled; each option keeps its original `key`
          // so grading against `question.correctOption` remains exact.
          optionOrder[eq.questionId] = shuffleArray(keys, rng);
        }
      }
    }
  }

  return { questionOrder, optionOrder };
}

export function applyAttemptOrdering<T extends { id: string; optionsJson?: unknown }>(
  questions: T[],
  ordering: Partial<AttemptOrdering> | null | undefined,
): T[] {
  if (!ordering) return questions;

  let ordered = [...questions];
  if (Array.isArray(ordering.questionOrder) && ordering.questionOrder.length > 0) {
    const rank = new Map(ordering.questionOrder.map((id, idx) => [id, idx]));
    ordered.sort((a, b) => {
      const ra = rank.has(a.id) ? rank.get(a.id)! : Number.MAX_SAFE_INTEGER;
      const rb = rank.has(b.id) ? rank.get(b.id)! : Number.MAX_SAFE_INTEGER;
      return ra - rb;
    });
  }

  if (ordering.optionOrder && typeof ordering.optionOrder === 'object') {
    ordered = ordered.map((q) => {
      const keyOrder = ordering.optionOrder?.[q.id];
      if (!Array.isArray(keyOrder) || !Array.isArray(q.optionsJson)) {
        return q;
      }
      const optRank = new Map(keyOrder.map((k, idx) => [k, idx]));
      const shuffledOptions = [...(q.optionsJson as Array<{ key?: string }>)].sort((a, b) => {
        const ka = String(a.key ?? '');
        const kb = String(b.key ?? '');
        const ra = optRank.has(ka) ? optRank.get(ka)! : Number.MAX_SAFE_INTEGER;
        const rb = optRank.has(kb) ? optRank.get(kb)! : Number.MAX_SAFE_INTEGER;
        return ra - rb;
      });
      return { ...q, optionsJson: shuffledOptions };
    });
  }

  return ordered;
}

export interface StudentResultVisibility {
  marksVisible: boolean;
  answersVisible: boolean;
  isProvisional: boolean;
  reason: string | null;
  availableAt: string | null;
}

export function evaluateStudentResultVisibility(
  exam: {
    showInstantResults: boolean;
    showExplanations: boolean;
    resultsPublished?: boolean | null;
    answerReviewPolicy?: AnswerReviewPolicy | null;
    resultReleaseMode?: ResultReleaseMode | null;
    resultReleaseDelayMinutes?: number | null;
    resultReleaseAt?: Date | string | null;
    endTime?: Date | string | null;
  },
  attempt: {
    status: AttemptStatus;
    submittedAt?: Date | string | null;
  },
  now: Date = new Date(),
): StudentResultVisibility {
  const isProvisional = attempt.status === AttemptStatus.PENDING_MANUAL_GRADING;

  if (exam.resultsPublished === false) {
    return {
      marksVisible: false,
      answersVisible: false,
      isProvisional,
      reason: 'Results have not been published yet',
      availableAt: null,
    };
  }

  const releaseMode = exam.resultReleaseMode ?? ResultReleaseMode.IMMEDIATE;
  let marksVisible = true;
  let reason: string | null = null;
  let availableAt: string | null = null;

  if (releaseMode === ResultReleaseMode.AFTER_ADMIN_APPROVAL) {
    if (exam.resultsPublished !== true) {
      marksVisible = false;
      reason = 'Results await administrator approval and publication';
    }
  } else if (releaseMode === ResultReleaseMode.SCHEDULED_AT) {
    if (exam.resultReleaseAt) {
      const releaseTime = new Date(exam.resultReleaseAt);
      if (now.getTime() < releaseTime.getTime()) {
        marksVisible = false;
        reason = 'Results are scheduled for later release';
        availableAt = releaseTime.toISOString();
      }
    }
  } else if (releaseMode === ResultReleaseMode.DELAYED) {
    const delayMin = exam.resultReleaseDelayMinutes ?? 0;
    const baseTime = attempt.submittedAt ? new Date(attempt.submittedAt) : exam.endTime ? new Date(exam.endTime) : null;
    if (baseTime && delayMin > 0) {
      const releaseTime = new Date(baseTime.getTime() + delayMin * 60_000);
      if (now.getTime() < releaseTime.getTime()) {
        marksVisible = false;
        reason = `Results will be released ${delayMin} minutes after submission`;
        availableAt = releaseTime.toISOString();
      }
    }
  }

  if (marksVisible && !exam.showInstantResults && attempt.status !== AttemptStatus.GRADED) {
    marksVisible = false;
    reason = 'Results will be shown after marking is complete';
  }

  // Determine answer/explanation visibility strictly separately from marks visibility
  let answersVisible = false;
  if (marksVisible && exam.showExplanations) {
    const policy = exam.answerReviewPolicy ?? AnswerReviewPolicy.AFTER_SUBMIT;
    switch (policy) {
      case AnswerReviewPolicy.NEVER:
        answersVisible = false;
        break;
      case AnswerReviewPolicy.AFTER_EXAM_CLOSES:
        answersVisible = Boolean(exam.endTime && now.getTime() >= new Date(exam.endTime).getTime());
        break;
      case AnswerReviewPolicy.AFTER_TEACHER_RELEASE:
        answersVisible = exam.resultsPublished === true;
        break;
      case AnswerReviewPolicy.AFTER_SUBMIT:
      default:
        answersVisible = true;
        break;
    }
  }

  return {
    marksVisible,
    answersVisible,
    isProvisional,
    reason,
    availableAt,
  };
}

export interface ExamAnalyticsReport {
  generatedAt: string;
  exam: {
    id: string;
    titleEn: string;
    titleTa: string;
    category: string;
    examType: string;
    gradeName: string;
    subjectName: string;
    totalMarks: number;
    passMarks: number;
    durationMinutes: number;
    startTime: string;
    endTime: string;
    resultsPublished: boolean;
  };
  counts: {
    eligibleCount: number;
    startedCount: number;
    submittedCount: number;
    gradedCount: number;
    absentCount: number;
    incompleteCount: number;
    pendingManualCount: number;
  };
  isProvisional: boolean;
  averageMarks: number | null;
  averagePercentage: number | null;
  highestMarks: number | null;
  lowestMarks: number | null;
  passRate: number | null;
  metricDefinitions: Record<string, string>;
  studentResults: Array<{
    studentId: string;
    admissionNumber: string;
    studentName: string;
    status: AttemptStatus | 'ABSENT';
    attemptNumber: number | null;
    autoMarks: number | null;
    manualMarks: number | null;
    totalMarks: number | null;
    percentage: number | null;
    passed: boolean | null;
    isProvisional: boolean;
    submittedAt: string | null;
  }>;
  questionStats: Array<{
    questionId: string;
    order: number;
    questionType: QuestionType;
    promptEn: string;
    topicId: string | null;
    topicTitle: string | null;
    maxMarks: number;
    correctCount: number;
    incorrectCount: number;
    partiallyCorrectCount: number;
    unansweredCount: number;
    pendingManualCount: number;
    accuracyPct: number | null;
  }>;
  hardestQuestions: Array<{
    questionId: string;
    order: number;
    promptEn: string;
    accuracyPct: number;
    incorrectCount: number;
    unansweredCount: number;
  }>;
  topicPerformance: Array<{
    topicId: string;
    topicTitleEn: string;
    topicTitleTa: string;
    questionCount: number;
    earnedMarks: number;
    possibleMarks: number;
    accuracyPct: number;
    classification: 'STRONG' | 'MODERATE' | 'NEEDS_ATTENTION';
  }>;
}

export async function buildExamAnalytics(examId: string): Promise<ExamAnalyticsReport> {
  const exam = await prisma.examination.findUnique({
    where: { id: examId },
    include: {
      grade: true,
      subject: true,
      examQuestions: {
        orderBy: { sortOrder: 'asc' },
        include: {
          question: {
            include: { topic: true },
          },
        },
      },
      attempts: {
        orderBy: [{ studentId: 'asc' }, { attemptNumber: 'desc' }],
        include: {
          student: {
            include: {
              user: { select: { fullName: true } },
            },
          },
          answers: true,
        },
      },
    },
  });

  if (!exam) {
    throw new AppError(404, 'NOT_FOUND', 'Examination not found');
  }

  // Eligible students: registered for this grade + subject
  const eligibleStudents = await prisma.student.findMany({
    where: {
      gradeId: exam.gradeId,
      studentSubjects: {
        some: {
          gradeId: exam.gradeId,
          subjectId: exam.subjectId,
          isActive: true,
        },
      },
    },
    include: {
      user: { select: { fullName: true } },
    },
  });

  // Use each student's latest attempt
  const latestAttemptByStudent = new Map<string, (typeof exam.attempts)[number]>();
  for (const att of exam.attempts) {
    if (!latestAttemptByStudent.has(att.studentId)) {
      latestAttemptByStudent.set(att.studentId, att);
    }
  }

  const startedCount = latestAttemptByStudent.size;
  let submittedCount = 0;
  let gradedCount = 0;
  let incompleteCount = 0;
  let pendingManualCount = 0;

  const studentResults: ExamAnalyticsReport['studentResults'] = [];
  const studentMap = new Map<string, { id: string; admissionNumber: string; fullName: string }>();
  for (const s of eligibleStudents) {
    studentMap.set(s.id, {
      id: s.id,
      admissionNumber: s.admissionNumber,
      fullName: s.user.fullName,
    });
  }
  for (const [stuId, att] of latestAttemptByStudent.entries()) {
    if (!studentMap.has(stuId)) {
      studentMap.set(stuId, {
        id: stuId,
        admissionNumber: att.student.admissionNumber,
        fullName: att.student.user.fullName,
      });
    }
  }

  const gradedScores: number[] = [];
  let passedCount = 0;

  for (const stu of studentMap.values()) {
    const att = latestAttemptByStudent.get(stu.id);
    if (!att) {
      studentResults.push({
        studentId: stu.id,
        admissionNumber: stu.admissionNumber,
        studentName: stu.fullName,
        status: 'ABSENT',
        attemptNumber: null,
        autoMarks: null,
        manualMarks: null,
        totalMarks: null,
        percentage: null,
        passed: null,
        isProvisional: false,
        submittedAt: null,
      });
      continue;
    }

    if (att.status === AttemptStatus.IN_PROGRESS) {
      incompleteCount++;
      studentResults.push({
        studentId: stu.id,
        admissionNumber: stu.admissionNumber,
        studentName: stu.fullName,
        status: att.status,
        attemptNumber: att.attemptNumber,
        autoMarks: null,
        manualMarks: null,
        totalMarks: null,
        percentage: null,
        passed: null,
        isProvisional: true,
        submittedAt: null,
      });
      continue;
    }

    submittedCount++;
    if (att.status === AttemptStatus.PENDING_MANUAL_GRADING) {
      pendingManualCount++;
      studentResults.push({
        studentId: stu.id,
        admissionNumber: stu.admissionNumber,
        studentName: stu.fullName,
        status: att.status,
        attemptNumber: att.attemptNumber,
        autoMarks: Number(att.autoMarks),
        manualMarks: null,
        totalMarks: null,
        percentage: null,
        passed: null,
        isProvisional: true,
        submittedAt: att.submittedAt ? att.submittedAt.toISOString() : null,
      });
      continue;
    }

    // Fully graded
    gradedCount++;
    const total = Number(att.totalMarks);
    const pct = Number(att.percentage);
    const passed = Boolean(att.passed ?? total >= Number(exam.passMarks));
    gradedScores.push(total);
    if (passed) passedCount++;

    studentResults.push({
      studentId: stu.id,
      admissionNumber: stu.admissionNumber,
      studentName: stu.fullName,
      status: att.status,
      attemptNumber: att.attemptNumber,
      autoMarks: Number(att.autoMarks),
      manualMarks: Number(att.manualMarks),
      totalMarks: total,
      percentage: pct,
      passed,
      isProvisional: false,
      submittedAt: att.submittedAt ? att.submittedAt.toISOString() : null,
    });
  }

  const eligibleCount = studentMap.size;
  const absentCount = Math.max(0, eligibleCount - startedCount);
  const examTotalMarks = Number(exam.totalMarks) || 1;

  // Exclude IN_PROGRESS and PENDING_MANUAL_GRADING from final averages (never count pending as 0)
  const averageMarks =
    gradedScores.length > 0
      ? Number((gradedScores.reduce((a, b) => a + b, 0) / gradedScores.length).toFixed(2))
      : null;
  const averagePercentage =
    averageMarks != null ? Number(((averageMarks / examTotalMarks) * 100).toFixed(2)) : null;
  const highestMarks = gradedScores.length > 0 ? Math.max(...gradedScores) : null;
  const lowestMarks = gradedScores.length > 0 ? Math.min(...gradedScores) : null;
  const passRate =
    gradedScores.length > 0 ? Number(((passedCount / gradedScores.length) * 100).toFixed(2)) : null;

  // Per-question and topic-wise analytics (only for questions actually mapped to a topicId)
  const submittedAttempts = [...latestAttemptByStudent.values()].filter(
    (a) => a.status !== AttemptStatus.IN_PROGRESS,
  );

  const topicAgg = new Map<
    string,
    {
      topicId: string;
      topicTitleEn: string;
      topicTitleTa: string;
      questionCount: number;
      earnedMarks: number;
      possibleMarks: number;
    }
  >();

  const questionStats: ExamAnalyticsReport['questionStats'] = exam.examQuestions.map((eq, idx) => {
    const q = eq.question;
    const maxMarks = calculateQuestionEffectiveMarks(q, eq.marksOverride) ?? Number(q.marks) ?? 1;

    let correctCount = 0;
    let incorrectCount = 0;
    let partiallyCorrectCount = 0;
    let unansweredCount = 0;
    let pendingManual = 0;
    let topicEarned = 0;
    let topicPossible = 0;

    for (const att of submittedAttempts) {
      const ans = att.answers.find((a) => a.questionId === q.id);
      if (!ans || (!ans.selectedOption && !ans.shortAnswerText?.trim())) {
        unansweredCount++;
        if (q.topicId && att.status === AttemptStatus.GRADED) {
          topicPossible += maxMarks;
        }
        continue;
      }

      if (q.questionType === QuestionType.MCQ) {
        if (ans.isCorrect === true) {
          correctCount++;
          if (q.topicId) {
            topicEarned += Number(ans.marksAwarded ?? maxMarks);
            topicPossible += maxMarks;
          }
        } else {
          incorrectCount++;
          if (q.topicId) {
            topicPossible += maxMarks;
          }
        }
      } else {
        if (ans.gradedAt == null || ans.marksAwarded == null) {
          pendingManual++;
        } else {
          const awarded = Number(ans.marksAwarded);
          if (awarded >= maxMarks) correctCount++;
          else if (awarded > 0) partiallyCorrectCount++;
          else incorrectCount++;

          if (q.topicId) {
            topicEarned += awarded;
            topicPossible += maxMarks;
          }
        }
      }
    }

    const evaluated = correctCount + incorrectCount + partiallyCorrectCount + unansweredCount;
    const accuracyPct =
      evaluated > 0 ? Number(((correctCount / evaluated) * 100).toFixed(2)) : null;

    if (q.topicId && q.topic) {
      const cur = topicAgg.get(q.topicId) ?? {
        topicId: q.topicId,
        topicTitleEn: q.topic.titleEn,
        topicTitleTa: q.topic.titleTa,
        questionCount: 0,
        earnedMarks: 0,
        possibleMarks: 0,
      };
      cur.questionCount += 1;
      cur.earnedMarks += topicEarned;
      cur.possibleMarks += topicPossible;
      topicAgg.set(q.topicId, cur);
    }

    return {
      questionId: q.id,
      order: idx + 1,
      questionType: q.questionType,
      promptEn: q.promptEn,
      topicId: q.topicId ?? null,
      topicTitle: q.topic?.titleEn ?? null,
      maxMarks,
      correctCount,
      incorrectCount,
      partiallyCorrectCount,
      unansweredCount,
      pendingManualCount: pendingManual,
      accuracyPct,
    };
  });

  const hardestQuestions = questionStats
    .filter((qs) => qs.accuracyPct != null)
    .sort((a, b) => (a.accuracyPct ?? 100) - (b.accuracyPct ?? 100))
    .slice(0, 5)
    .map((qs) => ({
      questionId: qs.questionId,
      order: qs.order,
      promptEn: qs.promptEn,
      accuracyPct: qs.accuracyPct!,
      incorrectCount: qs.incorrectCount,
      unansweredCount: qs.unansweredCount,
    }));

  // Only include topics explicitly mapped via topicId (never infer weaknesses without topic mapping)
  const topicPerformance: ExamAnalyticsReport['topicPerformance'] = [...topicAgg.values()]
    .filter((t) => t.possibleMarks > 0)
    .map((t) => {
      const pct = Number(((t.earnedMarks / t.possibleMarks) * 100).toFixed(2));
      const classification: 'STRONG' | 'MODERATE' | 'NEEDS_ATTENTION' =
        pct >= 75 ? 'STRONG' : pct >= 50 ? 'MODERATE' : 'NEEDS_ATTENTION';
      return {
        ...t,
        earnedMarks: Number(t.earnedMarks.toFixed(2)),
        possibleMarks: Number(t.possibleMarks.toFixed(2)),
        accuracyPct: pct,
        classification,
      };
    });

  return {
    generatedAt: new Date().toISOString(),
    exam: {
      id: exam.id,
      titleEn: exam.titleEn,
      titleTa: exam.titleTa,
      category: exam.category,
      examType: exam.examType,
      gradeName: exam.grade.nameEn,
      subjectName: exam.subject.nameEn,
      totalMarks: Number(exam.totalMarks),
      passMarks: Number(exam.passMarks),
      durationMinutes: exam.durationMinutes,
      startTime: exam.startTime.toISOString(),
      endTime: exam.endTime.toISOString(),
      resultsPublished: exam.resultsPublished,
    },
    counts: {
      eligibleCount,
      startedCount,
      submittedCount,
      gradedCount,
      absentCount,
      incompleteCount,
      pendingManualCount,
    },
    isProvisional: pendingManualCount > 0 || incompleteCount > 0,
    averageMarks,
    averagePercentage,
    highestMarks,
    lowestMarks,
    passRate,
    metricDefinitions: {
      averageMarks: 'Mean totalMarks of fully GRADED attempts only (pending manual grading & in-progress excluded).',
      passRate: 'Percentage of fully GRADED attempts meeting or exceeding passMarks.',
      accuracyPct: 'Correct count divided by evaluated responses (correct + incorrect + partiallyCorrect + unanswered).',
      topicPerformance: 'Calculated strictly from questions explicitly mapped to a topicId.',
    },
    studentResults,
    questionStats,
    hardestQuestions,
    topicPerformance,
  };
}

export async function streamExamAnalyticsPdf(res: Response, analytics: ExamAnalyticsReport): Promise<void> {
  const PDFDocument = (await import('pdfkit')).default;
  const doc = new PDFDocument({ margin: 44 });
  const safeName = analytics.exam.titleEn.replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 48);

  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="exam-analytics-${safeName}.pdf"`);
  doc.pipe(res);

  doc.fontSize(18).fillColor('#00695C').text('Selva Education Centre — Exam Analytics Report');
  doc.moveDown(0.3);
  doc.fontSize(13).fillColor('#172321').text(`${analytics.exam.titleEn}`);
  doc.fontSize(10).fillColor('#637370').text(
    `${analytics.exam.gradeName} • ${analytics.exam.subjectName} • Category: ${analytics.exam.category} • Generated: ${analytics.generatedAt}`,
  );
  if (analytics.isProvisional) {
    doc.moveDown(0.3);
    doc.fontSize(10).fillColor('#D97706').text('PROVISIONAL ANALYTICS: Pending manual grading or incomplete attempts exist.');
  }
  doc.moveDown(0.8);

  doc.fontSize(12).fillColor('#00695C').text('Participation & Summary');
  doc.fontSize(10).fillColor('#172321');
  const summaryLines = [
    `Eligible: ${analytics.counts.eligibleCount}  |  Started: ${analytics.counts.startedCount}  |  Submitted: ${analytics.counts.submittedCount}  |  Absent: ${analytics.counts.absentCount}`,
    `Graded: ${analytics.counts.gradedCount}  |  Pending Manual: ${analytics.counts.pendingManualCount}  |  Incomplete: ${analytics.counts.incompleteCount}`,
    `Total Marks: ${analytics.exam.totalMarks}  |  Pass Marks: ${analytics.exam.passMarks}`,
    `Average Marks: ${analytics.averageMarks ?? 'N/A'} (${analytics.averagePercentage ?? 'N/A'}%)  |  Highest: ${analytics.highestMarks ?? 'N/A'}  |  Lowest: ${analytics.lowestMarks ?? 'N/A'}  |  Pass Rate: ${analytics.passRate != null ? `${analytics.passRate}%` : 'N/A'}`,
  ];
  for (const line of summaryLines) doc.text(line);
  doc.moveDown(0.8);

  doc.fontSize(12).fillColor('#00695C').text('Student Results');
  doc.fontSize(9).fillColor('#172321');
  for (const s of analytics.studentResults) {
    const score = s.totalMarks != null ? `${s.totalMarks}/${analytics.exam.totalMarks} (${s.percentage}%)` : s.status;
    doc.text(`${s.admissionNumber} — ${s.studentName}: ${score}${s.isProvisional ? ' [Provisional]' : ''}`);
  }
  doc.moveDown(0.8);

  if (analytics.hardestQuestions.length > 0) {
    doc.fontSize(12).fillColor('#00695C').text('Most Missed Questions');
    doc.fontSize(9).fillColor('#172321');
    for (const q of analytics.hardestQuestions) {
      doc.text(`Q${q.order} (${q.accuracyPct}% correct, ${q.incorrectCount} wrong, ${q.unansweredCount} blank): ${q.promptEn.slice(0, 90)}`);
    }
    doc.moveDown(0.8);
  }

  doc.fontSize(8).fillColor('#637370').text(`Definitions: ${analytics.metricDefinitions.averageMarks} ${analytics.metricDefinitions.topicPerformance}`);
  doc.end();
}

export async function streamExamAnalyticsExcel(res: Response, analytics: ExamAnalyticsReport): Promise<void> {
  const ExcelJS = (await import('exceljs')).default;
  const workbook = new ExcelJS.Workbook();
  const safeName = analytics.exam.titleEn.replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 48);

  // Sheet 1: Summary
  const summarySheet = workbook.addWorksheet('Summary');
  summarySheet.columns = [
    { header: 'Metric', key: 'metric', width: 36 },
    { header: 'Value', key: 'value', width: 32 },
  ];
  summarySheet.addRow({ metric: 'Exam Title', value: analytics.exam.titleEn });
  summarySheet.addRow({ metric: 'Grade', value: analytics.exam.gradeName });
  summarySheet.addRow({ metric: 'Subject', value: analytics.exam.subjectName });
  summarySheet.addRow({ metric: 'Category', value: analytics.exam.category });
  summarySheet.addRow({ metric: 'Generated At', value: analytics.generatedAt });
  summarySheet.addRow({ metric: 'Provisional Status', value: analytics.isProvisional ? 'PROVISIONAL' : 'FINAL' });
  summarySheet.addRow({ metric: 'Eligible Students', value: analytics.counts.eligibleCount });
  summarySheet.addRow({ metric: 'Started', value: analytics.counts.startedCount });
  summarySheet.addRow({ metric: 'Submitted', value: analytics.counts.submittedCount });
  summarySheet.addRow({ metric: 'Graded', value: analytics.counts.gradedCount });
  summarySheet.addRow({ metric: 'Pending Manual Marking', value: analytics.counts.pendingManualCount });
  summarySheet.addRow({ metric: 'Incomplete (In Progress)', value: analytics.counts.incompleteCount });
  summarySheet.addRow({ metric: 'Absent', value: analytics.counts.absentCount });
  summarySheet.addRow({ metric: 'Total Marks', value: analytics.exam.totalMarks });
  summarySheet.addRow({ metric: 'Pass Marks', value: analytics.exam.passMarks });
  summarySheet.addRow({ metric: 'Average Marks (Graded Only)', value: analytics.averageMarks ?? 'N/A' });
  summarySheet.addRow({ metric: 'Average Percentage (%)', value: analytics.averagePercentage ?? 'N/A' });
  summarySheet.addRow({ metric: 'Highest Marks', value: analytics.highestMarks ?? 'N/A' });
  summarySheet.addRow({ metric: 'Lowest Marks', value: analytics.lowestMarks ?? 'N/A' });
  summarySheet.addRow({ metric: 'Pass Rate (%)', value: analytics.passRate ?? 'N/A' });
  summarySheet.addRow({ metric: 'Definition: Average Marks', value: analytics.metricDefinitions.averageMarks });

  // Sheet 2: Student Scores
  const studentSheet = workbook.addWorksheet('Student Scores');
  studentSheet.columns = [
    { header: 'Admission No', key: 'admissionNumber', width: 18 },
    { header: 'Student Name', key: 'studentName', width: 28 },
    { header: 'Status', key: 'status', width: 22 },
    { header: 'Auto Marks', key: 'autoMarks', width: 14 },
    { header: 'Manual Marks', key: 'manualMarks', width: 14 },
    { header: 'Total Marks', key: 'totalMarks', width: 14 },
    { header: 'Percentage (%)', key: 'percentage', width: 16 },
    { header: 'Passed', key: 'passed', width: 12 },
    { header: 'Provisional', key: 'isProvisional', width: 14 },
  ];
  for (const s of analytics.studentResults) {
    studentSheet.addRow({
      admissionNumber: s.admissionNumber,
      studentName: s.studentName,
      status: s.status,
      autoMarks: s.autoMarks ?? 'Pending',
      manualMarks: s.manualMarks ?? 'Pending',
      totalMarks: s.totalMarks ?? 'Pending',
      percentage: s.percentage ?? 'Pending',
      passed: s.passed == null ? 'Pending' : s.passed ? 'Yes' : 'No',
      isProvisional: s.isProvisional ? 'Yes' : 'No',
    });
  }

  // Sheet 3: Question Analytics
  const qSheet = workbook.addWorksheet('Question Analytics');
  qSheet.columns = [
    { header: 'Order', key: 'order', width: 8 },
    { header: 'Type', key: 'questionType', width: 16 },
    { header: 'Topic', key: 'topicTitle', width: 24 },
    { header: 'Prompt', key: 'promptEn', width: 48 },
    { header: 'Max Marks', key: 'maxMarks', width: 12 },
    { header: 'Correct', key: 'correctCount', width: 10 },
    { header: 'Incorrect', key: 'incorrectCount', width: 10 },
    { header: 'Partial', key: 'partiallyCorrectCount', width: 10 },
    { header: 'Unanswered', key: 'unansweredCount', width: 12 },
    { header: 'Pending Manual', key: 'pendingManualCount', width: 14 },
    { header: 'Accuracy (%)', key: 'accuracyPct', width: 14 },
  ];
  for (const q of analytics.questionStats) {
    qSheet.addRow({
      ...q,
      topicTitle: q.topicTitle ?? 'Unmapped',
      accuracyPct: q.accuracyPct ?? 'N/A',
    });
  }

  // Sheet 4 (only when topics are mapped)
  if (analytics.topicPerformance.length > 0) {
    const topicSheet = workbook.addWorksheet('Topic Performance');
    topicSheet.columns = [
      { header: 'Topic (EN)', key: 'topicTitleEn', width: 28 },
      { header: 'Topic (TA)', key: 'topicTitleTa', width: 28 },
      { header: 'Questions', key: 'questionCount', width: 12 },
      { header: 'Earned Marks', key: 'earnedMarks', width: 14 },
      { header: 'Possible Marks', key: 'possibleMarks', width: 14 },
      { header: 'Accuracy (%)', key: 'accuracyPct', width: 14 },
      { header: 'Classification', key: 'classification', width: 18 },
    ];
    for (const t of analytics.topicPerformance) {
      topicSheet.addRow(t);
    }
  }

  res.setHeader(
    'Content-Type',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  );
  res.setHeader('Content-Disposition', `attachment; filename="exam-analytics-${safeName}.xlsx"`);
  await workbook.xlsx.write(res);
  res.end();
}
