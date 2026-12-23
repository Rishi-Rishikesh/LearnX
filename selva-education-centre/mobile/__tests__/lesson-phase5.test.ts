jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn().mockResolvedValue(null),
  setItem: jest.fn().mockResolvedValue(undefined),
  removeItem: jest.fn().mockResolvedValue(undefined),
}));

import { apiClient } from '../src/api/client';
import { assessmentsApi, assignmentsApi, examsApi, lessonsApi } from '../src/api/endpoints';

describe('Phase L5 — Teacher/Admin Lesson Builder, Coverage Linking & Policies API Contracts', () => {
  beforeEach(() => {
    jest.restoreAllMocks();
  });

  it('calls LESSON policy update endpoint cleanly', async () => {
    const putSpy = jest.spyOn(apiClient, 'put').mockResolvedValue({ data: { data: {} } } as any);

    await assessmentsApi.updatePolicy({
      entityType: 'LESSON',
      categoryKey: 'LESSON',
      policyMode: 'MANDATORY_ADMIN_APPROVAL',
    });
    expect(putSpy).toHaveBeenCalledWith('/assessments/policies', {
      entityType: 'LESSON',
      categoryKey: 'LESSON',
      policyMode: 'MANDATORY_ADMIN_APPROVAL',
    });
  });

  it('calls lesson builder, section diagram, resource, review & decision endpoints', async () => {
    const postSpy = jest.spyOn(apiClient, 'post').mockResolvedValue({ data: { data: {} } } as any);

    await lessonsApi.create({
      gradeId: 'grade-10',
      subjectId: 'sub-math',
      syllabusId: 'syl-1',
      unitId: 'u-1',
      chapterId: 'ch-1',
      title: 'Quadratic Equations',
    });
    expect(postSpy).toHaveBeenCalledWith('/lessons', {
      gradeId: 'grade-10',
      subjectId: 'sub-math',
      syllabusId: 'syl-1',
      unitId: 'u-1',
      chapterId: 'ch-1',
      title: 'Quadratic Equations',
    });

    await lessonsApi.submitReview('les-1', 'Ready for check');
    expect(postSpy).toHaveBeenCalledWith('/lessons/les-1/submit-review', { comment: 'Ready for check' });

    await lessonsApi.decide('les-1', { decision: 'APPROVE', autoPublish: true });
    expect(postSpy).toHaveBeenCalledWith('/lessons/les-1/decision', { decision: 'APPROVE', autoPublish: true });

    await lessonsApi.createSection('les-1', {
      sectionType: 'FORMULA',
      title: 'Quadratic Formula',
      content: 'x = (-b +- sqrt(b^2 - 4ac)) / 2a',
    });
    expect(postSpy).toHaveBeenCalledWith('/lessons/les-1/sections', {
      sectionType: 'FORMULA',
      title: 'Quadratic Formula',
      content: 'x = (-b +- sqrt(b^2 - 4ac)) / 2a',
    });

    await lessonsApi.uploadSectionDiagram('les-1', 'sec-1', {
      uri: 'file:///diag.png',
      name: 'diag.png',
      mimeType: 'image/png',
    });
    expect(postSpy).toHaveBeenCalledWith(
      '/lessons/les-1/sections/sec-1/diagram',
      expect.any(FormData),
      expect.objectContaining({ headers: { 'Content-Type': 'multipart/form-data' } }),
    );

    await lessonsApi.attachResource('les-1', {
      storedObjectId: 'obj-1',
      fileName: 'notes.pdf',
      resourceType: 'DOCUMENT',
    });
    expect(postSpy).toHaveBeenCalledWith('/lessons/les-1/resources', {
      storedObjectId: 'obj-1',
      fileName: 'notes.pdf',
      resourceType: 'DOCUMENT',
    });
  });

  it('passes coverageType, visibilityScope, and lessonIds/chapterIds to exam & assignment builders', async () => {
    const postSpy = jest.spyOn(apiClient, 'post').mockResolvedValue({ data: { data: {} } } as any);

    await examsApi.createQuestion({
      gradeId: 'grade-10',
      subjectId: 'sub-math',
      questionType: 'MCQ',
      prompt: 'Test Q',
      lessonIds: ['les-1', 'les-2'],
    });
    expect(postSpy).toHaveBeenCalledWith(
      '/exams/questions',
      expect.objectContaining({ lessonIds: ['les-1', 'les-2'] }),
    );

    await examsApi.createExam({
      gradeId: 'grade-10',
      subjectId: 'sub-math',
      title: 'Chapter Test',
      coverageType: 'CHAPTER',
      visibilityScope: 'BOTH',
      chapterIds: ['ch-1'],
    });
    expect(postSpy).toHaveBeenCalledWith(
      '/exams',
      expect.objectContaining({
        coverageType: 'CHAPTER',
        visibilityScope: 'BOTH',
        chapterIds: ['ch-1'],
      }),
    );

    await assignmentsApi.create({
      gradeId: 'grade-10',
      subjectId: 'sub-math',
      title: 'Lesson HW',
      coverageType: 'MULTI_LESSON',
      visibilityScope: 'LESSON_ONLY',
      lessonIds: ['les-1', 'les-2'],
    });
    expect(postSpy).toHaveBeenCalledWith(
      '/assignments',
      expect.objectContaining({
        coverageType: 'MULTI_LESSON',
        visibilityScope: 'LESSON_ONLY',
        lessonIds: ['les-1', 'les-2'],
      }),
    );
  });
});
