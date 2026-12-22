import crypto from 'crypto';
import { CorrectAnswerState, ExtractionMethod, PrismaClient, QuestionReviewStatus, QuestionType } from '@prisma/client';

const prisma = new PrismaClient();

interface RawOption {
  key?: string;
  textEn?: string;
  textTa?: string | null;
}

export function normalizeTextForFingerprint(text: string): string {
  return text.toLowerCase().replace(/\s+/g, ' ').replace(/[^\p{L}\p{N}\s]/gu, '').trim();
}

export function computeQuestionFingerprint(text: string): string {
  return crypto.createHash('sha256').update(normalizeTextForFingerprint(text)).digest('hex');
}

async function backfill() {
  const questions = await prisma.question.findMany({
    include: { options: true },
  });

  let migratedOptionsCount = 0;
  let updatedQuestionsCount = 0;

  for (const q of questions) {
    const rawOptions = Array.isArray(q.optionsJson) ? (q.optionsJson as RawOption[]) : [];
    const correctKey = q.correctOption?.trim().toUpperCase() || null;

    if (rawOptions.length > 0) {
      for (let i = 0; i < rawOptions.length; i += 1) {
        const opt = rawOptions[i];
        const key = String(opt?.key ?? String.fromCharCode(65 + i)).trim().toUpperCase();
        const textEn = String(opt?.textEn ?? '').trim();
        const textTa = opt?.textTa ? String(opt.textTa).trim() : null;
        if (!key || !textEn) continue;

        await prisma.questionOption.upsert({
          where: { questionId_key: { questionId: q.id, key } },
          update: {
            textEn,
            textTa,
            isCorrect: correctKey !== null && key === correctKey,
            sortOrder: i,
          },
          create: {
            questionId: q.id,
            key,
            textEn,
            textTa,
            isCorrect: correctKey !== null && key === correctKey,
            sortOrder: i,
          },
        });
        migratedOptionsCount += 1;
      }
    }

    const fingerprint = q.fingerprint ?? computeQuestionFingerprint(q.promptEn);
    const hasVerifiedAnswer =
      q.questionType === QuestionType.SHORT_ANSWER ||
      (correctKey !== null && rawOptions.some((o) => String(o?.key ?? '').trim().toUpperCase() === correctKey));

    // Only backfill legacy rows that haven't been assigned an extractionMethod yet
    if (!q.extractionMethod) {
      await prisma.question.update({
        where: { id: q.id },
        data: {
          extractionMethod: ExtractionMethod.MANUAL,
          fingerprint,
          ...(hasVerifiedAnswer
            ? {
                reviewStatus: QuestionReviewStatus.APPROVED,
                answerVerified: true,
                correctAnswerState: CorrectAnswerState.VERIFIED,
              }
            : {
                reviewStatus: QuestionReviewStatus.NEEDS_REVIEW,
                answerVerified: false,
                correctAnswerState: CorrectAnswerState.MISSING,
              }),
        },
      });
      updatedQuestionsCount += 1;
    }
  }

  console.log(
    JSON.stringify({
      totalQuestionsScanned: questions.length,
      migratedOptionsCount,
      updatedQuestionsCount,
    }),
  );
}

backfill()
  .catch((err) => {
    console.error('Backfill failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
