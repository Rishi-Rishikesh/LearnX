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
}));
jest.mock('expo-intent-launcher', () => ({
  startActivityAsync: jest.fn().mockResolvedValue(undefined),
}));
jest.mock('expo-sharing', () => ({
  isAvailableAsync: jest.fn().mockResolvedValue(true),
  shareAsync: jest.fn().mockResolvedValue(undefined),
}));

import { apiClient } from '../src/api/client';
import { assignmentsApi } from '../src/api/endpoints';

describe('Phase 5 Assignment Mobile API Contracts', () => {
  beforeEach(() => {
    jest.restoreAllMocks();
  });

  it('calls hybrid attachment, parts, multi-photo, grading, extension, and analytics endpoints', async () => {
    const getSpy = jest.spyOn(apiClient, 'get').mockResolvedValue({ data: { data: {} } } as any);
    const postSpy = jest.spyOn(apiClient, 'post').mockResolvedValue({ data: { data: {} } } as any);
    const patchSpy = jest.spyOn(apiClient, 'patch').mockResolvedValue({ data: { data: {} } } as any);
    const delSpy = jest.spyOn(apiClient, 'delete').mockResolvedValue({ data: { data: {} } } as any);

    await assignmentsApi.uploadReferenceImage('asg-1', {
      uri: 'file:///ref.png',
      name: 'ref.png',
      mimeType: 'image/png',
    });
    expect(postSpy).toHaveBeenCalledWith(
      '/assignments/asg-1/reference-images',
      expect.any(FormData),
      expect.objectContaining({ headers: { 'Content-Type': 'multipart/form-data' } }),
    );

    await assignmentsApi.attachStoredObject('asg-1', 'obj-1', 2);
    expect(postSpy).toHaveBeenCalledWith('/assignments/asg-1/attachments', {
      storedObjectId: 'obj-1',
      sortOrder: 2,
    });

    await assignmentsApi.deleteAttachment('asg-1', 'att-1');
    expect(delSpy).toHaveBeenCalledWith('/assignments/asg-1/attachments/att-1');

    await assignmentsApi.getParts('asg-1');
    expect(getSpy).toHaveBeenCalledWith('/assignments/asg-1/parts');

    await assignmentsApi.createPart('asg-1', { title: 'Part 1', isRequired: true });
    expect(postSpy).toHaveBeenCalledWith('/assignments/asg-1/parts', { title: 'Part 1', isRequired: true });

    await assignmentsApi.uploadPartPhotos('asg-1', 'p-1', [
      { uri: 'file:///p1.jpg', name: 'p1.jpg', mimeType: 'image/jpeg' },
      { uri: 'file:///p2.jpg', name: 'p2.jpg', mimeType: 'image/jpeg' },
    ]);
    expect(postSpy).toHaveBeenCalledWith(
      '/assignments/asg-1/parts/p-1/photos',
      expect.any(FormData),
      expect.objectContaining({ headers: { 'Content-Type': 'multipart/form-data' } }),
    );

    await assignmentsApi.submitPart('asg-1', 'p-1', {
      mode: 'DRAFT',
      answerText: 'Working out...',
    });
    expect(postSpy).toHaveBeenCalledWith('/assignments/asg-1/parts/p-1/submit', {
      mode: 'DRAFT',
      answerText: 'Working out...',
    });

    await assignmentsApi.gradePartSubmission('ps-1', {
      status: 'NEEDS_CORRECTION',
      feedback: 'Recheck step 3',
    });
    expect(patchSpy).toHaveBeenCalledWith('/assignments/part-submissions/ps-1/grade', {
      status: 'NEEDS_CORRECTION',
      feedback: 'Recheck step 3',
    });

    await assignmentsApi.grantExtension('asg-1', {
      studentId: 'stu-1',
      revisedDueDate: '2027-01-05T12:00:00.000Z',
      reason: 'Medical leave',
    });
    expect(postSpy).toHaveBeenCalledWith('/assignments/asg-1/extensions', {
      studentId: 'stu-1',
      revisedDueDate: '2027-01-05T12:00:00.000Z',
      reason: 'Medical leave',
    });

    await assignmentsApi.getAnalytics('asg-1', 'IN_PROGRESS');
    expect(getSpy).toHaveBeenCalledWith('/assignments/asg-1/analytics', {
      params: { status: 'IN_PROGRESS' },
    });
  });
});
