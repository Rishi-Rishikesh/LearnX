jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn().mockResolvedValue(null),
  setItem: jest.fn().mockResolvedValue(undefined),
  removeItem: jest.fn().mockResolvedValue(undefined),
}));

import { apiClient } from '../src/api/client';
import { lessonsApi } from '../src/api/endpoints';
import { formatMaterialLinkScopeLabel } from '../src/utils/videoHelpers';

describe('Phase 7 — Lesson & Published Material Integration', () => {
  beforeEach(() => {
    jest.restoreAllMocks();
  });

  it('formats material link scope labels cleanly', () => {
    expect(formatMaterialLinkScopeLabel('LESSON')).toBe('This Lesson');
    expect(formatMaterialLinkScopeLabel('TOPIC')).toBe('Topic');
    expect(formatMaterialLinkScopeLabel('CHAPTER')).toBe('Chapter');
    expect(formatMaterialLinkScopeLabel('UNIT')).toBe('Unit');
    expect(formatMaterialLinkScopeLabel(undefined)).toBeNull();
  });

  it('fetches relatedMaterials alongside relatedAssessments and studentProgress from lessonsApi.getById', async () => {
    const sampleResponse = {
      id: 'les-1',
      titleEn: 'Quadratic Formula',
      relatedMaterials: [
        { id: 'mat-1', titleEn: 'Notes', linkScope: 'LESSON' },
      ],
      relatedAssessments: { assignments: [], examinations: [] },
      studentProgress: null,
    };
    const getSpy = jest
      .spyOn(apiClient, 'get')
      .mockResolvedValue({ data: { data: sampleResponse } } as any);

    const detail = await lessonsApi.getById('les-1');
    expect(getSpy).toHaveBeenCalledWith('/lessons/les-1');
    expect(detail.relatedMaterials).toHaveLength(1);
    expect(detail.relatedMaterials[0].linkScope).toBe('LESSON');
    expect(detail.relatedAssessments).toEqual({ assignments: [], examinations: [] });
  });
});
