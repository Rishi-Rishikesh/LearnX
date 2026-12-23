jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn().mockResolvedValue(null),
  setItem: jest.fn().mockResolvedValue(undefined),
  removeItem: jest.fn().mockResolvedValue(undefined),
}));

import { apiClient } from '../src/api/client';
import { academicsApi, contentApi } from '../src/api/endpoints';
import {
  buildMaterialPayload,
  getMaterialCategoryLabel,
  isValidHttpsUrl,
  MATERIAL_CATEGORY_OPTIONS,
  validateMaterialFormInput,
} from '../src/components/content/materialFormUtils';

describe('Phase 4 — Simplified Learning Material Form & Content Dashboard Contracts', () => {
  beforeEach(() => {
    jest.restoreAllMocks();
  });

  it('exposes the 5 simplified categories and maps custom Other label', () => {
    expect(MATERIAL_CATEGORY_OPTIONS.map((o) => o.value)).toEqual([
      'LESSON',
      'PRACTICAL',
      'IMPORTANT_NOTES',
      'MODEL_PAPER',
      'OTHER',
    ]);
    expect(getMaterialCategoryLabel('IMPORTANT_NOTES')).toBe('Important Notes');
    expect(getMaterialCategoryLabel('OTHER', 'Revision Guide')).toBe('Revision Guide');
    expect(getMaterialCategoryLabel('OTHER', '')).toBe('Other');
    expect(getMaterialCategoryLabel('TOPIC_LESSON')).toBe('Topic Lesson');
  });

  it('validates https videoUrl, OTHER customCategoryName, positive marks, and format inputs', () => {
    expect(isValidHttpsUrl('https://www.youtube.com/watch?v=abc')).toBe(true);
    expect(isValidHttpsUrl('http://example.com/v.mp4')).toBe(false);
    expect(isValidHttpsUrl('javascript:alert(1)')).toBe(false);
    expect(isValidHttpsUrl('not-a-url')).toBe(false);

    const base = {
      gradeId: 'grade-10',
      subjectId: 'sub-math',
      unitId: 'unit-1',
      requireUnit: true,
      category: 'LESSON' as const,
      title: 'அலகு 06 – Quadratic Equations',
      description: 'Key concepts and worked examples',
      marksText: '',
      resourceFormat: 'VIDEO' as const,
      videoUrl: 'https://www.youtube.com/watch?v=abc123',
      body: '',
      hasDocument: false,
      hasImage: false,
    };

    expect(validateMaterialFormInput(base)).toBeNull();

    // Missing unit when units exist
    expect(validateMaterialFormInput({ ...base, unitId: '', moduleId: '' })).toMatch(/unit/i);

    // OTHER without customCategoryName
    expect(
      validateMaterialFormInput({ ...base, category: 'OTHER', customCategoryName: '' }),
    ).toMatch(/specify/i);
    expect(
      validateMaterialFormInput({ ...base, category: 'OTHER', customCategoryName: 'Revision Pack' }),
    ).toBeNull();

    // Invalid marks
    expect(validateMaterialFormInput({ ...base, marksText: '0' })).toMatch(/marks/i);
    expect(validateMaterialFormInput({ ...base, marksText: '-5' })).toMatch(/marks/i);
    expect(validateMaterialFormInput({ ...base, marksText: '1500' })).toMatch(/marks/i);
    expect(validateMaterialFormInput({ ...base, marksText: 'abc' })).toMatch(/marks/i);
    expect(validateMaterialFormInput({ ...base, marksText: '25' })).toBeNull();

    // VIDEO invalid URL
    expect(validateMaterialFormInput({ ...base, videoUrl: 'javascript:alert(1)' })).toMatch(/https/i);
    expect(validateMaterialFormInput({ ...base, videoUrl: 'http://insecure.example/v' })).toMatch(/https/i);

    // FILE requires selected file on create, allows existing files on edit
    expect(
      validateMaterialFormInput({ ...base, resourceFormat: 'FILE', hasDocument: false, hasImage: false }),
    ).toMatch(/select a document/i);
    expect(
      validateMaterialFormInput({ ...base, resourceFormat: 'FILE', hasDocument: true }),
    ).toBeNull();
    expect(
      validateMaterialFormInput({
        ...base,
        resourceFormat: 'FILE',
        isEditing: true,
        hasExistingFiles: true,
      }),
    ).toBeNull();

    // WRITTEN requires body
    expect(validateMaterialFormInput({ ...base, resourceFormat: 'WRITTEN', body: '' })).toMatch(/written/i);
    expect(
      validateMaterialFormInput({ ...base, resourceFormat: 'WRITTEN', body: 'ax² + bx + c = 0' }),
    ).toBeNull();

    // Single Unicode payload builder
    const payload = buildMaterialPayload(
      { ...base, category: 'OTHER', customCategoryName: 'Formula Sheet', marksText: '15' },
      { submitForApproval: true, isPublished: true },
    );
    expect(payload).toMatchObject({
      gradeId: 'grade-10',
      subjectId: 'sub-math',
      unitId: 'unit-1',
      category: 'OTHER',
      customCategoryName: 'Formula Sheet',
      title: 'அலகு 06 – Quadratic Equations',
      description: 'Key concepts and worked examples',
      marks: 15,
      resourceFormat: 'VIDEO',
      videoUrl: 'https://www.youtube.com/watch?v=abc123',
      submitForApproval: true,
      isPublished: true,
    });
  });

  it('calls updated academicsApi & contentApi contracts cleanly', async () => {
    const getSpy = jest.spyOn(apiClient, 'get').mockResolvedValue({ data: { data: [] } } as any);
    const postSpy = jest.spyOn(apiClient, 'post').mockResolvedValue({ data: { data: {} } } as any);
    const patchSpy = jest.spyOn(apiClient, 'patch').mockResolvedValue({ data: { data: {} } } as any);

    await academicsApi.getSubjects('grade-10');
    expect(getSpy).toHaveBeenCalledWith('/academics/subjects', { params: { gradeId: 'grade-10' } });

    await contentApi.list({
      gradeId: 'grade-10',
      unitId: 'unit-1',
      category: 'IMPORTANT_NOTES',
      includeArchived: true,
    });
    expect(getSpy).toHaveBeenCalledWith('/content', {
      params: {
        gradeId: 'grade-10',
        unitId: 'unit-1',
        category: 'IMPORTANT_NOTES',
        includeArchived: true,
      },
    });

    // attachFile must normalize legacy objectId into canonical storedObjectId
    await contentApi.attachFile('mat-1', { objectId: 'obj-99', titleEn: 'notes.pdf' });
    expect(postSpy).toHaveBeenCalledWith('/content/mat-1/files/attach', {
      storedObjectId: 'obj-99',
      titleEn: 'notes.pdf',
    });

    await contentApi.uploadImage('mat-1', {
      uri: 'file:///diag.png',
      name: 'diag.png',
      mimeType: 'image/png',
    });
    expect(postSpy).toHaveBeenCalledWith(
      '/content/mat-1/images',
      expect.any(FormData),
      expect.objectContaining({ headers: { 'Content-Type': 'multipart/form-data' } }),
    );

    await contentApi.update('mat-1', { title: 'Updated Title' });
    expect(patchSpy).toHaveBeenCalledWith('/content/mat-1', { title: 'Updated Title' });

    await contentApi.archive('mat-1');
    expect(patchSpy).toHaveBeenCalledWith('/content/mat-1/archive');

    await contentApi.recordView('mat-1', true);
    expect(postSpy).toHaveBeenCalledWith('/content/mat-1/view', { markCompleted: true });
  });
});
