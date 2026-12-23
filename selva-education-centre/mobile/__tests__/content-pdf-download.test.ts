import * as FileSystem from 'expo-file-system/legacy';
import { contentApi } from '../src/api/endpoints';
import { downloadMaterialFile } from '../src/utils/fileManager';

jest.mock('expo-file-system/legacy', () => ({
  documentDirectory: 'file:///app-docs/',
  cacheDirectory: 'file:///app-cache/',
  getInfoAsync: jest.fn().mockResolvedValue({ exists: true }),
  makeDirectoryAsync: jest.fn(),
  deleteAsync: jest.fn(),
  createDownloadResumable: jest.fn(),
}));

jest.mock('expo-document-picker', () => ({ getDocumentAsync: jest.fn() }));
jest.mock('expo-intent-launcher', () => ({ startActivityAsync: jest.fn() }));
jest.mock('expo-sharing', () => ({ isAvailableAsync: jest.fn(), shareAsync: jest.fn() }));

jest.mock('../src/api/endpoints', () => ({
  contentApi: {
    getFileDownloadUrl: jest.fn(),
  },
  filesApi: {},
}));

jest.mock('../src/store/preferencesStore', () => ({
  usePreferencesStore: {
    getState: () => ({ apiBaseUrl: 'http://192.168.1.101:4000/api/v1' }),
  },
}));

describe('Mobile PDF Download — Signed Backblaze B2 URL Resolution', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('uses signed.downloadUrl directly from backend JSON response (no fallback to raw stream endpoint)', async () => {
    const b2SignedUrl = 'https://s3.us-east-005.backblazeb2.com/selva-education-files/test.pdf?X-Amz-Signature=abc';
    (contentApi.getFileDownloadUrl as jest.Mock).mockResolvedValue({
      fileId: 'f-1',
      downloadUrl: b2SignedUrl,
      mimeType: 'application/pdf',
    });

    (FileSystem.createDownloadResumable as jest.Mock).mockReturnValue({
      downloadAsync: jest.fn().mockResolvedValue({
        status: 200,
        uri: 'file:///app-docs/selva-files/f-1.pdf',
      }),
    });

    const progress = jest.fn();
    const res = await downloadMaterialFile({
      materialId: 'mat-1',
      fileId: 'f-1',
      originalName: 'notes.pdf',
      mimeType: 'application/pdf',
      onProgress: progress,
    });

    expect(FileSystem.createDownloadResumable).toHaveBeenCalledWith(
      b2SignedUrl,
      expect.stringContaining('f-1.pdf'),
      { headers: {} },
      expect.any(Function),
    );
    expect(res.uri).toBe('file:///app-docs/selva-files/f-1.pdf');
    expect(progress).toHaveBeenCalledWith(1);
  });

  it('surfaces a clean error when backend reports 404 unavailable file', async () => {
    (contentApi.getFileDownloadUrl as jest.Mock).mockRejectedValue({
      response: { status: 404 },
    });

    await expect(
      downloadMaterialFile({
        materialId: 'mat-1',
        fileId: 'missing-1',
        originalName: 'missing.pdf',
        mimeType: 'application/pdf',
      }),
    ).rejects.toThrow('This file is no longer available on the server.');
  });
});
