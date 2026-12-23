jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn().mockResolvedValue(null),
  setItem: jest.fn().mockResolvedValue(undefined),
  removeItem: jest.fn().mockResolvedValue(undefined),
}));

import { apiClient } from '../src/api/client';
import { lessonsApi } from '../src/api/endpoints';
import { formatMathScienceText } from '../src/components/lesson/RichContentRenderer';

describe('Phase L4 — Rich Math/Science Renderer & Lessons Mobile API', () => {
  beforeEach(() => {
    jest.restoreAllMocks();
  });

  it('formats math expressions, chemical equations, and Tamil+Math Unicode cleanly', () => {
    expect(formatMathScienceText('x = (-b +- sqrt(b^2 - 4ac)) / 2a')).toBe('x = (-b ± √(b² - 4ac)) / 2a');
    expect(formatMathScienceText('2H_2 + O_2 -> 2H_2O')).toBe('2H₂ + O₂ → 2H₂O');
    expect(formatMathScienceText('CO_2 + H_2O')).toBe('CO₂ + H₂O');
    expect(formatMathScienceText('இருபடிச் சமன்பாடு: ax^2 + bx + c = 0, a != 0')).toBe(
      'இருபடிச் சமன்பாடு: ax² + bx + c = 0, a ≠ 0',
    );
    expect(formatMathScienceText('x <= 10 and y >= 0')).toBe('x ≤ 10 and y ≥ 0');
  });

  it('calls exact backend Phase L2/L3 lesson endpoints', async () => {
    const getSpy = jest.spyOn(apiClient, 'get').mockResolvedValue({ data: { data: {} } } as any);
    const postSpy = jest.spyOn(apiClient, 'post').mockResolvedValue({ data: { data: {} } } as any);
    const delSpy = jest.spyOn(apiClient, 'delete').mockResolvedValue({ data: { data: {} } } as any);

    await lessonsApi.getHierarchy({ subjectId: 'sub-math' });
    expect(getSpy).toHaveBeenCalledWith('/lessons/hierarchy', { params: { subjectId: 'sub-math' } });

    await lessonsApi.getById('les-1');
    expect(getSpy).toHaveBeenCalledWith('/lessons/les-1');

    await lessonsApi.updateProgress('les-1', {
      lastSectionId: 'sec-2',
      completedSectionIds: ['sec-1', 'sec-2'],
      practiceCompleted: true,
      markCompleted: true,
    });
    expect(postSpy).toHaveBeenCalledWith('/lessons/les-1/progress', {
      lastSectionId: 'sec-2',
      completedSectionIds: ['sec-1', 'sec-2'],
      practiceCompleted: true,
      markCompleted: true,
    });

    await lessonsApi.addBookmark('les-1');
    expect(postSpy).toHaveBeenCalledWith('/lessons/les-1/bookmark');

    await lessonsApi.removeBookmark('les-1');
    expect(delSpy).toHaveBeenCalledWith('/lessons/les-1/bookmark');

    await lessonsApi.getRecommendations();
    expect(getSpy).toHaveBeenCalledWith('/lessons/recommendations/mine');

    await lessonsApi.getPerformanceAnalytics({ gradeId: 'grade-10', subjectId: 'sub-math' });
    expect(getSpy).toHaveBeenCalledWith('/lessons/analytics/performance', {
      params: { gradeId: 'grade-10', subjectId: 'sub-math' },
    });
  });
});
