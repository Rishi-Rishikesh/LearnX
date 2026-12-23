import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import Svg, { Circle, Path } from 'react-native-svg';
import { useTheme } from '../../theme/ThemeContext';
import { radii, spacing, typography } from '../../theme/tokens';
import { AppButton, AppCard, AppInput, ScreenContainer } from '../../components/ui/Primitives';
import { useAuthStore } from '../../store/authStore';
import { usePreferencesStore } from '../../store/preferencesStore';
import { parsePreAuthLoginError, PreAuthLoginRedirect } from './registrationUtils';

export const LoginScreen: React.FC<{
  onForgotPassword: () => void;
  onRegister?: () => void;
  onPreAuthRedirect?: (redirect: Exclude<PreAuthLoginRedirect, { route: 'banner' }>) => void;
  infoBanner?: string | null;
}> = ({ onForgotPassword, onRegister, onPreAuthRedirect, infoBanner }) => {
  const { t } = useTranslation();
  const { palette, isDark } = useTheme();
  const signIn = useAuthStore((s) => s.signIn);
  const language = usePreferencesStore((s) => s.language);
  const setLanguage = usePreferencesStore((s) => s.setLanguage);
  const themeMode = usePreferencesStore((s) => s.themeMode);
  const setThemeMode = usePreferencesStore((s) => s.setThemeMode);
  const apiBaseUrl = usePreferencesStore((s) => s.apiBaseUrl);
  const setApiBaseUrl = usePreferencesStore((s) => s.setApiBaseUrl);

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [focusedField, setFocusedField] = useState<'id' | 'pwd' | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showServerUrl, setShowServerUrl] = useState(false);

  const handleLogin = async () => {
    if (!identifier.trim() || !password) {
      setError('Please enter your username/email and password.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      await signIn(identifier.trim(), password);
    } catch (e: unknown) {
      const preAuth = parsePreAuthLoginError(e);
      if (preAuth) {
        if (preAuth.route === 'banner') {
          setError(preAuth.message);
        } else if (onPreAuthRedirect) {
          onPreAuthRedirect(preAuth);
        } else {
          setError(t('common.errorGeneric'));
        }
        return;
      }
      const err = e as { response?: { data?: { error?: { message?: string } } }; message?: string };
      const serverMsg = err?.response?.data?.error?.message;
      if (serverMsg) {
        setError(serverMsg);
      } else if (!err?.response) {
        setError(`Cannot reach backend at ${apiBaseUrl}. Use your PC LAN IP (not 10.0.2.2) on Expo Go.`);
        setShowServerUrl(true);
      } else {
        setError(t('common.errorGeneric'));
      }
    } finally {
      setLoading(false);
    }
  };

  const inputBg = isDark ? 'rgba(255,255,255,0.04)' : 'rgba(15,23,42,0.03)';

  return (
    <ScreenContainer style={styles.container}>
      {/* Top Bar: Brand Monogram + Theme Dots + Language Pill */}
      <View style={styles.topRow}>
        <View
          style={[
            styles.monogram,
            {
              borderColor: palette.accent,
              backgroundColor: palette.accentSoft,
            },
          ]}
        >
          <Svg width="24" height="24" viewBox="0 0 24 24" fill="none">
            <Path
              d="M4 6.5C4 5.67 4.67 5 5.5 5H10C11.1 5 12 5.9 12 7V19C12 18.17 11.33 17.5 10.5 17.5H5.5C4.67 17.5 4 16.83 4 16V6.5Z"
              stroke={palette.accent}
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

        <View style={styles.controlsRight}>
          <View style={[styles.themeDotPill, { backgroundColor: palette.surfaceGlass, borderColor: palette.border }]}>
            {(
              [
                { key: 'white', dot: '#F8FAFC', ring: '#94A3B8' },
                { key: 'black', dot: '#151923', ring: '#DC3545' },
                { key: 'orange', dot: '#F97316', ring: '#EA580C' },
                { key: 'teal', dot: '#0D9488', ring: '#14B8A6' },
              ] as const
            ).map((th) => {
              const active =
                themeMode === th.key ||
                (th.key === 'white' && themeMode === 'light') ||
                (th.key === 'black' && themeMode === 'dark');
              return (
                <Pressable
                  key={th.key}
                  onPress={() => setThemeMode(th.key)}
                  accessibilityLabel={`${th.key} theme`}
                  style={[
                    styles.themeDot,
                    {
                      backgroundColor: th.dot,
                      borderColor: active ? th.ring : palette.border,
                      borderWidth: active ? 2.5 : 1,
                      transform: [{ scale: active ? 1.15 : 1 }],
                    },
                  ]}
                />
              );
            })}
          </View>

          <View style={[styles.langSegment, { backgroundColor: palette.surfaceGlass, borderColor: palette.border }]}>
            {(['EN', 'TA'] as const).map((lang) => {
              const active = language === lang;
              return (
                <Pressable
                  key={lang}
                  onPress={() => setLanguage(lang)}
                  style={[
                    styles.langSegmentBtn,
                    active && { backgroundColor: palette.accent },
                  ]}
                >
                  <Text
                    style={[
                      styles.langSegmentText,
                      { color: active ? palette.accentText : palette.textSecondary },
                    ]}
                  >
                    {lang === 'EN' ? 'EN' : 'தமிழ்'}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      </View>

      {/* Hero Section */}
      <View style={styles.hero}>
        <View style={[styles.taglinePill, { backgroundColor: palette.accentSoft, borderColor: palette.motionStroke }]}>
          <View style={[styles.taglineDot, { backgroundColor: palette.accent }]} />
          <Text style={[styles.taglineText, { color: palette.accent }]}>{t('app.tagline')}</Text>
        </View>
        <Text style={[styles.brandTitle, { color: palette.textPrimary }]}>{t('app.name')}</Text>
        <Text style={[typography.body, { color: palette.textSecondary, marginTop: 4 }]}>
          {t('auth.subtitle')}
        </Text>
      </View>

      {/* Main Glass Auth Card */}
      <AppCard glass glow style={styles.authCard}>
        <View style={styles.cardHeader}>
          <Text style={[typography.h2, { color: palette.textPrimary }]}>{t('auth.welcome')}</Text>
          <Text style={[styles.roleHint, { color: palette.textSecondary }]}>
            Student · Teacher · Admin
          </Text>
        </View>

        {infoBanner ? (
          <View
            style={[
              styles.bannerBox,
              { backgroundColor: palette.accentSoft, borderColor: palette.accent },
            ]}
          >
            <Text style={[typography.caption, { color: palette.textPrimary, fontWeight: '600' }]}>
              {infoBanner}
            </Text>
          </View>
        ) : null}

        {/* Username or Email Input */}
        <View style={styles.fieldGroup}>
          <Text style={[styles.fieldLabel, { color: palette.textSecondary }]}>
            {t('auth.usernameOrEmail')}
          </Text>
          <View
            style={[
              styles.inputShell,
              {
                backgroundColor: inputBg,
                borderColor: focusedField === 'id' ? palette.accent : palette.border,
              },
            ]}
          >
            <Svg width="18" height="18" viewBox="0 0 24 24" fill="none">
              <Circle cx="12" cy="8" r="4" stroke={focusedField === 'id' ? palette.accent : palette.textSecondary} strokeWidth="1.8" />
              <Path
                d="M5 20C5 16.69 8.13 14 12 14C15.87 14 19 16.69 19 20"
                stroke={focusedField === 'id' ? palette.accent : palette.textSecondary}
                strokeWidth="1.8"
                strokeLinecap="round"
              />
            </Svg>
            <TextInput
              value={identifier}
              onChangeText={setIdentifier}
              onFocus={() => setFocusedField('id')}
              onBlur={() => setFocusedField(null)}
              autoCapitalize="none"
              autoCorrect={false}
              placeholder="Username or email"
              placeholderTextColor={palette.textSecondary}
              style={[styles.textInput, { color: palette.textPrimary }]}
            />
          </View>
        </View>

        {/* Password Input with Show/Hide Eye Toggle */}
        <View style={styles.fieldGroup}>
          <Text style={[styles.fieldLabel, { color: palette.textSecondary }]}>
            {t('auth.password')}
          </Text>
          <View
            style={[
              styles.inputShell,
              {
                backgroundColor: inputBg,
                borderColor: focusedField === 'pwd' ? palette.accent : palette.border,
              },
            ]}
          >
            <Svg width="18" height="18" viewBox="0 0 24 24" fill="none">
              <Path
                d="M7 11V7.5C7 4.74 9.24 2.5 12 2.5C14.76 2.5 17 4.74 17 7.5V11"
                stroke={focusedField === 'pwd' ? palette.accent : palette.textSecondary}
                strokeWidth="1.8"
                strokeLinecap="round"
              />
              <Path
                d="M5.5 11H18.5C19.33 11 20 11.67 20 12.5V19.5C20 20.33 19.33 21 18.5 21H5.5C4.67 21 4 20.33 4 19.5V12.5C4 11.67 4.67 11 5.5 11Z"
                stroke={focusedField === 'pwd' ? palette.accent : palette.textSecondary}
                strokeWidth="1.8"
              />
            </Svg>
            <TextInput
              value={password}
              onChangeText={setPassword}
              onFocus={() => setFocusedField('pwd')}
              onBlur={() => setFocusedField(null)}
              secureTextEntry={!showPassword}
              placeholder="••••••••"
              placeholderTextColor={palette.textSecondary}
              style={[styles.textInput, { color: palette.textPrimary }]}
            />
            <Pressable
              onPress={() => setShowPassword((v) => !v)}
              hitSlop={10}
              accessibilityLabel={showPassword ? 'Hide password' : 'Show password'}
              style={styles.eyeToggle}
            >
              <Svg width="18" height="18" viewBox="0 0 24 24" fill="none">
                <Path
                  d="M2 12C3.8 7.8 7.5 5.2 12 5.2C16.5 5.2 20.2 7.8 22 12C20.2 16.2 16.5 18.8 12 18.8C7.5 18.8 3.8 16.2 2 12Z"
                  stroke={palette.textSecondary}
                  strokeWidth="1.8"
                />
                <Circle cx="12" cy="12" r="2.8" stroke={palette.textSecondary} strokeWidth="1.8" />
                {!showPassword ? (
                  <Path d="M4 20L20 4" stroke={palette.textSecondary} strokeWidth="1.8" strokeLinecap="round" />
                ) : null}
              </Svg>
            </Pressable>
          </View>
        </View>

        {/* Right-aligned Forgot Password */}
        <Pressable onPress={onForgotPassword} style={styles.forgotInline}>
          <Text style={[styles.forgotText, { color: palette.accent }]}>
            {t('auth.forgotPassword')}
          </Text>
        </Pressable>

        {error ? (
          <View
            style={[
              styles.bannerBox,
              {
                backgroundColor: isDark ? 'rgba(239,68,68,0.14)' : 'rgba(239,68,68,0.08)',
                borderColor: palette.danger,
              },
            ]}
          >
            <Text style={[typography.caption, { color: palette.danger, fontWeight: '600' }]}>
              {error}
            </Text>
          </View>
        ) : null}

        <AppButton title={t('auth.signIn')} onPress={handleLogin} loading={loading} />

        {onRegister ? (
          <>
            <View style={styles.dividerRow}>
              <View style={[styles.dividerLine, { backgroundColor: palette.border }]} />
              <Text style={[styles.dividerLabel, { color: palette.textSecondary }]}>
                New Student or Teacher?
              </Text>
              <View style={[styles.dividerLine, { backgroundColor: palette.border }]} />
            </View>
            <AppButton
              title="Create Account"
              variant="outline"
              onPress={onRegister}
            />
          </>
        ) : null}
      </AppCard>

      {/* Subtle Footer for Server URL Settings */}
      <View style={styles.footer}>
        <Pressable onPress={() => setShowServerUrl((v) => !v)} style={styles.serverToggle}>
          <Text style={[styles.serverToggleText, { color: palette.textSecondary }]}>
            {showServerUrl ? 'Hide Server Settings' : 'Server Connection Settings'}
          </Text>
        </Pressable>

        {showServerUrl ? (
          <AppCard glass style={{ marginTop: spacing.xs }}>
            <AppInput
              label="Backend API URL (use your PC LAN IP on Expo Go)"
              value={apiBaseUrl}
              onChangeText={setApiBaseUrl}
              autoCapitalize="none"
              autoCorrect={false}
            />
          </AppCard>
        ) : null}
      </View>
    </ScreenContainer>
  );
};

export const ForgotPasswordScreen: React.FC<{ onBack: () => void }> = ({ onBack }) => {
  const { t } = useTranslation();
  const { palette } = useTheme();
  const [identifier, setIdentifier] = useState('');
  const [note, setNote] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async () => {
    if (!identifier.trim()) return;
    setLoading(true);
    try {
      const { apiClient } = await import('../../api/client');
      await apiClient.post('/auth/forgot-password', { identifier: identifier.trim(), message: note });
      setSubmitted(true);
    } finally {
      setLoading(false);
    }
  };

  return (
    <ScreenContainer>
      <Text style={[typography.h1, { color: palette.textPrimary }]}>{t('auth.forgotPassword')}</Text>
      <Text style={[typography.body, { color: palette.textSecondary }]}>{t('auth.forgotHint')}</Text>
      <AppCard glass glow>
        {submitted ? (
          <Text style={[typography.body, { color: palette.success }]}>
            Reset request submitted. An administrator will issue your temporary credentials.
          </Text>
        ) : (
          <>
            <AppInput label={t('auth.usernameOrEmail')} value={identifier} onChangeText={setIdentifier} autoCapitalize="none" />
            <AppInput label="Details (optional)" value={note} onChangeText={setNote} multiline />
            <AppButton title={t('common.submit')} onPress={handleSubmit} loading={loading} />
          </>
        )}
        <AppButton title={t('common.cancel')} onPress={onBack} variant="ghost" style={{ marginTop: spacing.sm }} />
      </AppCard>
    </ScreenContainer>
  );
};

const styles = StyleSheet.create({
  container: { justifyContent: 'center', flexGrow: 1, paddingBottom: spacing.xl },
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.lg,
  },
  monogram: {
    width: 46,
    height: 46,
    borderRadius: radii.md,
    borderWidth: 1.4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  controlsRight: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  themeDotPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: radii.pill,
    borderWidth: 1,
  },
  themeDot: {
    width: 16,
    height: 16,
    borderRadius: 8,
  },
  langSegment: {
    flexDirection: 'row',
    borderRadius: radii.pill,
    borderWidth: 1,
    padding: 3,
  },
  langSegmentBtn: {
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: radii.pill,
    justifyContent: 'center',
    alignItems: 'center',
  },
  langSegmentText: {
    fontSize: 12,
    fontWeight: '700',
  },
  hero: { marginBottom: spacing.md },
  taglinePill: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radii.pill,
    borderWidth: 1,
    marginBottom: 8,
  },
  taglineDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  taglineText: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.4,
    textTransform: 'uppercase',
  },
  brandTitle: {
    fontSize: 28,
    fontWeight: '800',
    letterSpacing: -0.5,
    lineHeight: 34,
  },
  authCard: {
    paddingVertical: spacing.lg,
    paddingHorizontal: spacing.lg,
    gap: 2,
  },
  cardHeader: {
    marginBottom: spacing.md,
  },
  roleHint: {
    fontSize: 12,
    fontWeight: '500',
    marginTop: 2,
  },
  fieldGroup: {
    marginBottom: spacing.sm,
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: '600',
    marginBottom: 6,
    marginLeft: 2,
  },
  inputShell: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 50,
    paddingHorizontal: 14,
    borderRadius: 14,
    borderWidth: 1.2,
  },
  textInput: {
    flex: 1,
    fontSize: 15,
    paddingVertical: 10,
  },
  eyeToggle: {
    padding: 4,
  },
  forgotInline: {
    alignSelf: 'flex-end',
    paddingVertical: 6,
    marginBottom: spacing.md,
  },
  forgotText: {
    fontSize: 13,
    fontWeight: '600',
  },
  bannerBox: {
    borderRadius: radii.md,
    borderWidth: 1,
    paddingHorizontal: spacing.sm,
    paddingVertical: 10,
    marginBottom: spacing.md,
  },
  dividerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginVertical: spacing.md,
  },
  dividerLine: {
    flex: 1,
    height: 1,
  },
  dividerLabel: {
    fontSize: 12,
    fontWeight: '500',
  },
  footer: {
    marginTop: spacing.sm,
  },
  serverToggle: {
    alignSelf: 'center',
    paddingVertical: 10,
    paddingHorizontal: 14,
  },
  serverToggleText: {
    fontSize: 12,
    fontWeight: '500',
    opacity: 0.75,
  },
});
