import React, { useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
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
import { academicsApi, adminUsersApi, operationsApi } from '../../api/endpoints';
import { usePreferencesStore } from '../../store/preferencesStore';
import { pickLocalized } from '../../i18n';
import { downloadUsersDirectoryPdf } from '../../utils/fileManager';

const DetailRow: React.FC<{ label: string; value?: string | null }> = ({ label, value }) => {
  const { palette } = useTheme();
  return (
    <View style={[styles.detailRow, { borderBottomColor: palette.divider }]}>
      <Text style={[styles.detailLabel, { color: palette.textSecondary }]}>{label}</Text>
      <Text style={[styles.detailValue, { color: palette.textPrimary }]}>{value || '—'}</Text>
    </View>
  );
};

const SectionHeading: React.FC<{ title: string }> = ({ title }) => {
  const { palette } = useTheme();
  return (
    <View style={styles.sectionTitleRow}>
      <View style={[styles.sectionPip, { backgroundColor: palette.accent }]} />
      <Text style={[typography.h3, { color: palette.textPrimary }]}>{title}</Text>
    </View>
  );
};

export const AdminUserProfileScreen: React.FC<{ route: any }> = ({ route }) => {
  const { palette } = useTheme();
  const lang = usePreferencesStore((s) => s.language);
  const qc = useQueryClient();

  const role: 'STUDENT' | 'TEACHER' = route?.params?.role === 'TEACHER' ? 'TEACHER' : 'STUDENT';
  const recordId: string = route?.params?.recordId;

  const [showEditModal, setShowEditModal] = useState(false);
  const [statusModal, setStatusModal] = useState<'SUSPENDED' | 'DEACTIVATED' | 'ACTIVE' | null>(null);
  const [statusReason, setStatusReason] = useState('');
  const [showHistory, setShowHistory] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  // Edit form fields
  const [eFullName, setEFullName] = useState('');
  const [eEmail, setEEmail] = useState('');
  const [ePhone, setEPhone] = useState('');
  const [eAddress, setEAddress] = useState('');
  const [eSchoolName, setESchoolName] = useState('');
  const [eQualification, setEQualification] = useState('');
  const [eGradeId, setEGradeId] = useState('');
  const [eSubjectIds, setESubjectIds] = useState<string[]>([]);
  const [eTeacherGradeIds, setETeacherGradeIds] = useState<string[]>([]);
  const [eReason, setEReason] = useState('');

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['admin-user-profile', role, recordId],
    enabled: Boolean(recordId),
    queryFn: () =>
      role === 'STUDENT' ? operationsApi.getStudentById(recordId) : operationsApi.getTeacherById(recordId),
  });

  const userId: string | undefined = data?.user?.id;

  const { data: history, refetch: refetchHistory } = useQuery({
    queryKey: ['admin-user-audit-history', userId],
    enabled: Boolean(userId && showHistory),
    queryFn: () => adminUsersApi.getUserAuditHistory(userId!),
  });

  const { data: grades } = useQuery({
    queryKey: ['grades'],
    enabled: showEditModal,
    queryFn: academicsApi.getGrades,
  });
  const { data: allSubjects } = useQuery({
    queryKey: ['subjects', role === 'STUDENT' ? eGradeId : 'all'],
    enabled: showEditModal,
    queryFn: () => (role === 'STUDENT' && eGradeId ? academicsApi.getSubjects(eGradeId) : academicsApi.getSubjects()),
  });

  useEffect(() => {
    if (!data || !showEditModal) return;
    setEFullName(data.user?.fullName ?? '');
    setEEmail(data.user?.email ?? '');
    setEPhone(data.user?.phone ?? '');
    setEAddress(data.address ?? '');
    setESchoolName(data.schoolName ?? '');
    setEQualification(data.qualification ?? data.educationalQualifications ?? '');
    if (role === 'STUDENT') {
      setEGradeId(data.gradeId ?? data.grade?.id ?? '');
      setESubjectIds((data.studentSubjects ?? []).map((ss: any) => ss.subject?.id ?? ss.subjectId).filter(Boolean));
    } else {
      const assigns: any[] = data.teacherAssignments ?? [];
      setETeacherGradeIds([...new Set<string>(assigns.map((a) => a.grade?.id ?? a.gradeId).filter(Boolean))]);
      setESubjectIds([...new Set<string>(assigns.map((a) => a.subject?.id ?? a.subjectId).filter(Boolean))]);
    }
    setEReason('');
  }, [data, showEditModal, role]);

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['admin-user-profile', role, recordId] });
    qc.invalidateQueries({ queryKey: ['admin-students-dir'] });
    qc.invalidateQueries({ queryKey: ['admin-teachers-dir'] });
    qc.invalidateQueries({ queryKey: ['admin-students'] });
    qc.invalidateQueries({ queryKey: ['admin-teachers'] });
    if (userId) qc.invalidateQueries({ queryKey: ['admin-user-audit-history', userId] });
  };

  const toggleId = (list: string[], id: string) =>
    list.includes(id) ? list.filter((x) => x !== id) : [...list, id];

  const editMut = useMutation({
    mutationFn: async () => {
      if (role === 'STUDENT') {
        return operationsApi.updateStudent(recordId, {
          fullName: eFullName.trim() || undefined,
          email: eEmail.trim() || null,
          phone: ePhone.trim() || null,
          address: eAddress.trim() || null,
          schoolName: eSchoolName.trim() || null,
          gradeId: eGradeId || undefined,
          subjectIds: eSubjectIds,
          reason: eReason.trim() || undefined,
        });
      }
      await operationsApi.updateTeacher(recordId, {
        fullName: eFullName.trim() || undefined,
        email: eEmail.trim() || null,
        phone: ePhone.trim() || null,
        address: eAddress.trim() || null,
        schoolName: eSchoolName.trim() || null,
        qualification: eQualification.trim() || null,
        reason: eReason.trim() || undefined,
      });
      if (eTeacherGradeIds.length > 0 && eSubjectIds.length > 0) {
        const pairs: Array<{ gradeId: string; subjectId: string }> = [];
        for (const gId of eTeacherGradeIds) {
          for (const sId of eSubjectIds) {
            pairs.push({ gradeId: gId, subjectId: sId });
          }
        }
        await operationsApi.assignTeacher(recordId, pairs);
      }
      return true;
    },
    onSuccess: () => {
      setShowEditModal(false);
      setFeedback({ ok: true, text: 'Profile updated, audited, and user notified.' });
      invalidate();
    },
    onError: (e: any) =>
      setFeedback({ ok: false, text: e?.response?.data?.error?.message || 'Failed to update profile.' }),
  });

  const statusMut = useMutation({
    mutationFn: (status: 'ACTIVE' | 'SUSPENDED' | 'DEACTIVATED') =>
      adminUsersApi.changeUserAccountStatus(userId!, {
        status,
        reason: statusReason.trim() || undefined,
      }),
    onSuccess: (_res, status) => {
      setStatusModal(null);
      setStatusReason('');
      setFeedback({ ok: true, text: `Account status changed to ${status}. Active sessions updated.` });
      invalidate();
    },
    onError: (e: any) =>
      setFeedback({ ok: false, text: e?.response?.data?.error?.message || 'Failed to update account status.' }),
  });

  const handleExportProfilePdf = async () => {
    setExporting(true);
    setFeedback(null);
    try {
      await downloadUsersDirectoryPdf(
        role === 'STUDENT' ? { studentId: recordId } : { teacherId: recordId },
      );
      setFeedback({ ok: true, text: 'Individual profile PDF generated and ready to share.' });
    } catch (e: any) {
      setFeedback({ ok: false, text: e?.message || 'PDF export failed.' });
    } finally {
      setExporting(false);
    }
  };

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
        <StateNotice title="Unable to load user profile." actionLabel="Retry" onAction={refetch} isError />
      </ScreenContainer>
    );
  }

  const u = data.user;
  const accountStatus: string = u?.accountStatus || (u?.isActive ? 'ACTIVE' : 'INACTIVE');
  const isActive = accountStatus === 'ACTIVE';

  const studentSubjectsText = (data.studentSubjects ?? [])
    .map((ss: any) => pickLocalized(lang, ss.subject?.nameEn, ss.subject?.nameTa))
    .filter(Boolean)
    .join(', ');

  const teacherSubjectsText = [
    ...new Set<string>(
      (data.teacherAssignments ?? [])
        .map((a: any) => pickLocalized(lang, a.subject?.nameEn, a.subject?.nameTa))
        .filter(Boolean),
    ),
  ].join(', ');

  const teacherGradesText = [
    ...new Set<string>(
      (data.teacherAssignments ?? [])
        .map((a: any) => pickLocalized(lang, a.grade?.nameEn, a.grade?.nameTa))
        .filter(Boolean),
    ),
  ].join(', ');

  return (
    <ScreenContainer>
      {/* Profile Header */}
      <AppCard glass style={{ alignItems: 'center' }}>
        <UserAvatar uri={u?.profileImageUrl} role={role} size={82} borderColor={palette.accent} />
        <Text style={[typography.h2, { color: palette.textPrimary, marginTop: spacing.sm }]}>
          {u?.fullName}
        </Text>
        <Text style={[typography.caption, { color: palette.textSecondary, marginTop: 2 }]}>
          @{u?.username} · {role === 'STUDENT' ? data.admissionNumber : data.employeeNumber}
        </Text>
        <View style={styles.badgeRow}>
          <AppBadge label={role} inverted />
          <AppBadge label={accountStatus} />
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

      {/* Personal Information */}
      <AppCard glass>
        <SectionHeading title="Personal Information" />
        <DetailRow label="Full Name" value={u?.fullName} />
        {data.dateOfBirth ? <DetailRow label="Date of Birth" value={String(data.dateOfBirth).slice(0, 10)} /> : null}
        <DetailRow label="Email Address" value={u?.email} />
        <DetailRow label="Contact Number" value={u?.phone} />
        <DetailRow label="Address" value={data.address} />
      </AppCard>

      {/* Academic (Student) OR Professional (Teacher) Information */}
      {role === 'STUDENT' ? (
        <AppCard glass>
          <SectionHeading title="Academic Information" />
          <DetailRow label="Admission Number" value={data.admissionNumber} />
          <DetailRow
            label="Grade"
            value={data.grade ? pickLocalized(lang, data.grade.nameEn, data.grade.nameTa) : null}
          />
          <DetailRow label="Enrolled Subjects" value={studentSubjectsText || 'None registered'} />
          <DetailRow label="Academic Year" value={data.academicYear?.name} />
          <DetailRow label="Class / Batch" value={data.batchName} />
          <DetailRow label="School" value={data.schoolName} />
        </AppCard>
      ) : (
        <AppCard glass>
          <SectionHeading title="Professional Information" />
          <DetailRow label="Teacher ID" value={data.employeeNumber} />
          <DetailRow label="Teacher Type" value={data.teacherType} />
          {data.schoolName ? <DetailRow label="School" value={data.schoolName} /> : null}
          <DetailRow label="Teaching Subjects" value={teacherSubjectsText || 'None assigned'} />
          <DetailRow label="Assigned Grades" value={teacherGradesText || 'None assigned'} />
          <DetailRow label="Teaching Experience" value={data.teachingExperience} />
          <DetailRow
            label="Qualifications"
            value={data.qualification || data.educationalQualifications}
          />
        </AppCard>
      )}

      {/* Account Information */}
      <AppCard glass>
        <SectionHeading title="Account Information" />
        <DetailRow label="Username" value={u?.username ? `@${u.username}` : null} />
        <DetailRow label="Account Status" value={accountStatus} />
        <DetailRow
          label="Registration Date"
          value={u?.createdAt ? String(u.createdAt).slice(0, 10) : null}
        />
        <DetailRow
          label="Last Login"
          value={u?.lastLoginAt ? String(u.lastLoginAt).slice(0, 16).replace('T', ' ') : 'Never'}
        />
      </AppCard>

      {/* Clearly Separated Profile Actions */}
      <AppCard glass>
        <SectionHeading title="Profile Actions" />
        <View style={{ gap: 10, marginTop: spacing.sm }}>
          <View style={styles.btnRow}>
            <AppButton title="Edit Profile" onPress={() => setShowEditModal(true)} style={{ flex: 1 }} />
            <AppButton
              title={exporting ? 'Exporting...' : 'Export PDF'}
              variant="outline"
              onPress={handleExportProfilePdf}
              loading={exporting}
              style={{ flex: 1 }}
            />
          </View>

          <View style={styles.btnRow}>
            {isActive ? (
              <>
                <AppButton
                  title="Suspend Account"
                  variant="outline"
                  onPress={() => setStatusModal('SUSPENDED')}
                  style={{ flex: 1 }}
                />
                <AppButton
                  title="Deactivate"
                  variant="outline"
                  onPress={() => setStatusModal('DEACTIVATED')}
                  style={{ flex: 1 }}
                />
              </>
            ) : (
              <AppButton
                title="Reactivate Account"
                onPress={() => setStatusModal('ACTIVE')}
                style={{ flex: 1 }}
              />
            )}
          </View>

          <AppButton
            title={showHistory ? 'Hide Account History' : 'View Account History'}
            variant="ghost"
            onPress={() => {
              const next = !showHistory;
              setShowHistory(next);
              if (next) refetchHistory();
            }}
          />
        </View>
      </AppCard>

      {/* Account Audit History */}
      {showHistory ? (
        <AppCard>
          <SectionHeading title="Account Change History" />
          {!history?.length ? (
            <Text style={[typography.caption, { color: palette.textSecondary, marginTop: 6 }]}>
              No recorded account changes yet.
            </Text>
          ) : (
            history.map((log: any) => (
              <View key={log.id} style={[styles.historyRow, { borderTopColor: palette.divider }]}>
                <Text style={[typography.caption, { color: palette.accentBright, fontWeight: '700' }]}>
                  {String(log.actionType || '').replace(/_/g, ' ')}
                </Text>
                {log.reason ? (
                  <Text style={[typography.caption, { color: palette.textPrimary }]}>Reason: {log.reason}</Text>
                ) : null}
                <Text style={[typography.caption, { color: palette.textMuted }]}>
                  {String(log.createdAt).slice(0, 16).replace('T', ' ')}
                  {log.actorAdmin?.fullName ? ` · by ${log.actorAdmin.fullName}` : ''}
                </Text>
              </View>
            ))
          )}
        </AppCard>
      ) : null}

      {/* Confirmation Dialog for Suspend / Deactivate / Reactivate */}
      <Modal
        visible={statusModal !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setStatusModal(null)}
      >
        <View style={styles.modalOverlay}>
          <View style={[styles.modalCard, { backgroundColor: palette.surfaceElevated, borderColor: palette.border }]}>
            <Text style={[typography.h2, { color: palette.textPrimary }]}>
              {statusModal === 'ACTIVE'
                ? 'Reactivate Account'
                : statusModal === 'SUSPENDED'
                  ? 'Suspend Account'
                  : 'Deactivate Account'}
            </Text>
            <Text style={[typography.caption, { color: palette.textSecondary, marginTop: 4, marginBottom: spacing.md }]}>
              {statusModal === 'ACTIVE'
                ? `Allow ${u?.fullName} to sign in again.`
                : `Block ${u?.fullName} from logging in and revoke active sessions immediately.`}
            </Text>
            <AppInput
              label="Reason (recorded in account history)"
              value={statusReason}
              onChangeText={setStatusReason}
              multiline
              placeholder="Enter reason..."
            />
            <View style={[styles.btnRow, { marginTop: spacing.md }]}>
              <AppButton title="Cancel" variant="outline" onPress={() => setStatusModal(null)} style={{ flex: 1 }} />
              <AppButton
                title="Confirm"
                onPress={() => statusModal && statusMut.mutate(statusModal)}
                loading={statusMut.isPending}
                style={{ flex: 1 }}
              />
            </View>
          </View>
        </View>
      </Modal>

      {/* Edit Profile Modal */}
      <Modal visible={showEditModal} transparent animationType="slide" onRequestClose={() => setShowEditModal(false)}>
        <View style={styles.modalOverlay}>
          <View
            style={[
              styles.modalCard,
              { backgroundColor: palette.surfaceElevated, borderColor: palette.border, maxHeight: '88%' },
            ]}
          >
            <ScrollView showsVerticalScrollIndicator={false}>
              <Text style={[typography.h2, { color: palette.textPrimary, marginBottom: spacing.sm }]}>
                Edit {role === 'STUDENT' ? 'Student' : 'Teacher'} Profile
              </Text>
              <AppInput label="Full Name" value={eFullName} onChangeText={setEFullName} />
              <AppInput label="Email" value={eEmail} onChangeText={setEEmail} autoCapitalize="none" />
              <AppInput label="Contact Number" value={ePhone} onChangeText={setEPhone} keyboardType="phone-pad" />
              <AppInput label="Address" value={eAddress} onChangeText={setEAddress} />
              <AppInput label="School Name" value={eSchoolName} onChangeText={setESchoolName} />
              {role === 'TEACHER' ? (
                <AppInput label="Qualification" value={eQualification} onChangeText={setEQualification} />
              ) : null}

              <Text style={[styles.detailLabel, { color: palette.textSecondary, marginTop: 8, marginBottom: 4 }]}>
                {role === 'STUDENT' ? 'Grade' : 'Assigned Grades'}
              </Text>
              <View style={styles.chipRow}>
                {grades?.map((g) => {
                  const active = role === 'STUDENT' ? eGradeId === g.id : eTeacherGradeIds.includes(g.id);
                  return (
                    <Pressable
                      key={g.id}
                      onPress={() =>
                        role === 'STUDENT'
                          ? setEGradeId(g.id)
                          : setETeacherGradeIds((prev) => toggleId(prev, g.id))
                      }
                      style={[
                        styles.chip,
                        {
                          backgroundColor: active ? palette.accent : palette.surface,
                          borderColor: active ? palette.accent : palette.border,
                        },
                      ]}
                    >
                      <Text style={[typography.caption, { color: active ? palette.accentText : palette.textPrimary }]}>
                        {pickLocalized(lang, g.nameEn, g.nameTa)}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <Text style={[styles.detailLabel, { color: palette.textSecondary, marginTop: 8, marginBottom: 4 }]}>
                {role === 'STUDENT' ? 'Enrolled Subjects' : 'Teaching Subjects'}
              </Text>
              <View style={styles.chipRow}>
                {allSubjects?.map((s) => {
                  const active = eSubjectIds.includes(s.id);
                  return (
                    <Pressable
                      key={s.id}
                      onPress={() => setESubjectIds((prev) => toggleId(prev, s.id))}
                      style={[
                        styles.chip,
                        {
                          backgroundColor: active ? palette.accent : palette.surface,
                          borderColor: active ? palette.accent : palette.border,
                        },
                      ]}
                    >
                      <Text style={[typography.caption, { color: active ? palette.accentText : palette.textPrimary }]}>
                        {pickLocalized(lang, s.nameEn, s.nameTa)}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <AppInput
                label="Reason for Change (sent in audit & notification)"
                value={eReason}
                onChangeText={setEReason}
                placeholder="e.g. Updated grade/subject registration"
              />

              <View style={[styles.btnRow, { marginTop: spacing.md }]}>
                <AppButton
                  title="Cancel"
                  variant="outline"
                  onPress={() => setShowEditModal(false)}
                  style={{ flex: 1 }}
                />
                <AppButton
                  title="Save Changes"
                  onPress={() => editMut.mutate()}
                  loading={editMut.isPending}
                  style={{ flex: 1 }}
                />
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>
    </ScreenContainer>
  );
};

const styles = StyleSheet.create({
  badgeRow: { flexDirection: 'row', gap: 6, marginTop: 10 },
  feedbackBox: { borderRadius: radii.md, borderWidth: 1, paddingHorizontal: spacing.md, paddingVertical: 10 },
  sectionTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 6 },
  sectionPip: { width: 3, height: 16, borderRadius: 2 },
  detailRow: { paddingVertical: 8, borderBottomWidth: 1, gap: 2 },
  detailLabel: { fontSize: 12, fontWeight: '500' },
  detailValue: { fontSize: 14.5, fontWeight: '600' },
  btnRow: { flexDirection: 'row', gap: 8 },
  historyRow: { borderTopWidth: 1, paddingVertical: 8, gap: 2 },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.68)', justifyContent: 'center', padding: spacing.lg },
  modalCard: { borderRadius: radii.lg, borderWidth: 1, padding: spacing.lg },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 8 },
  chip: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: radii.pill, borderWidth: 1 },
});
