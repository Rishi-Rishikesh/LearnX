import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTheme } from '../../theme/ThemeContext';
import { spacing, typography } from '../../theme/tokens';
import { AppBadge, AppButton, AppCard, AppInput, ScreenContainer, StateNotice } from '../../components/ui/Primitives';
import { UserAvatar } from '../../components/ui/UserAvatar';
import { adminUsersApi } from '../../api/endpoints';
import { usePreferencesStore } from '../../store/preferencesStore';
import { pickLocalized } from '../../i18n';

const DetailRow: React.FC<{ label: string; value?: string | null }> = ({ label, value }) => {
  const { palette } = useTheme();
  return (
    <View style={{ paddingVertical: 3 }}>
      <Text style={[typography.caption, { color: palette.textSecondary }]}>{label}</Text>
      <Text style={[typography.bodyMedium, { color: palette.textPrimary, fontWeight: '600' }]}>
        {value || '—'}
      </Text>
    </View>
  );
};

export const AdminApplicationDetailScreen: React.FC<{ route: any; navigation: any }> = ({ route }) => {
  const { palette } = useTheme();
  const lang = usePreferencesStore((s) => s.language);
  const qc = useQueryClient();
  const applicationId: string = route?.params?.applicationId;

  const [approveNotes, setApproveNotes] = useState('');
  const [rejectReason, setRejectReason] = useState('');
  const [fieldsCsv, setFieldsCsv] = useState('');
  const [blockReason, setBlockReason] = useState('');
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['admin-registration-detail', applicationId],
    enabled: Boolean(applicationId),
    queryFn: () => adminUsersApi.getRegistrationDetail(applicationId),
  });

  const invalidateAll = () => {
    qc.invalidateQueries({ queryKey: ['admin-registration-detail', applicationId] });
    qc.invalidateQueries({ queryKey: ['admin-registrations'] });
    qc.invalidateQueries({ queryKey: ['admin-students'] });
    qc.invalidateQueries({ queryKey: ['admin-teachers'] });
    qc.invalidateQueries({ queryKey: ['admin-blocked-emails'] });
  };

  const approveMut = useMutation({
    mutationFn: () => adminUsersApi.approveRegistration(applicationId, approveNotes.trim() || undefined),
    onSuccess: () => {
      setFeedback({ ok: true, text: 'Application approved and account activated.' });
      setApproveNotes('');
      invalidateAll();
    },
    onError: (e: any) =>
      setFeedback({ ok: false, text: e?.response?.data?.error?.message || 'Approval failed.' }),
  });

  const rejectMut = useMutation({
    mutationFn: () => {
      const fieldsToCorrect = fieldsCsv
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      return adminUsersApi.rejectRegistration(applicationId, {
        reason: rejectReason.trim(),
        fieldsToCorrect,
      });
    },
    onSuccess: () => {
      setFeedback({ ok: true, text: 'Application rejected and applicant notified.' });
      setRejectReason('');
      setFieldsCsv('');
      invalidateAll();
    },
    onError: (e: any) =>
      setFeedback({ ok: false, text: e?.response?.data?.error?.message || 'Rejection failed.' }),
  });

  const statusMut = useMutation({
    mutationFn: (status: 'ACTIVE' | 'DEACTIVATED' | 'SUSPENDED') =>
      adminUsersApi.changeUserAccountStatus(data.user.id, { status, reason: blockReason.trim() || undefined }),
    onSuccess: (_res, status) => {
      setFeedback({ ok: true, text: `Account status changed to ${status}.` });
      invalidateAll();
    },
    onError: (e: any) =>
      setFeedback({ ok: false, text: e?.response?.data?.error?.message || 'Status update failed.' }),
  });

  const blockEmailMut = useMutation({
    mutationFn: () =>
      adminUsersApi.blockEmail({
        email: data.user.email,
        reason: blockReason.trim() || 'Blocked during registration review',
      }),
    onSuccess: () => {
      setFeedback({ ok: true, text: 'Email address blocked.' });
      setBlockReason('');
      invalidateAll();
    },
    onError: (e: any) =>
      setFeedback({ ok: false, text: e?.response?.data?.error?.message || 'Email block failed.' }),
  });

  if (isLoading) {
    return (
      <ScreenContainer>
        <StateNotice title="Loading application..." />
      </ScreenContainer>
    );
  }
  if (isError || !data) {
    return (
      <ScreenContainer>
        <StateNotice title="Could not load application." actionLabel="Retry" onAction={refetch} isError />
      </ScreenContainer>
    );
  }

  const u = data.user;
  const st = u?.student;
  const tc = u?.teacher;
  const isTeacher = data.role === 'TEACHER';

  return (
    <ScreenContainer>
      <AppCard glass glow style={{ alignItems: 'center' }}>
        <UserAvatar uri={u?.profileImageUrl} role={data.role} size={84} borderColor={palette.accent} />
        <Text style={[typography.h2, { color: palette.textPrimary, marginTop: spacing.sm }]}>
          {u?.fullName}
        </Text>
        <Text style={[typography.caption, { color: palette.textSecondary }]}>
          @{u?.username} {u?.email ? `· ${u.email}` : ''}
        </Text>
        <View style={styles.badgeRow}>
          <AppBadge label={data.role} inverted />
          <AppBadge label={String(data.status || '').replace(/_/g, ' ')} />
          {isTeacher ? (
            <AppBadge label={u?.emailVerified ? 'EMAIL VERIFIED' : 'EMAIL UNVERIFIED'} />
          ) : null}
        </View>
        <Text style={[typography.caption, { color: palette.textSecondary, marginTop: 6 }]}>
          Resubmissions: {data.resubmissionCount} / {data.maxResubmissions}
        </Text>
      </AppCard>

      {feedback ? (
        <Text
          style={[
            typography.caption,
            { color: feedback.ok ? palette.success : palette.danger, fontWeight: '700', textAlign: 'center' },
          ]}
        >
          {feedback.text}
        </Text>
      ) : null}

      {/* Personal Details */}
      <AppCard glass>
        <Text style={[typography.h3, { color: palette.textPrimary, marginBottom: spacing.xs }]}>
          Personal Information
        </Text>
        <DetailRow label="Full Name" value={u?.fullName} />
        <DetailRow label="Email" value={u?.email} />
        <DetailRow label="Phone" value={u?.phone} />
        <DetailRow label="Gender" value={u?.gender} />
        <DetailRow label="City / Town" value={u?.cityTown} />
        <DetailRow label="Account Status" value={u?.accountStatus} />
      </AppCard>

      {/* Student-specific Details */}
      {st ? (
        <AppCard glass>
          <Text style={[typography.h3, { color: palette.textPrimary, marginBottom: spacing.xs }]}>
            Student Academic & Guardian Details
          </Text>
          <DetailRow label="Student ID" value={st.admissionNumber} />
          <DetailRow label="School Name" value={st.schoolName} />
          <DetailRow label="Date of Birth" value={st.dateOfBirth ? String(st.dateOfBirth).slice(0, 10) : null} />
          <DetailRow label="Address" value={st.address} />
          <DetailRow label="Grade" value={st.grade ? pickLocalized(lang, st.grade.nameEn, st.grade.nameTa) : null} />
          <DetailRow
            label="Enrolled Subjects"
            value={
              st.studentSubjects?.length
                ? st.studentSubjects
                    .map((ss: any) => pickLocalized(lang, ss.subject?.nameEn, ss.subject?.nameTa))
                    .join(', ')
                : 'None'
            }
          />
          <DetailRow label="Learning Language" value={st.learningLanguage} />
          <DetailRow label="Batch" value={st.batchName} />
          <DetailRow label="Parent / Guardian" value={`${st.guardianName || '—'} (${st.guardianRelationship || '—'})`} />
          <DetailRow label="Primary Parent Phone" value={st.guardianPhone} />
          <DetailRow label="Alt Parent Phone" value={st.guardianAltPhone} />
          <DetailRow label="Parent Email" value={st.guardianEmail} />
          <DetailRow
            label="Emergency Contact"
            value={
              st.emergencyContactName
                ? `${st.emergencyContactName} (${st.emergencyContactPhone || '—'})`
                : null
            }
          />
          <DetailRow label="Guardian Consent" value={st.guardianConsentAccepted ? 'Accepted' : 'Not recorded'} />
          {Array.isArray(st.siblingsJson) && st.siblingsJson.length > 0 ? (
            <DetailRow
              label="Siblings at Centre"
              value={st.siblingsJson
                .map((s: any) => `${s.fullName} (${s.relationship}${s.gradeName ? `, ${s.gradeName}` : ''})`)
                .join(' · ')}
            />
          ) : null}
        </AppCard>
      ) : null}

      {/* Teacher-specific Details (includes Admin-only salary scale) */}
      {tc ? (
        <AppCard glass>
          <Text style={[typography.h3, { color: palette.textPrimary, marginBottom: spacing.xs }]}>
            Teacher Professional Details
          </Text>
          <DetailRow label="Teacher ID" value={tc.employeeNumber} />
          <DetailRow label="Teacher Type" value={tc.teacherType} />
          {tc.schoolName ? <DetailRow label="School Name" value={tc.schoolName} /> : null}
          {tc.schoolAddress ? <DetailRow label="School Address" value={tc.schoolAddress} /> : null}
          <DetailRow label="Employment Status" value={tc.employmentStatus} />
          <DetailRow label="Teaching Experience" value={tc.teachingExperience} />
          <DetailRow
            label="Education Levels"
            value={Array.isArray(tc.educationLevelsJson) ? tc.educationLevelsJson.join(', ') : null}
          />
          <DetailRow
            label="Assigned Subjects & Grades"
            value={
              tc.teacherAssignments?.length
                ? tc.teacherAssignments
                    .map(
                      (a: any) =>
                        `${pickLocalized(lang, a.grade?.nameEn, a.grade?.nameTa)} - ${pickLocalized(lang, a.subject?.nameEn, a.subject?.nameTa)}`,
                    )
                    .join(', ')
                : 'None'
            }
          />
          <DetailRow label="Educational Qualifications" value={tc.educationalQualifications} />
          <DetailRow label="Professional Qualifications" value={tc.professionalQualifications} />
          <DetailRow label="Monthly Salary / Scale (Admin Only)" value={tc.monthlySalaryScale} />
          <DetailRow label="Additional Info" value={tc.additionalInfo} />
        </AppCard>
      ) : null}

      {/* Admin Decision Controls */}
      <AppCard glass glow>
        <Text style={[typography.h3, { color: palette.textPrimary, marginBottom: spacing.sm }]}>
          Administrator Review Actions
        </Text>
        <AppInput
          label="Approval Notes (optional)"
          value={approveNotes}
          onChangeText={setApproveNotes}
          placeholder="Welcome note or remarks..."
        />
        <AppButton
          title="Approve & Activate Account"
          onPress={() => approveMut.mutate()}
          loading={approveMut.isPending}
        />

        <View style={{ height: spacing.md }} />
        <AppInput
          label="Rejection Reason (required to reject)"
          value={rejectReason}
          onChangeText={setRejectReason}
          multiline
          placeholder="Explain what needs correction..."
        />
        <AppInput
          label="Fields to Correct (comma-separated, optional)"
          value={fieldsCsv}
          onChangeText={setFieldsCsv}
          placeholder="e.g. schoolName, emergencyContactPhone"
        />
        <AppButton
          title="Reject Application"
          variant="outline"
          onPress={() => {
            if (!rejectReason.trim()) {
              setFeedback({ ok: false, text: 'Enter a rejection reason first.' });
              return;
            }
            rejectMut.mutate();
          }}
          loading={rejectMut.isPending}
        />

        <View style={{ height: spacing.md }} />
        <Text style={[typography.caption, { color: palette.textSecondary, fontWeight: '700', marginBottom: 6 }]}>
          Account Status & Email Blocking
        </Text>
        <AppInput
          label="Reason (for status change / email block)"
          value={blockReason}
          onChangeText={setBlockReason}
          placeholder="Reason for suspension, deactivation, or block"
        />
        <View style={styles.btnRow}>
          <AppButton
            title="Suspend"
            variant="outline"
            onPress={() => statusMut.mutate('SUSPENDED')}
            loading={statusMut.isPending}
            style={{ flex: 1 }}
          />
          <AppButton
            title="Deactivate"
            variant="outline"
            onPress={() => statusMut.mutate('DEACTIVATED')}
            loading={statusMut.isPending}
            style={{ flex: 1 }}
          />
          <AppButton
            title="Activate"
            onPress={() => statusMut.mutate('ACTIVE')}
            loading={statusMut.isPending}
            style={{ flex: 1 }}
          />
        </View>
        {u?.email ? (
          <AppButton
            title={`Block Email (${u.email})`}
            variant="outline"
            onPress={() => blockEmailMut.mutate()}
            loading={blockEmailMut.isPending}
            style={{ marginTop: spacing.sm }}
          />
        ) : null}
      </AppCard>

      {/* Application Timeline */}
      {Array.isArray(data.events) && data.events.length > 0 ? (
        <AppCard>
          <Text style={[typography.h3, { color: palette.textPrimary, marginBottom: spacing.xs }]}>
            Application & Resubmission History
          </Text>
          {data.events.map((ev: any) => (
            <View key={ev.id} style={[styles.eventRow, { borderColor: palette.border }]}>
              <Text style={[typography.caption, { color: palette.accent, fontWeight: '700' }]}>
                {ev.eventType} {ev.resubmissionNumber ? `(Attempt #${ev.resubmissionNumber})` : ''}
              </Text>
              {ev.reason ? (
                <Text style={[typography.caption, { color: palette.textPrimary }]}>{ev.reason}</Text>
              ) : null}
              <Text style={[typography.caption, { color: palette.textSecondary }]}>
                {String(ev.createdAt).slice(0, 16).replace('T', ' ')}
              </Text>
            </View>
          ))}
        </AppCard>
      ) : null}
    </ScreenContainer>
  );
};

const styles = StyleSheet.create({
  badgeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 8, justifyContent: 'center' },
  btnRow: { flexDirection: 'row', gap: 8 },
  eventRow: { borderTopWidth: 1, paddingVertical: 8, gap: 2 },
});
