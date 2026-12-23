import React from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { useTheme } from '../../theme/ThemeContext';
import { radii } from '../../theme/tokens';

export function isPdfFile(opts: {
  mimeType?: string | null;
  fileName?: string | null;
  fileType?: string | null;
}): boolean {
  const ft = (opts.fileType ?? '').toUpperCase();
  const mime = (opts.mimeType ?? '').toLowerCase();
  const name = (opts.fileName ?? '').toLowerCase();
  return ft === 'PDF' || mime === 'application/pdf' || name.endsWith('.pdf');
}

export function isImageFile(opts: {
  mimeType?: string | null;
  fileName?: string | null;
  fileType?: string | null;
}): boolean {
  const ft = (opts.fileType ?? '').toUpperCase();
  const mime = (opts.mimeType ?? '').toLowerCase();
  const name = (opts.fileName ?? '').toLowerCase();
  return (
    ft === 'IMAGE' ||
    mime.startsWith('image/') ||
    /\.(png|jpe?g|webp|gif)$/i.test(name)
  );
}

export function isInAppViewableFile(opts: {
  mimeType?: string | null;
  fileName?: string | null;
  fileType?: string | null;
}): boolean {
  return isPdfFile(opts) || isImageFile(opts);
}

export const EyeIcon: React.FC<{ color: string; size?: number }> = ({ color, size = 20 }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path
      d="M2 12C3.8 7.6 7.5 5 12 5C16.5 5 20.2 7.6 22 12C20.2 16.4 16.5 19 12 19C7.5 19 3.8 16.4 2 12Z"
      stroke={color}
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <Circle cx="12" cy="12" r="3" stroke={color} strokeWidth={2} />
  </Svg>
);

export const DownloadIcon: React.FC<{ color: string; size?: number }> = ({ color, size = 20 }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path
      d="M12 4V15M12 15L7.5 10.5M12 15L16.5 10.5"
      stroke={color}
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <Path
      d="M4 17V18.5C4 19.33 4.67 20 5.5 20H18.5C19.33 20 20 19.33 20 18.5V17"
      stroke={color}
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </Svg>
);

export const FileActionIcons: React.FC<{
  canView?: boolean;
  onView?: () => void;
  onDownload?: () => void;
  viewLoading?: boolean;
  downloadLoading?: boolean;
}> = ({ canView = false, onView, onDownload, viewLoading = false, downloadLoading = false }) => {
  const { palette } = useTheme();
  const busy = viewLoading || downloadLoading;

  return (
    <View style={styles.row}>
      {canView && onView ? (
        <Pressable
          onPress={onView}
          disabled={busy}
          accessibilityRole="button"
          accessibilityLabel="View inside app"
          style={({ pressed }) => [
            styles.iconBtn,
            {
              backgroundColor: palette.accent,
              borderColor: palette.accent,
              opacity: pressed || busy ? 0.72 : 1,
            },
          ]}
        >
          {viewLoading ? (
            <ActivityIndicator size="small" color={palette.accentText} />
          ) : (
            <EyeIcon color={palette.accentText} />
          )}
        </Pressable>
      ) : null}

      {onDownload ? (
        <Pressable
          onPress={onDownload}
          disabled={busy}
          accessibilityRole="button"
          accessibilityLabel="Download to phone"
          style={({ pressed }) => [
            styles.iconBtn,
            {
              backgroundColor: palette.surface,
              borderColor: palette.border,
              opacity: pressed || busy ? 0.72 : 1,
            },
          ]}
        >
          {downloadLoading ? (
            <ActivityIndicator size="small" color={palette.accent} />
          ) : (
            <DownloadIcon color={palette.textPrimary} />
          )}
        </Pressable>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  iconBtn: {
    width: 44,
    height: 44,
    borderRadius: radii.md,
    borderWidth: 1.2,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
