import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../../theme/ThemeContext';
import { spacing, typography } from '../../theme/tokens';
import { AppBadge, AppButton, AppCard, ScreenContainer } from '../../components/ui/Primitives';

export const RegistrationRoleSelectScreen: React.FC<{
  onSelectStudent: () => void;
  onSelectTeacher: () => void;
  onBackToLogin: () => void;
}> = ({ onSelectStudent, onSelectTeacher, onBackToLogin }) => {
  const { palette } = useTheme();

  return (
    <ScreenContainer>
      <Text style={[typography.overline, { color: palette.accent }]}>SELVA EDUCATION CENTRE</Text>
      <Text style={[typography.h1, { color: palette.textPrimary }]}>Create an Account</Text>
      <Text style={[typography.body, { color: palette.textSecondary, marginBottom: spacing.sm }]}>
        Choose your role to start registration. All new Student and Teacher accounts require
        Administrator approval before login access is activated.
      </Text>

      <AppCard glass glow onPress={onSelectStudent}>
        <View style={styles.rowBetween}>
          <AppBadge label="STUDENT" inverted />
          <AppBadge label="4 Steps" />
        </View>
        <Text style={[typography.h2, { color: palette.textPrimary, marginTop: spacing.sm }]}>
          Student Registration
        </Text>
        <Text style={[typography.body, { color: palette.textSecondary, marginTop: 4 }]}>
          Personal details, grade & enrolled subjects, parent/guardian & emergency contact, and
          account credentials. No email verification required.
        </Text>
        <AppButton
          title="Register as Student →"
          onPress={onSelectStudent}
          style={{ marginTop: spacing.md }}
        />
      </AppCard>

      <AppCard glass glow onPress={onSelectTeacher}>
        <View style={styles.rowBetween}>
          <AppBadge label="TEACHER" inverted />
          <AppBadge label="3 Steps + Email OTP" />
        </View>
        <Text style={[typography.h2, { color: palette.textPrimary, marginTop: spacing.sm }]}>
          Teacher Registration
        </Text>
        <Text style={[typography.body, { color: palette.textSecondary, marginTop: 4 }]}>
          Personal details, teaching qualifications, O/L & A/L grade & subject preferences, email
          verification, and account credentials.
        </Text>
        <AppButton
          title="Register as Teacher →"
          variant="outline"
          onPress={onSelectTeacher}
          style={{ marginTop: spacing.md }}
        />
      </AppCard>

      <Text style={[typography.caption, { color: palette.textSecondary, textAlign: 'center', marginTop: spacing.xs }]}>
        Administrator accounts are managed internally by Selva Education Centre and cannot be
        registered publicly.
      </Text>

      <AppButton title="← Back to Sign In" variant="ghost" onPress={onBackToLogin} />
    </ScreenContainer>
  );
};

const styles = StyleSheet.create({
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
});
