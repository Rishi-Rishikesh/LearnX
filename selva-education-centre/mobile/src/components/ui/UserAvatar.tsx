import React, { useEffect, useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { useTheme } from '../../theme/ThemeContext';
import { UserRole } from '../../types/domain';

interface UserAvatarProps {
  uri?: string | null;
  role?: UserRole;
  size?: number;
  borderColor?: string;
}

/**
 * Reusable role-based user avatar:
 *  - Displays the user's Cloudinary profileImageUrl when available.
 *  - Falls back automatically to a theme-adaptive default avatar for
 *    Student, Teacher, or Admin if no image is set or loading fails.
 */
export const UserAvatar: React.FC<UserAvatarProps> = ({
  uri,
  role = 'STUDENT',
  size = 44,
  borderColor,
}) => {
  const { palette } = useTheme();
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [uri]);

  const showImage = Boolean(uri && !failed);
  const bg =
    role === 'ADMIN'
      ? palette.textPrimary
      : role === 'TEACHER'
        ? palette.accentSoft
        : palette.accent;
  const fg =
    role === 'ADMIN'
      ? palette.background
      : role === 'TEACHER'
        ? palette.accent
        : palette.accentText;

  return (
    <View
      style={[
        styles.wrap,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: bg,
          borderColor: borderColor ?? palette.border,
          borderWidth: borderColor ? 2 : 1,
        },
      ]}
    >
      {showImage ? (
        <Image
          source={{ uri: uri! }}
          style={{ width: size, height: size, borderRadius: size / 2 }}
          resizeMode="cover"
          onError={() => setFailed(true)}
        />
      ) : (
        <Svg width={size * 0.62} height={size * 0.62} viewBox="0 0 24 24" fill="none">
          {role === 'ADMIN' ? (
            <>
              <Path
                d="M12 2 4 5v6c0 5 3.4 9.7 8 11 4.6-1.3 8-6 8-11V5l-8-3Z"
                stroke={fg}
                strokeWidth="1.9"
                strokeLinejoin="round"
              />
              <Circle cx="12" cy="10" r="2.5" stroke={fg} strokeWidth="1.8" />
              <Path d="M8.5 16c.8-1.6 2-2.4 3.5-2.4s2.7.8 3.5 2.4" stroke={fg} strokeWidth="1.8" strokeLinecap="round" />
            </>
          ) : role === 'TEACHER' ? (
            <>
              <Circle cx="12" cy="7.5" r="3.4" stroke={fg} strokeWidth="1.9" />
              <Path d="M5 19.5c.8-3.2 3.6-5.2 7-5.2s6.2 2 7 5.2" stroke={fg} strokeWidth="1.9" strokeLinecap="round" />
              <Path d="M9 17.5h6M12 15.5v4" stroke={fg} strokeWidth="1.5" strokeLinecap="round" />
            </>
          ) : (
            <>
              <Path
                d="M2 9.5 12 5l10 4.5L12 14 2 9.5Z"
                stroke={fg}
                strokeWidth="1.8"
                strokeLinejoin="round"
              />
              <Path d="M6 11.5V16c0 1.6 2.7 3 6 3s6-1.4 6-3v-4.5" stroke={fg} strokeWidth="1.8" strokeLinecap="round" />
              <Path d="M22 9.5V15" stroke={fg} strokeWidth="1.8" strokeLinecap="round" />
            </>
          )}
        </Svg>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: {
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
