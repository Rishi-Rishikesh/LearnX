import { Platform } from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import * as IntentLauncher from 'expo-intent-launcher';
import * as Sharing from 'expo-sharing';
import { getInMemoryAccessToken, normalizeApiBaseUrl } from '../api/client';
import { contentApi, filesApi } from '../api/endpoints';
import { usePreferencesStore } from '../store/preferencesStore';

const FILES_DIR = `${FileSystem.documentDirectory ?? ''}selva-files`;
const LEGACY_PDF_DIR = `${FileSystem.documentDirectory ?? ''}selva-pdfs`;

const MIME_EXTENSION_MAP: Record<string, string> = {
  'application/pdf': 'pdf',
  'application/msword': 'doc',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
  'application/vnd.ms-powerpoint': 'ppt',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': 'pptx',
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'video/mp4': 'mp4',
  'video/webm': 'webm',
  'video/quicktime': 'mov',
  'video/x-matroska': 'mkv',
};

const EXTENSION_MIME_MAP: Record<string, string> = {
  pdf: 'application/pdf',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  ppt: 'application/vnd.ms-powerpoint',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  mp4: 'video/mp4',
  webm: 'video/webm',
  mov: 'video/quicktime',
  mkv: 'video/x-matroska',
};

function sanitizeExt(originalName?: string | null, mimeType?: string | null): string {
  const fromName = originalName?.split('.').pop()?.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (fromName && EXTENSION_MIME_MAP[fromName]) return fromName;
  if (mimeType && MIME_EXTENSION_MAP[mimeType.toLowerCase()]) return MIME_EXTENSION_MAP[mimeType.toLowerCase()];
  return 'bin';
}

export function resolveMimeType(filePathOrName?: string | null, fallbackMime?: string | null): string {
  if (fallbackMime) return fallbackMime;
  const ext = filePathOrName?.split('.').pop()?.toLowerCase() ?? '';
  return EXTENSION_MIME_MAP[ext] ?? 'application/octet-stream';
}

export async function ensureDir(dir: string): Promise<void> {
  const info = await FileSystem.getInfoAsync(dir);
  if (!info.exists) {
    await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
  }
}

export async function ensurePdfDir(): Promise<void> {
  await ensureDir(LEGACY_PDF_DIR);
}

export function getLocalPdfPath(fileId: string): string {
  return `${LEGACY_PDF_DIR}/${fileId}.pdf`;
}

export function getLocalMaterialFilePath(fileId: string, originalName?: string | null, mimeType?: string | null): string {
  const ext = sanitizeExt(originalName, mimeType);
  return `${FILES_DIR}/${fileId}.${ext}`;
}

export async function isPdfDownloaded(fileId: string): Promise<boolean> {
  const info = await FileSystem.getInfoAsync(getLocalPdfPath(fileId));
  return info.exists;
}

export async function isMaterialFileDownloaded(
  fileId: string,
  originalName?: string | null,
  mimeType?: string | null,
): Promise<boolean> {
  const info = await FileSystem.getInfoAsync(getLocalMaterialFilePath(fileId, originalName, mimeType));
  return info.exists;
}

export async function downloadMaterialFile(options: {
  materialId: string;
  fileId: string;
  originalName?: string | null;
  mimeType?: string | null;
  onProgress?: (fraction: number) => void;
  maxRetries?: number;
}): Promise<{ uri: string; mimeType: string }> {
  const { materialId, fileId, originalName, mimeType, onProgress, maxRetries = 2 } = options;
  await ensureDir(FILES_DIR);

  const localPath = getLocalMaterialFilePath(fileId, originalName, mimeType);
  const { apiBaseUrl } = usePreferencesStore.getState();
  const baseUrl = normalizeApiBaseUrl(apiBaseUrl);
  const token = getInMemoryAccessToken();

  // Prefer signed Backblaze B2 / R2 / local download URL; fall back to authenticated stream endpoint only on transport failure.
  let downloadUrl = `${baseUrl}/content/${materialId}/files/${fileId}/download`;
  let headers: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};
  let resolvedMime = resolveMimeType(originalName, mimeType);

  try {
    const signed = await contentApi.getFileDownloadUrl(materialId, fileId);
    const resolvedSignedUrl = signed?.downloadUrl || signed?.url;
    if (resolvedSignedUrl) {
      downloadUrl = resolvedSignedUrl;
      headers = {};
      if (signed.mimeType) resolvedMime = signed.mimeType;
    }
  } catch (err: any) {
    const status = err?.response?.status;
    if (status === 403) {
      throw new Error('You do not have permission to download this file.');
    }
    if (status === 404) {
      throw new Error('This file is no longer available on the server.');
    }
    // Fallback to authenticated direct download endpoint.
  }

  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      const resumable = FileSystem.createDownloadResumable(
        downloadUrl,
        localPath,
        { headers },
        (progress) => {
          if (onProgress && progress.totalBytesExpectedToWrite > 0) {
            onProgress(progress.totalBytesWritten / progress.totalBytesExpectedToWrite);
          }
        },
      );
      const res = await resumable.downloadAsync();
      if (!res || res.status >= 400) {
        throw new Error(`Download failed (${res?.status ?? 'no response'})`);
      }
      onProgress?.(1);
      return { uri: res.uri, mimeType: resolvedMime };
    } catch (err) {
      lastError = err;
      await FileSystem.deleteAsync(localPath, { idempotent: true });
      if (attempt < maxRetries) {
        await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
      }
    }
  }
  throw lastError instanceof Error ? lastError : new Error('Download failed');
}

export async function downloadMaterialPdf(
  materialId: string,
  fileId: string,
  onProgress?: (fraction: number) => void,
): Promise<string> {
  await ensurePdfDir();
  const localPath = getLocalPdfPath(fileId);
  const res = await downloadMaterialFile({
    materialId,
    fileId,
    originalName: `${fileId}.pdf`,
    mimeType: 'application/pdf',
    onProgress,
  });
  await FileSystem.copyAsync({ from: res.uri, to: localPath });
  return localPath;
}

export async function openLocalFile(filePath: string, mimeType?: string | null): Promise<void> {
  const resolvedMime = resolveMimeType(filePath, mimeType);
  if (Platform.OS === 'android') {
    const contentUri = await FileSystem.getContentUriAsync(filePath);
    await IntentLauncher.startActivityAsync('android.intent.action.VIEW', {
      data: contentUri,
      flags: 1,
      type: resolvedMime,
    });
    return;
  }
  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(filePath, { mimeType: resolvedMime });
  }
}

export async function openLocalPdf(filePath: string): Promise<void> {
  return openLocalFile(filePath, 'application/pdf');
}

export async function saveOrShareLocalFile(filePath: string, mimeType?: string | null): Promise<void> {
  const resolvedMime = resolveMimeType(filePath, mimeType);
  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(filePath, { mimeType: resolvedMime });
    return;
  }
  await openLocalFile(filePath, resolvedMime);
}

export async function downloadRemoteUrlToPhone(options: {
  url: string;
  cacheKey: string;
  fileName?: string | null;
  mimeType?: string | null;
}): Promise<string> {
  const dl = await downloadSignedFile({
    signedUrl: options.url,
    cacheKey: options.cacheKey,
    fileName: options.fileName,
    mimeType: options.mimeType,
  });
  await saveOrShareLocalFile(dl.uri, dl.mimeType);
  return dl.uri;
}

/**
 * Uploads a local file URI via the backend's Cloudflare R2 / local signed-URL flow.
 * Automatically switches between SINGLE PUT and MULTIPART uploads with retry & abort-on-failure.
 */
export interface PickedDocumentFile {
  uri: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
}

/**
 * Opens the Android document picker for PDF, Word, PowerPoint, image, and video files.
 */
export async function pickDocumentForUpload(
  types: string[] = [
    'application/pdf',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-powerpoint',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'image/*',
    'video/*',
  ],
): Promise<PickedDocumentFile | null> {
  const result = await DocumentPicker.getDocumentAsync({
    type: types,
    copyToCacheDirectory: true,
    multiple: false,
  });
  if (result.canceled || !result.assets?.[0]) return null;
  const asset = result.assets[0];
  let sizeBytes = asset.size ?? 0;
  if (!sizeBytes) {
    const info = await FileSystem.getInfoAsync(asset.uri);
    if (info.exists && 'size' in info && typeof info.size === 'number') {
      sizeBytes = info.size;
    }
  }
  return {
    uri: asset.uri,
    name: asset.name,
    mimeType: asset.mimeType || resolveMimeType(asset.name),
    sizeBytes,
  };
}

export async function downloadSignedFile(options: {
  signedUrl: string;
  cacheKey: string;
  fileName?: string | null;
  mimeType?: string | null;
  onProgress?: (fraction: number) => void;
}): Promise<{ uri: string; mimeType: string }> {
  await ensureDir(FILES_DIR);
  const localPath = getLocalMaterialFilePath(options.cacheKey, options.fileName, options.mimeType);
  const resolvedMime = resolveMimeType(options.fileName, options.mimeType);
  const resumable = FileSystem.createDownloadResumable(
    options.signedUrl,
    localPath,
    {},
    (progress) => {
      if (options.onProgress && progress.totalBytesExpectedToWrite > 0) {
        options.onProgress(progress.totalBytesWritten / progress.totalBytesExpectedToWrite);
      }
    },
  );
  const res = await resumable.downloadAsync();
  if (!res || res.status >= 400) {
    await FileSystem.deleteAsync(localPath, { idempotent: true });
    throw new Error(`Download failed (${res?.status ?? 'no response'})`);
  }
  options.onProgress?.(1);
  return { uri: res.uri, mimeType: resolvedMime };
}

export async function uploadFileToStorage(options: {
  fileUri: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  scope: 'MATERIAL' | 'ASSIGNMENT_ATTACHMENT' | 'ASSIGNMENT_SUBMISSION' | 'EXAM_DOCUMENT';
  gradeId?: string | null;
  subjectId?: string | null;
  onProgress?: (fraction: number) => void;
  maxRetries?: number;
}): Promise<{ objectId: string; storageKey: string; mimeType: string; sizeBytes: number }> {
  const { fileUri, originalName, mimeType, sizeBytes, scope, gradeId, subjectId, onProgress, maxRetries = 2 } = options;

  const init = await filesApi.initUpload({
    scope,
    originalName,
    mimeType,
    sizeBytes,
    gradeId,
    subjectId,
  });

  if (init.mode === 'SINGLE') {
    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      try {
        const task = FileSystem.createUploadTask(
          init.uploadUrl,
          fileUri,
          {
            httpMethod: 'PUT',
            headers: { 'Content-Type': init.mimeType || mimeType },
          },
          (progress) => {
            if (onProgress && progress.totalBytesExpectedToSend > 0) {
              onProgress(progress.totalBytesSent / progress.totalBytesExpectedToSend);
            }
          },
        );
        const result = await task.uploadAsync();
        if (!result || result.status >= 400) {
          throw new Error(`Upload failed (${result?.status ?? 'no response'})`);
        }
        onProgress?.(1);
        const completed = await filesApi.completeMultipart(init.sessionId, []);
        return {
          objectId: completed.objectId ?? completed.id,
          storageKey: completed.storageKey ?? init.storageKey,
          mimeType: init.mimeType || mimeType,
          sizeBytes,
        };
      } catch (err) {
        if (attempt >= maxRetries) throw err;
        await new Promise((r) => setTimeout(r, 500 * (attempt + 1)));
      }
    }
  }

  // Multipart upload path for large files (> MULTIPART_THRESHOLD_MB)
  const sessionId: string = init.sessionId;
  const partSizeBytes: number = init.partSizeBytes;
  const totalParts: number = init.totalParts;
  const urlMap = new Map<number, string>();
  for (const p of (init.parts ?? []) as Array<{ partNumber: number; uploadUrl: string }>) {
    urlMap.set(p.partNumber, p.uploadUrl);
  }

  const uploadedParts: Array<{ partNumber: number; etag: string }> = [];
  const tempChunkPath = `${FileSystem.cacheDirectory ?? ''}selva-part-tmp.bin`;

  try {
    for (let partNumber = 1; partNumber <= totalParts; partNumber++) {
      if (!urlMap.has(partNumber)) {
        const batchNums: number[] = [];
        for (let n = partNumber; n <= Math.min(totalParts, partNumber + 19); n++) {
          batchNums.push(n);
        }
        const fetched = await filesApi.getPartUrls(sessionId, batchNums);
        for (const p of (fetched.parts ?? []) as Array<{ partNumber: number; uploadUrl: string }>) {
          urlMap.set(p.partNumber, p.uploadUrl);
        }
      }

      const partUrl = urlMap.get(partNumber);
      if (!partUrl) throw new Error(`Missing signed URL for part ${partNumber}`);

      const position = (partNumber - 1) * partSizeBytes;
      const length = Math.min(partSizeBytes, sizeBytes - position);

      const base64Chunk = await FileSystem.readAsStringAsync(fileUri, {
        encoding: FileSystem.EncodingType.Base64,
        position,
        length,
      });
      await FileSystem.writeAsStringAsync(tempChunkPath, base64Chunk, {
        encoding: FileSystem.EncodingType.Base64,
      });

      let etag = '';
      for (let attempt = 0; attempt <= maxRetries; attempt++) {
        try {
          const res = await FileSystem.uploadAsync(partUrl, tempChunkPath, {
            httpMethod: 'PUT',
            headers: { 'Content-Type': 'application/octet-stream' },
          });
          if (!res || res.status >= 400) {
            throw new Error(`Part ${partNumber} upload failed (${res?.status ?? 'no response'})`);
          }
          etag = res.headers?.ETag || res.headers?.etag || '';
          break;
        } catch (err) {
          if (attempt >= maxRetries) throw err;
          await new Promise((r) => setTimeout(r, 500 * (attempt + 1)));
        }
      }

      if (!etag) throw new Error(`Missing ETag for uploaded part ${partNumber}`);
      uploadedParts.push({ partNumber, etag });
      onProgress?.(partNumber / totalParts);
    }

    const completed = await filesApi.completeMultipart(sessionId, uploadedParts);
    return {
      objectId: completed.objectId ?? completed.id,
      storageKey: completed.storageKey ?? init.storageKey,
      mimeType: init.mimeType || mimeType,
      sizeBytes,
    };
  } catch (err) {
    await filesApi.abortMultipart(sessionId).catch(() => {});
    throw err;
  } finally {
    await FileSystem.deleteAsync(tempChunkPath, { idempotent: true }).catch(() => {});
  }
}

export async function downloadExamReport(
  examId: string,
  format: 'pdf' | 'xlsx',
  onProgress?: (fraction: number) => void,
): Promise<{ uri: string; mimeType: string }> {
  await ensureDir(FILES_DIR);
  const ext = format === 'xlsx' ? 'xlsx' : 'pdf';
  const mimeType =
    format === 'xlsx'
      ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      : 'application/pdf';
  const localPath = `${FILES_DIR}/exam-report-${examId}.${ext}`;
  const { apiBaseUrl } = usePreferencesStore.getState();
  const baseUrl = normalizeApiBaseUrl(apiBaseUrl);
  const token = getInMemoryAccessToken();
  const url = `${baseUrl}/exams/${examId}/report?format=${format}`;

  const resumable = FileSystem.createDownloadResumable(
    url,
    localPath,
    { headers: token ? { Authorization: `Bearer ${token}` } : {} },
    (progress) => {
      if (onProgress && progress.totalBytesExpectedToWrite > 0) {
        onProgress(progress.totalBytesWritten / progress.totalBytesExpectedToWrite);
      }
    },
  );
  const res = await resumable.downloadAsync();
  if (!res || res.status >= 400) {
    await FileSystem.deleteAsync(localPath, { idempotent: true }).catch(() => {});
    throw new Error(`Report download failed (${res?.status ?? 'no response'})`);
  }
  onProgress?.(1);
  await openLocalFile(res.uri, mimeType);
  return { uri: res.uri, mimeType };
}

export async function downloadUsersDirectoryPdf(
  params: {
    role?: 'STUDENT' | 'TEACHER';
    studentId?: string;
    teacherId?: string;
    q?: string;
    gradeId?: string;
    subjectId?: string;
    accountStatus?: string;
    academicYearId?: string;
    employmentStatus?: string;
  },
  onProgress?: (fraction: number) => void,
): Promise<{ uri: string }> {
  await ensureDir(FILES_DIR);
  const qs = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v) qs.append(k, v);
  });
  const suffix = params.studentId
    ? `student-${params.studentId}`
    : params.teacherId
      ? `teacher-${params.teacherId}`
      : `directory-${(params.role || 'student').toLowerCase()}-${Date.now()}`;
  const localPath = `${FILES_DIR}/selva-${suffix}.pdf`;
  const { apiBaseUrl } = usePreferencesStore.getState();
  const baseUrl = normalizeApiBaseUrl(apiBaseUrl);
  const token = getInMemoryAccessToken();
  const url = `${baseUrl}/users/export/pdf?${qs.toString()}`;

  const resumable = FileSystem.createDownloadResumable(
    url,
    localPath,
    { headers: token ? { Authorization: `Bearer ${token}` } : {} },
    (progress) => {
      if (onProgress && progress.totalBytesExpectedToWrite > 0) {
        onProgress(progress.totalBytesWritten / progress.totalBytesExpectedToWrite);
      }
    },
  );
  const res = await resumable.downloadAsync();
  if (!res || res.status >= 400) {
    await FileSystem.deleteAsync(localPath, { idempotent: true }).catch(() => {});
    throw new Error(`PDF export failed (${res?.status ?? 'no response'})`);
  }
  onProgress?.(1);
  await saveOrShareLocalFile(res.uri, 'application/pdf');
  return { uri: res.uri };
}
