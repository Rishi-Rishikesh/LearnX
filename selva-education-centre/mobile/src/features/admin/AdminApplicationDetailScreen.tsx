import React, { useState } from 'react';
import { Modal, Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTheme } from '../../theme/ThemeContext';
import { radii, spacing, typography } from '../../theme/tokens';
import {
  AppBadge,
  AppButton,
  AppCard,
  AppInput,
  ScreenContainer,
  SkeletonCard,
  StateNotice,
} from '../../components/ui/Primitives';
import { UserAvatar } from '../../components/ui/UserAvatar';
import { adminUsersApi } from '../../api/endpoints';
import { usePreferencesStore } from '../../store/preferencesStore';
import { pickLocalized } from '../../i18n';

type ReviewActionModal = 'APPROVE' | 'REQUEST_CORRECTION' | 'REJECT' | null;

const DetailRow: React.FC<{ label: string; value?: string | null }> = ({ label, value }) => {
  const { palette } = useTheme();
  return (
    <View style={[styles.detailRow, { borderBottomColor: palette.divider }]}>
      <Text style={[styles.detailLabel, { color: palette.textSecondary }]}>{label}</Text>
      <Text style={[styles.detailValue, { color: palette.textPrimary }]}>{value || '—'}</Text>
    </View>
  );
};

const SectionTitle: React.FC<{ title: string }> = ({ title }) => {
  const { palette } = useTheme();
  return (
    <View style={styles.sectionTitleRow}>
      <View style={[styles.sectionPip, { backgroundColor: palette.accent }]} />
      <Text style={[typography.h3, { color: palette.textPrimary }]}>{title}</Text>
    </View>
  );
};

export const AdminApplicationDetailScreen: React.FC<{ route: any; navigation: any }> = ({ route }) => {
  const { palette } = useTheme();
  const lang = usePreferencesStore((s) => s.language);
  const qc = useQueryClient();
  const applicationId: string = route?.params?.applicationId;

  const [activeAction, setActiveAction] = useState<ReviewActionModal>(null);
  const [commentText, setCommentText] = useState('');
  const [fieldsCsv, setFieldsCsv] = useState('');
  const [alsoBlockEmail, setAlsoBlockEmail] = useState(false);
  const [showAdvancedStatus, setShowAdvancedStatus] = useState(false);
  const [statusReason, setStatusReason] = useState('');
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['admin-registration-detail', applicationId],
    enabled: Boolean(applicationId),
    queryFn: () => adminUsersApi.getRegistrationDetail(applicationId),
  });

  const invalidateAll = () => {
    qc.invalidateQueries({ queryKey: ['admin-registration-detail', applicationId] });
    qc.invalidateQueries({ queryKey: ['admin-registrations'] });
    qc.invalidateQueries({ queryKey: ['admin-registrations-summary'] });
    qc.invalidateQueries({ queryKey: ['admin-students'] });
    qc.invalidateQueries({ queryKey: ['admin-teachers'] });
    qc.invalidateQueries({ queryKey: ['admin-blocked-emails'] });
  };

  const closeModal = () => {
    setActiveAction(null);
    setCommentText('');
    setFieldsCsv('');
    setAlsoBlockEmail(false);
  };

  const approveMut = useMutation({
    mutationFn: () => adminUsersApi.approveRegistration(applicationId, commentText.trim() || undefined),
    onSuccess: () => {
      closeModal();
      setFeedback({ ok: true, text: 'Application approved. Account is now Active and applicant notified.' });
      invalidateAll();
    },
    onError: (e: any) =>
      setFeedback({ ok: false, text: e?.response?.data?.error?.message || 'Approval failed.' }),
  });

  const rejectOrCorrectMut = useMutation({
    mutationFn: async (mode: 'REJECT' | 'REQUEST_CORRECTION') => {
      const fieldsToCorrect = fieldsCsv
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const res = await adminUsersApi.rejectRegistration(applicationId, {
        reason: commentText.trim(),
        fieldsToCorrect,
        actionType: mode,
      });
      if (mode === 'REJECT' && alsoBlockEmail && data?.user?.email) {
        await adminUsersApi.blockEmail({
          email: data.user.email,
          reason: commentText.trim() || 'Blocked on application rejection',
        });
      }
      return res;
    },
    onSuccess: (_res, mode) => {
      closeModal();
      setFeedback({
        ok: true,
        text:
          mode === 'REQUEST_CORRECTION'
            ? 'Correction requested. Applicant has been notified to edit and resubmit.'
            : alsoBlockEmail
              ? 'Application rejected and email address blocked.'
              : 'Application rejected and applicant notified.',
      });
      invalidateAll();
    },
    onError: (e: any) =>
      setFeedback({ ok: false, text: e?.response?.data?.error?.message || 'Review action failed.' }),
  });

  const statusMut = useMutation({
    mutationFn: (status: 'ACTIVE' | 'DEACTIVATED' | 'SUSPENDED') =>
      adminUsersApi.changeUserAccountStatus(data.user.id, {
        status,
        reason: statusReason.trim() || undefined,
      }),
    onSuccess: (_res, status) => {
      setStatusReason('');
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
        reason: statusReason.trim() || 'Blocked by administrator',
      }),
    onSuccess: () => {
      setStatusReason('');
      setFeedback({ ok: true, text: 'Email address blocked from future registrations.' });
      invalidateAll();
    },
    onError: (e: any) =>
      setFeedback({ ok: false, text: e?.response?.data?.error?.message || 'Email block failed.' }),
  });

  if (isLoading) {
    return (
      <ScreenContainer>
        <SkeletonCard />
        <SkeletonCard />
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
  const emailVerified = Boolean(u?.emailVerifiedAt);
  const resubCount = data.resubmissionCount ?? 0;
  const maxResub = data.maxResubmissions ?? 3;
  const isLocked = Boolean(data.isLockedAfterMax || resubCount >= maxResub);

  const handleConfirmModal = () => {
    if (activeAction === 'APPROVE') {
      approveMut.mutate();
      return;
    }
    if (commentText.trim().length < 3) {
      setFeedback({ ok: false, text: 'Please enter a clear comment/reason (at least 3 characters).' });
      return;
    }
    if (activeAction === 'REQUEST_CORRECTION') {
      rejectOrCorrectMut.mutate('REQUEST_CORRECTION');
    } else if (activeAction === 'REJECT') {
      rejectOrCorrectMut.mutate('REJECT');
    }
  };

  return (
    <ScreenContainer>
      {/* Applicant Summary Header */}
      <AppCard glass style={{ alignItems: 'center' }}>
        <UserAvatar uri={u?.profileImageUrl} role={data.role} size={78} borderColor={palette.accent} />
        <Text style={[typography.h2, { color: palette.textPrimary, marginTop: spacing.sm }]}>
          {u?.fullName}
        </Text>
        <Text style={[typography.caption, { color: palette.textSecondary, marginTop: 2 }]}>
          @{u?.username}
          {u?.email ? ` · ${u.email}` : ''}
        </Text>

        <View style={styles.badgeRow}>
          <AppBadge label={isTeacher ? 'TEACHER' : 'STUDENT'} inverted />
          <AppBadge label={String(data.status || '').replace(/_/g, ' ')} />
          {isTeacher ? (
            <AppBadge label={emailVerified ? 'EMAIL VERIFIED' : 'EMAIL UNVERIFIED'} />
          ) : null}
        </View>

        <View
          style={[
            styles.resubBanner,
            {
              backgroundColor: isLocked ? palette.dangerBg : palette.surfaceElevated,
              borderColor: isLocked ? palette.danger : palette.border,
            },
          ]}
        >
          <Text
            style={[
              typography.caption,
              { color: isLocked ? palette.danger : palette.textSecondary, fontWeight: '700' },
            ]}
          >
            Resubmissions: {resubCount} / {maxResub}
            {isLocked ? ' · Max limit reached (Admin intervention required)' : ''}
          </Text>
        </View>
      </AppCard>

      {feedback ? (
        <View
          style={[
            styles.feedbackBox,
            {
              backgroundColor: feedback.ok ? palette.successBg : palette.dangerBg,
              borderColor: feedback.ok ? palette.success : palette.danger,
            },
          ]}
        >
          <Text
            style={[
              typography.caption,
              { color: feedback.ok ? palette.success : palette.danger, fontWeight: '700' },
            ]}
          >
            {feedback.text}
          </Text>
        </View>
      ) : null}

      {/* 3 Clean Primary Review Actions */}
      <AppCard glass>
        <SectionTitle title="Admin Review Decision" />
        <View style={{ gap: 10, marginTop: spacing.sm }}>
          <AppButton
            title="Approve Application"
            onPress={() => setActiveAction('APPROVE')}
          />
          <View style={styles.btnRow}>
            <AppButton
              title="Request Correction"
              variant="outline"
              onPress={() => setActiveAction('REQUEST_CORRECTION')}
              style={{ flex: 1 }}
            />
            <AppButton
              title="Reject Application"
              variant="outline"
              onPress={() => setActiveAction('REJECT')}
              style={{ flex: 1 }}
            />
          </View>
        </View>
      </AppCard>

      {/* Personal Information */}
      <AppCard glass>
        <SectionTitle title="Personal Information" />
        <DetailRow label="Full Name" value={u?.fullName} />
        <DetailRow label="Username" value={u?.username ? `@${u.username}` : null} />
        <DetailRow label="Email Address" value={u?.email} />
        <DetailRow label="Contact Number" value={u?.phone} />
        <DetailRow label="Gender" value={u?.gender} />
        <DetailRow label="City / Town" value={u?.cityTown} />
        {st?.dateOfBirth ? <DetailRow label="Date of Birth" value={String(st.dateOfBirth).slice(0, 10)} /> : null}
        {st?.address ? <DetailRow label="Residential Address" value={st.address} /> : null}
        {tc?.dateOfBirth ? <DetailRow label="Date of Birth" value={String(tc.dateOfBirth).slice(0, 10)} /> : null}
        {tc?.address ? <DetailRow label="Residential Address" value={tc.address} /> : null}
      </AppCard>

      {/* Student-specific Structured Cards */}
      {st ? (
        <>
          <AppCard glass>
            <SectionTitle title="Academic Information" />
            <DetailRow label="Student ID" value={st.admissionNumber} />
            <DetailRow label="School Name" value={st.schoolName} />
            <DetailRow
              label="Grade / Class"
              value={st.grade ? pickLocalized(lang, st.grade.nameEn, st.grade.nameTa) : null}
            />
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
            <DetailRow label="Preferred Language" value={st.learningLanguage} />
            <DetailRow label="Batch" value={st.batchName} />
            {Array.isArray(st.siblingsJson) && st.siblingsJson.length > 0 ? (
              <DetailRow
                label="Siblings at Centre"
                value={st.siblingsJson
                  .map((s: any) => `${s.fullName} (${s.relationship}${s.gradeName ? `, ${s.gradeName}` : ''})`)
                  .join(' · ')}
              />
            ) : null}
          </AppCard>

          <AppCard glass>
            <SectionTitle title="Parent / Guardian Information" />
            <DetailRow label="Full Name" value={st.guardianName} />
            <DetailRow label="Relationship" value={st.guardianRelationship} />
            <DetailRow label="Primary Contact" value={st.guardianPhone} />
            <DetailRow label="Alternative Contact" value={st.guardianAltPhone} />
            <DetailRow label="Parent Email" value={st.guardianEmail} />
            <DetailRow label="Guardian Consent" value={st.guardianConsentAccepted ? 'Accepted' : 'Not recorded'} />
          </AppCard>

          <AppCard glass>
            <SectionTitle title="Emergency Contact" />
            <DetailRow label="Contact Person" value={st.emergencyContactName} />
            <DetailRow label="Emergency Number" value={st.emergencyContactPhone} />
          </AppCard>
        </>
      ) : null}

      {/* Teacher-specific Structured Cards */}
      {tc ? (
        <>
          <AppCard glass>
            <SectionTitle title="Professional Information" />
            <DetailRow label="Teacher ID" value={tc.employeeNumber} />
            <DetailRow label="Teacher Type" value={tc.teacherType} />
            {tc.schoolName ? <DetailRow label="School Name" value={tc.schoolName} /> : null}
            {tc.schoolAddress ? <DetailRow label="School Address" value={tc.schoolAddress} /> : null}
            <DetailRow label="Employment Status" value={tc.employmentStatus} />
            <DetailRow label="Monthly Salary / Scale (Admin Only)" value={tc.monthlySalaryScale} />
          </AppCard>

          <AppCard glass>
            <SectionTitle title="Teaching Subjects & Grades" />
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
                          `${pickLocalized(lang, a.grade?.nameEn, a.grade?.nameTa)} — ${pickLocalized(lang, a.subject?.nameEn, a.subject?.nameTa)}`,
                      )
                      .join('\n')
                  : 'None assigned'
              }
            />
          </AppCard>

          <AppCard glass>
            <SectionTitle title="Qualifications & Experience" />
            <DetailRow label="Teaching Experience" value={tc.teachingExperience} />
            <DetailRow label="Educational Qualifications" value={tc.educationalQualifications} />
            <DetailRow label="Professional Qualifications" value={tc.professionalQualifications} />
            <DetailRow label="Additional Information" value={tc.additionalInfo} />
          </AppCard>
        </>
      ) : null}

      {/* Registration Metadata Card */}
      <AppCard glass>
        <SectionTitle title="Registration Information" />
        <DetailRow label="Account Status" value={u?.accountStatus} />
        <DetailRow label="Application Status" value={String(data.status || '').replace(/_/g, ' ')} />
        <DetailRow
          label="Submitted At"
          value={data.submittedAt ? String(data.submittedAt).slice(0, 16).replace('T', ' ') : null}
        />
        {data.lastResubmittedAt ? (
          <DetailRow
            label="Last Resubmitted"
            value={String(data.lastResubmittedAt).slice(0, 16).replace('T', ' ')}
          />
        ) : null}
        {data.reviewedAt ? (
          <DetailRow
            label="Last Reviewed"
            value={String(data.reviewedAt).slice(0, 16).replace('T', ' ')}
          />
        ) : null}
        {data.rejectionReason ? <DetailRow label="Latest Admin Note" value={data.rejectionReason} /> : null}
      </AppCard>

      {/* Collapsible Account Status & Email Blocking */}
      <AppCard>
        <Pressable
          onPress={() => setShowAdvancedStatus((v) => !v)}
          style={styles.advancedToggle}
        >
          <Text style={[typography.h3, { color: palette.textPrimary }]}>
            Account Status & Email Blocking
          </Text>
          <Text style={[typography.caption, { color: palette.accentBright, fontWeight: '700' }]}>
            {showAdvancedStatus ? 'Hide' : 'Manage ›'}
          </Text>
        </Pressable>

        {showAdvancedStatus ? (
          <View style={{ marginTop: spacing.sm, gap: spacing.sm }}>
            <AppInput
              label="Reason (optional for status change, required to block email)"
              value={statusReason}
              onChangeText={setStatusReason}
              placeholder="Reason for status update or email block..."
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
              />
            ) : null}
          </View>
        ) : null}
      </AppCard>

      {/* Application & Resubmission History */}
      {Array.isArray(data.events) && data.events.length > 0 ? (
        <AppCard>
          <SectionTitle title="Application & Resubmission History" />
          <View style={{ marginTop: 6 }}>
            {data.events.map((ev: any) => (
              <View key={ev.id} style={[styles.eventRow, { borderTopColor: palette.divider }]}>
                <Text style={[typography.caption, { color: palette.accentBright, fontWeight: '700' }]}>
                  {String(ev.eventType || '').replace(/_/g, ' ')}
                  {ev.resubmissionNumber ? ` · Attempt #${ev.resubmissionNumber}` : ''}
                </Text>
                {ev.reason ? (
                  <Text style={[typography.caption, { color: palette.textPrimary }]}>{ev.reason}</Text>
                ) : null}
                <Text style={[typography.caption, { color: palette.textMuted }]}>
                  {String(ev.createdAt).slice(0, 16).replace('T', ' ')}
                  {ev.actor?.fullName ? ` · by ${ev.actor.fullName}` : ''}
                </Text>
              </View>
            ))}
          </View>
        </AppCard>
      ) : null}

      {/* Clean Confirmation & Comments Modal for Approve / Request Correction / Reject */}
      <Modal
        visible={activeAction !== null}
        transparent
        animationType="fade"
        onRequestClose={closeModal}
      >
        <View style={styles.modalOverlay}>
          <View
            style={[
              styles.modalCard,
              { backgroundColor: palette.surfaceElevated, borderColor: palette.border },
            ]}
          >
            <Text style={[typography.h2, { color: palette.textPrimary }]}>
              {activeAction === 'APPROVE'
                ? 'Approve Application'
                : activeAction === 'REQUEST_CORRECTION'
                  ? 'Request Correction'
                  : 'Reject Application'}
            </Text>
            <Text style={[typography.caption, { color: palette.textSecondary, marginTop: 4, marginBottom: spacing.md }]}>
              {activeAction === 'APPROVE'
                ? `Activate ${u?.fullName}'s account and send approval notification.`
                : activeAction === 'REQUEST_CORRECTION'
                  ? 'Specify what needs correction. The applicant can edit and resubmit (up to 3 times).'
                  : 'Provide a clear reason for rejection. History will be preserved.'}
            </Text>

            <AppInput
              label={
                activeAction === 'APPROVE'
                  ? 'Welcome Note / Comment (optional)'
                  : activeAction === 'REQUEST_CORRECTION'
                    ? 'Correction Comments *'
                    : 'Rejection Reason *'
              }
              value={commentText}
              onChangeText={setCommentText}
              multiline
              placeholder={
                activeAction === 'APPROVE'
                  ? 'Optional note to applicant...'
                  : 'Explain clearly what needs to be fixed...'
              }
            />

            {activeAction !== 'APPROVE' ? (
              <AppInput
                label="Fields to Correct (comma-separated, optional)"
                value={fieldsCsv}
                onChangeText={setFieldsCsv}
                placeholder="e.g. schoolName, emergencyContactPhone"
              />
            ) : null}

            {activeAction === 'REJECT' && u?.email ? (
              <View style={styles.switchRow}>
                <Text style={[typography.caption, { color: palette.textPrimary, flex: 1 }]}>
                  Also block email ({u.email}) from creating new registrations
                </Text>
                <Switch
                  value={alsoBlockEmail}
                  onValueChange={setAlsoBlockEmail}
                  trackColor={{ false: palette.border, true: palette.accent }}
                />
              </View>
            ) : null}

            <View style={[styles.btnRow, { marginTop: spacing.md }]}>
              <AppButton title="Cancel" variant="outline" onPress={closeModal} style={{ flex: 1 }} />
              <AppButton
                title={
                  activeAction === 'APPROVE'
                    ? 'Confirm Approval'
                    : activeAction === 'REQUEST_CORRECTION'
                      ? 'Send Request'
                      : 'Confirm Reject'
                }
                onPress={handleConfirmModal}
                loading={approveMut.isPending || rejectOrCorrectMut.isPending}
                style={{ flex: 1 }}
              />
            </View>
          </View>
        </View>
      </Modal>
    </ScreenContainer>
  );
};

const styles = StyleSheet.create({
  badgeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 10,
    justifyContent: 'center',
  },
  resubBanner: {
    marginTop: 10,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radii.pill,
    borderWidth: 1,
  },
  feedbackBox: {
    borderRadius: radii.md,
    borderWidth: 1,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
  },
  sectionTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 6,
  },
  sectionPip: {
    width: 3,
    height: 16,
    borderRadius: 2,
  },
  detailRow: {
    paddingVertical: 8,
    borderBottomWidth: 1,
    gap: 2,
  },
  detailLabel: {
    fontSize: 12,
    fontWeight: '500',
  },
  detailValue: {
    fontSize: 14.5,
    fontWeight: '600',
  },
  btnRow: {
    flexDirection: 'row',
    gap: 8,
  },
  advancedToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  eventRow: {
    borderTopWidth: 1,
    paddingVertical: 8,
    gap: 2,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.65)',
    justifyContent: 'center',
    padding: spacing.lg,
  },
  modalCard: {
    borderRadius: radii.lg,
    borderWidth: 1,
    padding: spacing.lg,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 4,
  },
});
