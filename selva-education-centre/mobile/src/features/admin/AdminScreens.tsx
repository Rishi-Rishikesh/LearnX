import React, { useState } from 'react';
import { Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { useTheme } from '../../theme/ThemeContext';
import { radii, spacing, typography } from '../../theme/tokens';
import {
  AppBadge,
  AppButton,
  AppCard,
  AppInput,
  BrandHeader,
  FadeInSection,
  ManagementRow,
  ScreenContainer,
  SegmentedTabs,
  SkeletonCard,
  StateNotice,
} from '../../components/ui/Primitives';
import { AppIcon, AppIconName } from '../../components/icons/NavIcons';
import { academicsApi, adminUsersApi, assessmentsApi, contentApi, examsApi, lessonsApi, operationsApi } from '../../api/endpoints';
import {
  AdminBlockedEmailsPanel,
  AdminChangeRequestsPanel,
  AdminRegistrationsPanel,
} from './AdminRegistrationManager';
import { AdminUserDirectoryPanel } from './AdminUserDirectoryPanel';
import { AdminCreateAccountPanel } from './AdminCreateAccountScreen';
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

function getTimeGreeting(): string {
  const hr = new Date().getHours();
  if (hr < 12) return 'Good morning,';
  if (hr < 17) return 'Good afternoon,';
  return 'Good evening,';
}

export const AdminDashboardScreen: React.FC<{ navigation: any }> = ({ navigation }) => {
  const { t } = useTranslation();
  const { palette } = useTheme();
  const user = useAuthStore((s) => s.user);
  const { data: report, isLoading: reportLoading, refetch: refetchReport, isRefetching } = useQuery({
    queryKey: ['admin-monthly-report'],
    queryFn: () => operationsApi.getMonthlyReport(),
  });
  const { data: teachers, refetch: refetchTeachers } = useQuery({
    queryKey: ['admin-teachers'],
    queryFn: () => operationsApi.listTeachers(),
  });
  const { data: grades, refetch: refetchGrades } = useQuery({
    queryKey: ['grades'],
    queryFn: academicsApi.getGrades,
  });
  const { data: pendingRegs, refetch: refetchPending } = useQuery({
    queryKey: ['admin-registrations-summary'],
    queryFn: () => adminUsersApi.listRegistrations({ category: 'PENDING', limit: 20 }),
  });

  const pendingItems: any[] = pendingRegs?.items ?? [];
  const pendingTotal: number =
    typeof pendingRegs?.counts?.pending === 'number'
      ? pendingRegs.counts.pending
      : pendingItems.length;
  const pendingStudents = pendingItems.filter((x) => x.role === 'STUDENT').length;
  const pendingTeachers = pendingItems.filter((x) => x.role === 'TEACHER').length;

  const handleRefresh = () => {
    refetchReport();
    refetchTeachers();
    refetchGrades();
    refetchPending();
  };

  const mgmtCards: Array<{
    title: string;
    subtitle: string;
    icon: AppIconName;
    route: string;
  }> = [
    { title: 'Users', subtitle: 'Students & Teachers', icon: 'users', route: 'AdminUsers' },
    { title: 'Academics', subtitle: 'Grades, Subjects & Classes', icon: 'learn', route: 'AdminApprovals' },
    { title: 'Timetable', subtitle: 'Schedules & Classes', icon: 'calendar', route: 'AdminTimetable' },
    { title: 'Fees', subtitle: 'Payments & Receipts', icon: 'wallet', route: 'AdminFees' },
    { title: 'Reports', subtitle: 'Academic & Attendance', icon: 'file-text', route: 'AdminReports' },
    { title: 'Notifications', subtitle: 'Announcements & Alerts', icon: 'megaphone', route: 'AdminBroadcast' },
  ];

  return (
    <ScreenContainer
      refreshControl={
        <RefreshControl refreshing={isRefetching} onRefresh={handleRefresh} tintColor={palette.accent} />
      }
    >
      {/* Welcome Section with Crimson Left Bar */}
      <FadeInSection delay={0}>
        <View style={adminHomeStyles.welcomeRow}>
          <View style={[adminHomeStyles.accentBar, { backgroundColor: palette.accent }]} />
          <View style={{ flex: 1 }}>
            <Text style={[adminHomeStyles.greetingText, { color: palette.textSecondary }]}>
              {getTimeGreeting()}
            </Text>
            <Text style={[adminHomeStyles.adminName, { color: palette.textPrimary }]} numberOfLines={1}>
              {user?.fullName || 'Academy Admin'} 👋
            </Text>
            <Text style={[adminHomeStyles.orgSub, { color: palette.textMuted }]}>
              Selva Education Centre · Administration
            </Text>
          </View>
        </View>
      </FadeInSection>

      {/* 3 Compact Overview Statistic Cards */}
      <FadeInSection delay={60}>
        {reportLoading ? (
          <SkeletonCard />
        ) : (
          <View style={adminHomeStyles.kpiRow}>
            {(
              [
                { label: 'Students', value: report?.studentsCount ?? 0, icon: 'users' as AppIconName },
                { label: 'Teachers', value: teachers?.length ?? 0, icon: 'classes' as AppIconName },
                { label: 'Classes', value: grades?.length ?? 0, icon: 'exams' as AppIconName },
              ] as const
            ).map((kpi) => (
              <View
                key={kpi.label}
                style={[
                  adminHomeStyles.kpiCard,
                  { backgroundColor: palette.surface, borderColor: palette.border },
                ]}
              >
                <View style={[adminHomeStyles.kpiIconBox, { backgroundColor: palette.accentSoft }]}>
                  <AppIcon name={kpi.icon} size={18} color={palette.accentBright} strokeWidth={2} />
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={[adminHomeStyles.kpiValue, { color: palette.textPrimary }]}>
                    {kpi.value}
                  </Text>
                  <Text style={[adminHomeStyles.kpiLabel, { color: palette.textSecondary }]} numberOfLines={1}>
                    {kpi.label}
                  </Text>
                </View>
              </View>
            ))}
          </View>
        )}
      </FadeInSection>

      {/* Prominent Crimson-Accented Pending Approvals Card */}
      <FadeInSection delay={120}>
        <Pressable
          onPress={() => navigation.navigate('AdminUsers', { initialTab: 'registrations' })}
          style={({ pressed }) => [
            adminHomeStyles.approvalCard,
            { borderColor: palette.motionStroke, opacity: pressed ? 0.9 : 1 },
          ]}
        >
          <View pointerEvents="none" style={StyleSheet.absoluteFill}>
            <Svg width="100%" height="100%" viewBox="0 0 340 110" preserveAspectRatio="xMidYMid slice">
              <Defs>
                <LinearGradient id="adminApprovalGrad" x1="0" y1="0" x2="1" y2="1">
                  <Stop offset="0" stopColor={palette.accentSoft} stopOpacity="1" />
                  <Stop offset="0.6" stopColor="#2E1B24" stopOpacity="1" />
                  <Stop offset="1" stopColor={palette.surface} stopOpacity="1" />
                </LinearGradient>
              </Defs>
              <Rect x="0" y="0" width="340" height="110" fill="url(#adminApprovalGrad)" />
            </Svg>
          </View>

          <View style={adminHomeStyles.approvalInner}>
            <View
              style={[
                adminHomeStyles.approvalIconBox,
                { backgroundColor: palette.accentSoft, borderColor: palette.accent },
              ]}
            >
              <AppIcon name="approvals" size={22} color={palette.accentBright} strokeWidth={2.1} />
            </View>
            <View style={[adminHomeStyles.approvalDivider, { backgroundColor: palette.border }]} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={[adminHomeStyles.approvalTitle, { color: palette.textPrimary }]}>
                Pending Approvals
              </Text>
              <Text style={[adminHomeStyles.approvalSub, { color: palette.textSecondary }]} numberOfLines={2}>
                {pendingTotal > 0
                  ? `${pendingStudents} student · ${pendingTeachers} teacher registrations awaiting review`
                  : 'Review new student and teacher registrations'}
              </Text>
            </View>
            <View style={[adminHomeStyles.countPill, { backgroundColor: palette.accent }]}>
              <Text style={[adminHomeStyles.countPillText, { color: palette.accentText }]}>
                {pendingTotal}
              </Text>
            </View>
            <AppIcon name="chevron-right" size={18} color={palette.textSecondary} strokeWidth={2.2} />
          </View>
        </Pressable>
      </FadeInSection>

      {/* Management 2x3 Shortcut Grid */}
      <FadeInSection delay={180}>
        <View style={adminHomeStyles.sectionHeader}>
          <View style={[adminHomeStyles.sectionPip, { backgroundColor: palette.accent }]} />
          <Text style={[typography.h2, { color: palette.textPrimary }]}>Management</Text>
        </View>

        <View style={adminHomeStyles.mgmtGrid}>
          {mgmtCards.map((card) => (
            <Pressable
              key={card.title}
              onPress={() => navigation.navigate(card.route)}
              style={({ pressed }) => [
                adminHomeStyles.mgmtCard,
                {
                  backgroundColor: palette.surface,
                  borderColor: palette.border,
                  opacity: pressed ? 0.85 : 1,
                },
              ]}
            >
              <View style={[adminHomeStyles.mgmtIconBox, { backgroundColor: palette.accentSoft }]}>
                <AppIcon name={card.icon} size={19} color={palette.accentBright} strokeWidth={2} />
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={[adminHomeStyles.mgmtTitle, { color: palette.textPrimary }]} numberOfLines={1}>
                  {card.title}
                </Text>
                <Text style={[adminHomeStyles.mgmtSub, { color: palette.textSecondary }]} numberOfLines={2}>
                  {card.subtitle}
                </Text>
              </View>
              <AppIcon name="chevron-right" size={14} color={palette.textMuted} strokeWidth={2} />
            </Pressable>
          ))}
        </View>
      </FadeInSection>
    </ScreenContainer>
  );
};

export const AdminMoreScreen: React.FC<{ navigation: any }> = ({ navigation }) => {
  const { t } = useTranslation();
  const { palette } = useTheme();

  const items: Array<{ label: string; subtitle: string; icon: AppIconName; route: string }> = [
    {
      label: 'Academic Management',
      subtitle: 'Content, lessons & assessment policies',
      icon: 'learn',
      route: 'AdminApprovals',
    },
    {
      label: t('admin.timetableMgmt'),
      subtitle: 'Schedules & clash detection',
      icon: 'calendar',
      route: 'AdminTimetable',
    },
    {
      label: t('admin.feeRecords'),
      subtitle: 'Categories, payments & receipts',
      icon: 'wallet',
      route: 'AdminFees',
    },
    {
      label: 'Attendance Management',
      subtitle: 'Class attendance records & summaries',
      icon: 'check-circle',
      route: 'TeacherAttendance',
    },
    {
      label: t('admin.monthlyReports'),
      subtitle: 'Academic & attendance analytics',
      icon: 'file-text',
      route: 'AdminReports',
    },
    {
      label: t('admin.broadcast'),
      subtitle: 'Announcements & institution alerts',
      icon: 'megaphone',
      route: 'AdminBroadcast',
    },
    {
      label: 'Notifications',
      subtitle: 'View recent system & registration alerts',
      icon: 'bell',
      route: 'Notifications',
    },
    {
      label: t('admin.auditLogs'),
      subtitle: 'Security & administrative activity trail',
      icon: 'shield',
      route: 'AdminAuditLogs',
    },
    {
      label: t('admin.calendarMgmt'),
      subtitle: 'Terms, holidays & academic events',
      icon: 'clock',
      route: 'Calendar',
    },
    {
      label: t('nav.settings'),
      subtitle: 'Profile, theme, language & app preferences',
      icon: 'settings',
      route: 'Settings',
    },
  ];

  return (
    <ScreenContainer>
      <View style={adminHomeStyles.sectionHeader}>
        <View style={[adminHomeStyles.sectionPip, { backgroundColor: palette.accent }]} />
        <Text style={[typography.h1, { color: palette.textPrimary }]}>More Administration</Text>
      </View>
      {items.map((item) => (
        <ManagementRow
          key={item.label}
          iconName={item.icon}
          label={item.label}
          subtitle={item.subtitle}
          onPress={() => navigation.navigate(item.route)}
        />
      ))}
    </ScreenContainer>
  );
};

const adminHomeStyles = StyleSheet.create({
  welcomeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginTop: 2,
  },
  accentBar: {
    width: 3.5,
    height: 48,
    borderRadius: 2,
  },
  greetingText: {
    fontSize: 14,
    fontWeight: '500',
  },
  adminName: {
    fontSize: 25,
    fontWeight: '800',
    letterSpacing: -0.4,
    marginTop: 1,
  },
  orgSub: {
    fontSize: 12.5,
    marginTop: 2,
  },
  kpiRow: {
    flexDirection: 'row',
    gap: 8,
  },
  kpiCard: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 12,
    paddingHorizontal: 10,
    borderRadius: radii.lg,
    borderWidth: 1,
  },
  kpiIconBox: {
    width: 34,
    height: 34,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  kpiValue: {
    fontSize: 18,
    fontWeight: '800',
    lineHeight: 22,
  },
  kpiLabel: {
    fontSize: 11,
    fontWeight: '500',
  },
  approvalCard: {
    borderRadius: radii.lg,
    borderWidth: 1,
    overflow: 'hidden',
  },
  approvalInner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: spacing.lg,
  },
  approvalIconBox: {
    width: 42,
    height: 42,
    borderRadius: 11,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  approvalDivider: {
    width: 1,
    height: 34,
  },
  approvalTitle: {
    fontSize: 16,
    fontWeight: '800',
  },
  approvalSub: {
    fontSize: 12,
    marginTop: 2,
    lineHeight: 16,
  },
  countPill: {
    minWidth: 34,
    height: 26,
    borderRadius: radii.pill,
    paddingHorizontal: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  countPillText: {
    fontSize: 13,
    fontWeight: '800',
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: spacing.sm,
  },
  sectionPip: {
    width: 3,
    height: 18,
    borderRadius: 2,
  },
  mgmtGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  mgmtCard: {
    width: '48.4%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 14,
    paddingHorizontal: 11,
    borderRadius: radii.lg,
    borderWidth: 1,
  },
  mgmtIconBox: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  mgmtTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  mgmtSub: {
    fontSize: 11,
    marginTop: 2,
    lineHeight: 14,
  },
});

export const AdminUsersScreen: React.FC<{ navigation?: any; route?: any }> = ({ navigation, route }) => {
  const { t } = useTranslation();
  const { palette } = useTheme();

  const initialTab = route?.params?.initialTab;
  const [section, setSection] = useState<'directory' | 'applications' | 'create'>(
    initialTab === 'registrations' || initialTab === 'applications' || initialTab === 'requests'
      ? 'applications'
      : initialTab === 'create'
        ? 'create'
        : 'directory',
  );
  const [appsSubView, setAppsSubView] = useState<'applications' | 'requests' | 'blocked'>(
    initialTab === 'requests' ? 'requests' : initialTab === 'blocked' ? 'blocked' : 'applications',
  );

  return (
    <ScreenContainer>
      <Text style={[typography.h1, { color: palette.textPrimary }]}>{t('nav.users')}</Text>

      {/* 3 Distinct Main Sections: Directory | Applications | Create Account */}
      <SegmentedTabs
        options={[
          { key: 'directory', label: 'Directory' },
          { key: 'applications', label: 'Applications' },
          { key: 'create', label: 'Create Account' },
        ]}
        activeKey={section}
        onSelect={(k) => setSection(k as typeof section)}
      />

      {section === 'directory' ? (
        <AdminUserDirectoryPanel
          navigation={navigation}
          onOpenCreateAccount={() => setSection('create')}
        />
      ) : null}

      {section === 'applications' ? (
        <View style={{ gap: spacing.sm }}>
          <View style={styles.chipRow}>
            {(
              [
                { key: 'applications', label: 'Registrations' },
                { key: 'requests', label: 'Change Requests' },
                { key: 'blocked', label: 'Blocked Emails' },
              ] as const
            ).map((sub) => {
              const active = appsSubView === sub.key;
              return (
                <Pressable
                  key={sub.key}
                  onPress={() => setAppsSubView(sub.key)}
                  style={[
                    styles.chip,
                    {
                      backgroundColor: active ? palette.accentSoft : palette.surface,
                      borderColor: active ? palette.accent : palette.border,
                    },
                  ]}
                >
                  <Text
                    style={[
                      typography.caption,
                      { color: active ? palette.accentBright : palette.textSecondary, fontWeight: '700' },
                    ]}
                  >
                    {sub.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          {appsSubView === 'applications' ? <AdminRegistrationsPanel navigation={navigation} /> : null}
          {appsSubView === 'requests' ? <AdminChangeRequestsPanel /> : null}
          {appsSubView === 'blocked' ? <AdminBlockedEmailsPanel /> : null}
        </View>
      ) : null}

      {section === 'create' ? (
        <AdminCreateAccountPanel onCreated={() => setSection('directory')} />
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
