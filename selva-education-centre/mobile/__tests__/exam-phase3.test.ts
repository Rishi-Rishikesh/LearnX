jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn().mockResolvedValue(null),
  setItem: jest.fn().mockResolvedValue(undefined),
  removeItem: jest.fn().mockResolvedValue(undefined),
}));
jest.mock('expo-document-picker', () => ({
  getDocumentAsync: jest.fn().mockResolvedValue({ canceled: true, assets: [] }),
}));
jest.mock('expo-image-picker', () => ({
  requestMediaLibraryPermissionsAsync: jest.fn().mockResolvedValue({ granted: true }),
  launchImageLibraryAsync: jest.fn().mockResolvedValue({ canceled: true, assets: [] }),
}));
jest.mock('expo-file-system/legacy', () => ({
  documentDirectory: 'file:///app/docs/',
  cacheDirectory: 'file:///app/cache/',
  getInfoAsync: jest.fn().mockResolvedValue({ exists: false }),
  makeDirectoryAsync: jest.fn().mockResolvedValue(undefined),
  deleteAsync: jest.fn().mockResolvedValue(undefined),
  copyAsync: jest.fn().mockResolvedValue(undefined),
  createDownloadResumable: jest.fn(),
}));
jest.mock('expo-intent-launcher', () => ({
  startActivityAsync: jest.fn().mockResolvedValue(undefined),
}));
jest.mock('expo-sharing', () => ({
  isAvailableAsync: jest.fn().mockResolvedValue(true),
  shareAsync: jest.fn().mockResolvedValue(undefined),
}));

import { apiClient } from '../src/api/client';
import { assessmentsApi, examsApi } from '../src/api/endpoints';
import { downloadExamReport } from '../src/utils/fileManager';

describe('Phase 3 Exam Mobile API Contracts', () => {
  beforeEach(() => {
    jest.restoreAllMocks();
  });

  it('calls approval policy endpoints cleanly', async () => {
    const getSpy = jest.spyOn(apiClient, 'get').mockResolvedValue({
      data: { data: { examinations: [], assignments: [] } },
    } as any);
    const putSpy = jest.spyOn(apiClient, 'put').mockResolvedValue({ data: { data: {} } } as any);

    await assessmentsApi.getPolicies();
    expect(getSpy).toHaveBeenCalledWith('/assessments/policies');

    await assessmentsApi.updatePolicy({
      entityType: 'EXAMINATION',
      categoryKey: 'MONTHLY',
      policyMode: 'MANDATORY_ADMIN_APPROVAL',
    });
    expect(putSpy).toHaveBeenCalledWith('/assessments/policies', {
      entityType: 'EXAMINATION',
      categoryKey: 'MONTHLY',
      policyMode: 'MANDATORY_ADMIN_APPROVAL',
    });
  });

  it('calls Phase 3 exam diagram, preview, extension, and analytics endpoints', async () => {
    const getSpy = jest.spyOn(apiClient, 'get').mockResolvedValue({ data: { data: {} } } as any);
    const postSpy = jest.spyOn(apiClient, 'post').mockResolvedValue({ data: { data: {} } } as any);
    const patchSpy = jest.spyOn(apiClient, 'patch').mockResolvedValue({ data: { data: {} } } as any);

    await examsApi.uploadQuestionDiagram('q-1', {
      uri: 'file:///diagram.png',
      name: 'diagram.png',
      mimeType: 'image/png',
    });
    expect(postSpy).toHaveBeenCalledWith(
      '/exams/questions/q-1/diagram',
      expect.any(FormData),
      expect.objectContaining({
        headers: { 'Content-Type': 'multipart/form-data' },
      }),
    );

    await examsApi.getPreview('ex-1');
    expect(getSpy).toHaveBeenCalledWith('/exams/ex-1/preview');

    await examsApi.requestExtension('ex-1', { reason: 'Network drop', requestedMinutes: 20 });
    expect(postSpy).toHaveBeenCalledWith('/exams/ex-1/extension-requests', {
      reason: 'Network drop',
      requestedMinutes: 20,
    });

    await examsApi.listExtensionRequests('ex-1');
    expect(getSpy).toHaveBeenCalledWith('/exams/ex-1/extension-requests');

    await examsApi.decideExtensionRequest('req-1', {
      decision: 'APPROVE',
      approvedMinutes: 20,
      comment: 'Verified',
    });
    expect(patchSpy).toHaveBeenCalledWith('/exams/extension-requests/req-1', {
      decision: 'APPROVE',
      approvedMinutes: 20,
      comment: 'Verified',
    });

    await examsApi.getAnalytics('ex-1');
    expect(getSpy).toHaveBeenCalledWith('/exams/ex-1/analytics');
    expect(typeof downloadExamReport).toBe('function');
  });
});
