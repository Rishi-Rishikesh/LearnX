import React, { useState } from 'react';
import { Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import Svg, { Circle, Path } from 'react-native-svg';
import { useTheme } from '../../theme/ThemeContext';
import { radii, spacing, typography } from '../../theme/tokens';
import { AppButton, AppCard, AppInput, ScreenContainer, SegmentedTabs } from '../../components/ui/Primitives';
import { UserAvatar } from '../../components/ui/UserAvatar';
import { AppIcon } from '../../components/icons/NavIcons';
import { AnimatedBackground } from '../../components/motion/AnimatedBackground';
import { usePreferencesStore } from '../../store/preferencesStore';
import { useAuthStore } from '../../store/authStore';
import { operationsApi } from '../../api/endpoints';
import { pickLocalized } from '../../i18n';
import { apiClient } from '../../api/client';

export const SettingsScreen: React.FC<{ navigation?: any }> = ({ navigation }) => {
  const { t } = useTranslation();
  const { palette } = useTheme();
  const prefs = usePreferencesStore();
  const user = useAuthStore((s) => s.user);
  const signOut = useAuthStore((s) => s.signOut);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [pwdMessage, setPwdMessage] = useState<string | null>(null);

  const { data: institution } = useQuery({
    queryKey: ['institution-settings'],
    queryFn: operationsApi.getInstitutionSettings,
  });

  const handleLanguageChange = async (lang: 'EN' | 'TA') => {
    prefs.setLanguage(lang);
    try {
      await operationsApi.updateUserLanguage(lang);
    } catch {
      // Local change persisted even offline
    }
  };

  const handlePasswordChange = async () => {
    if (!currentPassword || newPassword.length < 8) {
      setPwdMessage('Enter current password and at least 8 characters for new password.');
      return;
    }
    try {
      await apiClient.post('/auth/change-password', { currentPassword, newPassword });
      setCurrentPassword('');
      setNewPassword('');
      setPwdMessage('Password updated successfully.');
    } catch {
      setPwdMessage('Failed to update password.');
    }
  };

  return (
    <ScreenContainer>
      <Text style={[typography.h1, { color: palette.textPrimary }]}>{t('settings.title')}</Text>

      {/* Profile Summary Card — clickable to open role-specific Profile screen */}
      <AppCard
        glass
        onPress={navigation ? () => navigation.navigate('Profile') : undefined}
        style={styles.profileCard}
      >
        <UserAvatar uri={user?.profileImageUrl} role={user?.role} size={52} />
        <View style={{ flex: 1 }}>
          <Text style={[typography.h3, { color: palette.textPrimary, fontWeight: '700' }]}>
            {user?.fullName}
          </Text>
          <Text style={[typography.caption, { color: palette.textSecondary, marginTop: 2 }]}>
            {user?.student?.grade?.nameEn ? `${user.student.grade.nameEn} • ` : ''}
            {user?.role === 'STUDENT' ? 'Student' : user?.role === 'TEACHER' ? 'Teacher' : 'Academy Admin'}
          </Text>
        </View>
        <Text style={{ fontSize: 20, color: palette.textSecondary, fontWeight: '600' }}>›</Text>
      </AppCard>

      {/* Language / மொழி Switch */}
      <AppCard glass>
        <Text style={[typography.h3, { color: palette.textPrimary, marginBottom: spacing.md }]}>
          {t('settings.language')} / மொழி
        </Text>
        <SegmentedTabs
          options={[
            { key: 'EN', label: t('common.english') },
            { key: 'TA', label: t('common.tamil') },
          ]}
          activeKey={prefs.language}
          onSelect={(key) => handleLanguageChange(key as 'EN' | 'TA')}
        />
      </AppCard>

      {/* Appearance & Theme Selector (White / Black / Orange / Teal) */}
      <AppCard glass>
        <View style={styles.sectionHeaderRow}>
          <View style={[styles.sectionIconBadge, { backgroundColor: palette.accentSoft, borderColor: palette.motionStroke }]}>
            <AppIcon name="sparkles" size={16} color={palette.accent} strokeWidth={2} />
          </View>
          <Text style={[typography.h3, { color: palette.textPrimary }]}>
            {t('settings.appearance')}
          </Text>
        </View>

        {/* 4 Visual Theme Cards with Mini 3D Fluid Wave & Orb Previews */}
        <View style={styles.themeGrid}>
          {(
            [
              {
                key: 'white',
                label: 'White',
                icon: 'sun' as const,
                bg: '#FFFFFF',
                wave1: 'rgba(203,213,225,0.65)',
                wave2: 'rgba(148,163,184,0.35)',
                orb: 'rgba(226,232,240,0.85)',
                text: '#111827',
                sub: '',
              },
              {
                key: 'black',
                label: 'Black',
                icon: 'moon' as const,
                bg: '#111827',
                wave1: 'rgba(249,115,22,0.40)',
                wave2: 'rgba(251,191,36,0.28)',
                orb: 'rgba(249,115,22,0.32)',
                text: '#F9FAFB',
                sub: '',
              },
              {
                key: 'orange',
                label: 'Orange',
                icon: 'flame' as const,
                bg: '#FFF7ED',
                wave1: 'rgba(249,115,22,0.55)',
                wave2: 'rgba(251,146,60,0.40)',
                orb: 'rgba(249,115,22,0.28)',
                text: '#9A3412',
                sub: '',
              },
              {
                key: 'teal',
                label: 'Teal',
                icon: 'droplet' as const,
                bg: '#0F766E',
                wave1: 'rgba(45,212,191,0.48)',
                wave2: 'rgba(20,184,166,0.35)',
                orb: 'rgba(153,246,228,0.42)',
                text: '#FFFFFF',
                sub: 'Recommended',
              },
            ] as const
          ).map((item) => {
            const active =
              prefs.themeMode === item.key ||
              (item.key === 'white' && prefs.themeMode === 'light') ||
              (item.key === 'black' && prefs.themeMode === 'dark');
            return (
              <Pressable
                key={item.key}
                onPress={() => prefs.setThemeMode(item.key)}
                style={[
                  styles.themeTile,
                  {
                    backgroundColor: item.bg,
                    borderColor: active ? palette.accent : palette.border,
                    borderWidth: active ? 2.5 : 1,
                  },
                ]}
              >
                <View pointerEvents="none" style={StyleSheet.absoluteFill}>
                  <Svg width="100%" height="100%" viewBox="0 0 88 92" preserveAspectRatio="xMidYMid slice">
                    <Path d="M-4 58 C 22 36, 54 78, 92 44 L 92 96 L -4 96 Z" fill={item.wave1} />
                    <Path d="M-4 72 C 28 52, 60 86, 92 64 L 92 96 L -4 96 Z" fill={item.wave2} />
                    <Circle cx="20" cy="20" r="10" fill={item.orb} />
                    <Circle cx="72" cy="28" r="6" fill={item.orb} />
                  </Svg>
                </View>

                {active ? (
                  <View style={[styles.checkBadge, { backgroundColor: palette.accent }]}>
                    <Text style={{ fontSize: 10, color: palette.accentText, fontWeight: '800' }}>✓</Text>
                  </View>
                ) : null}
                <View style={styles.themeIconWrap}>
                  <AppIcon name={item.icon} size={18} color={item.text} strokeWidth={2.2} />
                </View>
                <Text style={[typography.caption, { color: item.text, fontWeight: '700' }]}>{item.label}</Text>
                {item.sub ? (
                  <View style={styles.recPill}>
                    <Text style={styles.recPillText} numberOfLines={1}>
                      {item.sub}
                    </Text>
                  </View>
                ) : null}
              </Pressable>
            );
          })}
        </View>

        {/* Follow Device Settings option */}
        <Pressable
          onPress={() => prefs.setThemeMode('system')}
          style={[
            styles.systemChip,
            {
              backgroundColor: prefs.themeMode === 'system' ? palette.accentSoft : palette.surface,
              borderColor: prefs.themeMode === 'system' ? palette.accent : palette.border,
            },
          ]}
        >
          <Text style={[typography.caption, { color: palette.textPrimary, fontWeight: '600' }]}>
            {t('settings.systemMode')}
          </Text>
          {prefs.themeMode === 'system' ? (
            <Text style={[typography.caption, { color: palette.accent, fontWeight: '700' }]}>✓ Active</Text>
          ) : null}
        </Pressable>

        {/* Live 3D Fluid Background Preview (Style D) */}
        <View style={[styles.previewFrame, { borderColor: palette.border, marginTop: spacing.md }]}>
          <AnimatedBackground />
          <View style={[styles.previewOverlay, { backgroundColor: palette.surfaceGlass, borderColor: palette.border }]}>
            <View style={{ flex: 1 }}>
              <Text style={[typography.overline, { color: palette.accent }]}>
                3D FLUID SHAPES (STYLE D)
              </Text>
              <Text style={[typography.bodyMedium, { color: palette.textPrimary, fontWeight: '700', marginTop: 2 }]}>
                Flowing Ribbons & Glass Orbs
              </Text>
              <Text style={[typography.caption, { color: palette.textSecondary }]}>
                {prefs.reduceMotion
                  ? 'Reduce Motion Active'
                  : !prefs.animatedBackground
                    ? 'Static Background'
                    : `Intensity: ${prefs.animationIntensity.toUpperCase()}`}
              </Text>
            </View>
            <View style={[styles.previewPill, { backgroundColor: palette.accent }]}>
              <Text style={[typography.overline, { color: palette.accentText }]}>
                {palette.name.toUpperCase()}
              </Text>
            </View>
          </View>
        </View>
      </AppCard>

      {/* Motion & Animation Settings */}
      <AppCard glass>
        <View style={styles.sectionHeaderRow}>
          <View style={[styles.sectionIconBadge, { backgroundColor: palette.accentSoft, borderColor: palette.motionStroke }]}>
            <AppIcon name="sliders" size={16} color={palette.accent} strokeWidth={2} />
          </View>
          <Text style={[typography.h3, { color: palette.textPrimary }]}>
            {t('settings.motion')}
          </Text>
        </View>
        <View style={styles.switchRow}>
          <View style={{ flex: 1, paddingRight: spacing.sm }}>
            <Text style={[typography.bodyMedium, { color: palette.textPrimary, fontWeight: '600' }]}>
              {t('settings.animatedBg')}
            </Text>
            <Text style={[typography.caption, { color: palette.textSecondary }]}>
              Show elegant 3D fluid shapes and motion
            </Text>
          </View>
          <Switch
            value={prefs.animatedBackground}
            onValueChange={prefs.setAnimatedBackground}
            trackColor={{ false: palette.surfaceMuted, true: palette.activeNavTint }}
          />
        </View>

        <Text style={[typography.bodyMedium, { color: palette.textPrimary, fontWeight: '600', marginTop: spacing.md }]}>
          {t('settings.intensity')}
        </Text>
        <Text style={[typography.caption, { color: palette.textSecondary, marginBottom: spacing.sm }]}>
          Choose the speed and movement level you prefer
        </Text>
        <View style={styles.rowGap}>
          {(
            [
              { key: 'low', label: t('settings.low'), waves: '~', sub: 'Calm' },
              { key: 'medium', label: t('settings.medium'), waves: '≈', sub: 'Balanced' },
              { key: 'high', label: t('settings.high'), waves: '≋', sub: 'Dynamic' },
            ] as const
          ).map((level) => {
            const active = prefs.animationIntensity === level.key;
            return (
              <Pressable
                key={level.key}
                onPress={() => prefs.setAnimationIntensity(level.key)}
                style={[
                  styles.intensityCard,
                  {
                    backgroundColor: active ? palette.accentSoft : palette.surface,
                    borderColor: active ? palette.activeNavTint : palette.border,
                  },
                ]}
              >
                <Text style={{ fontSize: 18, color: active ? palette.activeNavTint : palette.textSecondary }}>
                  {level.waves}
                </Text>
                <Text
                  style={[
                    typography.caption,
                    { color: active ? palette.textPrimary : palette.textSecondary, fontWeight: '700' },
                  ]}
                >
                  {level.label}
                </Text>
                <Text style={{ fontSize: 10, color: palette.textSecondary }}>{level.sub}</Text>
              </Pressable>
            );
          })}
        </View>
        <Text style={[typography.caption, { color: palette.textSecondary, marginTop: spacing.sm }]}>
          ⓘ Change animation intensity anytime to match your device and comfort.
        </Text>

        <View style={[styles.switchRow, { marginTop: spacing.md }]}>
          <View style={{ flex: 1, paddingRight: spacing.sm }}>
            <Text style={[typography.bodyMedium, { color: palette.textPrimary, fontWeight: '600' }]}>
              {t('settings.reduceMotion')} (Accessibility)
            </Text>
            <Text style={[typography.caption, { color: palette.textSecondary }]}>
              Minimize or remove animations for a calmer experience
            </Text>
          </View>
          <Switch
            value={prefs.reduceMotion}
            onValueChange={prefs.setReduceMotion}
            trackColor={{ false: palette.surfaceMuted, true: palette.activeNavTint }}
          />
        </View>
      </AppCard>

      {/* Change Password */}
      <AppCard>
        <Text style={[typography.h3, { color: palette.textPrimary, marginBottom: spacing.md }]}>{t('auth.changePassword')}</Text>
        <AppInput label="Current Password" value={currentPassword} onChangeText={setCurrentPassword} secureTextEntry />
        <AppInput label="New Password" value={newPassword} onChangeText={setNewPassword} secureTextEntry />
        {pwdMessage ? <Text style={[typography.caption, { color: palette.textSecondary, marginBottom: 8 }]}>{pwdMessage}</Text> : null}
        <AppButton title={t('common.save')} onPress={handlePasswordChange} variant="outline" />
      </AppCard>

      {/* Server URL */}
      <AppCard>
        <AppInput
          label="Backend API URL"
          value={prefs.apiBaseUrl}
          onChangeText={prefs.setApiBaseUrl}
          autoCapitalize="none"
          autoCorrect={false}
        />
      </AppCard>

      {/* Institution Information */}
      {institution ? (
        <AppCard>
          <Text style={[typography.h3, { color: palette.textPrimary }]}>{t('settings.institution')}</Text>
          <Text style={[typography.bodyMedium, { color: palette.textPrimary, marginTop: 6 }]}>
            {pickLocalized(prefs.language, institution.institutionNameEn, institution.institutionNameTa)}
          </Text>
          <Text style={[typography.caption, { color: palette.textSecondary, marginTop: 4 }]}>
            {pickLocalized(prefs.language, institution.addressEn, institution.addressTa)}
          </Text>
          <Text style={[typography.caption, { color: palette.textSecondary }]}>
            {institution.contactEmail} · {institution.contactPhone}
          </Text>
        </AppCard>
      ) : null}

      <AppButton title={t('auth.logout')} onPress={signOut} variant="outline" />
    </ScreenContainer>
  );
};

const styles = StyleSheet.create({
  rowGap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    minHeight: 44,
    paddingHorizontal: 14,
    borderRadius: radii.md,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  switchRow: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  themeRow: {
    minHeight: 58,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radii.md,
    borderWidth: 1.5,
  },
  radioOuter: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioInner: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  swatchDot: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
  },
  intensityCard: {
    flex: 1,
    minHeight: 74,
    borderRadius: radii.md,
    borderWidth: 1.5,
    paddingVertical: spacing.sm,
    paddingHorizontal: 6,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  profileCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  profileAvatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  langRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  langChip: {
    flex: 1,
    minHeight: 46,
    borderRadius: radii.md,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  themeGrid: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginBottom: spacing.md,
  },
  sectionIconBadge: {
    width: 30,
    height: 30,
    borderRadius: radii.sm,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  themeTile: {
    flex: 1,
    minHeight: 92,
    borderRadius: radii.md,
    paddingVertical: spacing.sm,
    paddingHorizontal: 4,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    gap: 2,
  },
  themeIconWrap: {
    marginBottom: 2,
  },
  recPill: {
    marginTop: 2,
    backgroundColor: 'rgba(0,0,0,0.22)',
    borderRadius: radii.pill,
    paddingHorizontal: 5,
    paddingVertical: 1,
  },
  recPillText: {
    fontSize: 8,
    color: '#FFFFFF',
    fontWeight: '700',
  },
  checkBadge: {
    position: 'absolute',
    top: 5,
    right: 5,
    width: 18,
    height: 18,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  systemChip: {
    marginTop: spacing.sm,
    minHeight: 42,
    borderRadius: radii.md,
    borderWidth: 1,
    paddingHorizontal: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  previewFrame: {
    height: 128,
    borderRadius: radii.lg,
    borderWidth: 1,
    overflow: 'hidden',
    justifyContent: 'flex-end',
    padding: spacing.sm,
  },
  previewOverlay: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radii.md,
    borderWidth: 1,
  },
  previewPill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radii.pill,
  },
});
