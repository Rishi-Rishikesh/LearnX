import { ApprovalStatus } from '@prisma/client';
import { prisma } from '../../config/prisma';

export type MaterialLinkScope = 'LESSON' | 'TOPIC' | 'CHAPTER' | 'UNIT';

const SCOPE_PRIORITY: Record<MaterialLinkScope, number> = {
  LESSON: 0,
  TOPIC: 1,
  CHAPTER: 2,
  UNIT: 3,
};

export function classifyMaterialLinkScope(
  mat: {
    lessonId?: string | null;
    chapterId?: string | null;
    topicId?: string | null;
    unitId?: string | null;
  },
  lesson: {
    id: string;
    chapterId: string;
    topicId?: string | null;
    unitId: string;
  },
): MaterialLinkScope {
  if (mat.lessonId && mat.lessonId === lesson.id) return 'LESSON';
  if (lesson.topicId && mat.topicId === lesson.topicId) return 'TOPIC';
  if (mat.chapterId && mat.chapterId === lesson.chapterId) return 'CHAPTER';
  return 'UNIT';
}

export async function getLessonRelatedMaterials(
  lesson: {
    id: string;
    gradeId: string;
    subjectId: string;
    unitId: string;
    chapterId: string;
    topicId?: string | null;
  },
  studentId: string | null,
  isStudent: boolean,
) {
  if (typeof prisma.learningMaterial?.findMany !== 'function') {
    return [];
  }

  const orClauses: Array<Record<string, unknown>> = [
    { lessonId: lesson.id },
    { chapterId: lesson.chapterId, lessonId: null },
    { unitId: lesson.unitId, chapterId: null, lessonId: null },
  ];
  if (lesson.topicId) {
    orClauses.push({ topicId: lesson.topicId, lessonId: null });
  }

  const rows = await prisma.learningMaterial.findMany({
    where: {
      gradeId: lesson.gradeId,
      subjectId: lesson.subjectId,
      isActive: true,
      ...(isStudent ? { isPublished: true, approvalStatus: ApprovalStatus.APPROVED } : {}),
      OR: orClauses,
    },
    orderBy: { createdAt: 'desc' },
    take: 30,
    include: {
      unit: { select: { id: true, titleEn: true, titleTa: true } },
      chapter: { select: { id: true, titleEn: true, titleTa: true } },
      topic: { select: { id: true, titleEn: true, titleTa: true } },
      createdBy: { select: { id: true, fullName: true } },
      files: {
        select: {
          id: true,
          fileType: true,
          titleEn: true,
          titleTa: true,
          originalName: true,
          mimeType: true,
          sizeBytes: true,
          externalUrl: true,
        },
      },
      views: studentId
        ? {
            where: { studentId },
            select: { id: true, viewCount: true, lastViewedAt: true, completedAt: true },
          }
        : false,
    },
  });

  // Deduplicate defensively and sort by specificity (LESSON -> TOPIC -> CHAPTER -> UNIT)
  const uniqueMap = new Map<string, (typeof rows)[number]>();
  for (const row of rows) {
    if (!uniqueMap.has(row.id)) {
      uniqueMap.set(row.id, row);
    }
  }

  return [...uniqueMap.values()]
    .map((mat) => ({
      ...mat,
      marks: mat.marks != null ? Number(mat.marks) : null,
      linkScope: classifyMaterialLinkScope(mat, lesson),
    }))
    .sort((a, b) => {
      const diff = SCOPE_PRIORITY[a.linkScope] - SCOPE_PRIORITY[b.linkScope];
      if (diff !== 0) return diff;
      const aTime = a.createdAt ? new Date(a.createdAt).getTime() : 0;
      const bTime = b.createdAt ? new Date(b.createdAt).getTime() : 0;
      return bTime - aTime;
    });
}
