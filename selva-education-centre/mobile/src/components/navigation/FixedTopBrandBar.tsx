import React, { createContext, useContext, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { useTheme } from '../../theme/ThemeContext';
import { useAuthStore } from '../../store/authStore';
import { UserAvatar } from '../ui/UserAvatar';
import { RoleNavigationDrawer } from './RoleNavigationDrawer';

export const FixedHeaderContext = createContext<boolean>(false);

export function useHasFixedHeader(): boolean {
  return useContext(FixedHeaderContext);
}

export const FixedTopBrandBar: React.FC<{
  navigation: any;
  subtitle?: string;
  unreadCount?: number;
  notificationRoute?: string;
  activeRouteName?: string;
}> = ({
  navigation,
  subtitle = 'Mathematics & Science',
  unreadCount = 0,
  notificationRoute = 'Notifications',
  activeRouteName,
}) => {
  const { palette } = useTheme();
  const user = useAuthStore((s) => s.user);
  const [drawerOpen, setDrawerOpen] = useState(false);

  const openMenu = () => {
    setDrawerOpen(true);
  };

  const openNotifications = () => {
    navigation?.navigate?.(notificationRoute);
  };

  const openProfile = () => {
    navigation?.navigate?.('Profile');
  };

  return (
    <SafeAreaView
      edges={['top', 'left', 'right']}
      style={[
        styles.safeBar,
        {
          backgroundColor: palette.background,
          borderBottomColor: palette.divider,
        },
      ]}
    >
      <View style={styles.barRow}>
        {/* Left: Hamburger Menu | Divider | Crimson Book+Flame Emblem | Brand Text */}
        <View style={styles.leftCluster}>
          <Pressable
            onPress={openMenu}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Open menu and settings"
            style={({ pressed }) => [styles.menuBtn, { opacity: pressed ? 0.65 : 1 }]}
          >
            <Svg width={21} height={21} viewBox="0 0 24 24" fill="none">
              <Path
                d="M4 7H20M4 12H20M4 17H20"
                stroke={palette.textPrimary}
                strokeWidth={2.1}
                strokeLinecap="round"
              />
            </Svg>
          </Pressable>

          <View style={[styles.vDivider, { backgroundColor: palette.divider }]} />

          {/* Crimson Open-Book + Flame Emblem */}
          <View style={styles.logoWrap}>
            <Svg width={26} height={26} viewBox="0 0 28 28" fill="none">
              {/* Flame */}
              <Path
                d="M14 2.5C14 2.5 16.8 5.6 16.8 8.1C16.8 9.7 15.55 11 14 11C12.45 11 11.2 9.7 11.2 8.1C11.2 5.6 14 2.5 14 2.5Z"
                fill={palette.textPrimary}
              />
              {/* Left crimson wing/page */}
              <Path
                d="M3.5 10.2C7.4 10.2 11.2 12.1 13.3 15.2V24.2C10.9 21.8 7.3 20.6 3.5 20.6V10.2Z"
                fill={palette.accent}
              />
              {/* Right crimson wing/page */}
              <Path
                d="M24.5 10.2C20.6 10.2 16.8 12.1 14.7 15.2V24.2C17.1 21.8 20.7 20.6 24.5 20.6V10.2Z"
                fill={palette.accent}
              />
            </Svg>
          </View>

          <View style={styles.titleBlock}>
            <Text style={[styles.brandTitle, { color: palette.textPrimary }]} numberOfLines={1}>
              Selva Education Centre
            </Text>
            <Text style={[styles.brandSubtitle, { color: palette.textSecondary }]} numberOfLines={1}>
              {subtitle}
            </Text>
          </View>
        </View>

        {/* Right: Notification Bell with Crimson Badge + Profile Avatar with Crimson Ring */}
        <View style={styles.rightCluster}>
          <Pressable
            onPress={openNotifications}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Notifications"
            style={({ pressed }) => [styles.bellBtn, { opacity: pressed ? 0.65 : 1 }]}
          >
            <Svg width={22} height={22} viewBox="0 0 24 24" fill="none">
              <Path
                d="M18 8.5C18 5.19 15.31 2.5 12 2.5C8.69 2.5 6 5.19 6 8.5C6 14 3.5 16 3.5 16H20.5C20.5 16 18 14 18 8.5Z"
                stroke={palette.textPrimary}
                strokeWidth={1.9}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <Path
                d="M13.73 19.5C13.55 19.81 13.3 20.06 12.99 20.24C12.69 20.41 12.35 20.5 12 20.5C11.65 20.5 11.31 20.41 11.01 20.24C10.7 20.06 10.45 19.81 10.27 19.5"
                stroke={palette.textPrimary}
                strokeWidth={1.9}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </Svg>
            {unreadCount > 0 ? (
              <View
                style={[
                  styles.unreadBadge,
                  { backgroundColor: palette.accent, borderColor: palette.background },
                ]}
              >
                <Text style={styles.unreadBadgeText}>
                  {unreadCount > 9 ? '9+' : unreadCount}
                </Text>
              </View>
            ) : null}
          </Pressable>

          <Pressable
            onPress={openProfile}
            hitSlop={6}
            accessibilityRole="button"
            accessibilityLabel="Open profile"
            style={({ pressed }) => [{ opacity: pressed ? 0.78 : 1 }]}
          >
            <UserAvatar
              uri={user?.profileImageUrl}
              role={user?.role ?? 'STUDENT'}
              size={38}
              borderColor={palette.accent}
            />
          </Pressable>
        </View>
      </View>
      <RoleNavigationDrawer
        visible={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        navigation={navigation}
        activeRouteName={activeRouteName}
      />
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeBar: {
    borderBottomWidth: 1,
    zIndex: 20,
  },
  barRow: {
    minHeight: 56,
    paddingHorizontal: 14,
    paddingVertical: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  leftCluster: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    minWidth: 0,
  },
  menuBtn: {
    width: 34,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  vDivider: {
    width: 1,
    height: 22,
    marginHorizontal: 8,
  },
  logoWrap: {
    width: 28,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 8,
  },
  titleBlock: {
    flex: 1,
    minWidth: 0,
  },
  brandTitle: {
    fontSize: 15,
    fontWeight: '800',
    letterSpacing: -0.2,
    lineHeight: 19,
  },
  brandSubtitle: {
    fontSize: 11.5,
    fontWeight: '500',
    lineHeight: 15,
  },
  rightCluster: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flexShrink: 0,
  },
  bellBtn: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  unreadBadge: {
    position: 'absolute',
    top: 1,
    right: 0,
    minWidth: 17,
    height: 17,
    borderRadius: 9,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 3,
  },
  unreadBadgeText: {
    color: '#FFFFFF',
    fontSize: 9.5,
    fontWeight: '800',
  },
});
