import React, { useEffect } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, {
  Easing,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useTheme } from '../../theme/ThemeContext';
import { useMotion } from '../../theme/MotionContext';
import { NavIcon, ROUTE_ICON_MAP } from '../icons/NavIcons';

/**
 * Selva bottom navigation bar (matches reference design):
 *  - Floating rounded bar on elevated surface
 *  - Active tab shown as a filled pill (Orange on Orange/Black themes, Ink on White theme)
 *  - Smooth pill fade/scale on tab change, instant under Reduce Motion
 */
export const SelvaTabBar: React.FC<BottomTabBarProps> = ({ state, descriptors, navigation }) => {
  const { palette } = useTheme();
  const insets = useSafeAreaInsets();

  return (
    <View
      style={[
        styles.outer,
        {
          backgroundColor: palette.surfaceElevated,
          borderTopColor: palette.border,
          paddingBottom: Math.max(insets.bottom, 8),
        },
      ]}
    >
      <View style={styles.row}>
        {state.routes.map((route, index) => {
          const { options } = descriptors[route.key];
          const label =
            typeof options.tabBarLabel === 'string'
              ? options.tabBarLabel
              : (options.title ?? route.name);
          const focused = state.index === index;

          const onPress = () => {
            const event = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
            if (!focused && !event.defaultPrevented) {
              navigation.navigate(route.name, route.params);
            }
          };

          const onLongPress = () => {
            navigation.emit({ type: 'tabLongPress', target: route.key });
          };

          return (
            <TabItem
              key={route.key}
              label={label}
              iconName={ROUTE_ICON_MAP[route.name] ?? 'home'}
              focused={focused}
              badgeCount={typeof options.tabBarBadge === 'number' ? options.tabBarBadge : undefined}
              onPress={onPress}
              onLongPress={onLongPress}
            />
          );
        })}
      </View>
    </View>
  );
};

const TabItem: React.FC<{
  label: string;
  iconName: (typeof ROUTE_ICON_MAP)[string];
  focused: boolean;
  badgeCount?: number;
  onPress: () => void;
  onLongPress: () => void;
}> = ({ label, iconName, focused, badgeCount, onPress, onLongPress }) => {
  const { palette } = useTheme();
  const { isReduceMotionActive } = useMotion();
  const progress = useSharedValue(focused ? 1 : 0);

  useEffect(() => {
    progress.value = isReduceMotionActive
      ? focused ? 1 : 0
      : withTiming(focused ? 1 : 0, { duration: 240, easing: Easing.out(Easing.cubic) });
  }, [focused, isReduceMotionActive, progress]);

  // Teal Design System pill colours
  const pillColor = palette.accent;
  const activeContent = palette.accentText;
  const inactiveContent = palette.textSecondary;

  const pillStyle = useAnimatedStyle(() => ({
    opacity: progress.value,
    transform: [{ scale: interpolate(progress.value, [0, 1], [0.82, 1]) }],
  }));

  const contentColor = focused ? activeContent : inactiveContent;

  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      accessibilityRole="tab"
      accessibilityState={{ selected: focused }}
      accessibilityLabel={label}
      style={styles.item}
    >
      <Animated.View
        pointerEvents="none"
        style={[styles.pill, { backgroundColor: pillColor }, pillStyle]}
      />
      <View>
        <NavIcon name={iconName} color={contentColor} size={22} strokeWidth={focused ? 2.2 : 1.9} />
        {badgeCount && badgeCount > 0 ? (
          <View style={[styles.badgeDot, { backgroundColor: palette.accent, borderColor: palette.surfaceElevated }]}>
            <Text style={styles.badgeText}>{badgeCount > 9 ? '9+' : badgeCount}</Text>
          </View>
        ) : null}
      </View>
      <Text
        numberOfLines={1}
        style={[
          styles.label,
          { color: contentColor, fontWeight: focused ? '700' : '500' },
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );
};

const styles = StyleSheet.create({
  outer: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 8,
    paddingHorizontal: 8,
    elevation: 12,
    shadowColor: '#000',
    shadowOpacity: 0.08,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: -2 },
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  item: {
    flex: 1,
    minHeight: 56,
    marginHorizontal: 3,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    borderRadius: 18,
  },
  pill: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    borderRadius: 18,
  },
  label: {
    fontSize: 11,
    lineHeight: 15,
  },
  badgeDot: {
    position: 'absolute',
    top: -4,
    right: -8,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    borderWidth: 1.5,
    paddingHorizontal: 3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: {
    color: '#FFFFFF',
    fontSize: 9,
    fontWeight: '800',
    lineHeight: 11,
  },
});
