import { CorrectAnswerState, ExtractionMethod, QuestionType } from '@prisma/client';

export interface DocumentExtractionResult {
  text: string;
  method: ExtractionMethod;
  isLikelyScanned: boolean;
  warnings: string[];
}

/**
 * Extracts raw text from PDF or DOCX buffers safely.
 * - .docx: uses mammoth.extractRawText({ buffer })
 * - .pdf: uses pdf-parse v2 PDFParse class (or v1 default function fallback)
 *   If extracted text has < 20 non-whitespace chars, flags isLikelyScanned = true & ExtractionMethod.OCR.
 * - .doc / other: returns empty text with a manual review / conversion warning.
 * Never deletes or modifies the original document stored in Backblaze B2.
 */
export async function extractTextFromDocumentBuffer(
  buffer: Buffer,
  extension: string,
): Promise<DocumentExtractionResult> {
  const ext = extension.toLowerCase().startsWith('.') ? extension.toLowerCase() : `.${extension.toLowerCase()}`;

  if (ext === '.docx') {
    try {
      const mammoth = await import('mammoth');
      const result = await mammoth.extractRawText({ buffer });
      const text = (result?.value ?? '').trim();
      const warnings = (result?.messages ?? []).map((m) => m.message).filter(Boolean);
      return {
        text,
        method: ExtractionMethod.DOCX,
        isLikelyScanned: false,
        warnings,
      };
    } catch (err) {
      return {
        text: '',
        method: ExtractionMethod.DOCX,
        isLikelyScanned: false,
        warnings: [
          `DOCX extraction failed: ${err instanceof Error ? err.message : 'Unknown error'}. Original file remains preserved for manual review.`,
        ],
      };
    }
  }

  if (ext === '.pdf') {
    try {
      const pdfParseMod = (await import('pdf-parse')) as unknown as {
        PDFParse?: new (opts: { data: Buffer | Uint8Array }) => {
          getText: (params?: { pageJoiner?: string }) => Promise<{ text?: string }>;
          destroy?: () => Promise<void>;
        };
        default?: (dataBuffer: Buffer) => Promise<{ text?: string }>;
      };

      let text = '';
      if (typeof pdfParseMod.PDFParse === 'function') {
        const parser = new pdfParseMod.PDFParse({ data: buffer });
        try {
          const parsed = await parser.getText({ pageJoiner: '' });
          text = (parsed?.text ?? '').trim();
        } finally {
          if (typeof parser.destroy === 'function') {
            await parser.destroy().catch(() => undefined);
          }
        }
      } else if (typeof pdfParseMod.default === 'function') {
        const parsed = await pdfParseMod.default(buffer);
        text = (parsed?.text ?? '').trim();
      } else {
        throw new Error('Incompatible pdf-parse module export');
      }

      const nonWhitespaceLength = text.replace(/\s+/g, '').length;
      if (nonWhitespaceLength < 20) {
        return {
          text,
          method: ExtractionMethod.OCR,
          isLikelyScanned: true,
          warnings: [
            'PDF appears to be scanned or image-based (< 20 readable characters). OCR is required; original file remains preserved in Backblaze B2 for manual review.',
          ],
        };
      }

      return {
        text,
        method: ExtractionMethod.PDF_TEXT,
        isLikelyScanned: false,
        warnings: [],
      };
    } catch (err) {
      return {
        text: '',
        method: ExtractionMethod.PDF_TEXT,
        isLikelyScanned: false,
        warnings: [
          `PDF extraction failed: ${err instanceof Error ? err.message : 'Unknown error'}. Original file remains preserved for manual review.`,
        ],
      };
    }
  }

  if (ext === '.doc') {
    return {
      text: '',
      method: ExtractionMethod.DOC_CONVERT,
      isLikelyScanned: false,
      warnings: [
        'Legacy .doc binary format requires conversion to .docx or PDF before automatic extraction. Original file remains preserved in Backblaze B2.',
      ],
    };
  }

  return {
    text: '',
    method: ExtractionMethod.MANUAL,
    isLikelyScanned: false,
    warnings: [
      `Unsupported document format "${ext}" for automatic text extraction. Original file remains preserved for manual entry.`,
    ],
  };
}

export interface ExtractedQuestionDraft {
  order: number;
  questionNumber: string;
  questionType: QuestionType;
  promptEn: string;
  marks: number | null;
  options: Array<{ key: string; textEn: string; isCorrect: boolean }>;
  subQuestions: Array<{ label: string; text: string; marks: number | null }>;
  correctOption: string | null;
  answerState: CorrectAnswerState;
  needsManualReview: boolean;
  reviewFlags: string[];
  confidence: number;
}

/**
 * Deterministic question-paper text parser.
 * Supports MCQ, Short Answer, Structured (with (a)/(b)/(c) parts), and Essay questions.
 * NEVER invents missing answers, options, or marks — uncertain fields are flagged for manual review.
 */
export function parseQuestionPaperText(rawText: string): ExtractedQuestionDraft[] {
  const normalized = rawText.replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();
  if (!normalized) return [];

  // Optional trailing Answer Key section detection (e.g., "Answer Key:\n1. B\n2. A")
  const answerKeyMap = new Map<string, string>();
  const answerKeyMatch = normalized.match(/\n\s*(?:ANSWER\s+KEY|ANSWERS)\s*:?\s*\n([\s\S]+)$/i);
  let bodyText = normalized;
  if (answerKeyMatch) {
    bodyText = normalized.slice(0, answerKeyMatch.index).trim();
    const keyLines = answerKeyMatch[1].split('\n');
    for (const line of keyLines) {
      const m = line.trim().match(/^(?:Q(?:uestion)?\s*)?(\d+)\s*[.):-]\s*([A-E])\b/i);
      if (m) {
        answerKeyMap.set(m[1], m[2].toUpperCase());
      }
    }
  }

  // Split by question headers: "1.", "Q1.", "Question 1:"
  const chunks = bodyText
    .split(/(?=(?:^|\n)\s*(?:Q(?:uestion)?\s*)?\d{1,3}\s*[.)]\s+)/i)
    .map((c) => c.trim())
    .filter(Boolean);

  const drafts: ExtractedQuestionDraft[] = [];

  for (let i = 0; i < chunks.length; i++) {
    const chunk = chunks[i];
    const headerMatch = chunk.match(/^(?:Q(?:uestion)?\s*)?(\d{1,3})\s*[.)]\s+([\s\S]+)$/i);
    if (!headerMatch) continue;

    const qNum = headerMatch[1];
    let rest = headerMatch[2].trim();
    const reviewFlags: string[] = [];

    // Extract marks e.g. "(5 marks)", "[10]", "(2 pts)"
    let marks: number | null = null;
    const marksMatch = rest.match(/[[(]\s*(\d+(?:\.\d+)?)\s*(?:marks?|pts?|points?)?\s*[\])]/i);
    if (marksMatch) {
      marks = Number(marksMatch[1]);
      rest = rest.replace(marksMatch[0], '').trim();
    } else {
      reviewFlags.push('MARKS_MISSING');
    }

    // Extract structured sub-questions FIRST: lowercase (a) / (b) / (i) / (ii)
    const subLines = [...rest.matchAll(/(?:^|\n)\s*\(([a-e]|i{1,3}|iv|v)\)\s+([^\n]+)/g)];
    const subQuestions = subLines.map((m) => {
      let subText = m[2].trim();
      let subMarks: number | null = null;
      const sm = subText.match(/[[(]\s*(\d+(?:\.\d+)?)\s*(?:marks?|pts?)?\s*[\])]/i);
      if (sm) {
        subMarks = Number(sm[1]);
        subText = subText.replace(sm[0], '').trim();
      }
      return { label: `(${m[1].toLowerCase()})`, text: subText, marks: subMarks };
    });

    // Extract MCQ options: uppercase A) / A. / (A) (only when not structured lowercase sub-parts)
    const optionLines =
      subQuestions.length >= 2
        ? []
        : [...rest.matchAll(/(?:^|\n)\s*(?:\(([A-E])\)|([A-E])[.)])\s+([^\n]+)/g)];
    const options = optionLines.map((m) => ({
      key: (m[1] || m[2]).toUpperCase(),
      textEn: m[3].trim(),
      isCorrect: false,
    }));

    // Clean prompt text
    let promptEn = rest;
    if (optionLines.length > 0 && optionLines[0].index != null) {
      promptEn = rest.slice(0, optionLines[0].index).trim();
    } else if (subLines.length > 0 && subLines[0].index != null) {
      promptEn = rest.slice(0, subLines[0].index).trim();
    }

    let questionType: QuestionType = QuestionType.SHORT_ANSWER;
    let correctOption: string | null = null;
    let answerState: CorrectAnswerState = CorrectAnswerState.MISSING;
    let confidence = 0.65;

    if (options.length >= 2) {
      questionType = QuestionType.MCQ;
      const foundAnswer = answerKeyMap.get(qNum);
      if (foundAnswer && options.some((o) => o.key === foundAnswer)) {
        correctOption = foundAnswer;
        answerState = CorrectAnswerState.SUGGESTED;
        for (const opt of options) {
          opt.isCorrect = opt.key === foundAnswer;
        }
        confidence = 0.85;
      } else {
        reviewFlags.push('ANSWER_KEY_MISSING');
        confidence = 0.6;
      }
    } else if (subQuestions.length >= 2) {
      questionType = QuestionType.STRUCTURED;
      reviewFlags.push('STRUCTURED_RUBRIC_REVIEW');
      confidence = 0.75;
    } else if (/\b(discuss|explain in detail|essay|evaluate|compare and contrast|describe thoroughly)\b/i.test(promptEn) || (marks != null && marks >= 10)) {
      questionType = QuestionType.ESSAY;
      reviewFlags.push('ESSAY_RUBRIC_REVIEW');
      confidence = 0.7;
    } else {
      questionType = QuestionType.SHORT_ANSWER;
      reviewFlags.push('MANUAL_ANSWER_REVIEW');
    }

    if (!promptEn) {
      reviewFlags.push('PROMPT_EMPTY');
      confidence = 0.3;
    }

    drafts.push({
      order: drafts.length + 1,
      questionNumber: qNum,
      questionType,
      promptEn: promptEn || chunk.slice(0, 200),
      marks,
      options,
      subQuestions,
      correctOption,
      answerState,
      needsManualReview: true,
      reviewFlags,
      confidence,
    });
  }

  return drafts;
}
