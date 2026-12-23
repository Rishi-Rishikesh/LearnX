import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  LayoutChangeEvent,
  Pressable,
  RefreshControlProps,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TextInputProps,
  View,
  ViewStyle,
} from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '../../theme/ThemeContext';
import { useMotion } from '../../theme/MotionContext';
import { radii, spacing, touchTarget, typography } from '../../theme/tokens';
import { AnimatedBackground } from '../motion/AnimatedBackground';
import { AppIcon, AppIconName } from '../icons/NavIcons';
import { useHasFixedHeader } from '../navigation/FixedTopBrandBar';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

export const ScreenContainer: React.FC<{
  children: React.ReactNode;
  scroll?: boolean;
  style?: ViewStyle;
  refreshControl?: React.ReactElement<RefreshControlProps>;
  pauseAnimation?: boolean;
}> = ({ children, scroll = true, style, refreshControl, pauseAnimation = false }) => {
  const { palette } = useTheme();
  const hasFixedHeader = useHasFixedHeader();
  return (
    <SafeAreaView
      style={[styles.safe, { backgroundColor: palette.background }]}
      edges={hasFixedHeader ? ['left', 'right'] : ['top', 'left', 'right']}
    >
      <AnimatedBackground paused={pauseAnimation} />
      {scroll ? (
        <ScrollView
          contentContainerStyle={[styles.scrollContent, style]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          refreshControl={refreshControl}
        >
          {children}
        </ScrollView>
      ) : (
        <View style={[styles.flexContent, style]}>{children}</View>
      )}
    </SafeAreaView>
  );
};

export const AppCard: React.FC<{
  children: React.ReactNode;
  onPress?: () => void;
  style?: ViewStyle;
  glass?: boolean;
  glow?: boolean;
}> = ({ children, onPress, style, glass = false, glow = false }) => {
  const { palette, isDark } = useTheme();
  const { isReduceMotionActive } = useMotion();
  const scale = useSharedValue(1);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  const showSpecular = glass || glow;
  const cardStyle: ViewStyle[] = [
    styles.card,
    {
      backgroundColor: glass ? palette.surfaceGlass : palette.surfaceElevated,
      borderColor: glow ? palette.motionStroke : palette.border,
    },
    glow ? (isDark ? styles.cardGlowDark : styles.cardGlowLight) : styles.cardShadowSoft,
    ...(style ? [style] : []),
  ];

  const specularLine = showSpecular ? (
    <View
      pointerEvents="none"
      style={[
        styles.specularHairline,
        {
          backgroundColor: palette.fluidHighlight,
          opacity: isDark ? 0.28 : 0.65,
        },
      ]}
    />
  ) : null;

  if (onPress) {
    return (
      <AnimatedPressable
        onPress={onPress}
        onPressIn={() => {
          if (!isReduceMotionActive) scale.value = withSpring(0.978, { damping: 18, stiffness: 320 });
        }}
        onPressOut={() => {
          if (!isReduceMotionActive) scale.value = withSpring(1, { damping: 18, stiffness: 320 });
        }}
        style={[cardStyle, animatedStyle]}
      >
        {specularLine}
        {children}
      </AnimatedPressable>
    );
  }
  return (
    <View style={cardStyle}>
      {specularLine}
      {children}
    </View>
  );
};

export const AppButton: React.FC<{
  title: string;
  onPress: () => void;
  variant?: 'primary' | 'outline' | 'ghost';
  loading?: boolean;
  disabled?: boolean;
  shimmer?: boolean;
  style?: ViewStyle;
}> = ({ title, onPress, variant = 'primary', loading = false, disabled = false, shimmer, style }) => {
  const { palette } = useTheme();
  const { isReduceMotionActive } = useMotion();
  const scale = useSharedValue(1);
  const shimmerProgress = useSharedValue(-1);
  const [btnWidth, setBtnWidth] = useState(0);

  const isPrimary = variant === 'primary';
  const isOutline = variant === 'outline';
  const enableShimmer = (shimmer ?? isPrimary) && isPrimary && !isReduceMotionActive && !disabled && !loading;

  useEffect(() => {
    if (!enableShimmer || btnWidth <= 0) {
      cancelAnimation(shimmerProgress);
      shimmerProgress.value = -1;
      return;
    }
    shimmerProgress.value = -1;
    shimmerProgress.value = withRepeat(
      withSequence(
        withTiming(1.35, { duration: 1200, easing: Easing.inOut(Easing.cubic) }),
        withDelay(3000, withTiming(-1, { duration: 0 })),
      ),
      -1,
      false,
    );
    return () => cancelAnimation(shimmerProgress);
  }, [enableShimmer, btnWidth, shimmerProgress]);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  const sheenWidth = Math.max(56, Math.round(btnWidth * 0.34));
  const shimmerStyle = useAnimatedStyle(() => {
    'worklet';
    const travel = btnWidth + sheenWidth;
    return {
      transform: [{ translateX: shimmerProgress.value * travel }],
    };
  });

  const handleLayout = (e: LayoutChangeEvent) => {
    const w = e.nativeEvent.layout.width;
    if (w > 0 && Math.abs(w - btnWidth) > 1) {
      setBtnWidth(w);
    }
  };

  return (
    <AnimatedPressable
      onPress={onPress}
      disabled={disabled || loading}
      accessibilityRole="button"
      onLayout={handleLayout}
      onPressIn={() => {
        if (!isReduceMotionActive) scale.value = withSpring(0.97, { damping: 18, stiffness: 350 });
      }}
      onPressOut={() => {
        if (!isReduceMotionActive) scale.value = withSpring(1, { damping: 18, stiffness: 350 });
      }}
      style={[
        styles.button,
        {
          backgroundColor: isPrimary ? palette.accent : 'transparent',
          borderColor: isOutline ? palette.borderStrong : 'transparent',
          borderWidth: isOutline ? 1.5 : 0,
          opacity: disabled || loading ? 0.5 : 1,
        },
        animatedStyle,
        style,
      ]}
    >
      {enableShimmer && btnWidth > 0 ? (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.shimmerBand,
            { width: sheenWidth },
            shimmerStyle,
          ]}
        >
          <Svg width={sheenWidth} height="100%" viewBox="0 0 100 100" preserveAspectRatio="none">
            <Defs>
              <LinearGradient id="selvaBtnSheen" x1="0" y1="0" x2="1" y2="0.25">
                <Stop offset="0" stopColor="#FFFFFF" stopOpacity="0" />
                <Stop offset="0.5" stopColor="#FFFFFF" stopOpacity="0.32" />
                <Stop offset="1" stopColor="#FFFFFF" stopOpacity="0" />
              </LinearGradient>
            </Defs>
            <Rect x="0" y="0" width="100" height="100" fill="url(#selvaBtnSheen)" />
          </Svg>
        </Animated.View>
      ) : null}

      {loading ? (
        <ActivityIndicator color={isPrimary ? palette.accentText : palette.textPrimary} />
      ) : (
        <Text
          style={[
            typography.bodyMedium,
            { fontWeight: '700', color: isPrimary ? palette.accentText : palette.textPrimary },
          ]}
        >
          {title}
        </Text>
      )}
    </AnimatedPressable>
  );
};

export interface SegmentedTabOption {
  key: string;
  label: string;
  badgeCount?: number;
}

export const SegmentedTabs: React.FC<{
  options: SegmentedTabOption[];
  activeKey: string;
  onSelect: (key: string) => void;
  style?: ViewStyle;
}> = ({ options, activeKey, onSelect, style }) => {
  const { palette } = useTheme();
  const { isReduceMotionActive } = useMotion();
  const [containerWidth, setContainerWidth] = useState(0);
  const translateX = useSharedValue(0);

  const count = Math.max(1, options.length);
  const activeIndex = Math.max(0, options.findIndex((opt) => opt.key === activeKey));
  const innerPad = 4;
  const tabWidth = containerWidth > innerPad * 2 ? (containerWidth - innerPad * 2) / count : 0;

  useEffect(() => {
    if (tabWidth <= 0) return;
    const target = activeIndex * tabWidth;
    if (isReduceMotionActive) {
      translateX.value = target;
    } else {
      translateX.value = withSpring(target, { damping: 20, stiffness: 260 });
    }
  }, [activeIndex, tabWidth, isReduceMotionActive, translateX]);

  const indicatorStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: translateX.value }],
  }));

  const handleLayout = (e: LayoutChangeEvent) => {
    const w = e.nativeEvent.layout.width;
    if (w > 0 && Math.abs(w - containerWidth) > 1) {
      setContainerWidth(w);
    }
  };

  return (
    <View
      onLayout={handleLayout}
      style={[
        styles.segmentedOuter,
        {
          backgroundColor: palette.surfaceMuted,
          borderColor: palette.border,
          padding: innerPad,
        },
        style,
      ]}
    >
      {containerWidth > 0 && tabWidth > 0 ? (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.segmentedPill,
            {
              width: tabWidth,
              top: innerPad,
              bottom: innerPad,
              left: innerPad,
              backgroundColor: palette.surfaceElevated,
              borderColor: palette.motionStroke,
            },
            indicatorStyle,
          ]}
        />
      ) : null}
      {options.map((opt) => {
        const active = opt.key === activeKey;
        return (
          <Pressable
            key={opt.key}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            onPress={() => onSelect(opt.key)}
            style={styles.segmentedTab}
          >
            <Text
              numberOfLines={1}
              style={[
                typography.caption,
                {
                  color: active ? palette.textPrimary : palette.textSecondary,
                  fontWeight: active ? '700' : '600',
                },
              ]}
            >
              {opt.label}
            </Text>
            {opt.badgeCount && opt.badgeCount > 0 ? (
              <View style={[styles.segmentedBadge, { backgroundColor: palette.accent }]}>
                <Text style={[styles.segmentedBadgeText, { color: palette.accentText }]}>{opt.badgeCount}</Text>
              </View>
            ) : null}
          </Pressable>
        );
      })}
    </View>
  );
};

export const AnimatedProgressBar: React.FC<{
  progress: number; // 0 to 100
  height?: number;
  color?: string;
  trackColor?: string;
}> = ({ progress, height = 8, color, trackColor }) => {
  const { palette } = useTheme();
  const { isReduceMotionActive } = useMotion();
  const clamped = Math.max(0, Math.min(100, progress));
  const widthPct = useSharedValue(isReduceMotionActive ? clamped : 0);

  useEffect(() => {
    widthPct.value = isReduceMotionActive
      ? clamped
      : withTiming(clamped, { duration: 480, easing: Easing.out(Easing.cubic) });
  }, [clamped, isReduceMotionActive, widthPct]);

  const fillStyle = useAnimatedStyle(() => ({
    width: `${widthPct.value}%`,
  }));

  return (
    <View
      style={[
        styles.progressTrack,
        { height, backgroundColor: trackColor ?? palette.surfaceMuted },
      ]}
    >
      <Animated.View
        style={[
          styles.progressFill,
          { height, backgroundColor: color ?? palette.accent },
          fillStyle,
        ]}
      />
    </View>
  );
};

export const ActionGridTile: React.FC<{
  label: string;
  iconText?: string;
  iconName?: AppIconName;
  onPress: () => void;
  accent?: boolean;
}> = ({ label, iconText, iconName, onPress, accent = false }) => {
  const { palette } = useTheme();
  const iconColor = accent ? palette.accentText : palette.activeNavTint;
  return (
    <AppCard glass onPress={onPress} style={styles.gridTile}>
      <View
        style={[
          styles.tileIconWrap,
          {
            backgroundColor: accent ? palette.accent : palette.accentSoft,
            borderColor: accent ? palette.accent : palette.motionStroke,
          },
        ]}
      >
        {iconName ? (
          <AppIcon name={iconName} color={iconColor} size={20} strokeWidth={2} />
        ) : (
          <Text style={{ fontSize: 18, color: iconColor, fontWeight: '700' }}>
            {iconText ?? '•'}
          </Text>
        )}
      </View>
      <Text
        style={[typography.caption, { color: palette.textPrimary, textAlign: 'center', fontWeight: '600' }]}
        numberOfLines={2}
      >
        {label}
      </Text>
    </AppCard>
  );
};

export const ManagementRow: React.FC<{
  label: string;
  subtitle?: string;
  iconText?: string;
  iconName?: AppIconName;
  onPress: () => void;
}> = ({ label, subtitle, iconText, iconName, onPress }) => {
  const { palette } = useTheme();
  return (
    <AppCard glass onPress={onPress} style={styles.mgmtRow}>
      <View
        style={[
          styles.mgmtIconWrap,
          { backgroundColor: palette.accentSoft, borderColor: palette.motionStroke },
        ]}
      >
        {iconName ? (
          <AppIcon name={iconName} color={palette.activeNavTint} size={18} strokeWidth={2} />
        ) : (
          <Text style={{ fontSize: 14, color: palette.activeNavTint, fontWeight: '700' }}>
            {iconText ?? '•'}
          </Text>
        )}
      </View>
      <View style={{ flex: 1 }}>
        <Text style={[typography.bodyMedium, { color: palette.textPrimary, fontWeight: '600' }]}>{label}</Text>
        {subtitle ? (
          <Text style={[typography.caption, { color: palette.textSecondary }]} numberOfLines={1}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      <AppIcon name="chevron-right" color={palette.textSecondary} size={18} strokeWidth={2.2} />
    </AppCard>
  );
};

export const BrandHeader: React.FC<{
  subtitle?: string;
  rightElement?: React.ReactNode;
}> = ({ subtitle = 'Mathematics & Science', rightElement }) => {
  const { palette } = useTheme();
  return (
    <View style={styles.brandHeader}>
      <View style={[styles.brandCrest, { backgroundColor: palette.accentSoft, borderColor: palette.motionStroke }]}>
        <Svg width="22" height="22" viewBox="0 0 24 24" fill="none">
          <Path
            d="M4 6.5C4 5.67 4.67 5 5.5 5H10C11.1 5 12 5.9 12 7V19C12 18.17 11.33 17.5 10.5 17.5H5.5C4.67 17.5 4 16.83 4 16V6.5Z"
            stroke={palette.activeNavTint}
            strokeWidth="2"
            strokeLinejoin="round"
          />
          <Path
            d="M20 6.5C20 5.67 19.33 5 18.5 5H14C12.9 5 12 5.9 12 7V19C12 18.17 12.67 17.5 13.5 17.5H18.5C19.33 17.5 20 16.83 20 16V6.5Z"
            stroke={palette.textPrimary}
            strokeWidth="2"
            strokeLinejoin="round"
          />
        </Svg>
      </View>
      <View style={{ flex: 1 }}>
        <Text style={[typography.h3, { color: palette.textPrimary, fontWeight: '800' }]}>
          Selva Education Centre
        </Text>
        <Text style={[typography.caption, { color: palette.textSecondary }]}>{subtitle}</Text>
      </View>
      {rightElement}
    </View>
  );
};

export const AppInput: React.FC<
  TextInputProps & {
    label?: string;
    error?: string;
    leftIcon?: AppIconName;
  }
> = ({ label, error, leftIcon, style, onFocus, onBlur, ...rest }) => {
  const { palette } = useTheme();
  const [focused, setFocused] = useState(false);

  const borderColor = error ? palette.danger : focused ? palette.accent : palette.border;
  const bgColor = focused ? palette.surfaceElevated : palette.surface;

  return (
    <View style={styles.inputGroup}>
      {label ? <Text style={[typography.caption, { color: palette.textSecondary, marginBottom: 6 }]}>{label}</Text> : null}
      <View
        style={[
          styles.inputWrap,
          {
            backgroundColor: bgColor,
            borderColor,
            borderWidth: focused ? 1.5 : 1,
          },
        ]}
      >
        {leftIcon ? (
          <View style={styles.inputIconLeft}>
            <AppIcon name={leftIcon} color={focused ? palette.accent : palette.textSecondary} size={18} strokeWidth={2} />
          </View>
        ) : null}
        <TextInput
          placeholderTextColor={palette.textSecondary}
          onFocus={(e) => {
            setFocused(true);
            onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            onBlur?.(e);
          }}
          style={[
            styles.input,
            {
              color: palette.textPrimary,
              paddingLeft: leftIcon ? 0 : spacing.md,
            },
            style,
          ]}
          {...rest}
        />
      </View>
      {error ? <Text style={[typography.caption, { color: palette.danger, marginTop: 4 }]}>{error}</Text> : null}
    </View>
  );
};

export const AppBadge: React.FC<{ label: string; inverted?: boolean }> = ({ label, inverted = false }) => {
  const { palette } = useTheme();
  return (
    <View
      style={[
        styles.badge,
        {
          backgroundColor: inverted ? palette.badgeBg : palette.surfaceMuted,
          borderColor: inverted ? palette.badgeBg : palette.border,
        },
      ]}
    >
      <Text
        style={[
          typography.overline,
          { color: inverted ? palette.badgeText : palette.textPrimary },
        ]}
      >
        {label}
      </Text>
    </View>
  );
};

export const FadeInSection: React.FC<{
  children: React.ReactNode;
  delay?: number;
  style?: ViewStyle;
}> = ({ children, delay = 0, style }) => {
  const { isReduceMotionActive } = useMotion();
  const opacity = useSharedValue(isReduceMotionActive ? 1 : 0);
  const translateY = useSharedValue(isReduceMotionActive ? 0 : 10);

  useEffect(() => {
    if (isReduceMotionActive) {
      opacity.value = 1;
      translateY.value = 0;
      return;
    }
    const timer = setTimeout(() => {
      opacity.value = withTiming(1, { duration: 260, easing: Easing.out(Easing.cubic) });
      translateY.value = withTiming(0, { duration: 260, easing: Easing.out(Easing.cubic) });
    }, delay);
    return () => clearTimeout(timer);
  }, [delay, isReduceMotionActive, opacity, translateY]);

  const animStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ translateY: translateY.value }],
  }));

  return <Animated.View style={[animStyle, style]}>{children}</Animated.View>;
};

export const SkeletonBox: React.FC<{
  width?: number | `${number}%`;
  height?: number;
  borderRadius?: number;
  style?: ViewStyle;
}> = ({ width = '100%', height = 18, borderRadius = radii.md, style }) => {
  const { palette } = useTheme();
  const { isReduceMotionActive } = useMotion();
  const pulse = useSharedValue(0.55);

  useEffect(() => {
    if (isReduceMotionActive) {
      pulse.value = 0.65;
      return;
    }
    pulse.value = withRepeat(withTiming(1, { duration: 950, easing: Easing.inOut(Easing.sin) }), -1, true);
    return () => cancelAnimation(pulse);
  }, [isReduceMotionActive, pulse]);

  const animStyle = useAnimatedStyle(() => ({
    opacity: pulse.value,
  }));

  return (
    <Animated.View
      style={[
        {
          width,
          height,
          borderRadius,
          backgroundColor: palette.accentSoft,
        },
        animStyle,
        style,
      ]}
    />
  );
};

export const SkeletonCard: React.FC<{ style?: ViewStyle }> = ({ style }) => (
  <AppCard glass style={style ? { gap: spacing.sm, ...style } : { gap: spacing.sm }}>
    <SkeletonBox width="32%" height={18} borderRadius={radii.pill} />
    <SkeletonBox width="78%" height={20} borderRadius={radii.sm} />
    <SkeletonBox width="54%" height={14} borderRadius={radii.sm} />
  </AppCard>
);

export const StateNotice: React.FC<{
  title: string;
  subtitle?: string;
  actionLabel?: string;
  onAction?: () => void;
  isError?: boolean;
}> = ({ title, subtitle, actionLabel, onAction, isError }) => {
  const { palette } = useTheme();
  return (
    <AppCard glass style={styles.stateBox}>
      <Text style={[typography.h3, { color: isError ? palette.danger : palette.textPrimary, textAlign: 'center' }]}>
        {title}
      </Text>
      {subtitle ? (
        <Text style={[typography.body, { color: palette.textSecondary, textAlign: 'center', marginTop: 6 }]}>
          {subtitle}
        </Text>
      ) : null}
      {actionLabel && onAction ? (
        <AppButton title={actionLabel} onPress={onAction} variant="outline" style={{ marginTop: spacing.md }} />
      ) : null}
    </AppCard>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scrollContent: { padding: spacing.lg, paddingBottom: spacing.xxl, gap: spacing.md },
  flexContent: { flex: 1, padding: spacing.lg },
  card: {
    borderWidth: 1,
    borderRadius: radii.lg,
    padding: spacing.lg,
    overflow: 'hidden',
  },
  cardShadowSoft: {
    shadowColor: '#0F172A',
    shadowOpacity: 0.05,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 3 },
    elevation: 2,
  },
  cardGlowLight: {
    shadowColor: '#0F172A',
    shadowOpacity: 0.10,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 3,
  },
  cardGlowDark: {
    shadowColor: '#000000',
    shadowOpacity: 0.28,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 4,
  },
  specularHairline: {
    position: 'absolute',
    top: 0,
    left: 16,
    right: 16,
    height: 1,
    borderRadius: 1,
  },
  button: {
    minHeight: touchTarget.minHeight,
    borderRadius: radii.md,
    paddingHorizontal: spacing.lg,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  shimmerBand: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
  },
  segmentedOuter: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: radii.md,
    borderWidth: 1,
    position: 'relative',
  },
  segmentedPill: {
    position: 'absolute',
    borderRadius: radii.sm + 2,
    borderWidth: 1,
    shadowColor: '#0F172A',
    shadowOpacity: 0.08,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  segmentedTab: {
    flex: 1,
    minHeight: 38,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: spacing.sm,
    zIndex: 1,
  },
  segmentedBadge: {
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    paddingHorizontal: 5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentedBadgeText: {
    fontSize: 10,
    color: '#FFFFFF',
    fontWeight: '800',
  },
  progressTrack: {
    width: '100%',
    borderRadius: radii.pill,
    overflow: 'hidden',
  },
  progressFill: {
    borderRadius: radii.pill,
  },
  gridTile: {
    flexBasis: '30%',
    flexGrow: 1,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.sm,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minHeight: 96,
  },
  tileIconWrap: {
    width: 42,
    height: 42,
    borderRadius: radii.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mgmtRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: 14,
    paddingHorizontal: spacing.md,
  },
  mgmtIconWrap: {
    width: 38,
    height: 38,
    borderRadius: radii.sm + 2,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    marginBottom: spacing.xs,
  },
  brandCrest: {
    width: 42,
    height: 42,
    borderRadius: radii.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  inputGroup: { marginBottom: spacing.md },
  inputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: radii.md,
    minHeight: touchTarget.minHeight,
  },
  inputIconLeft: {
    paddingLeft: spacing.md,
    paddingRight: spacing.xs,
  },
  input: {
    flex: 1,
    minHeight: touchTarget.minHeight,
    paddingRight: spacing.md,
    fontSize: 15,
  },
  badge: {
    alignSelf: 'flex-start',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radii.pill,
    borderWidth: 1,
  },
  stateBox: {
    alignItems: 'center',
    paddingVertical: spacing.xl,
  },
});
