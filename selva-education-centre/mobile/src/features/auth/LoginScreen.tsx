import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import Svg, { Path } from 'react-native-svg';
import { useTheme } from '../../theme/ThemeContext';
import { radii, spacing, typography } from '../../theme/tokens';
import { AppButton, AppCard, AppInput, ScreenContainer } from '../../components/ui/Primitives';
import { useAuthStore } from '../../store/authStore';
import { usePreferencesStore } from '../../store/preferencesStore';

export const LoginScreen: React.FC<{ onForgotPassword: () => void }> = ({ onForgotPassword }) => {
  const { t } = useTranslation();
  const { palette } = useTheme();
  const signIn = useAuthStore((s) => s.signIn);
  const language = usePreferencesStore((s) => s.language);
  const setLanguage = usePreferencesStore((s) => s.setLanguage);
  const themeMode = usePreferencesStore((s) => s.themeMode);
  const setThemeMode = usePreferencesStore((s) => s.setThemeMode);
  const apiBaseUrl = usePreferencesStore((s) => s.apiBaseUrl);
  const setApiBaseUrl = usePreferencesStore((s) => s.setApiBaseUrl);

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showServerUrl, setShowServerUrl] = useState(false);

  const handleLogin = async () => {
    if (!identifier.trim() || !password) {
      setError(t('common.errorGeneric'));
      return;
    }
    setLoading(true);
    setError(null);
    try {
      await signIn(identifier.trim(), password);
    } catch (e: unknown) {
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

  return (
    <ScreenContainer style={styles.container}>
      <View style={styles.topRow}>
        <View style={[styles.monogram, { borderColor: palette.motionStroke, backgroundColor: palette.accentSoft }]}>
          <Svg width="26" height="26" viewBox="0 0 24 24" fill="none">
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
        <View style={styles.controlsRight}>
          <View style={[styles.themeDotPill, { backgroundColor: palette.surfaceGlass, borderColor: palette.border }]}>
            {(
              [
                { key: 'white', dot: '#F8FAFC', ring: '#94A3B8' },
                { key: 'black', dot: '#111827', ring: '#F97316' },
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
          <View style={styles.langSwitch}>
            {(['EN', 'TA'] as const).map((lang) => {
              const active = language === lang;
              return (
                <Pressable
                  key={lang}
                  onPress={() => setLanguage(lang)}
                  style={[
                    styles.langPill,
                    {
                      backgroundColor: active ? palette.accent : palette.surfaceGlass,
                      borderColor: active ? palette.accent : palette.border,
                    },
                  ]}
                >
                  <Text style={[typography.caption, { color: active ? palette.accentText : palette.textPrimary }]}>
                    {lang === 'EN' ? 'EN' : 'தமிழ்'}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      </View>

      <View style={styles.hero}>
        <Text style={[typography.overline, { color: palette.accent }]}>{t('app.tagline')}</Text>
        <Text style={[typography.display, { color: palette.textPrimary, marginTop: 6 }]}>{t('app.name')}</Text>
        <Text style={[typography.body, { color: palette.textSecondary, marginTop: 8 }]}>{t('auth.subtitle')}</Text>
      </View>

      <AppCard glass glow>
        <Text style={[typography.h2, { color: palette.textPrimary, marginBottom: spacing.md }]}>{t('auth.welcome')}</Text>
        <AppInput
          label={t('auth.usernameOrEmail')}
          value={identifier}
          onChangeText={setIdentifier}
          autoCapitalize="none"
          autoCorrect={false}
          placeholder="student.arun / teacher.selva / admin"
        />
        <AppInput
          label={t('auth.password')}
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          placeholder="••••••••"
        />
        {error ? <Text style={[typography.caption, { color: palette.danger, marginBottom: spacing.md }]}>{error}</Text> : null}
        <AppButton title={t('auth.signIn')} onPress={handleLogin} loading={loading} />
        <Pressable onPress={onForgotPassword} style={styles.forgotBtn}>
          <Text style={[typography.caption, { color: palette.textSecondary, textDecorationLine: 'underline' }]}>
            {t('auth.forgotPassword')}
          </Text>
        </Pressable>
        <Pressable onPress={() => setShowServerUrl((v) => !v)} style={styles.forgotBtn}>
          <Text style={[typography.caption, { color: palette.textSecondary }]}>
            {showServerUrl ? 'Hide Server URL' : 'Server URL Settings'}
          </Text>
        </Pressable>
        {showServerUrl ? (
          <AppInput
            label="Backend API URL (use your PC LAN IP on Expo Go)"
            value={apiBaseUrl}
            onChangeText={setApiBaseUrl}
            autoCapitalize="none"
            autoCorrect={false}
          />
        ) : null}
      </AppCard>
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
      <AppCard>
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
  container: { justifyContent: 'center', flexGrow: 1 },
  topRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: spacing.xl },
  monogram: {
    width: 52,
    height: 52,
    borderRadius: radii.md,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  controlsRight: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  themeDotPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: radii.pill,
    borderWidth: 1,
  },
  themeDot: {
    width: 18,
    height: 18,
    borderRadius: 9,
  },
  langSwitch: { flexDirection: 'row', gap: 8 },
  langPill: {
    minHeight: 40,
    paddingHorizontal: 14,
    borderRadius: radii.pill,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  hero: { marginBottom: spacing.lg },
  forgotBtn: { minHeight: 44, justifyContent: 'center', alignItems: 'center', marginTop: spacing.sm },
});
