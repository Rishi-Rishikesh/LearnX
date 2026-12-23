import { MaterialCategory, NotificationPriority, NotificationType } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { notifySubjectStudents } from '../notifications/notifications.service';

const CATEGORY_LABEL_MAP: Partial<Record<MaterialCategory, string>> = {
  [MaterialCategory.LESSON]: 'Lesson',
  [MaterialCategory.PRACTICAL]: 'Practical',
  [MaterialCategory.IMPORTANT_NOTES]: 'Important Notes',
  [MaterialCategory.MODEL_PAPER]: 'Model Paper',
  [MaterialCategory.OTHER]: 'Other',
};

export function formatMaterialCategoryLabel(
  category?: MaterialCategory | null,
  customCategoryName?: string | null,
): string {
  if (!category) return 'Learning Material';
  if (category === MaterialCategory.OTHER && customCategoryName?.trim()) {
    return customCategoryName.trim();
  }
  const mapped = CATEGORY_LABEL_MAP[category];
  if (mapped) return mapped;
  return String(category)
    .toLowerCase()
    .split('_')
    .map((part) => (part ? part[0].toUpperCase() + part.slice(1) : ''))
    .join(' ');
}

export function truncateText(text: string | null | undefined, maxLen: number): string {
  const normalized = (text ?? '').replace(/\s+/g, ' ').trim();
  if (!normalized) return '';
  if (normalized.length <= maxLen) return normalized;
  return `${normalized.slice(0, Math.max(0, maxLen - 3)).trimEnd()}...`;
}

export interface MaterialNotificationContext {
  id: string;
  gradeId: string;
  subjectId: string;
  titleEn: string;
  titleTa: string;
  descriptionEn?: string | null;
  descriptionTa?: string | null;
  category: MaterialCategory;
  customCategoryName?: string | null;
  publishedAt?: Date | null;
  grade?: { nameEn: string; nameTa: string } | null;
  subject?: { nameEn: string; nameTa: string } | null;
  unit?: { titleEn: string; titleTa: string } | null;
  module?: { titleEn: string; titleTa: string } | null;
  topic?: { titleEn: string; titleTa: string } | null;
}

export function buildMaterialPublishedNotification(
  material: MaterialNotificationContext,
  publisherName: string,
): {
  titleEn: string;
  titleTa: string;
  bodyEn: string;
  bodyTa: string;
} {
  const categoryLabel = formatMaterialCategoryLabel(material.category, material.customCategoryName);
  const safePublisher = publisherName.trim() || 'Teacher';

  const titleEn = truncateText(`New ${categoryLabel}: ${material.titleEn}`, 180);
  const titleTa = truncateText(`புதிய ${categoryLabel}: ${material.titleTa}`, 240);

  const locationPartsEn = [
    material.grade?.nameEn,
    material.subject?.nameEn,
    material.unit?.titleEn ?? material.module?.titleEn,
    material.topic?.titleEn,
  ].filter((part): part is string => Boolean(part && part.trim()));

  const locationPartsTa = [
    material.grade?.nameTa ?? material.grade?.nameEn,
    material.subject?.nameTa ?? material.subject?.nameEn,
    material.unit?.titleTa ?? material.unit?.titleEn ?? material.module?.titleTa ?? material.module?.titleEn,
    material.topic?.titleTa ?? material.topic?.titleEn,
  ].filter((part): part is string => Boolean(part && part.trim()));

  const descEn = truncateText(material.descriptionEn || material.descriptionTa, 120);
  const descTa = truncateText(material.descriptionTa || material.descriptionEn, 120);

  const bodySegmentsEn = [
    `Published by ${safePublisher}`,
    locationPartsEn.length > 0 ? locationPartsEn.join(' · ') : '',
    `Category: ${categoryLabel}`,
    descEn,
  ].filter(Boolean);

  const bodySegmentsTa = [
    `வெளியிட்டவர்: ${safePublisher}`,
    locationPartsTa.length > 0 ? locationPartsTa.join(' · ') : '',
    `வகை: ${categoryLabel}`,
    descTa,
  ].filter(Boolean);

  return {
    titleEn,
    titleTa,
    bodyEn: bodySegmentsEn.join('\n'),
    bodyTa: bodySegmentsTa.join('\n'),
  };
}

export async function notifyMaterialPublishedOnce(
  material: MaterialNotificationContext,
  publisherName: string,
  options?: { alreadyHadPublishedAt?: boolean },
): Promise<{ notified: boolean; reason?: string }> {
  if (options?.alreadyHadPublishedAt) {
    return { notified: false, reason: 'ALREADY_PUBLISHED_PREVIOUSLY' };
  }

  if (typeof prisma.notification?.findFirst === 'function') {
    const existing = await prisma.notification.findFirst({
      where: {
        type: NotificationType.MATERIAL,
        referenceType: 'LearningMaterial',
        referenceId: material.id,
      },
      select: { id: true },
    });
    if (existing) {
      return { notified: false, reason: 'ALREADY_NOTIFIED' };
    }
  }

  const built = buildMaterialPublishedNotification(material, publisherName);
  await notifySubjectStudents(material.gradeId, material.subjectId, {
    type: NotificationType.MATERIAL,
    priority: NotificationPriority.MEDIUM,
    ...built,
    referenceType: 'LearningMaterial',
    referenceId: material.id,
  });

  return { notified: true };
}
