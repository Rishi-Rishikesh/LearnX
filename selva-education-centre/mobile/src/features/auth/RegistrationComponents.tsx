import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../../theme/ThemeContext';
import { radii, spacing, typography } from '../../theme/tokens';
import { AppInput } from '../../components/ui/Primitives';
import { registrationApi } from '../../api/endpoints';
import { evaluatePasswordStrength } from './registrationUtils';

export const StepProgressHeader: React.FC<{
  currentStep: number;
  totalSteps: number;
  title: string;
  subtitle?: string;
}> = ({ currentStep, totalSteps, title, subtitle }) => {
  const { palette } = useTheme();
  const pct = Math.round((currentStep / totalSteps) * 100);

  return (
    <View style={styles.progressWrap}>
      <View style={styles.progressTop}>
        <Text style={[typography.overline, { color: palette.accent }]}>
          STEP {currentStep} OF {totalSteps}
        </Text>
        <Text style={[typography.caption, { color: palette.textSecondary, fontWeight: '700' }]}>
          {pct}%
        </Text>
      </View>
      <View style={[styles.track, { backgroundColor: palette.border }]}>
        <View style={[styles.fill, { backgroundColor: palette.accent, width: `${pct}%` }]} />
      </View>
      <Text style={[typography.h2, { color: palette.textPrimary, marginTop: spacing.xs }]}>{title}</Text>
      {subtitle ? (
        <Text style={[typography.caption, { color: palette.textSecondary, marginTop: 2 }]}>{subtitle}</Text>
      ) : null}
    </View>
  );
};

export const PasswordStrengthChecklist: React.FC<{
  password: string;
  confirmPassword: string;
}> = ({ password, confirmPassword }) => {
  const { palette } = useTheme();
  const { checks } = evaluatePasswordStrength(password);
  const matches = confirmPassword.length > 0 && password === confirmPassword;

  const rules = [
    { ok: checks.minLength, label: 'At least 8 characters' },
    { ok: checks.hasUppercase, label: 'At least 1 uppercase letter (A–Z)' },
    { ok: checks.hasLowercase, label: 'At least 1 lowercase letter (a–z)' },
    { ok: checks.hasNumber, label: 'At least 1 number (0–9)' },
    { ok: checks.hasSpecial, label: 'At least 1 special character (!@#$...)' },
    { ok: matches, label: 'Confirm password matches' },
  ];

  return (
    <View style={[styles.checklistBox, { backgroundColor: palette.surface, borderColor: palette.border }]}>
      <Text style={[typography.caption, { color: palette.textSecondary, fontWeight: '700', marginBottom: 4 }]}>
        Password Requirements
      </Text>
      {rules.map((r) => (
        <Text
          key={r.label}
          style={[
            typography.caption,
            { color: r.ok ? palette.success : palette.textSecondary, marginVertical: 1 },
          ]}
        >
          {r.ok ? '✓' : '○'} {r.label}
        </Text>
      ))}
    </View>
  );
};

export const UsernameAvailabilityInput: React.FC<{
  value: string;
  originalUsername?: string;
  onChangeText: (text: string) => void;
  onAvailabilityChange?: (available: boolean) => void;
}> = ({ value, originalUsername, onChangeText, onAvailabilityChange }) => {
  const { palette } = useTheme();
  const [status, setStatus] = useState<'idle' | 'checking' | 'available' | 'taken'>('idle');
  const [reason, setReason] = useState<string | null>(null);

  useEffect(() => {
    const trimmed = value.trim();
    if (trimmed.length < 3) {
      setStatus('idle');
      setReason(null);
      onAvailabilityChange?.(false);
      return;
    }
    if (originalUsername && trimmed.toLowerCase() === originalUsername.trim().toLowerCase()) {
      setStatus('available');
      setReason('Current application username');
      onAvailabilityChange?.(true);
      return;
    }

    let cancelled = false;
    setStatus('checking');
    const timer = setTimeout(async () => {
      try {
        const res = await registrationApi.checkUsername(trimmed);
        if (cancelled) return;
        if (res.available) {
          setStatus('available');
          setReason('Username is available');
          onAvailabilityChange?.(true);
        } else {
          setStatus('taken');
          setReason(res.reason || 'Username is already taken');
          onAvailabilityChange?.(false);
        }
      } catch {
        if (!cancelled) {
          setStatus('idle');
          setReason(null);
        }
      }
    }, 400);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [value, originalUsername, onAvailabilityChange]);

  return (
    <View style={{ marginBottom: spacing.xs }}>
      <AppInput
        label="Username *"
        value={value}
        onChangeText={onChangeText}
        autoCapitalize="none"
        autoCorrect={false}
        placeholder="e.g. kavin.raj"
      />
      {status === 'checking' ? (
        <Text style={[typography.caption, { color: palette.textSecondary, marginTop: -6, marginBottom: 6 }]}>
          Checking availability...
        </Text>
      ) : null}
      {status === 'available' ? (
        <Text style={[typography.caption, { color: palette.success, marginTop: -6, marginBottom: 6 }]}>
          ✓ {reason}
        </Text>
      ) : null}
      {status === 'taken' ? (
        <Text style={[typography.caption, { color: palette.danger, marginTop: -6, marginBottom: 6 }]}>
          ✕ {reason}
        </Text>
      ) : null}
    </View>
  );
};

export const MultiSelectChips: React.FC<{
  label: string;
  options: Array<{ value: string; label: string }>;
  selectedValues: string[];
  onToggle: (value: string) => void;
  emptyHint?: string;
}> = ({ label, options, selectedValues, onToggle, emptyHint }) => {
  const { palette } = useTheme();
  return (
    <View style={{ marginBottom: spacing.sm }}>
      <Text style={[typography.caption, { color: palette.textSecondary, fontWeight: '600', marginBottom: 6 }]}>
        {label}
      </Text>
      {options.length === 0 ? (
        <Text style={[typography.caption, { color: palette.textSecondary }]}>
          {emptyHint || 'No options available.'}
        </Text>
      ) : (
        <View style={styles.chipWrap}>
          {options.map((opt) => {
            const active = selectedValues.includes(opt.value);
            return (
              <Pressable
                key={opt.value}
                onPress={() => onToggle(opt.value)}
                style={[
                  styles.chip,
                  {
                    backgroundColor: active ? palette.accent : palette.surface,
                    borderColor: active ? palette.accent : palette.borderStrong,
                  },
                ]}
              >
                <Text
                  style={[
                    typography.caption,
                    { color: active ? palette.accentText : palette.textPrimary, fontWeight: active ? '700' : '500' },
                  ]}
                >
                  {active ? '✓ ' : ''}
                  {opt.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  progressWrap: { marginBottom: spacing.md },
  progressTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 },
  track: { height: 7, borderRadius: 4, overflow: 'hidden' },
  fill: { height: 7, borderRadius: 4 },
  checklistBox: {
    borderRadius: radii.md,
    borderWidth: 1,
    padding: spacing.sm,
    marginBottom: spacing.sm,
  },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    minHeight: 38,
    paddingHorizontal: 12,
    borderRadius: radii.pill,
    borderWidth: 1,
    justifyContent: 'center',
  },
});
