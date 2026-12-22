jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn().mockResolvedValue(null),
  setItem: jest.fn().mockResolvedValue(undefined),
  removeItem: jest.fn().mockResolvedValue(undefined),
}));
jest.mock('expo-document-picker', () => ({
  getDocumentAsync: jest.fn().mockResolvedValue({ canceled: true, assets: [] }),
}));
jest.mock('expo-file-system/legacy', () => ({
  documentDirectory: 'file:///app/docs/',
  cacheDirectory: 'file:///app/cache/',
  getInfoAsync: jest.fn().mockResolvedValue({ exists: false }),
  makeDirectoryAsync: jest.fn().mockResolvedValue(undefined),
  deleteAsync: jest.fn().mockResolvedValue(undefined),
  copyAsync: jest.fn().mockResolvedValue(undefined),
}));
jest.mock('expo-intent-launcher', () => ({
  startActivityAsync: jest.fn().mockResolvedValue(undefined),
}));
jest.mock('expo-sharing', () => ({
  isAvailableAsync: jest.fn().mockResolvedValue(true),
  shareAsync: jest.fn().mockResolvedValue(undefined),
}));

import { apiClient } from '../src/api/client';
import { academicsApi, assessmentsApi, contentApi, filesApi, operationsApi } from '../src/api/endpoints';
import { getLocalMaterialFilePath, resolveMimeType } from '../src/utils/fileManager';
import en from '../src/i18n/en.json';
import ta from '../src/i18n/ta.json';

describe('Phase 6 Mobile Integration Helpers & API Contracts', () => {
  beforeEach(() => {
    jest.restoreAllMocks();
  });

  it('resolves MIME types and local file paths for multi-format R2 materials', () => {
    expect(resolveMimeType('notes.pdf')).toBe('application/pdf');
    expect(resolveMimeType('sheet.docx')).toBe(
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    );
    expect(resolveMimeType('slides.pptx')).toBe(
      'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    );
    expect(resolveMimeType('diagram.png')).toBe('image/png');
    expect(resolveMimeType('lesson.mp4')).toBe('video/mp4');
    expect(resolveMimeType('custom.xyz', 'application/pdf')).toBe('application/pdf');

    expect(getLocalMaterialFilePath('f1', 'algebra.docx')).toMatch(/selva-files\/f1\.docx$/);
    expect(getLocalMaterialFilePath('f2', null, 'video/mp4')).toMatch(/selva-files\/f2\.mp4$/);
  });

  it('calls exact backend Phase 2-5 endpoints and parameters', async () => {
    const getSpy = jest.spyOn(apiClient, 'get').mockResolvedValue({ data: { data: {} } } as any);
    const postSpy = jest.spyOn(apiClient, 'post').mockResolvedValue({ data: { data: {} } } as any);
    const delSpy = jest.spyOn(apiClient, 'delete').mockResolvedValue({ data: { data: {} } } as any);

    await academicsApi.getLearningTree({ subjectId: 'sub-math' });
    expect(getSpy).toHaveBeenCalledWith('/academics/learning-tree', { params: { subjectId: 'sub-math' } });

    await contentApi.search({ q: 'quadratics', subjectId: 'sub-math' });
    expect(getSpy).toHaveBeenCalledWith('/content/search', {
      params: { q: 'quadratics', subjectId: 'sub-math' },
    });

    await assessmentsApi.list({ kind: 'MCQ_QUIZ' });
    expect(getSpy).toHaveBeenCalledWith('/assessments', { params: { kind: 'MCQ_QUIZ' } });

    await filesApi.initUpload({
      scope: 'MATERIAL',
      originalName: 'notes.pdf',
      mimeType: 'application/pdf',
      sizeBytes: 2048,
    });
    expect(postSpy).toHaveBeenCalledWith('/files/upload-init', {
      scope: 'MATERIAL',
      originalName: 'notes.pdf',
      mimeType: 'application/pdf',
      sizeBytes: 2048,
    });

    await filesApi.completeMultipart('sess-1', [{ partNumber: 1, etag: '"abc"' }]);
    expect(postSpy).toHaveBeenCalledWith('/files/multipart/sess-1/complete', {
      parts: [{ partNumber: 1, etag: '"abc"' }],
    });

    await filesApi.abortMultipart('sess-1');
    expect(delSpy).toHaveBeenCalledWith('/files/multipart/sess-1/abort');

    await operationsApi.cancelTimetable('tt-1', { cancelReason: 'Holiday' });
    expect(postSpy).toHaveBeenCalledWith('/timetable/tt-1/cancel', { cancelReason: 'Holiday' });

    await operationsApi.getUnreadCount();
    expect(getSpy).toHaveBeenCalledWith('/notifications/unread-count');
  });

  it('includes matching English and Tamil labels for Phase 6 navigation and assessments', () => {
    expect(en.assessments.title).toBeTruthy();
    expect(ta.assessments.title).toBeTruthy();
    expect(en.nav.assessments).toBeTruthy();
    expect(ta.nav.assessments).toBeTruthy();
    expect(en.nav.timetable).toBeTruthy();
    expect(ta.nav.timetable).toBeTruthy();
    expect(en.nav.notifications).toBeTruthy();
    expect(ta.nav.notifications).toBeTruthy();
    expect(en.common.openFile).toBeTruthy();
    expect(ta.common.openFile).toBeTruthy();
  });
});
