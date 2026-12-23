import { MaterialCategory, MaterialResourceFormat } from '../../types/domain';

export const MATERIAL_CATEGORY_OPTIONS: Array<{ value: MaterialCategory; label: string }> = [
  { value: 'LESSON', label: 'Lesson' },
  { value: 'PRACTICAL', label: 'Practical' },
  { value: 'IMPORTANT_NOTES', label: 'Important Notes' },
  { value: 'MODEL_PAPER', label: 'Model Paper' },
  { value: 'OTHER', label: 'Other' },
];

const CATEGORY_LABEL_MAP: Partial<Record<MaterialCategory, string>> = {
  LESSON: 'Lesson',
  PRACTICAL: 'Practical',
  IMPORTANT_NOTES: 'Important Notes',
  MODEL_PAPER: 'Model Paper',
  OTHER: 'Other',
};

export function getMaterialCategoryLabel(
  category: MaterialCategory,
  customCategoryName?: string | null,
): string {
  if (category === 'OTHER' && customCategoryName?.trim()) {
    return customCategoryName.trim();
  }
  const mapped = CATEGORY_LABEL_MAP[category];
  if (mapped) return mapped;
  return category
    .toLowerCase()
    .split('_')
    .map((part) => (part ? part[0].toUpperCase() + part.slice(1) : ''))
    .join(' ');
}

export function isValidHttpsUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function formatFileSize(bytes?: number | string | null): string {
  const n = typeof bytes === 'string' ? Number(bytes) : bytes;
  if (!n || !Number.isFinite(n) || n <= 0) return '';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1)} MB`;
  return `${(n / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export interface MaterialFormInput {
  gradeId: string;
  subjectId: string;
  unitId?: string;
  chapterId?: string;
  lessonId?: string;
  moduleId?: string;
  topicId?: string;
  requireUnit?: boolean;
  category: MaterialCategory;
  customCategoryName?: string;
  title: string;
  description: string;
  marksText?: string;
  resourceFormat: MaterialResourceFormat;
  videoUrl?: string;
  videoTitle?: string;
  body?: string;
  hasDocument?: boolean;
  hasImage?: boolean;
  isEditing?: boolean;
  hasExistingFiles?: boolean;
}

export function validateMaterialFormInput(input: MaterialFormInput): string | null {
  if (!input.gradeId.trim()) return 'Please select a grade / class.';
  if (!input.subjectId.trim()) return 'Please select a subject.';
  if (input.requireUnit && !input.unitId?.trim() && !input.moduleId?.trim()) {
    return 'Please select a unit / chapter.';
  }
  if (input.title.trim().length < 2) return 'Material title must be at least 2 characters.';
  if (input.description.trim().length < 2) return 'Please enter a short description.';
  if (input.category === 'OTHER' && (input.customCategoryName ?? '').trim().length < 2) {
    return 'Please specify the material type when category is Other.';
  }
  const marksTrim = (input.marksText ?? '').trim();
  if (marksTrim) {
    const parsedMarks = Number(marksTrim);
    if (!Number.isFinite(parsedMarks) || parsedMarks <= 0 || parsedMarks > 1000) {
      return 'Marks must be a positive number up to 1000.';
    }
  }
  if (input.resourceFormat === 'VIDEO') {
    if (!isValidHttpsUrl(input.videoUrl ?? '')) {
      return 'Please enter a valid https:// video URL.';
    }
  } else if (input.resourceFormat === 'FILE') {
    if (!input.hasDocument && !input.hasImage && !(input.isEditing && input.hasExistingFiles)) {
      return 'Please select a document/video file or an image to upload.';
    }
  } else if (input.resourceFormat === 'WRITTEN') {
    if ((input.body ?? '').trim().length < 2) {
      return 'Please enter written learning content.';
    }
  }
  return null;
}

export function buildMaterialPayload(
  input: MaterialFormInput,
  options: { submitForApproval: boolean; isPublished: boolean },
): Record<string, unknown> {
  const marksTrim = (input.marksText ?? '').trim();
  const marksValue = marksTrim ? Number(marksTrim) : null;
  const trimmedTitle = input.title.trim();
  const trimmedDesc = input.description.trim();
  const trimmedBody = (input.body ?? '').trim();
  const trimmedCustom = (input.customCategoryName ?? '').trim();
  const trimmedVideoUrl = (input.videoUrl ?? '').trim();
  const trimmedVideoTitle = (input.videoTitle ?? '').trim();

  return {
    gradeId: input.gradeId.trim(),
    subjectId: input.subjectId.trim(),
    unitId: input.unitId?.trim() || null,
    chapterId: input.chapterId?.trim() || null,
    lessonId: input.lessonId?.trim() || null,
    moduleId: input.moduleId?.trim() || null,
    topicId: input.topicId?.trim() || null,
    category: input.category,
    customCategoryName: input.category === 'OTHER' ? trimmedCustom : null,
    title: trimmedTitle,
    description: trimmedDesc,
    resourceFormat: input.resourceFormat,
    marks: marksValue,
    ...(input.resourceFormat === 'WRITTEN' ? { body: trimmedBody } : {}),
    ...(input.resourceFormat === 'VIDEO'
      ? {
          videoUrl: trimmedVideoUrl,
          ...(trimmedVideoTitle ? { videoTitleEn: trimmedVideoTitle, videoTitleTa: trimmedVideoTitle } : {}),
        }
      : {}),
    submitForApproval: options.submitForApproval,
    isPublished: options.isPublished,
  };
}
