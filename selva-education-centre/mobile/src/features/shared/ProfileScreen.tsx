import React, { useEffect, useState } from 'react';
import { Image, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../theme/ThemeContext';
import { radii, spacing, typography } from '../../theme/tokens';
import { AppBadge, AppButton, AppCard, AppInput, ScreenContainer, StateNotice } from '../../components/ui/Primitives';
import { UserAvatar } from '../../components/ui/UserAvatar';
import { profileApi } from '../../api/endpoints';
import { useAuthStore } from '../../store/authStore';
import { usePreferencesStore } from '../../store/preferencesStore';
import { pickLocalized } from '../../i18n';

interface PickedAvatar {
  uri: string;
  name: string;
  mimeType: string;
}

function extractApiError(err: unknown, fallback: string): string {
  return (
    (err as { response?: { data?: { error?: { message?: string } } } })?.response?.data?.error?.message || fallback
  );
}

/**
 * Reusable role-specific Profile screen (Student / Teacher / Admin).
 * Preserves existing Selva theme, glass cards, and layout.
 * Admin-controlled fields (Student ID, Grade, Subjects, Teacher ID, Assignments) are strictly read-only.
 */
export const ProfileScreen: React.FC = () => {
  const { t } = useTranslation();
  const { palette } = useTheme();
  const lang = usePreferencesStore((s) => s.language);
  const refreshProfile = useAuthStore((s) => s.refreshProfile);
  const qc = useQueryClient();

  const { data: profile, isLoading, isError, refetch } = useQuery({
    queryKey: ['my-profile'],
    queryFn: profileApi.getMe,
  });

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [qualification, setQualification] = useState('');
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const [previewAvatar, setPreviewAvatar] = useState<PickedAvatar | null>(null);
  const [uploadPct, setUploadPct] = useState<number | null>(null);
  const [showChangeForm, setShowChangeForm] = useState(false);
  const [changeType, setChangeType] = useState<'GRADE_CHANGE' | 'SUBJECT_CHANGE' | 'CLASS_ASSIGNMENT_CHANGE'>(
    'SUBJECT_CHANGE',
  );
  const [changeReason, setChangeReason] = useState('');

  const { data: myChangeRequests } = useQuery({
    queryKey: ['my-change-requests'],
    enabled: Boolean(profile && profile.role !== 'ADMIN'),
    queryFn: profileApi.listChangeRequests,
  });

  const submitChangeMutation = useMutation({
    mutationFn: () =>
      profileApi.submitChangeRequest({
        requestType: changeType,
        requestedData: { summary: changeReason.trim() },
        reason: changeReason.trim(),
      }),
    onSuccess: () => {
      setChangeReason('');
      setShowChangeForm(false);
      setFeedback({ ok: true, text: 'Change request submitted to Administrator for review.' });
      qc.invalidateQueries({ queryKey: ['my-change-requests'] });
    },
    onError: (err) => setFeedback({ ok: false, text: extractApiError(err, t('common.errorGeneric')) }),
  });

  useEffect(() => {
    if (!profile) return;
    setFullName(profile.fullName ?? '');
    setEmail(profile.email ?? '');
    setPhone(profile.phone ?? '');
    setAddress(profile.student?.address ?? '');
    setQualification(profile.teacher?.qualification ?? '');
  }, [profile]);

  const updateMutation = useMutation({
    mutationFn: () =>
      profileApi.updateMe({
        fullName: fullName.trim() || undefined,
        email: email.trim() || null,
        phone: phone.trim() || null,
        ...(profile?.role === 'STUDENT' ? { address: address.trim() || null } : {}),
        ...(profile?.role === 'TEACHER' ? { qualification: qualification.trim() || null } : {}),
      }),
    onSuccess: async () => {
      setFeedback({ ok: true, text: 'Profile updated successfully.' });
      qc.invalidateQueries({ queryKey: ['my-profile'] });
      await refreshProfile().catch(() => {});
    },
    onError: (err) => setFeedback({ ok: false, text: extractApiError(err, t('common.errorGeneric')) }),
  });

  const uploadAvatarMutation = useMutation({
    mutationFn: (file: PickedAvatar) => {
      setUploadPct(0);
      return profileApi.uploadAvatar(file, (pct) => setUploadPct(pct));
    },
    onSuccess: async () => {
      setPreviewAvatar(null);
      setUploadPct(null);
      setFeedback({ ok: true, text: 'Profile picture updated successfully.' });
      qc.invalidateQueries({ queryKey: ['my-profile'] });
      await refreshProfile().catch(() => {});
    },
    onError: (err) => {
      setUploadPct(null);
      setFeedback({ ok: false, text: extractApiError(err, 'Failed to upload photo. Existing image kept.') });
    },
  });

  const removeAvatarMutation = useMutation({
    mutationFn: profileApi.removeAvatar,
    onSuccess: async () => {
      setFeedback({ ok: true, text: 'Profile picture removed. Default avatar restored.' });
      qc.invalidateQueries({ queryKey: ['my-profile'] });
      await refreshProfile().catch(() => {});
    },
    onError: (err) => setFeedback({ ok: false, text: extractApiError(err, t('common.errorGeneric')) }),
  });

  const pickImage = async (source: 'gallery' | 'camera') => {
    setFeedback(null);
    const perm =
      source === 'camera'
        ? await ImagePicker.requestCameraPermissionsAsync()
        : await ImagePicker.requestMediaLibraryPermissionsAsync();

    if (!perm.granted) {
      setFeedback({ ok: false, text: `Permission required to access ${source}.` });
      return;
    }

    const res =
      source === 'camera'
        ? await ImagePicker.launchCameraAsync({
            allowsEditing: true,
            aspect: [1, 1],
            quality: 0.82,
          })
        : await ImagePicker.launchImageLibraryAsync({
            mediaTypes: ['images'],
            allowsEditing: true,
            aspect: [1, 1],
            quality: 0.82,
          });

    if (res.canceled || !res.assets?.[0]) return;
    const asset = res.assets[0];
    const mime = asset.mimeType || 'image/jpeg';
    const ext = mime.includes('png') ? 'png' : mime.includes('webp') ? 'webp' : 'jpg';
    setPreviewAvatar({
      uri: asset.uri,
      name: asset.fileName || `avatar-${Date.now()}.${ext}`,
      mimeType: mime,
    });
  };

  if (isLoading) {
    return (
      <ScreenContainer>
        <StateNotice title={t('common.loading')} />
      </ScreenContainer>
    );
  }
  if (isError || !profile) {
    return (
      <ScreenContainer>
        <StateNotice title={t('common.errorGeneric')} actionLabel={t('common.retry')} onAction={refetch} isError />
      </ScreenContainer>
    );
  }

  const isStudent = profile.role === 'STUDENT';
  const isTeacher = profile.role === 'TEACHER';
  const roleLabel = isStudent ? 'Student' : isTeacher ? 'Teacher' : 'Academy Admin';

  return (
    <ScreenContainer>
      {/* Header Avatar Card */}
      <AppCard glass glow style={styles.avatarCard}>
        <UserAvatar uri={profile.profileImageUrl} role={profile.role} size={104} borderColor={palette.accent} />
        <Text style={[typography.h2, { color: palette.textPrimary, marginTop: spacing.sm }]}>
          {profile.fullName}
        </Text>
        <View style={styles.badgeRow}>
          <AppBadge label={roleLabel} inverted />
          <AppBadge label={profile.accountStatus || (profile.isActive ? 'ACTIVE' : 'INACTIVE')} />
        </View>

        <View style={[styles.rowGap, { marginTop: spacing.md }]}>
          <AppButton title="Gallery" onPress={() => pickImage('gallery')} style={{ flex: 1 }} />
          <AppButton title="Camera" variant="outline" onPress={() => pickImage('camera')} style={{ flex: 1 }} />
        </View>
        {profile.profileImageUrl ? (
          <Pressable
            onPress={() => removeAvatarMutation.mutate()}
            disabled={removeAvatarMutation.isPending}
            style={{ marginTop: spacing.sm }}
          >
            <Text style={[typography.caption, { color: palette.danger, fontWeight: '600' }]}>
              {removeAvatarMutation.isPending ? 'Removing...' : 'Remove Photo & Restore Default'}
            </Text>
          </Pressable>
        ) : null}
      </AppCard>

      {feedback ? (
        <Text
          style={[
            typography.caption,
            { color: feedback.ok ? palette.success : palette.danger, fontWeight: '600', textAlign: 'center' },
          ]}
        >
          {feedback.text}
        </Text>
      ) : null}

      {/* Role-Specific Read-Only Academic / Admin Information */}
      <AppCard glass>
        <Text style={[typography.h3, { color: palette.textPrimary, marginBottom: spacing.sm }]}>
          {isStudent ? 'Academic Details' : isTeacher ? 'Teaching Assignment' : 'Administrator Account'}
        </Text>

        {isStudent && profile.student ? (
          <View style={{ gap: 6 }}>
            <ReadOnlyRow label="Student ID" value={profile.student.admissionNumber} />
            <ReadOnlyRow
              label="Grade / Class"
              value={pickLocalized(lang, profile.student.grade?.nameEn, profile.student.grade?.nameTa)}
            />
            <ReadOnlyRow
              label="Registered Subjects"
              value={
                profile.student.registeredSubjects?.length
                  ? profile.student.registeredSubjects
                      .map((s: any) => pickLocalized(lang, s.nameEn, s.nameTa))
                      .join(', ')
                  : 'None registered'
              }
            />
            <Text style={[typography.caption, { color: palette.textSecondary, marginTop: 4 }]}>
              Grade, class, Student ID, and registered subjects are managed by the Administrator.
            </Text>
          </View>
        ) : null}

        {isTeacher && profile.teacher ? (
          <View style={{ gap: 6 }}>
            <ReadOnlyRow label="Teacher ID" value={profile.teacher.employeeNumber} />
            <ReadOnlyRow
              label="Assigned Subjects"
              value={
                profile.teacher.assignedSubjects?.length
                  ? profile.teacher.assignedSubjects
                      .map((s: any) => pickLocalized(lang, s.nameEn, s.nameTa))
                      .join(', ')
                  : 'None assigned'
              }
            />
            <ReadOnlyRow
              label="Assigned Classes"
              value={
                profile.teacher.assignedClasses?.length
                  ? profile.teacher.assignedClasses
                      .map((g: any) => pickLocalized(lang, g.nameEn, g.nameTa))
                      .join(', ')
                  : 'None assigned'
              }
            />
            <Text style={[typography.caption, { color: palette.textSecondary, marginTop: 4 }]}>
              Assigned subjects, classes, and Teacher ID are managed by the Administrator.
            </Text>
          </View>
        ) : null}

        {!isStudent && !isTeacher ? (
          <View style={{ gap: 6 }}>
            <ReadOnlyRow label="Admin ID" value={profile.administrator?.id || profile.username} />
            <ReadOnlyRow label="Designation" value={profile.administrator?.designation || 'Academy Administrator'} />
            <ReadOnlyRow label="Username" value={profile.username} />
          </View>
        ) : null}
      </AppCard>

      {/* Editable Personal Information */}
      <AppCard glass>
        <Text style={[typography.h3, { color: palette.textPrimary, marginBottom: spacing.sm }]}>
          Personal Information
        </Text>
        <AppInput label="Full Name" value={fullName} onChangeText={setFullName} />
        <AppInput label="Email Address" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" />
        <AppInput label="Contact Number" value={phone} onChangeText={setPhone} keyboardType="phone-pad" />
        {isStudent ? (
          <AppInput label="Address" value={address} onChangeText={setAddress} multiline />
        ) : null}
        {isTeacher ? (
          <AppInput label="Qualification" value={qualification} onChangeText={setQualification} />
        ) : null}
        <AppButton
          title={t('common.save')}
          onPress={() => updateMutation.mutate()}
          loading={updateMutation.isPending}
        />
      </AppCard>

      {/* Formal Grade / Subject Change Request (Student & Teacher only — never mutates directly) */}
      {isStudent || isTeacher ? (
        <AppCard glass>
          <Text style={[typography.h3, { color: palette.textPrimary }]}>
            Request Grade / Subject Change
          </Text>
          <Text style={[typography.caption, { color: palette.textSecondary, marginTop: 4, marginBottom: spacing.sm }]}>
            Academic assignments require Administrator approval. Submit a request below.
          </Text>
          {showChangeForm ? (
            <>
              <View style={[styles.rowGap, { marginBottom: spacing.sm, flexWrap: 'wrap' }]}>
                {(
                  [
                    { key: 'SUBJECT_CHANGE', label: 'Subjects' },
                    { key: 'GRADE_CHANGE', label: 'Grade' },
                    ...(isTeacher ? [{ key: 'CLASS_ASSIGNMENT_CHANGE' as const, label: 'Classes' }] : []),
                  ] as Array<{ key: 'GRADE_CHANGE' | 'SUBJECT_CHANGE' | 'CLASS_ASSIGNMENT_CHANGE'; label: string }>
                ).map((opt) => (
                  <AppButton
                    key={opt.key}
                    title={opt.label}
                    variant={changeType === opt.key ? 'primary' : 'outline'}
                    onPress={() => setChangeType(opt.key)}
                    style={{ flex: 1 }}
                  />
                ))}
              </View>
              <AppInput
                label="Requested Change & Reason"
                value={changeReason}
                onChangeText={setChangeReason}
                multiline
                placeholder="Describe the grade, class, or subjects you want added/updated..."
              />
              <View style={styles.rowGap}>
                <AppButton
                  title="Cancel"
                  variant="outline"
                  onPress={() => setShowChangeForm(false)}
                  style={{ flex: 1 }}
                />
                <AppButton
                  title="Submit Request"
                  onPress={() => {
                    if (changeReason.trim().length < 5) {
                      setFeedback({ ok: false, text: 'Please describe your requested change (5+ characters).' });
                      return;
                    }
                    submitChangeMutation.mutate();
                  }}
                  loading={submitChangeMutation.isPending}
                  style={{ flex: 1 }}
                />
              </View>
            </>
          ) : (
            <AppButton
              title="New Change Request"
              variant="outline"
              onPress={() => setShowChangeForm(true)}
            />
          )}

          {Array.isArray(myChangeRequests) && myChangeRequests.length > 0 ? (
            <View style={{ marginTop: spacing.md, gap: 6 }}>
              <Text style={[typography.caption, { color: palette.textSecondary, fontWeight: '700' }]}>
                Recent Requests
              </Text>
              {myChangeRequests.slice(0, 5).map((r: any) => (
                <View
                  key={r.id}
                  style={{
                    borderTopWidth: 1,
                    borderColor: palette.border,
                    paddingTop: 6,
                    gap: 2,
                  }}
                >
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                    <Text style={[typography.caption, { color: palette.textPrimary, fontWeight: '700' }]}>
                      {String(r.requestType || '').replace(/_/g, ' ')}
                    </Text>
                    <AppBadge label={r.status} inverted={r.status === 'PENDING'} />
                  </View>
                  <Text style={[typography.caption, { color: palette.textSecondary }]}>{r.reason}</Text>
                  {r.reviewComment ? (
                    <Text style={[typography.caption, { color: palette.accent }]}>
                      Admin: {r.reviewComment}
                    </Text>
                  ) : null}
                </View>
              ))}
            </View>
          ) : null}
        </AppCard>
      ) : null}

      {/* Square Crop Image Preview Modal */}
      <Modal visible={Boolean(previewAvatar)} transparent animationType="fade" onRequestClose={() => setPreviewAvatar(null)}>
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { backgroundColor: palette.surfaceElevated, borderColor: palette.border }]}>
            <Text style={[typography.h3, { color: palette.textPrimary, marginBottom: spacing.md }]}>
              Preview Profile Photo
            </Text>
            {previewAvatar ? (
              <Image
                source={{ uri: previewAvatar.uri }}
                style={[styles.previewImg, { borderColor: palette.accent }]}
                resizeMode="cover"
              />
            ) : null}
            {uploadPct != null ? (
              <Text style={[typography.caption, { color: palette.accent, marginTop: spacing.sm, fontWeight: '700' }]}>
                Uploading... {uploadPct}%
              </Text>
            ) : null}
            <View style={[styles.rowGap, { marginTop: spacing.md, width: '100%' }]}>
              <AppButton
                title="Cancel"
                variant="outline"
                onPress={() => {
                  if (!uploadAvatarMutation.isPending) setPreviewAvatar(null);
                }}
                style={{ flex: 1 }}
              />
              <AppButton
                title="Save Photo"
                onPress={() => previewAvatar && uploadAvatarMutation.mutate(previewAvatar)}
                loading={uploadAvatarMutation.isPending}
                style={{ flex: 1 }}
              />
            </View>
          </View>
        </View>
      </Modal>
    </ScreenContainer>
  );
};

const ReadOnlyRow: React.FC<{ label: string; value?: string | null }> = ({ label, value }) => {
  const { palette } = useTheme();
  return (
    <View style={{ paddingVertical: 4 }}>
      <Text style={[typography.caption, { color: palette.textSecondary }]}>{label}</Text>
      <Text style={[typography.bodyMedium, { color: palette.textPrimary, fontWeight: '600' }]}>
        {value || '—'}
      </Text>
    </View>
  );
};

const styles = StyleSheet.create({
  avatarCard: {
    alignItems: 'center',
    paddingVertical: spacing.lg,
  },
  badgeRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: spacing.xs,
  },
  rowGap: {
    flexDirection: 'row',
    gap: spacing.sm,
    width: '100%',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.6)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing.lg,
  },
  modalCard: {
    width: '100%',
    borderRadius: radii.xl,
    borderWidth: 1,
    padding: spacing.lg,
    alignItems: 'center',
  },
  previewImg: {
    width: 196,
    height: 196,
    borderRadius: 98,
    borderWidth: 3,
  },
});
