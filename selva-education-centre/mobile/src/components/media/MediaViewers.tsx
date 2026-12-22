import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import YoutubePlayer from 'react-native-youtube-iframe';
import { useTheme } from '../../theme/ThemeContext';
import { spacing, typography } from '../../theme/tokens';
import { AppBadge, AppButton, AppCard, ScreenContainer, StateNotice } from '../ui/Primitives';
import { openLocalPdf } from '../../utils/fileManager';

export const PdfViewerScreen: React.FC<{ route: { params: { filePath: string; title: string } } }> = ({ route }) => {
  const { palette } = useTheme();
  const { filePath, title } = route.params;
  const [opening, setOpening] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleOpen = async () => {
    setOpening(true);
    setError(null);
    try {
      await openLocalPdf(filePath);
    } catch {
      setError('Install a PDF viewer app on your Android device to open offline PDF files.');
    } finally {
      setOpening(false);
    }
  };

  useEffect(() => {
    handleOpen();
  }, [filePath]);

  return (
    <ScreenContainer>
      <AppCard>
        <AppBadge label="OFFLINE PDF READY" inverted />
        <Text style={[typography.h2, { color: palette.textPrimary, marginTop: spacing.sm }]}>{title}</Text>
        <Text style={[typography.caption, { color: palette.textSecondary, marginTop: 4, marginBottom: spacing.md }]}>
          Saved locally on your device for offline study.
        </Text>
        {error ? <Text style={[typography.caption, { color: palette.danger, marginBottom: spacing.sm }]}>{error}</Text> : null}
        <AppButton title="Open Offline PDF" onPress={handleOpen} loading={opening} />
      </AppCard>
    </ScreenContainer>
  );
};

function extractYouTubeId(url: string): string | null {
  const match = url.match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?v=|embed\/|shorts\/))([a-zA-Z0-9_-]{11})/);
  return match ? match[1] : null;
}

export const VideoLessonScreen: React.FC<{ route: { params: { url: string; title: string } } }> = ({ route }) => {
  const { palette } = useTheme();
  const { url, title } = route.params;
  const videoId = extractYouTubeId(url);

  return (
    <ScreenContainer>
      <Text style={[typography.h2, { color: palette.textPrimary, marginBottom: spacing.sm }]}>{title}</Text>
      {videoId ? (
        <View style={[styles.playerWrap, { borderColor: palette.border }]}>
          <YoutubePlayer height={230} play={false} videoId={videoId} />
        </View>
      ) : (
        <StateNotice title="External Video Link" subtitle={url} />
      )}
    </ScreenContainer>
  );
};

const styles = StyleSheet.create({
  playerWrap: { borderWidth: 1, borderRadius: 12, overflow: 'hidden' },
});
