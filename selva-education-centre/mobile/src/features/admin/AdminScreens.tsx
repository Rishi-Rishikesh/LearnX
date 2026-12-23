import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../theme/ThemeContext';
import { radii, spacing, typography } from '../../theme/tokens';
import {
  AppBadge,
  AppButton,
  AppCard,
  AppInput,
  BrandHeader,
  ManagementRow,
  ScreenContainer,
  SegmentedTabs,
  StateNotice,
} from '../../components/ui/Primitives';
import { academicsApi, adminUsersApi, assessmentsApi, contentApi, examsApi, lessonsApi, operationsApi } from '../../api/endpoints';
import {
  AdminBlockedEmailsPanel,
  AdminChangeRequestsPanel,
  AdminRegistrationsPanel,
} from './AdminRegistrationManager';
import { AddLearningMaterialForm } from '../../components/content/AddLearningMaterialForm';
import { ContentDashboardList } from '../../components/content/ContentDashboardList';
import { LearningMaterial } from '../../types/domain';
import { getInMemoryAccessToken, normalizeApiBaseUrl } from '../../api/client';
import { downloadSignedFile, openLocalFile } from '../../utils/fileManager';
import * as FileSystem from 'expo-file-system/legacy';
import { useAuthStore } from '../../store/authStore';
import { usePreferencesStore } from '../../store/preferencesStore';
import { pickLocalized } from '../../i18n';
import { TimetableManageScreen } from '../shared/TimetableManageScreen';

export const AdminDashboardScreen: React.FC<{ navigation: any }> = ({ navigation }) => {
  const { t } = useTranslation();
  const { palette } = useTheme();
  const user = useAuthStore((s) => s.user);
  const { data: report } = useQuery({
    queryKey: ['admin-monthly-report'],
    queryFn: () => operationsApi.getMonthlyReport(),
  });
  const { data: teachers } = useQuery({ queryKey: ['admin-teachers'], queryFn: operationsApi.listTeachers });
  const { data: grades } = useQuery({ queryKey: ['grades'], queryFn: academicsApi.getGrades });

  return (
    <ScreenContainer>
      <Text style={[typography.caption, { color: palette.textSecondary }]}>
        Signed in as {user?.fullName}
      </Text>

      {/* 3-column Glass KPI Row */}
      <AppCard glass glow style={{ paddingVertical: spacing.md, paddingHorizontal: spacing.sm }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-around' }}>
          <View style={{ alignItems: 'center', flex: 1 }}>
            <Text style={[typography.h1, { color: palette.activeNavTint }]}>{report?.studentsCount ?? '—'}</Text>
            <Text style={[typography.caption, { color: palette.textSecondary }]}>Students</Text>
          </View>
          <View style={{ width: 1, backgroundColor: palette.border }} />
          <View style={{ alignItems: 'center', flex: 1 }}>
            <Text style={[typography.h1, { color: palette.textPrimary }]}>{teachers?.length ?? '—'}</Text>
            <Text style={[typography.caption, { color: palette.textSecondary }]}>Teachers</Text>
          </View>
          <View style={{ width: 1, backgroundColor: palette.border }} />
          <View style={{ alignItems: 'center', flex: 1 }}>
            <Text style={[typography.h1, { color: palette.textPrimary }]}>{grades?.length ?? '—'}</Text>
            <Text style={[typography.caption, { color: palette.textSecondary }]}>Classes</Text>
          </View>
        </View>
      </AppCard>

      {/* Stacked Management List Rows */}
      <ManagementRow
        iconName="users"
        label="Students & Teachers"
        subtitle="Manage accounts & grade assignments"
        onPress={() => navigation.navigate('AdminUsers')}
      />
      <ManagementRow
        iconName="approvals"
        label={t('nav.approvals')}
        subtitle="Review submitted teaching content"
        onPress={() => navigation.navigate('AdminApprovals')}
      />
      <ManagementRow
        iconName="calendar"
        label={t('admin.timetableMgmt')}
        subtitle="Schedules & clash detection"
        onPress={() => navigation.navigate('AdminTimetable')}
      />
      <ManagementRow
        iconName="wallet"
        label={t('admin.feeRecords')}
        subtitle="Categories, payments & receipts"
        onPress={() => navigation.navigate('AdminFees')}
      />
      <ManagementRow
        iconName="file-text"
        label={t('admin.monthlyReports')}
        subtitle={`Attendance rate: ${report?.attendanceRate ?? 0}%`}
        onPress={() => navigation.navigate('AdminReports')}
      />
      <ManagementRow
        iconName="megaphone"
        label={t('admin.broadcast')}
        subtitle="Send institution announcements"
        onPress={() => navigation.navigate('AdminBroadcast')}
      />
      <ManagementRow
        iconName="shield"
        label={t('admin.auditLogs')}
        subtitle="Security & activity trail"
        onPress={() => navigation.navigate('AdminAuditLogs')}
      />
      <ManagementRow
        iconName="clock"
        label={t('admin.calendarMgmt')}
        subtitle="Terms, holidays & events"
        onPress={() => navigation.navigate('Calendar')}
      />
    </ScreenContainer>
  );
};

export const AdminUsersScreen: React.FC<{ navigation?: any; route?: any }> = ({ navigation, route }) => {
  const { t } = useTranslation();
  const { palette } = useTheme();
  const lang = usePreferencesStore((s) => s.language);
  const qc = useQueryClient();

  const initialTab = route?.params?.initialTab;
  const [section, setSection] = useState<'registrations' | 'directory' | 'requests' | 'blocked'>(
    initialTab === 'requests' || initialTab === 'directory' || initialTab === 'blocked'
      ? initialTab
      : 'registrations',
  );
  const [createRole, setCreateRole] = useState<'student' | 'teacher'>('student');
  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [admissionNumber, setAdmissionNumber] = useState('');
  const [gradeId, setGradeId] = useState('');
  const [studentSubjectIds, setStudentSubjectIds] = useState<string[]>([]);

  const [teacherFullName, setTeacherFullName] = useState('');
  const [teacherUsername, setTeacherUsername] = useState('');
  const [teacherEmail, setTeacherEmail] = useState('');
  const [teacherPhone, setTeacherPhone] = useState('');
  const [teacherEmployeeNo, setTeacherEmployeeNo] = useState('');
  const [teacherPassword, setTeacherPassword] = useState('');
  const [teacherQualification, setTeacherQualification] = useState('');
  const [teacherGradeIds, setTeacherGradeIds] = useState<string[]>([]);
  const [teacherSubjectIds, setTeacherSubjectIds] = useState<string[]>([]);
  const [statusMsg, setStatusMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const { data: grades } = useQuery({ queryKey: ['grades'], queryFn: academicsApi.getGrades });
  const { data: allSubjects } = useQuery({ queryKey: ['subjects'], queryFn: () => academicsApi.getSubjects() });
  const { data: students } = useQuery({ queryKey: ['admin-students'], queryFn: () => operationsApi.listStudents() });
  const { data: teachers } = useQuery({ queryKey: ['admin-teachers'], queryFn: operationsApi.listTeachers });

  const selectedGrade = gradeId || grades?.[0]?.id || '';
  const { data: gradeSubjects } = useQuery({
    queryKey: ['subjects', selectedGrade],
    enabled: Boolean(selectedGrade),
    queryFn: () => academicsApi.getSubjects(selectedGrade),
  });

  const toggleId = (list: string[], id: string) =>
    list.includes(id) ? list.filter((x) => x !== id) : [...list, id];

  const createStudent = useMutation({
    mutationFn: () =>
      operationsApi.createStudent({
        fullName: fullName.trim(),
        ...(username.trim() ? { username: username.trim() } : {}),
        password,
        ...(admissionNumber.trim() ? { admissionNumber: admissionNumber.trim() } : {}),
        gradeId: selectedGrade,
        ...(studentSubjectIds.length > 0 ? { subjectIds: studentSubjectIds } : {}),
      }),
    onSuccess: (created: any) => {
      setFullName('');
      setUsername('');
      setPassword('');
      setAdmissionNumber('');
      setStudentSubjectIds([]);
      setStatusMsg({
        ok: true,
        text: `Student created & active immediately (username: ${created?.username || 'ready'}).`,
      });
      qc.invalidateQueries({ queryKey: ['admin-students'] });
    },
    onError: (err: any) => {
      const msg = err?.response?.data?.error?.message || t('common.errorGeneric');
      setStatusMsg({ ok: false, text: msg });
    },
  });

  const createTeacher = useMutation({
    mutationFn: () => {
      const assignments: Array<{ gradeId: string; subjectId: string }> = [];
      for (const gId of teacherGradeIds) {
        for (const sId of teacherSubjectIds) {
          assignments.push({ gradeId: gId, subjectId: sId });
        }
      }
      return operationsApi.createTeacher({
        fullName: teacherFullName.trim(),
        username: teacherUsername.trim(),
        password: teacherPassword,
        ...(teacherEmail.trim() ? { email: teacherEmail.trim() } : {}),
        ...(teacherPhone.trim() ? { phone: teacherPhone.trim() } : {}),
        ...(teacherEmployeeNo.trim() ? { employeeNumber: teacherEmployeeNo.trim() } : {}),
        ...(teacherQualification.trim() ? { qualification: teacherQualification.trim() } : {}),
        ...(assignments.length > 0 ? { assignments } : {}),
      });
    },
    onSuccess: (created: any) => {
      setTeacherFullName('');
      setTeacherUsername('');
      setTeacherEmail('');
      setTeacherPhone('');
      setTeacherEmployeeNo('');
      setTeacherPassword('');
      setTeacherQualification('');
      setTeacherGradeIds([]);
      setTeacherSubjectIds([]);
      setStatusMsg({
        ok: true,
        text: `Teacher created & active immediately (username: ${created?.username || 'ready'}).`,
      });
      qc.invalidateQueries({ queryKey: ['admin-teachers'] });
    },
    onError: (err: any) => {
      const msg = err?.response?.data?.error?.message || t('common.errorGeneric');
      setStatusMsg({ ok: false, text: msg });
    },
  });

  const userStatusMut = useMutation({
    mutationFn: ({ userId, status }: { userId: string; status: 'ACTIVE' | 'SUSPENDED' | 'DEACTIVATED' }) =>
      adminUsersApi.changeUserAccountStatus(userId, { status }),
    onSuccess: (_res, vars) => {
      setStatusMsg({ ok: true, text: `User account status updated to ${vars.status}.` });
      qc.invalidateQueries({ queryKey: ['admin-students'] });
      qc.invalidateQueries({ queryKey: ['admin-teachers'] });
    },
    onError: (err: any) => {
      setStatusMsg({ ok: false, text: err?.response?.data?.error?.message || t('common.errorGeneric') });
    },
  });

  return (
    <ScreenContainer>
      <Text style={[typography.h1, { color: palette.textPrimary }]}>{t('nav.users')}</Text>

      <SegmentedTabs
        options={[
          { key: 'registrations', label: 'Apps' },
          { key: 'directory', label: 'Directory' },
          { key: 'requests', label: 'Requests' },
          { key: 'blocked', label: 'Blocked' },
        ]}
        activeKey={section}
        onSelect={(k) => setSection(k as typeof section)}
      />

      {section === 'registrations' ? <AdminRegistrationsPanel navigation={navigation} /> : null}
      {section === 'requests' ? <AdminChangeRequestsPanel /> : null}
      {section === 'blocked' ? <AdminBlockedEmailsPanel /> : null}

      {section === 'directory' ? (
        <>
          <AppCard glass>
            <Text style={[typography.h3, { color: palette.textPrimary, marginBottom: 4 }]}>
              Create Active Account Directly
            </Text>
            <Text style={[typography.caption, { color: palette.textSecondary, marginBottom: spacing.sm }]}>
              Accounts created here are immediately active — no self-registration or approval needed.
            </Text>

            <SegmentedTabs
              options={[
                { key: 'student', label: 'Create Student' },
                { key: 'teacher', label: 'Create Teacher' },
              ]}
              activeKey={createRole}
              onSelect={(k) => {
                setStatusMsg(null);
                setCreateRole(k as 'student' | 'teacher');
              }}
              style={{ marginBottom: spacing.sm }}
            />

            {createRole === 'student' ? (
              <>
                <AppInput label="Full Name *" value={fullName} onChangeText={setFullName} />
                <AppInput
                  label="Username (optional — auto-generated if blank)"
                  value={username}
                  onChangeText={setUsername}
                  autoCapitalize="none"
                />
                <AppInput
                  label="Admission Number (optional — auto-generated if blank)"
                  value={admissionNumber}
                  onChangeText={setAdmissionNumber}
                />
                <AppInput label="Initial Password (8+ chars) *" value={password} onChangeText={setPassword} secureTextEntry />

                <Text style={[typography.caption, { color: palette.textSecondary, marginBottom: 4 }]}>Grade *</Text>
                <View style={styles.chipRow}>
                  {grades?.map((g) => (
                    <Pressable
                      key={g.id}
                      onPress={() => {
                        setGradeId(g.id);
                        setStudentSubjectIds([]);
                      }}
                      style={[
                        styles.chip,
                        {
                          backgroundColor: selectedGrade === g.id ? palette.accent : palette.surface,
                          borderColor: palette.border,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          typography.caption,
                          { color: selectedGrade === g.id ? palette.accentText : palette.textPrimary },
                        ]}
                      >
                        {pickLocalized(lang, g.nameEn, g.nameTa)}
                      </Text>
                    </Pressable>
                  ))}
                </View>

                {gradeSubjects && gradeSubjects.length > 0 ? (
                  <>
                    <Text style={[typography.caption, { color: palette.textSecondary, marginTop: 8, marginBottom: 4 }]}>
                      Subjects (optional — leave unselected to register all grade subjects)
                    </Text>
                    <View style={styles.chipRow}>
                      {gradeSubjects.map((s) => {
                        const active = studentSubjectIds.includes(s.id);
                        return (
                          <Pressable
                            key={s.id}
                            onPress={() => setStudentSubjectIds((prev) => toggleId(prev, s.id))}
                            style={[
                              styles.chip,
                              {
                                backgroundColor: active ? palette.accent : palette.surface,
                                borderColor: active ? palette.accent : palette.border,
                              },
                            ]}
                          >
                            <Text
                              style={[
                                typography.caption,
                                { color: active ? palette.accentText : palette.textPrimary },
                              ]}
                            >
                              {pickLocalized(lang, s.nameEn, s.nameTa)}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </View>
                  </>
                ) : null}

                {statusMsg ? (
                  <Text style={[typography.caption, { color: statusMsg.ok ? palette.success : palette.danger, marginVertical: 8 }]}>
                    {statusMsg.text}
                  </Text>
                ) : null}

                <AppButton
                  title={t('admin.registerStudent')}
                  style={{ marginTop: spacing.sm }}
                  onPress={() => {
                    if (!fullName.trim() || !selectedGrade || password.length < 8) {
                      setStatusMsg({ ok: false, text: 'Enter full name, select a grade, and set an 8+ char password.' });
                      return;
                    }
                    createStudent.mutate();
                  }}
                  loading={createStudent.isPending}
                />
              </>
            ) : (
              <>
                <AppInput label="Full Name *" value={teacherFullName} onChangeText={setTeacherFullName} />
                <AppInput
                  label="Username *"
                  value={teacherUsername}
                  onChangeText={setTeacherUsername}
                  autoCapitalize="none"
                />
                <AppInput
                  label="Email (optional)"
                  value={teacherEmail}
                  onChangeText={setTeacherEmail}
                  autoCapitalize="none"
                  keyboardType="email-address"
                />
                <AppInput
                  label="Phone (optional)"
                  value={teacherPhone}
                  onChangeText={setTeacherPhone}
                  keyboardType="phone-pad"
                />
                <AppInput
                  label="Employee Number (optional — auto-generated if blank)"
                  value={teacherEmployeeNo}
                  onChangeText={setTeacherEmployeeNo}
                />
                <AppInput
                  label="Qualification (optional)"
                  value={teacherQualification}
                  onChangeText={setTeacherQualification}
                />
                <AppInput
                  label="Initial Password (8+ chars) *"
                  value={teacherPassword}
                  onChangeText={setTeacherPassword}
                  secureTextEntry
                />

                <Text style={[typography.caption, { color: palette.textSecondary, marginBottom: 4 }]}>
                  Assign Grades (optional)
                </Text>
                <View style={styles.chipRow}>
                  {grades?.map((g) => {
                    const active = teacherGradeIds.includes(g.id);
                    return (
                      <Pressable
                        key={g.id}
                        onPress={() => setTeacherGradeIds((prev) => toggleId(prev, g.id))}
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

                {allSubjects && allSubjects.length > 0 ? (
                  <>
                    <Text style={[typography.caption, { color: palette.textSecondary, marginTop: 8, marginBottom: 4 }]}>
                      Assign Subjects (optional)
                    </Text>
                    <View style={styles.chipRow}>
                      {allSubjects.map((s) => {
                        const active = teacherSubjectIds.includes(s.id);
                        return (
                          <Pressable
                            key={s.id}
                            onPress={() => setTeacherSubjectIds((prev) => toggleId(prev, s.id))}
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
                  </>
                ) : null}

                {statusMsg ? (
                  <Text style={[typography.caption, { color: statusMsg.ok ? palette.success : palette.danger, marginVertical: 8 }]}>
                    {statusMsg.text}
                  </Text>
                ) : null}

                <AppButton
                  title="Create Teacher"
                  style={{ marginTop: spacing.sm }}
                  onPress={() => {
                    if (!teacherFullName.trim() || teacherUsername.trim().length < 3 || teacherPassword.length < 8) {
                      setStatusMsg({ ok: false, text: 'Enter full name, 3+ char username, and 8+ char password.' });
                      return;
                    }
                    createTeacher.mutate();
                  }}
                  loading={createTeacher.isPending}
                />
              </>
            )}
          </AppCard>

          <Text style={[typography.h2, { color: palette.textPrimary }]}>Students ({students?.length ?? 0})</Text>
          {students?.map((st: any) => (
            <AppCard key={st.id}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <Text style={[typography.h3, { color: palette.textPrimary, flex: 1 }]}>{st.user.fullName}</Text>
                <AppBadge label={st.user.accountStatus || (st.user.isActive ? 'ACTIVE' : 'INACTIVE')} />
              </View>
              <Text style={[typography.caption, { color: palette.textSecondary }]}>
                {st.admissionNumber} · {pickLocalized(lang, st.grade.nameEn, st.grade.nameTa)}
              </Text>
              <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
                {st.user.accountStatus === 'ACTIVE' || (st.user.isActive && !st.user.accountStatus) ? (
                  <AppButton
                    title="Suspend"
                    variant="outline"
                    onPress={() => userStatusMut.mutate({ userId: st.user.id, status: 'SUSPENDED' })}
                    style={{ flex: 1 }}
                  />
                ) : (
                  <AppButton
                    title="Activate"
                    onPress={() => userStatusMut.mutate({ userId: st.user.id, status: 'ACTIVE' })}
                    style={{ flex: 1 }}
                  />
                )}
              </View>
            </AppCard>
          ))}

          <Text style={[typography.h2, { color: palette.textPrimary }]}>Teachers ({teachers?.length ?? 0})</Text>
          {teachers?.map((tc: any) => (
            <AppCard key={tc.id}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <Text style={[typography.h3, { color: palette.textPrimary, flex: 1 }]}>{tc.user.fullName}</Text>
                <AppBadge label={tc.user.accountStatus || (tc.user.isActive ? 'ACTIVE' : 'INACTIVE')} />
              </View>
              <Text style={[typography.caption, { color: palette.textSecondary }]}>{tc.employeeNumber}</Text>
              <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
                {tc.user.accountStatus === 'ACTIVE' || (tc.user.isActive && !tc.user.accountStatus) ? (
                  <AppButton
                    title="Suspend"
                    variant="outline"
                    onPress={() => userStatusMut.mutate({ userId: tc.user.id, status: 'SUSPENDED' })}
                    style={{ flex: 1 }}
                  />
                ) : (
                  <AppButton
                    title="Activate"
                    onPress={() => userStatusMut.mutate({ userId: tc.user.id, status: 'ACTIVE' })}
                    style={{ flex: 1 }}
                  />
                )}
              </View>
            </AppCard>
          ))}
        </>
      ) : null}
    </ScreenContainer>
  );
};

export const AdminApprovalsScreen: React.FC = () => {
  const { t } = useTranslation();
  const { palette } = useTheme();
  const lang = usePreferencesStore((s) => s.language);
  const qc = useQueryClient();
  const [tab, setTab] = useState<'content' | 'assessments' | 'lessons' | 'policies'>('assessments');
  const [showAddMaterialForm, setShowAddMaterialForm] = useState(false);
  const [editingMaterial, setEditingMaterial] = useState<LearningMaterial | null>(null);
  const [newSylTitle, setNewSylTitle] = useState('');
  const [newSylVersion, setNewSylVersion] = useState('v1');
  const [lessonHistMap, setLessonHistMap] = useState<Record<string, any[]>>({});
  const [statusFilter, setStatusFilter] = useState<string>('PENDING_APPROVAL');
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [historyMap, setHistoryMap] = useState<Record<string, any[]>>({});
  const [previewMap, setPreviewMap] = useState<Record<string, any>>({});
  const [feedback, setFeedback] = useState<string | null>(null);
  const [previewingId, setPreviewingId] = useState<string | null>(null);

  const toggleStudentPreview = async (item: any) => {
    if (previewMap[item.id]) {
      setPreviewMap((p) => {
        const next = { ...p };
        delete next[item.id];
        return next;
      });
      return;
    }
    try {
      const preview = await examsApi.getPreview(item.id);
      setPreviewMap((p) => ({ ...p, [item.id]: preview }));
    } catch (err: any) {
      setFeedback(err?.response?.data?.error?.message || 'Unable to load student preview.');
    }
  };

  const { data: pending, isLoading } = useQuery({
    queryKey: ['pending-approvals'],
    queryFn: contentApi.listPendingApprovals,
  });

  const { data: assessmentOverview, isLoading: assessmentsLoading } = useQuery({
    queryKey: ['admin-assessments-overview', statusFilter],
    queryFn: () => assessmentsApi.getAdminOverview(statusFilter === 'ALL' ? undefined : { status: statusFilter }),
  });

  const { data: policiesData, isLoading: policiesLoading } = useQuery({
    queryKey: ['assessment-policies'],
    enabled: tab === 'policies',
    queryFn: assessmentsApi.getPolicies,
  });

  const { data: grades } = useQuery({ queryKey: ['grades'], enabled: tab === 'lessons', queryFn: academicsApi.getGrades });
  const { data: subjects } = useQuery({ queryKey: ['subjects'], enabled: tab === 'lessons', queryFn: () => academicsApi.getSubjects() });

  const { data: pendingLessons, isLoading: lessonsLoading } = useQuery({
    queryKey: ['admin-pending-lessons'],
    enabled: tab === 'lessons',
    queryFn: () => lessonsApi.list({ status: 'SUBMITTED_FOR_REVIEW' }),
  });

  const createSyllabusMut = useMutation({
    mutationFn: () =>
      lessonsApi.createSyllabus({
        gradeId: grades![0].id,
        subjectId: subjects![0].id,
        versionLabel: newSylVersion.trim() || 'v1',
        title: newSylTitle.trim(),
      }),
    onSuccess: () => {
      setNewSylTitle('');
      setFeedback('Syllabus created.');
      qc.invalidateQueries({ queryKey: ['lesson-hierarchy'] });
    },
    onError: (err: any) => setFeedback(err?.response?.data?.error?.message || 'Failed to create syllabus.'),
  });

  const decideLessonMut = useMutation({
    mutationFn: ({
      id,
      decision,
      comment,
      autoPublish,
    }: {
      id: string;
      decision: 'APPROVE' | 'REQUEST_CHANGES' | 'PUBLISH' | 'ARCHIVE';
      comment?: string;
      autoPublish?: boolean;
    }) => lessonsApi.decide(id, { decision, comment, autoPublish }),
    onSuccess: () => {
      setFeedback('Lesson decision saved.');
      qc.invalidateQueries({ queryKey: ['admin-pending-lessons'] });
      qc.invalidateQueries({ queryKey: ['lesson-hierarchy'] });
    },
    onError: (err: any) => setFeedback(err?.response?.data?.error?.message || 'Failed to save lesson decision.'),
  });

  const toggleLessonHistory = async (lessonId: string) => {
    if (lessonHistMap[lessonId]) {
      setLessonHistMap((p) => {
        const next = { ...p };
        delete next[lessonId];
        return next;
      });
      return;
    }
    try {
      const logs = await lessonsApi.getHistory(lessonId);
      setLessonHistMap((p) => ({ ...p, [lessonId]: logs }));
    } catch {
      setFeedback('Failed to load lesson history.');
    }
  };

  const updatePolicyMutation = useMutation({
    mutationFn: (payload: {
      entityType: 'EXAMINATION' | 'ASSIGNMENT' | 'LESSON';
      categoryKey: string;
      policyMode: 'DIRECT_PUBLISH' | 'OPTIONAL_APPROVAL' | 'MANDATORY_ADMIN_APPROVAL';
    }) => assessmentsApi.updatePolicy(payload),
    onSuccess: () => {
      setFeedback('Approval policy updated.');
      qc.invalidateQueries({ queryKey: ['assessment-policies'] });
    },
    onError: (err: any) => {
      setFeedback(err?.response?.data?.error?.message || 'Failed to update policy.');
    },
  });

  const nextPolicyMode = (
    current: string,
  ): 'DIRECT_PUBLISH' | 'OPTIONAL_APPROVAL' | 'MANDATORY_ADMIN_APPROVAL' => {
    if (current === 'DIRECT_PUBLISH') return 'OPTIONAL_APPROVAL';
    if (current === 'OPTIONAL_APPROVAL') return 'MANDATORY_ADMIN_APPROVAL';
    return 'DIRECT_PUBLISH';
  };

  const decide = useMutation({
    mutationFn: ({ id, decision }: { id: string; decision: 'APPROVE' | 'REJECT' }) =>
      contentApi.decideApproval(id, decision, decision === 'REJECT' ? reasons[id] || 'Needs revision' : undefined),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['pending-approvals'] }),
  });

  const decideAssessment = useMutation({
    mutationFn: ({
      entityType,
      id,
      decision,
      comment,
      autoPublish,
    }: {
      entityType: 'EXAMINATION' | 'ASSIGNMENT';
      id: string;
      decision: 'APPROVE' | 'REJECT' | 'REQUEST_REVISION';
      comment?: string;
      autoPublish?: boolean;
    }) => assessmentsApi.decideApproval(entityType, id, { decision, comment, autoPublish }),
    onSuccess: () => {
      setFeedback('Decision saved.');
      qc.invalidateQueries({ queryKey: ['admin-assessments-overview'] });
    },
    onError: (err: any) => {
      setFeedback(err?.response?.data?.error?.message || t('common.errorGeneric'));
    },
  });

  const handlePreview = async (item: any) => {
    setPreviewingId(item.id);
    setFeedback(null);
    try {
      const signed = await assessmentsApi.getAttachmentUrl(item.entityType, item.id, 'attachment');
      const dl = await downloadSignedFile({
        signedUrl: signed.url,
        cacheKey: `admin-preview-${signed.objectId}`,
        fileName: signed.fileName,
        mimeType: signed.mimeType,
      });
      await openLocalFile(dl.uri, dl.mimeType);
    } catch (err: any) {
      setFeedback(err?.response?.data?.error?.message || 'Unable to preview document.');
    } finally {
      setPreviewingId(null);
    }
  };

  const toggleHistory = async (item: any) => {
    if (historyMap[item.id]) {
      setHistoryMap((p) => {
        const next = { ...p };
        delete next[item.id];
        return next;
      });
      return;
    }
    try {
      const logs = await assessmentsApi.getHistory(item.entityType, item.id);
      setHistoryMap((p) => ({ ...p, [item.id]: logs }));
    } catch {
      setFeedback('Failed to load approval history.');
    }
  };

  const pendingAssessCount = assessmentOverview?.counts?.PENDING_APPROVAL ?? 0;

  return (
    <ScreenContainer>
      <Text style={[typography.h1, { color: palette.textPrimary }]}>{t('admin.approvalQueue')}</Text>

      <SegmentedTabs
        options={[
          { key: 'assessments', label: 'Assess', badgeCount: pendingAssessCount },
          { key: 'lessons', label: 'Lessons', badgeCount: pendingLessons?.length ?? 0 },
          { key: 'content', label: 'Content', badgeCount: pending?.length ?? 0 },
          { key: 'policies', label: 'Policies' },
        ]}
        activeKey={tab}
        onSelect={(key) => setTab(key as 'content' | 'assessments' | 'lessons' | 'policies')}
      />

      {feedback ? <Text style={[typography.caption, { color: palette.accent }]}>{feedback}</Text> : null}

      {tab === 'assessments' ? (
        <>
          <View style={styles.chipRow}>
            {(['PENDING_APPROVAL', 'APPROVED', 'REVISION_REQUIRED', 'REJECTED', 'PUBLISHED', 'ALL'] as const).map((st) => (
              <Pressable
                key={st}
                onPress={() => setStatusFilter(st)}
                style={[
                  styles.chip,
                  {
                    backgroundColor: statusFilter === st ? palette.accent : palette.surface,
                    borderColor: palette.border,
                  },
                ]}
              >
                <Text style={[typography.caption, { color: statusFilter === st ? palette.accentText : palette.textPrimary }]}>
                  {st.replace(/_/g, ' ')}
                </Text>
              </Pressable>
            ))}
          </View>

          {assessmentsLoading ? <StateNotice title={t('common.loading')} /> : null}
          {!assessmentsLoading && (!assessmentOverview?.items || assessmentOverview.items.length === 0) ? (
            <StateNotice title="No assessments in this queue" />
          ) : null}

          {assessmentOverview?.items?.map((item: any) => (
            <AppCard glass key={`${item.entityType}-${item.id}`}>
              <View style={styles.rowBetween}>
                <AppBadge label={item.category} inverted={item.approvalStatus === 'PENDING_APPROVAL'} />
                <AppBadge label={item.approvalStatus.replace(/_/g, ' ')} />
              </View>
              <Text style={[typography.h3, { color: palette.textPrimary, marginTop: 8 }]}>
                {pickLocalized(lang, item.titleEn, item.titleTa)}
              </Text>
              <Text style={[typography.caption, { color: palette.textSecondary }]}>
                v{item.version} · {item.teacherName} · {pickLocalized(lang, item.grade?.nameEn, item.grade?.nameTa)} ·{' '}
                {pickLocalized(lang, item.subject?.nameEn, item.subject?.nameTa)}
              </Text>
              {item.attachmentName ? (
                <Text style={[typography.caption, { color: palette.accent, marginTop: 4 }]}>
                  Paper: {item.attachmentName}
                </Text>
              ) : null}
              {item.reviewComment ? (
                <Text style={[typography.caption, { color: palette.textSecondary, marginTop: 4 }]}>
                  Feedback: {item.reviewComment}
                </Text>
              ) : null}

              <View style={[styles.rowGap, { marginTop: spacing.sm, flexWrap: 'wrap' }]}>
                {item.hasAttachment ? (
                  <AppButton
                    title="Preview Paper"
                    variant="outline"
                    onPress={() => handlePreview(item)}
                    loading={previewingId === item.id}
                    style={{ flex: 1 }}
                  />
                ) : null}
                {item.entityType === 'EXAMINATION' ? (
                  <AppButton
                    title={previewMap[item.id] ? 'Hide Preview' : 'Student Preview'}
                    variant="outline"
                    onPress={() => toggleStudentPreview(item)}
                    style={{ flex: 1 }}
                  />
                ) : null}
                <AppButton
                  title={historyMap[item.id] ? 'Hide History' : 'History'}
                  variant="outline"
                  onPress={() => toggleHistory(item)}
                  style={{ flex: 1 }}
                />
              </View>

              {previewMap[item.id] ? (
                <View style={{ marginTop: spacing.sm, gap: 4 }}>
                  <Text style={[typography.caption, { color: palette.accent, fontWeight: '700' }]}>
                    Page 1: {previewMap[item.id].page1?.titleEn} · {previewMap[item.id].page1?.durationMinutes}m ·{' '}
                    {previewMap[item.id].page1?.totalMarks} marks
                  </Text>
                  {previewMap[item.id].page1?.instructions ? (
                    <Text style={[typography.caption, { color: palette.textSecondary }]}>
                      {previewMap[item.id].page1.instructions}
                    </Text>
                  ) : null}
                  {Array.isArray(previewMap[item.id].page2)
                    ? previewMap[item.id].page2.map((q: any) => (
                        <Text key={q.id} style={[typography.caption, { color: palette.textPrimary }]}>
                          Q{q.order} [{q.questionType}] ({q.marks}m): {pickLocalized(lang, q.promptEn, q.promptTa)}
                        </Text>
                      ))
                    : null}
                </View>
              ) : null}

              {historyMap[item.id] ? (
                <View style={{ marginTop: spacing.sm, gap: 4 }}>
                  {historyMap[item.id].map((h: any) => (
                    <Text key={h.id} style={[typography.caption, { color: palette.textSecondary }]}>
                      • {h.toStatus} (v{h.version}) by {h.actor?.fullName} — {h.comment || ''}
                    </Text>
                  ))}
                </View>
              ) : null}

              <AppInput
                placeholder="Reason / feedback (required for Reject or Revision)"
                value={reasons[item.id] ?? ''}
                onChangeText={(txt: string) => setReasons((p) => ({ ...p, [item.id]: txt }))}
                style={{ marginTop: spacing.sm }}
              />
              <View style={styles.rowGap}>
                <AppButton
                  title="Approve & Publish"
                  onPress={() =>
                    decideAssessment.mutate({
                      entityType: item.entityType,
                      id: item.id,
                      decision: 'APPROVE',
                      autoPublish: true,
                      comment: reasons[item.id] || 'Approved',
                    })
                  }
                  style={{ flex: 1 }}
                />
                <AppButton
                  title="Revision"
                  variant="outline"
                  onPress={() => {
                    const comment = (reasons[item.id] || '').trim();
                    if (!comment) {
                      setFeedback('Enter a comment before requesting revision.');
                      return;
                    }
                    decideAssessment.mutate({
                      entityType: item.entityType,
                      id: item.id,
                      decision: 'REQUEST_REVISION',
                      comment,
                    });
                  }}
                />
                <AppButton
                  title={t('admin.reject')}
                  variant="outline"
                  onPress={() => {
                    const comment = (reasons[item.id] || '').trim();
                    if (!comment) {
                      setFeedback('Enter a reason before rejecting.');
                      return;
                    }
                    decideAssessment.mutate({
                      entityType: item.entityType,
                      id: item.id,
                      decision: 'REJECT',
                      comment,
                    });
                  }}
                />
              </View>
            </AppCard>
          ))}
        </>
      ) : tab === 'lessons' ? (
        <>
          <AppCard>
            <Text style={[typography.h3, { color: palette.textPrimary, marginBottom: spacing.xs }]}>
              Quick Create Syllabus
            </Text>
            <AppInput placeholder="Syllabus Title" value={newSylTitle} onChangeText={setNewSylTitle} />
            <AppInput placeholder="Version (e.g. 2026-v1)" value={newSylVersion} onChangeText={setNewSylVersion} />
            <AppButton
              title="Create Syllabus"
              disabled={!grades?.length || !subjects?.length || newSylTitle.trim().length < 2}
              loading={createSyllabusMut.isPending}
              onPress={() => createSyllabusMut.mutate()}
            />
          </AppCard>

          {lessonsLoading ? <StateNotice title={t('common.loading')} /> : null}
          {!lessonsLoading && (!pendingLessons || pendingLessons.length === 0) ? (
            <StateNotice title="No lessons pending review" />
          ) : null}

          {pendingLessons?.map((les: any) => (
            <AppCard glass key={les.id}>
              <View style={styles.rowBetween}>
                <AppBadge label={les.status.replace(/_/g, ' ')} inverted />
                <AppBadge label={`v${les.version}`} />
              </View>
              <Text style={[typography.h3, { color: palette.textPrimary, marginTop: 6 }]}>
                {pickLocalized(lang, les.titleEn, les.titleTa)}
              </Text>
              <Text style={[typography.caption, { color: palette.textSecondary }]}>
                {les._count?.sections ?? 0} sections · {les._count?.resources ?? 0} resources
              </Text>
              <AppInput
                placeholder="Comment (required for Request Changes)"
                value={reasons[les.id] ?? ''}
                onChangeText={(txt: string) => setReasons((p) => ({ ...p, [les.id]: txt }))}
                style={{ marginTop: spacing.xs }}
              />
              <View style={[styles.rowGap, { flexWrap: 'wrap' }]}>
                <AppButton
                  title="Approve & Publish"
                  onPress={() =>
                    decideLessonMut.mutate({
                      id: les.id,
                      decision: 'APPROVE',
                      autoPublish: true,
                      comment: reasons[les.id] || 'Approved',
                    })
                  }
                  style={{ flex: 1 }}
                />
                <AppButton
                  title="Changes"
                  variant="outline"
                  onPress={() => {
                    const comment = (reasons[les.id] || '').trim();
                    if (!comment) {
                      setFeedback('Enter a comment before requesting changes.');
                      return;
                    }
                    decideLessonMut.mutate({ id: les.id, decision: 'REQUEST_CHANGES', comment });
                  }}
                />
                <AppButton
                  title="Archive"
                  variant="outline"
                  onPress={() => decideLessonMut.mutate({ id: les.id, decision: 'ARCHIVE' })}
                />
                <AppButton
                  title={lessonHistMap[les.id] ? 'Hide Log' : 'History'}
                  variant="outline"
                  onPress={() => toggleLessonHistory(les.id)}
                />
              </View>
              {lessonHistMap[les.id] ? (
                <View style={{ marginTop: spacing.xs, gap: 2 }}>
                  {lessonHistMap[les.id].map((h: any) => (
                    <Text key={h.id} style={[typography.caption, { color: palette.textSecondary }]}>
                      • {h.toStatus} (v{h.version}) by {h.actor?.fullName} — {h.comment || ''}
                    </Text>
                  ))}
                </View>
              ) : null}
            </AppCard>
          ))}
        </>
      ) : tab === 'policies' ? (
        <>
          {policiesLoading ? <StateNotice title={t('common.loading')} /> : null}
          {policiesData ? (
            <>
              <Text style={[typography.h3, { color: palette.textPrimary }]}>Examination Policies</Text>
              {policiesData.examinations.map((pol) => (
                <AppCard key={`ex-${pol.categoryKey}`}>
                  <View style={styles.rowBetween}>
                    <View style={{ flex: 1 }}>
                      <Text style={[typography.bodyMedium, { color: palette.textPrimary, fontWeight: '700' }]}>
                        {pol.categoryKey}
                      </Text>
                      <Text style={[typography.caption, { color: palette.textSecondary }]}>
                        {pol.policyMode.replace(/_/g, ' ')}
                      </Text>
                    </View>
                    <AppButton
                      title="Change"
                      variant="outline"
                      onPress={() =>
                        updatePolicyMutation.mutate({
                          entityType: 'EXAMINATION',
                          categoryKey: pol.categoryKey,
                          policyMode: nextPolicyMode(pol.policyMode),
                        })
                      }
                      loading={updatePolicyMutation.isPending}
                    />
                  </View>
                </AppCard>
              ))}

              <Text style={[typography.h3, { color: palette.textPrimary, marginTop: spacing.sm }]}>
                Assignment Policies
              </Text>
              {policiesData.assignments.map((pol) => (
                <AppCard key={`asg-${pol.categoryKey}`}>
                  <View style={styles.rowBetween}>
                    <View style={{ flex: 1 }}>
                      <Text style={[typography.bodyMedium, { color: palette.textPrimary, fontWeight: '700' }]}>
                        {pol.categoryKey}
                      </Text>
                      <Text style={[typography.caption, { color: palette.textSecondary }]}>
                        {pol.policyMode.replace(/_/g, ' ')}
                      </Text>
                    </View>
                    <AppButton
                      title="Change"
                      variant="outline"
                      onPress={() =>
                        updatePolicyMutation.mutate({
                          entityType: 'ASSIGNMENT',
                          categoryKey: pol.categoryKey,
                          policyMode: nextPolicyMode(pol.policyMode),
                        })
                      }
                      loading={updatePolicyMutation.isPending}
                    />
                  </View>
                </AppCard>
              ))}

              <Text style={[typography.h3, { color: palette.textPrimary, marginTop: spacing.sm }]}>
                Lesson Policies
              </Text>
              {(policiesData.lessons ?? []).map((pol) => (
                <AppCard key={`les-${pol.categoryKey}`}>
                  <View style={styles.rowBetween}>
                    <View style={{ flex: 1 }}>
                      <Text style={[typography.bodyMedium, { color: palette.textPrimary, fontWeight: '700' }]}>
                        {pol.categoryKey}
                      </Text>
                      <Text style={[typography.caption, { color: palette.textSecondary }]}>
                        {pol.policyMode.replace(/_/g, ' ')}
                      </Text>
                    </View>
                    <AppButton
                      title="Change"
                      variant="outline"
                      onPress={() =>
                        updatePolicyMutation.mutate({
                          entityType: 'LESSON',
                          categoryKey: pol.categoryKey,
                          policyMode: nextPolicyMode(pol.policyMode),
                        })
                      }
                      loading={updatePolicyMutation.isPending}
                    />
                  </View>
                </AppCard>
              ))}
            </>
          ) : null}
        </>
      ) : (
        <>
          <AppButton
            title={
              showAddMaterialForm || editingMaterial
                ? 'Hide Add Learning Material Form'
                : '+ Add Learning Material'
            }
            variant={showAddMaterialForm || editingMaterial ? 'outline' : 'primary'}
            onPress={() => {
              if (showAddMaterialForm || editingMaterial) {
                setShowAddMaterialForm(false);
                setEditingMaterial(null);
              } else {
                setShowAddMaterialForm(true);
              }
            }}
            style={{ marginBottom: spacing.sm }}
          />

          {showAddMaterialForm || editingMaterial ? (
            <AddLearningMaterialForm
              mode="admin"
              editingMaterial={editingMaterial}
              onSaved={() => {
                if (editingMaterial) setEditingMaterial(null);
              }}
              onCancelEdit={() => {
                setEditingMaterial(null);
                setShowAddMaterialForm(false);
              }}
            />
          ) : null}

          <Text style={[typography.h2, { color: palette.textPrimary, marginTop: spacing.xs }]}>
            Pending Approvals ({pending?.length ?? 0})
          </Text>
          {isLoading ? <StateNotice title={t('common.loading')} /> : null}
          {pending && pending.length === 0 ? <StateNotice title="All content reviewed" /> : null}

          {pending?.map((item: any) => (
            <AppCard key={item.id}>
              <AppBadge label={item.category} inverted />
              <Text style={[typography.h3, { color: palette.textPrimary, marginTop: 8 }]}>
                {pickLocalized(lang, item.titleEn, item.titleTa)}
              </Text>
              <Text style={[typography.caption, { color: palette.textSecondary }]}>
                By {item.createdBy?.fullName} · {pickLocalized(lang, item.grade?.nameEn, item.grade?.nameTa)}
              </Text>
              <AppInput
                placeholder="Rejection reason (if rejecting)"
                value={reasons[item.id] ?? ''}
                onChangeText={(txt: string) => setReasons((p) => ({ ...p, [item.id]: txt }))}
                style={{ marginTop: 10 }}
              />
              <View style={styles.rowGap}>
                <AppButton
                  title={t('admin.approve')}
                  onPress={() => decide.mutate({ id: item.id, decision: 'APPROVE' })}
                  style={{ flex: 1 }}
                />
                <AppButton
                  title={t('admin.reject')}
                  onPress={() => decide.mutate({ id: item.id, decision: 'REJECT' })}
                  variant="outline"
                  style={{ flex: 1 }}
                />
              </View>
            </AppCard>
          ))}

          <ContentDashboardList
            mode="admin"
            onEdit={(material) => {
              setEditingMaterial(material);
              setShowAddMaterialForm(true);
            }}
          />
        </>
      )}
    </ScreenContainer>
  );
};

export const AdminReportsScreen: React.FC = () => {
  const { t } = useTranslation();
  const { palette } = useTheme();
  const apiBaseUrl = usePreferencesStore((s) => s.apiBaseUrl);
  const now = new Date();
  const year = now.getUTCFullYear();
  const month = now.getUTCMonth() + 1;
  const [exporting, setExporting] = useState<'pdf' | 'xlsx' | null>(null);
  const [exportMsg, setExportMsg] = useState<string | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['admin-monthly-detailed', year, month],
    queryFn: () => operationsApi.getDetailedMonthlyReport({ year, month }),
  });

  const handleExport = async (format: 'pdf' | 'xlsx') => {
    setExporting(format);
    setExportMsg(null);
    try {
      const base = normalizeApiBaseUrl(apiBaseUrl);
      const token = getInMemoryAccessToken();
      const target = `${FileSystem.documentDirectory ?? ''}selva-report-${year}-${month}.${format}`;
      const res = await FileSystem.downloadAsync(
        `${base}/reports/export?format=${format}&year=${year}&month=${month}`,
        target,
        { headers: token ? { Authorization: `Bearer ${token}` } : {} },
      );
      if (res.status >= 400) throw new Error('Export failed');
      await openLocalFile(
        res.uri,
        format === 'pdf'
          ? 'application/pdf'
          : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      );
    } catch {
      setExportMsg(`Failed to export ${format.toUpperCase()} report.`);
    } finally {
      setExporting(null);
    }
  };

  return (
    <ScreenContainer>
      <Text style={[typography.h1, { color: palette.textPrimary }]}>{t('admin.monthlyReports')}</Text>
      <View style={styles.rowGap}>
        <AppButton
          title="Export PDF"
          onPress={() => handleExport('pdf')}
          loading={exporting === 'pdf'}
          style={{ flex: 1 }}
        />
        <AppButton
          title="Export Excel"
          variant="outline"
          onPress={() => handleExport('xlsx')}
          loading={exporting === 'xlsx'}
          style={{ flex: 1 }}
        />
      </View>
      {exportMsg ? <Text style={[typography.caption, { color: palette.danger }]}>{exportMsg}</Text> : null}
      {isLoading ? <StateNotice title={t('common.loading')} /> : null}
      {data ? (
        <>
          <AppCard glass glow>
            <Text style={[typography.h2, { color: palette.textPrimary }]}>
              {year}-{String(month).padStart(2, '0')}
            </Text>
            <Text style={[typography.caption, { color: palette.textSecondary, marginTop: 2 }]}>
              {data.calculationMethod}
            </Text>
            <Text style={[typography.body, { color: palette.textPrimary, marginTop: 10 }]}>
              Students: {data.students.total} (Active {data.students.active} · Inactive {data.students.inactive} · Suspended {data.students.suspended}){'\n'}
              Active Teachers: {data.activeTeachers}{'\n'}
              Materials Uploaded: {data.materialsUploaded}{'\n'}
              Attendance Rate: {data.attendance.rate}% ({data.attendance.totalRecords} records)
            </Text>
          </AppCard>
          <AppCard glass>
            <Text style={[typography.h3, { color: palette.textPrimary }]}>Performance & Trends</Text>
            <Text style={[typography.display, { color: palette.accent, marginTop: 4 }]}>
              {data.performance.averagePercentage}%
            </Text>
            <Text style={[typography.caption, { color: palette.textSecondary }]}>
              Previous Period: {data.performance.previousAveragePercentage}% · Trend:{' '}
              {data.performance.trendDelta >= 0 ? `+${data.performance.trendDelta}%` : `${data.performance.trendDelta}%`}
            </Text>
          </AppCard>
          <AppCard glass>
            <View style={styles.rowBetween}>
              <Text style={[typography.h3, { color: palette.textPrimary, marginBottom: 6 }]}>Assessment Approvals</Text>
              {data.isProvisional ? <AppBadge label="Provisional" inverted /> : null}
            </View>
            <Text style={[typography.body, { color: palette.textSecondary }]}>
              Total Created: {data.assessments.totalCreated}{'\n'}
              Pending Approval: {data.assessments.approvalCounts.PENDING_APPROVAL}{'\n'}
              Approved: {data.assessments.approvalCounts.APPROVED}{'\n'}
              Rejected: {data.assessments.approvalCounts.REJECTED}{'\n'}
              Published: {data.assessments.approvalCounts.PUBLISHED}{'\n'}
              Completed Attempts: {data.assessments.completedAttempts}{'\n'}
              Pending Manual Marking: {data.assessments.pendingManualMarkingCount ?? 0}
            </Text>
          </AppCard>
          {data.students.byGrade?.length ? (
            <AppCard glass>
              <Text style={[typography.h3, { color: palette.textPrimary, marginBottom: 6 }]}>Enrolments by Grade</Text>
              {data.students.byGrade.map((g: any) => (
                <Text key={g.id} style={[typography.body, { color: palette.textSecondary }]}>
                  • {g.nameEn} ({g.code}): {g.count} students
                </Text>
              ))}
            </AppCard>
          ) : null}
        </>
      ) : null}
    </ScreenContainer>
  );
};

export const AdminAuditLogsScreen: React.FC = () => {
  const { t } = useTranslation();
  const { palette } = useTheme();
  const { data } = useQuery({ queryKey: ['audit-logs'], queryFn: () => operationsApi.getAuditLogs(1) });

  return (
    <ScreenContainer>
      <Text style={[typography.h1, { color: palette.textPrimary }]}>{t('admin.auditLogs')}</Text>
      {data?.data?.map((log: any) => (
        <AppCard key={log.id}>
          <AppBadge label={log.action} />
          <Text style={[typography.bodyMedium, { color: palette.textPrimary, marginTop: 6 }]}>
            {log.entityType} {log.entityId ? `· ${log.entityId}` : ''}
          </Text>
          <Text style={[typography.caption, { color: palette.textSecondary }]}>
            {log.actor?.username ?? 'system'} · {log.createdAt.slice(0, 19).replace('T', ' ')}
          </Text>
        </AppCard>
      ))}
    </ScreenContainer>
  );
};

export const AdminFeesScreen: React.FC = () => {
  const { t } = useTranslation();
  const { palette } = useTheme();
  const qc = useQueryClient();
  const [titleEn, setTitleEn] = useState('');
  const [amount, setAmount] = useState('');
  const [selectedStudentId, setSelectedStudentId] = useState('');

  const { data: students } = useQuery({ queryKey: ['admin-students'], queryFn: () => operationsApi.listStudents() });
  const { data } = useQuery({ queryKey: ['admin-fees'], queryFn: () => operationsApi.getFees() });
  const activeStudentId = selectedStudentId || students?.[0]?.id || '';

  const createFee = useMutation({
    mutationFn: () =>
      operationsApi.createFee({
        studentId: activeStudentId,
        titleEn,
        titleTa: titleEn,
        amount: Number(amount),
        dueDate: new Date(Date.now() + 14 * 24 * 3600_000).toISOString().slice(0, 10),
        status: 'PENDING',
      }),
    onSuccess: () => {
      setTitleEn('');
      setAmount('');
      qc.invalidateQueries({ queryKey: ['admin-fees'] });
    },
  });

  return (
    <ScreenContainer>
      <Text style={[typography.h1, { color: palette.textPrimary }]}>{t('admin.feeRecords')}</Text>
      {students && students.length > 0 ? (
        <AppCard>
          <Text style={[typography.h3, { color: palette.textPrimary, marginBottom: 8 }]}>Create Fee Record</Text>
          <View style={styles.chipRow}>
            {students.slice(0, 5).map((st: any) => (
              <Pressable
                key={st.id}
                onPress={() => setSelectedStudentId(st.id)}
                style={[
                  styles.chip,
                  { backgroundColor: activeStudentId === st.id ? palette.accent : palette.surface, borderColor: palette.border },
                ]}
              >
                <Text style={[typography.caption, { color: activeStudentId === st.id ? palette.accentText : palette.textPrimary }]}>
                  {st.user.fullName}
                </Text>
              </Pressable>
            ))}
          </View>
          <AppInput label="Fee Title" value={titleEn} onChangeText={setTitleEn} placeholder="Term 1 Tuition Fee" />
          <AppInput label="Amount (LKR)" value={amount} onChangeText={setAmount} keyboardType="numeric" />
          <AppButton title={t('common.save')} onPress={() => createFee.mutate()} loading={createFee.isPending} />
        </AppCard>
      ) : null}

      {data?.map((f: any) => (
        <AppCard key={f.id}>
          <View style={styles.rowBetween}>
            <Text style={[typography.h3, { color: palette.textPrimary }]}>{f.student?.user?.fullName}</Text>
            <AppBadge label={f.status} inverted={f.status !== 'PAID'} />
          </View>
          <Text style={[typography.body, { color: palette.textSecondary, marginTop: 4 }]}>
            {f.titleEn} · {f.currency} {f.paidAmount}/{f.amount}
          </Text>
        </AppCard>
      ))}
    </ScreenContainer>
  );
};

export const AdminTimetableManageScreen: React.FC = () => <TimetableManageScreen />;

export const AdminBroadcastScreen: React.FC = () => {
  const { t } = useTranslation();
  const { palette } = useTheme();
  const [titleEn, setTitleEn] = useState('');
  const [bodyEn, setBodyEn] = useState('');
  const [priority, setPriority] = useState<'MEDIUM' | 'IMPORTANT' | 'HIGHEST'>('MEDIUM');
  const [sent, setSent] = useState(false);

  const sendMutation = useMutation({
    mutationFn: () =>
      operationsApi.broadcastNotification({
        titleEn,
        titleTa: titleEn,
        bodyEn,
        bodyTa: bodyEn,
        priority,
      }),
    onSuccess: () => {
      setTitleEn('');
      setBodyEn('');
      setSent(true);
    },
  });

  return (
    <ScreenContainer>
      <Text style={[typography.h1, { color: palette.textPrimary }]}>{t('admin.broadcast')}</Text>
      <AppCard>
        <View style={styles.chipRow}>
          {([
            { key: 'MEDIUM', color: palette.info },
            { key: 'IMPORTANT', color: palette.warning },
            { key: 'HIGHEST', color: palette.danger },
          ] as const).map((pr) => (
            <Pressable
              key={pr.key}
              onPress={() => setPriority(pr.key)}
              style={[
                styles.chip,
                { backgroundColor: priority === pr.key ? pr.color : palette.surface, borderColor: pr.color },
              ]}
            >
              <Text style={[typography.caption, { color: priority === pr.key ? '#FFFFFF' : palette.textPrimary }]}>
                {pr.key}
              </Text>
            </Pressable>
          ))}
        </View>
        <AppInput label="Title" value={titleEn} onChangeText={setTitleEn} />
        <AppInput label="Message" value={bodyEn} onChangeText={setBodyEn} multiline />
        {sent ? <Text style={[typography.caption, { color: palette.success, marginBottom: 8 }]}>Broadcast sent.</Text> : null}
        <AppButton title={t('common.submit')} onPress={() => sendMutation.mutate()} loading={sendMutation.isPending} />
      </AppCard>
    </ScreenContainer>
  );
};

const styles = StyleSheet.create({
  gridRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
  halfCard: { flexBasis: '47%', flexGrow: 1 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: spacing.md },
  chip: { minHeight: 38, paddingHorizontal: 12, borderRadius: radii.pill, borderWidth: 1, justifyContent: 'center' },
  rowGap: { flexDirection: 'row', gap: 10 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
});
