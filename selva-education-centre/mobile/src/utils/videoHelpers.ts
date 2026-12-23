export function extractYouTubeId(url: string): string | null {
  const match = url.match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?v=|embed\/|shorts\/))([a-zA-Z0-9_-]{11})/);
  return match ? match[1] : null;
}

export function isSafeExternalHttpsUrl(url?: string | null): boolean {
  if (!url) return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  try {
    return new URL(trimmed).protocol === 'https:';
  } catch {
    return false;
  }
}

export function isInlineImageFile(file: { fileType: string; externalUrl?: string | null }): boolean {
  return file.fileType === 'IMAGE' && isSafeExternalHttpsUrl(file.externalUrl);
}

export function getMaterialStudyStatus(
  views?: Array<{ viewCount: number; completedAt?: string | null }>,
): 'COMPLETED' | 'VIEWED' | 'NEW' {
  const v = views?.[0];
  if (!v) return 'NEW';
  if (v.completedAt) return 'COMPLETED';
  if (v.viewCount > 0) return 'VIEWED';
  return 'NEW';
}

export function formatMaterialLinkScopeLabel(
  scope?: 'LESSON' | 'CHAPTER' | 'TOPIC' | 'UNIT',
): string | null {
  switch (scope) {
    case 'LESSON':
      return 'This Lesson';
    case 'CHAPTER':
      return 'Chapter';
    case 'TOPIC':
      return 'Topic';
    case 'UNIT':
      return 'Unit';
    default:
      return null;
  }
}
