import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { useTheme } from '../../theme/ThemeContext';
import { spacing, typography } from '../../theme/tokens';
import { AppBadge, AppButton, AppCard, AppInput, ScreenContainer, StateNotice } from '../../components/ui/Primitives';
import { registrationApi } from '../../api/endpoints';
import { RegistrationApplicationStatusResponse } from '../../types/domain';

export const TeacherEmailVerificationScreen: React.FC<{
  applicationToken: string;
  email?: string | null;
  onVerified: () => void;
  onBackToLogin: () => void;
}> = ({ applicationToken, email, onVerified, onBackToLogin }) => {
  const { palette } = useTheme();
  const [otp, setOtp] = useState('');
  const [cooldown, setCooldown] = useState(0);
  const [busy, setBusy] = useState(false);
  const [resending, setResending] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  const handleVerify = async () => {
    const clean = otp.trim();
    if (!/^\d{6}$/.test(clean)) {
      setFeedback({ ok: false, text: 'Enter the 6-digit verification code sent to your email.' });
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      await registrationApi.verifyEmail(applicationToken, clean);
      onVerified();
    } catch (e: any) {
      setFeedback({
        ok: false,
        text: e?.response?.data?.error?.message || 'Verification failed. Check the code and try again.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleResend = async () => {
    setResending(true);
    setFeedback(null);
    try {
      await registrationApi.resendVerification(applicationToken);
      setCooldown(60);
      setFeedback({ ok: true, text: 'A new 6-digit verification code has been sent.' });
    } catch (e: any) {
      setFeedback({
        ok: false,
        text: e?.response?.data?.error?.message || 'Unable to resend code right now.',
      });
    } finally {
      setResending(false);
    }
  };

  return (
    <ScreenContainer>
      <AppBadge label="TEACHER EMAIL VERIFICATION" inverted />
      <Text style={[typography.h1, { color: palette.textPrimary }]}>Verify Your Email</Text>
      <Text style={[typography.body, { color: palette.textSecondary }]}>
        Enter the 6-digit verification code sent to{' '}
        <Text style={{ color: palette.textPrimary, fontWeight: '700' }}>{email || 'your email'}</Text>.
      </Text>

      <AppCard glass glow>
        <AppInput
          label="6-Digit Verification Code *"
          value={otp}
          onChangeText={setOtp}
          keyboardType="number-pad"
          maxLength={6}
          placeholder="123456"
        />
        {feedback ? (
          <Text
            style={[
              typography.caption,
              { color: feedback.ok ? palette.success : palette.danger, marginBottom: spacing.sm },
            ]}
          >
            {feedback.text}
          </Text>
        ) : null}
        <AppButton title="Verify Email" onPress={handleVerify} loading={busy} />
        <AppButton
          title={cooldown > 0 ? `Resend Code (${cooldown}s)` : 'Resend Verification Code'}
          variant="outline"
          onPress={handleResend}
          loading={resending}
          disabled={cooldown > 0}
          style={{ marginTop: spacing.sm }}
        />
        <Text style={[typography.caption, { color: palette.textSecondary, marginTop: spacing.sm }]}>
          Note: Email verification does not activate your account automatically. Your application
          will proceed to Administrator approval immediately after verification.
        </Text>
      </AppCard>

      <AppButton title="← Back to Sign In" variant="ghost" onPress={onBackToLogin} />
    </ScreenContainer>
  );
};

export const PendingApprovalScreen: React.FC<{
  applicationToken: string;
  onRejected: (status: RegistrationApplicationStatusResponse) => void;
  onApproved: () => void;
  onBackToLogin: () => void;
}> = ({ applicationToken, onRejected, onApproved, onBackToLogin }) => {
  const { palette } = useTheme();
  const [notice, setNotice] = useState<string | null>(null);

  const { data, isLoading, refetch, isRefetching } = useQuery({
    queryKey: ['application-status', applicationToken],
    queryFn: () => registrationApi.getApplicationStatus(applicationToken),
  });

  useEffect(() => {
    if (!data) return;
    if (data.accountStatus === 'ACTIVE' || data.applicationStatus === 'APPROVED') {
      onApproved();
    } else if (
      data.accountStatus === 'REJECTED' ||
      data.applicationStatus === 'REJECTED' ||
      data.applicationStatus === 'LOCKED_MAX_RESUBMISSIONS'
    ) {
      onRejected(data);
    }
  }, [data, onApproved, onRejected]);

  return (
    <ScreenContainer>
      <AppBadge label="PENDING ADMIN APPROVAL" inverted />
      <Text style={[typography.h1, { color: palette.textPrimary }]}>Registration Submitted</Text>

      <AppCard glass glow>
        <Text style={[typography.h3, { color: palette.textPrimary }]}>
          Waiting for Administrator Review
        </Text>
        <Text style={[typography.body, { color: palette.textSecondary, marginTop: spacing.xs }]}>
          Your registration has been received by Selva Education Centre. For security and academic
          verification, an Administrator must approve your application before you can sign in and
          access the application.
        </Text>

        {isLoading ? (
          <Text style={[typography.caption, { color: palette.textSecondary, marginTop: spacing.sm }]}>
            Loading application details...
          </Text>
        ) : data ? (
          <View style={[styles.infoBox, { borderColor: palette.border, backgroundColor: palette.surface }]}>
            <Text style={[typography.caption, { color: palette.textSecondary }]}>
              Applicant: <Text style={{ color: palette.textPrimary, fontWeight: '700' }}>{data.applicant.fullName}</Text>
            </Text>
            <Text style={[typography.caption, { color: palette.textSecondary }]}>
              Role: <Text style={{ color: palette.textPrimary, fontWeight: '700' }}>{data.role}</Text>
            </Text>
            <Text style={[typography.caption, { color: palette.textSecondary }]}>
              Status:{' '}
              <Text style={{ color: palette.accent, fontWeight: '700' }}>
                {data.applicationStatus.replace(/_/g, ' ')}
              </Text>
            </Text>
            <Text style={[typography.caption, { color: palette.textSecondary }]}>
              Resubmissions: {data.resubmissionCount} of {data.maxResubmissions}
            </Text>
          </View>
        ) : null}

        {notice ? (
          <Text style={[typography.caption, { color: palette.accent, marginTop: spacing.xs }]}>
            {notice}
          </Text>
        ) : null}

        <AppButton
          title="Refresh Approval Status"
          onPress={async () => {
            setNotice(null);
            const res = await refetch();
            if (res.data?.accountStatus === 'PENDING_ADMIN_APPROVAL') {
              setNotice('Your application is still under review. You will be notified once approved.');
            }
          }}
          loading={isRefetching}
          style={{ marginTop: spacing.md }}
        />
      </AppCard>

      {data?.supportContact ? (
        <AppCard>
          <Text style={[typography.h3, { color: palette.textPrimary }]}>Need Assistance?</Text>
          <Text style={[typography.caption, { color: palette.textSecondary, marginTop: 4 }]}>
            {data.supportContact.institutionNameEn}
            {data.supportContact.contactPhone ? `\nPhone: ${data.supportContact.contactPhone}` : ''}
            {data.supportContact.contactEmail ? `\nEmail: ${data.supportContact.contactEmail}` : ''}
          </Text>
        </AppCard>
      ) : null}

      <AppButton title="← Back to Sign In" variant="outline" onPress={onBackToLogin} />
    </ScreenContainer>
  );
};

export const RejectedApplicationScreen: React.FC<{
  applicationToken: string;
  initialStatus?: RegistrationApplicationStatusResponse | null;
  onEditAndResubmit: (status: RegistrationApplicationStatusResponse) => void;
  onStartNewRegistration: () => void;
  onBackToLogin: () => void;
}> = ({
  applicationToken,
  initialStatus,
  onEditAndResubmit,
  onStartNewRegistration,
  onBackToLogin,
}) => {
  const { palette } = useTheme();
  const { data, isLoading, refetch } = useQuery({
    queryKey: ['application-status', applicationToken],
    queryFn: () => registrationApi.getApplicationStatus(applicationToken),
    initialData: initialStatus ?? undefined,
  });

  if (isLoading && !data) {
    return (
      <ScreenContainer>
        <StateNotice title="Loading application review..." />
      </ScreenContainer>
    );
  }

  const isLocked =
    Boolean(data?.isLockedAfterMax) ||
    data?.applicationStatus === 'LOCKED_MAX_RESUBMISSIONS' ||
    (data != null && data.resubmissionCount >= data.maxResubmissions);

  return (
    <ScreenContainer>
      <AppBadge label={isLocked ? 'RESUBMISSION LIMIT REACHED' : 'APPLICATION REJECTED'} inverted />
      <Text style={[typography.h1, { color: palette.textPrimary }]}>
        {isLocked ? 'Resubmission Limit Reached' : 'Corrections Required'}
      </Text>

      <AppCard glass glow>
        <Text style={[typography.h3, { color: palette.danger }]}>Administrator Feedback</Text>
        <Text style={[typography.body, { color: palette.textPrimary, marginTop: 6 }]}>
          {data?.rejectionReason || 'Please review and correct your registration details.'}
        </Text>

        {data?.fieldsToCorrect && data.fieldsToCorrect.length > 0 ? (
          <View style={{ marginTop: spacing.sm }}>
            <Text style={[typography.caption, { color: palette.textSecondary, fontWeight: '700' }]}>
              Fields Needing Correction:
            </Text>
            <View style={styles.fieldChipRow}>
              {data.fieldsToCorrect.map((f) => (
                <AppBadge key={f} label={f} />
              ))}
            </View>
          </View>
        ) : null}

        <Text style={[typography.caption, { color: palette.textSecondary, marginTop: spacing.sm }]}>
          Resubmissions used: {data?.resubmissionCount ?? 0} of {data?.maxResubmissions ?? 3}
        </Text>

        {isLocked ? (
          <>
            <Text style={[typography.body, { color: palette.danger, marginTop: spacing.sm }]}>
              You have used all 3 permitted resubmissions for this application. Further edits to
              this application are locked. Please start a new registration.
            </Text>
            <AppButton
              title="Start New Registration"
              onPress={onStartNewRegistration}
              style={{ marginTop: spacing.md }}
            />
          </>
        ) : (
          <AppButton
            title="Review & Edit Information →"
            onPress={() => data && onEditAndResubmit(data)}
            style={{ marginTop: spacing.md }}
          />
        )}

        <AppButton
          title="Refresh Status"
          variant="outline"
          onPress={() => refetch()}
          style={{ marginTop: spacing.sm }}
        />
      </AppCard>

      <AppButton title="← Back to Sign In" variant="ghost" onPress={onBackToLogin} />
    </ScreenContainer>
  );
};

const styles = StyleSheet.create({
  infoBox: {
    borderRadius: 12,
    borderWidth: 1,
    padding: spacing.sm,
    marginTop: spacing.md,
    gap: 4,
  },
  fieldChipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 6,
  },
});
