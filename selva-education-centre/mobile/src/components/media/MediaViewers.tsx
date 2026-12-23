import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Image, Linking, ScrollView, StyleSheet, Text, View } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';
import { WebView } from 'react-native-webview';
import YoutubePlayer from 'react-native-youtube-iframe';
import { useTheme } from '../../theme/ThemeContext';
import { spacing, typography } from '../../theme/tokens';
import { AppBadge, AppButton, AppCard, ScreenContainer, StateNotice } from '../ui/Primitives';
import { downloadRemoteUrlToPhone, openLocalPdf, saveOrShareLocalFile } from '../../utils/fileManager';
import { extractYouTubeId, isSafeExternalHttpsUrl } from '../../utils/videoHelpers';
import { FileActionIcons } from './FileActionIcons';

function buildPdfViewerHtml(base64Pdf: string, darkBg: boolean): string {
  const bg = darkBg ? '#151923' : '#F4F7F7';
  const text = darkBg ? '#F1F3F5' : '#172321';
  return `<!DOCTYPE html>
<html>
<head>
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=4.0, user-scalable=yes" />
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { background: ${bg}; color: ${text}; font-family: -apple-system, BlinkMacSystemFont, sans-serif; padding: 8px; }
    #status { text-align: center; padding: 24px 12px; font-size: 14px; opacity: 0.8; }
    canvas { display: block; width: 100% !important; height: auto !important; margin: 0 auto 10px auto; border-radius: 6px; box-shadow: 0 2px 8px rgba(0,0,0,0.18); background: #fff; }
  </style>
  <script src="https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js"></script>
</head>
<body>
  <div id="status">Rendering PDF pages...</div>
  <div id="pages"></div>
  <script>
    (async function() {
      try {
        pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
        const raw = atob("${base64Pdf}");
        const bytes = new Uint8Array(raw.length);
        for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
        const pdf = await pdfjsLib.getDocument({ data: bytes }).promise;
        const container = document.getElementById('pages');
        document.getElementById('status').style.display = 'none';
        const scale = Math.min(window.devicePixelRatio || 1.5, 2.2) * 1.25;
        for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
          const page = await pdf.getPage(pageNum);
          const viewport = page.getViewport({ scale });
          const canvas = document.createElement('canvas');
          const ctx = canvas.getContext('2d');
          canvas.width = viewport.width;
          canvas.height = viewport.height;
          container.appendChild(canvas);
          await page.render({ canvasContext: ctx, viewport }).promise;
        }
      } catch (err) {
        document.getElementById('status').textContent = 'Unable to render PDF inline. Tap Download to open with a PDF reader.';
      }
    })();
  </script>
</body>
</html>`;
}

export const PdfViewerScreen: React.FC<{
  route: { params: { filePath: string; title: string } };
}> = ({ route }) => {
  const { palette, isDark } = useTheme();
  const { filePath, title } = route.params;
  const [html, setHtml] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    FileSystem.readAsStringAsync(filePath, { encoding: FileSystem.EncodingType.Base64 })
      .then((b64) => {
        if (!active) return;
        setHtml(buildPdfViewerHtml(b64, isDark));
      })
      .catch(() => {
        if (!active) return;
        setError('Unable to load PDF preview inside app. You can still download or open it externally.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [filePath, isDark]);

  const handleDownload = async () => {
    setSaving(true);
    setError(null);
    try {
      await saveOrShareLocalFile(filePath, 'application/pdf');
    } catch {
      try {
        await openLocalPdf(filePath);
      } catch {
        setError('Unable to download or open PDF on this device.');
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <View style={[styles.viewerRoot, { backgroundColor: palette.background }]}>
      <View style={[styles.viewerBar, { backgroundColor: palette.surfaceElevated, borderBottomColor: palette.border }]}>
        <View style={{ flex: 1 }}>
          <Text style={[typography.bodyMedium, { color: palette.textPrimary, fontWeight: '700' }]} numberOfLines={1}>
            {title}
          </Text>
          <Text style={[typography.caption, { color: palette.textSecondary }]}>
            In-App PDF Viewer
          </Text>
        </View>
        <FileActionIcons onDownload={handleDownload} downloadLoading={saving} />
      </View>

      {loading ? (
        <View style={styles.centerBox}>
          <ActivityIndicator size="large" color={palette.accent} />
          <Text style={[typography.caption, { color: palette.textSecondary, marginTop: spacing.sm }]}>
            Opening PDF...
          </Text>
        </View>
      ) : error || !html ? (
        <ScreenContainer>
          <StateNotice title={error || 'Unable to preview PDF'} isError />
          <AppButton title="Download / Open in Device App" onPress={handleDownload} loading={saving} />
        </ScreenContainer>
      ) : (
        <WebView
          originWhitelist={['*']}
          source={{ html }}
          style={{ flex: 1, backgroundColor: palette.background }}
          javaScriptEnabled
          domStorageEnabled
          builtInZoomControls
          displayZoomControls={false}
          onError={() => setError('Inline PDF viewer encountered an error. Tap Download to open externally.')}
        />
      )}
    </View>
  );
};

export const ImageViewerScreen: React.FC<{
  route: { params: { uri: string; title: string; fileName?: string; mimeType?: string } };
}> = ({ route }) => {
  const { palette } = useTheme();
  const { uri, title, fileName, mimeType } = route.params;
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const handleDownload = async () => {
    setSaving(true);
    setFeedback(null);
    try {
      if (uri.startsWith('file://')) {
        await saveOrShareLocalFile(uri, mimeType || 'image/jpeg');
      } else {
        await downloadRemoteUrlToPhone({
          url: uri,
          cacheKey: `img-${Date.now()}`,
          fileName: fileName || `${title.replace(/[^a-zA-Z0-9_-]/g, '_')}.jpg`,
          mimeType: mimeType || 'image/jpeg',
        });
      }
    } catch {
      setFeedback('Unable to download image.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <View style={[styles.viewerRoot, { backgroundColor: palette.background }]}>
      <View style={[styles.viewerBar, { backgroundColor: palette.surfaceElevated, borderBottomColor: palette.border }]}>
        <View style={{ flex: 1 }}>
          <Text style={[typography.bodyMedium, { color: palette.textPrimary, fontWeight: '700' }]} numberOfLines={1}>
            {title}
          </Text>
          <Text style={[typography.caption, { color: palette.textSecondary }]}>
            In-App Image Viewer
          </Text>
        </View>
        <FileActionIcons onDownload={handleDownload} downloadLoading={saving} />
      </View>

      {feedback ? (
        <Text style={[typography.caption, { color: palette.danger, textAlign: 'center', padding: 8 }]}>
          {feedback}
        </Text>
      ) : null}

      <ScrollView
        contentContainerStyle={styles.imageScrollContent}
        maximumZoomScale={4}
        minimumZoomScale={1}
        centerContent
      >
        <Image source={{ uri }} style={styles.fullImage} resizeMode="contain" />
      </ScrollView>
    </View>
  );
};

export const VideoLessonScreen: React.FC<{ route: { params: { url: string; title: string } } }> = ({ route }) => {
  const { palette } = useTheme();
  const { url, title } = route.params;
  const [openError, setOpenError] = useState<string | null>(null);
  const safeUrl = isSafeExternalHttpsUrl(url);
  const videoId = safeUrl ? extractYouTubeId(url) : null;

  const handleOpenExternal = async () => {
    setOpenError(null);
    try {
      const supported = await Linking.canOpenURL(url);
      if (!supported) {
        setOpenError('No app is available on this device to open this video link.');
        return;
      }
      await Linking.openURL(url);
    } catch {
      setOpenError('Unable to open video link. Please try again.');
    }
  };

  return (
    <ScreenContainer>
      <Text style={[typography.h2, { color: palette.textPrimary, marginBottom: spacing.sm }]}>{title}</Text>
      {!safeUrl ? (
        <StateNotice
          title="Invalid Video Link"
          subtitle="Only secure https:// video links can be opened."
          isError
        />
      ) : videoId ? (
        <View style={{ gap: spacing.sm }}>
          <View style={[styles.playerWrap, { borderColor: palette.border }]}>
            <YoutubePlayer height={230} play={false} videoId={videoId} />
          </View>
          {openError ? (
            <Text style={[typography.caption, { color: palette.danger }]}>{openError}</Text>
          ) : null}
          <AppButton
            title="Open in Browser / YouTube App"
            variant="outline"
            onPress={handleOpenExternal}
          />
        </View>
      ) : (
        <AppCard glass>
          <AppBadge label="VIDEO LINK" inverted />
          <Text style={[typography.body, { color: palette.textSecondary, marginVertical: spacing.sm }]}>
            {url}
          </Text>
          {openError ? (
            <Text style={[typography.caption, { color: palette.danger, marginBottom: spacing.xs }]}>
              {openError}
            </Text>
          ) : null}
          <AppButton title="Watch Video (Open Link)" onPress={handleOpenExternal} />
        </AppCard>
      )}
    </ScreenContainer>
  );
};

const styles = StyleSheet.create({
  viewerRoot: { flex: 1 },
  viewerBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
  },
  centerBox: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.lg },
  imageScrollContent: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.sm },
  fullImage: { width: '100%', height: '100%', minHeight: 420 },
  playerWrap: { borderWidth: 1, borderRadius: 12, overflow: 'hidden' },
});
