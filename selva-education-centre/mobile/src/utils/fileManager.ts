import { Platform } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';
import * as IntentLauncher from 'expo-intent-launcher';
import * as Sharing from 'expo-sharing';
import { getInMemoryAccessToken } from '../api/client';
import { usePreferencesStore } from '../store/preferencesStore';

const PDF_DIR = `${FileSystem.documentDirectory ?? ''}selva-pdfs`;

export async function ensurePdfDir(): Promise<void> {
  const info = await FileSystem.getInfoAsync(PDF_DIR);
  if (!info.exists) {
    await FileSystem.makeDirectoryAsync(PDF_DIR, { intermediates: true });
  }
}

export function getLocalPdfPath(fileId: string): string {
  return `${PDF_DIR}/${fileId}.pdf`;
}

export async function isPdfDownloaded(fileId: string): Promise<boolean> {
  const info = await FileSystem.getInfoAsync(getLocalPdfPath(fileId));
  return info.exists;
}

export async function downloadMaterialPdf(materialId: string, fileId: string): Promise<string> {
  await ensurePdfDir();
  const localPath = getLocalPdfPath(fileId);
  const { apiBaseUrl } = usePreferencesStore.getState();
  const token = getInMemoryAccessToken();

  const res = await FileSystem.downloadAsync(
    `${apiBaseUrl}/content/${materialId}/files/${fileId}/download`,
    localPath,
    {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    },
  );

  if (res.status >= 400) {
    await FileSystem.deleteAsync(localPath, { idempotent: true });
    throw new Error('Download failed');
  }
  return res.uri;
}

export async function openLocalPdf(filePath: string): Promise<void> {
  if (Platform.OS === 'android') {
    const contentUri = await FileSystem.getContentUriAsync(filePath);
    await IntentLauncher.startActivityAsync('android.intent.action.VIEW', {
      data: contentUri,
      flags: 1,
      type: 'application/pdf',
    });
    return;
  }
  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(filePath, { mimeType: 'application/pdf' });
  }
}
