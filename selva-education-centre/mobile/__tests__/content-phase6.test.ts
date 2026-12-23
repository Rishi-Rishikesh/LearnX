jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn().mockResolvedValue(null),
  setItem: jest.fn().mockResolvedValue(undefined),
  removeItem: jest.fn().mockResolvedValue(undefined),
}));

import { apiClient } from '../src/api/client';
import { contentApi } from '../src/api/endpoints';
import {
  extractYouTubeId,
  getMaterialStudyStatus,
  isInlineImageFile,
  isSafeExternalHttpsUrl,
} from '../src/utils/videoHelpers';

describe('Phase 6 — Student Learning Interface Helpers & View Tracking', () => {
  beforeEach(() => {
    jest.restoreAllMocks();
  });

  it('extracts YouTube IDs across standard, short, embed, and shorts URLs', () => {
    expect(extractYouTubeId('https://www.youtube.com/watch?v=dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ');
    expect(extractYouTubeId('https://youtu.be/dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ');
    expect(extractYouTubeId('https://www.youtube.com/embed/dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ');
    expect(extractYouTubeId('https://www.youtube.com/shorts/dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ');
    expect(extractYouTubeId('https://vimeo.com/123456789')).toBeNull();
  });

  it('validates safe https links and inline Cloudinary images', () => {
    expect(isSafeExternalHttpsUrl('https://res.cloudinary.com/demo/image/upload/a.png')).toBe(true);
    expect(isSafeExternalHttpsUrl('http://insecure.example/a.png')).toBe(false);
    expect(isSafeExternalHttpsUrl('javascript:alert(1)')).toBe(false);
    expect(isSafeExternalHttpsUrl(null)).toBe(false);

    expect(
      isInlineImageFile({
        fileType: 'IMAGE',
        externalUrl: 'https://res.cloudinary.com/demo/image/upload/lessons/resources/diagram.png',
      }),
    ).toBe(true);
    expect(
      isInlineImageFile({
        fileType: 'IMAGE',
        externalUrl: 'http://example.com/diagram.png',
      }),
    ).toBe(false);
    expect(
      isInlineImageFile({
        fileType: 'PDF',
        externalUrl: 'https://example.com/doc.pdf',
      }),
    ).toBe(false);
  });

  it('maps student view history to NEW, VIEWED, or COMPLETED', () => {
    expect(getMaterialStudyStatus(undefined)).toBe('NEW');
    expect(getMaterialStudyStatus([])).toBe('NEW');
    expect(getMaterialStudyStatus([{ viewCount: 1, completedAt: null }])).toBe('VIEWED');
    expect(getMaterialStudyStatus([{ viewCount: 3, completedAt: '2026-12-23T06:00:00Z' }])).toBe('COMPLETED');
  });

  it('calls unit-filtered content list and recordView endpoints cleanly', async () => {
    const getSpy = jest.spyOn(apiClient, 'get').mockResolvedValue({ data: { data: [] } } as any);
    const postSpy = jest.spyOn(apiClient, 'post').mockResolvedValue({ data: { data: {} } } as any);

    await contentApi.list({ subjectId: 'sub-math', unitId: 'unit-6', category: 'IMPORTANT_NOTES' });
    expect(getSpy).toHaveBeenCalledWith('/content', {
      params: { subjectId: 'sub-math', unitId: 'unit-6', category: 'IMPORTANT_NOTES' },
    });

    await contentApi.recordView('mat-6', true);
    expect(postSpy).toHaveBeenCalledWith('/content/mat-6/view', { markCompleted: true });
  });
});
