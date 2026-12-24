import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { useTheme } from '../../theme/ThemeContext';
import { radii, spacing, typography } from '../../theme/tokens';
import {
  AppButton,
  AppCard,
  AppInput,
  SegmentedTabs,
  SkeletonCard,
  StateNotice,
} from '../../components/ui/Primitives';
import { UserAvatar } from '../../components/ui/UserAvatar';
import { AppIcon } from '../../components/icons/NavIcons';
import { academicsApi, operationsApi } from '../../api/endpoints';
import { usePreferencesStore } from '../../store/preferencesStore';
import { pickLocalized } from '../../i18n';
import { downloadUsersDirectoryPdf } from '../../utils/fileManager';

const ACCOUNT_STATUS_OPTIONS = [
  { key: '', label: 'All Statuses' },
  { key: 'ACTIVE', label: 'Active' },
  { key: 'SUSPENDED', label: 'Suspended' },
  { key: 'DEACTIVATED', label: 'Deactivated' },
  { key: 'INACTIVE', label: 'Inactive' },
] as const;

const EMPLOYMENT_OPTIONS = [
  { key: '', label: 'All Employment' },
  { key: 'FULL_TIME', label: 'Full-Time' },
  { key: 'PART_TIME', label: 'Part-Time' },
  { key: 'VISITING_TEACHER', label: 'Visiting' },
  { key: 'SELF_EMPLOYED', label: 'Self-Employed' },
] as const;

function statusColors(
  status: string,
  palette: ReturnType<typeof useTheme>['palette'],
): { color: string; bg: string } {
  const s = status.toUpperCase();
  if (s === 'ACTIVE') return { color: palette.success, bg: palette.successBg };
  if (s === 'SUSPENDED' || s === 'PENDING_ADMIN_APPROVAL') return { color: palette.warning, bg: palette.warningBg };
  return { color: palette.danger, bg: palette.dangerBg };
}

export const AdminUserDirectoryPanel: React.FC<{
  navigation: any;
  onOpenCreateAccount: () => void;
}> = ({ navigation, onOpenCreateAccount }) => {
  const { palette } = useTheme();
  const lang = usePreferencesStore((s) => s.language);

  const [dirRole, setDirRole] = useState<'STUDENT' | 'TEACHER'>('STUDENT');
  const [searchInput, setSearchInput] = useState('');
  const [showFilters, setShowFilters] = useState(false);

  // Draft filter states (applied when tapping Apply Filters)
  const [draftGradeId, setDraftGradeId] = useState('');
  const [draftSubjectId, setDraftSubjectId] = useState('');
  const [draftStatus, setDraftStatus] = useState('');
  const [draftEmployment, setDraftEmployment] = useState('');

  // Active applied filters
  const [applied, setApplied] = useState({
    gradeId: '',
    subjectId: '',
    accountStatus: '',
    employmentStatus: '',
  });

  const [exporting, setExporting] = useState(false);
  const [exportMsg, setExportMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const { data: grades } = useQuery({ queryKey: ['grades'], queryFn: academicsApi.getGrades });
  const { data: subjects } = useQuery({ queryKey: ['subjects'], queryFn: () => academicsApi.getSubjects() });

  const q = searchInput.trim() || undefined;

  const {
    data: students,
    isLoading: studentsLoading,
    isError: studentsError,
    refetch: refetchStudents,
  } = useQuery({
    queryKey: ['admin-students-dir', q, applied.gradeId, applied.subjectId, applied.accountStatus],
    enabled: dirRole === 'STUDENT',
    queryFn: () =>
      operationsApi.listStudents({
        q,
        gradeId: applied.gradeId || undefined,
        subjectId: applied.subjectId || undefined,
        accountStatus: applied.accountStatus || undefined,
      }),
  });

  const {
    data: teachers,
    isLoading: teachersLoading,
    isError: teachersError,
    refetch: refetchTeachers,
  } = useQuery({
    queryKey: [
      'admin-teachers-dir',
      q,
      applied.gradeId,
      applied.subjectId,
      applied.accountStatus,
      applied.employmentStatus,
    ],
    enabled: dirRole === 'TEACHER',
    queryFn: () =>
      operationsApi.listTeachers({
        q,
        gradeId: applied.gradeId || undefined,
        subjectId: applied.subjectId || undefined,
        accountStatus: applied.accountStatus || undefined,
        employmentStatus: applied.employmentStatus || undefined,
      }),
  });

  const activeFilterCount = useMemo(() => {
    let n = 0;
    if (applied.gradeId) n++;
    if (applied.subjectId) n++;
    if (applied.accountStatus) n++;
    if (dirRole === 'TEACHER' && applied.employmentStatus) n++;
    return n;
  }, [applied, dirRole]);

  const applyFilters = () => {
    setApplied({
      gradeId: draftGradeId,
      subjectId: draftSubjectId,
      accountStatus: draftStatus,
      employmentStatus: draftEmployment,
    });
    setShowFilters(false);
  };

  const clearFilters = () => {
    setDraftGradeId('');
    setDraftSubjectId('');
    setDraftStatus('');
    setDraftEmployment('');
    setApplied({ gradeId: '', subjectId: '', accountStatus: '', employmentStatus: '' });
  };

  const handleExportPdf = async () => {
    setExporting(true);
    setExportMsg(null);
    try {
      await downloadUsersDirectoryPdf({
        role: dirRole,
        q,
        gradeId: applied.gradeId || undefined,
        subjectId: applied.subjectId || undefined,
        accountStatus: applied.accountStatus || undefined,
        employmentStatus: dirRole === 'TEACHER' ? applied.employmentStatus || undefined : undefined,
      });
      setExportMsg({
        ok: true,
        text: `${dirRole === 'STUDENT' ? 'Student' : 'Teacher'} PDF report generated and ready to share/save.`,
      });
    } catch (err: any) {
      setExportMsg({ ok: false, text: err?.message || 'PDF export failed. Please try again.' });
    } finally {
      setExporting(false);
    }
  };

  const listData: any[] = dirRole === 'STUDENT' ? (students ?? []) : (teachers ?? []);
  const isLoading = dirRole === 'STUDENT' ? studentsLoading : teachersLoading;
  const isError = dirRole === 'STUDENT' ? studentsError : teachersError;
  const refetch = dirRole === 'STUDENT' ? refetchStudents : refetchTeachers;

  return (
    <View style={{ gap: spacing.sm }}>
      {/* Separate Students | Teachers Directory Toggle */}
      <SegmentedTabs
        options={[
          { key: 'STUDENT', label: 'Students' },
          { key: 'TEACHER', label: 'Teachers' },
        ]}
        activeKey={dirRole}
        onSelect={(k) => {
          setDirRole(k as 'STUDENT' | 'TEACHER');
          setExportMsg(null);
        }}
      />

      {/* Search Bar with Clear */}
      <View style={styles.searchRow}>
        <View style={{ flex: 1 }}>
          <AppInput
            leftIcon="search"
            value={searchInput}
            onChangeText={setSearchInput}
            placeholder={
              dirRole === 'STUDENT'
                ? 'Search name, username, email, or admission no...'
                : 'Search name, username, email, or teacher ID...'
            }
            autoCapitalize="none"
          />
        </View>
        {searchInput.length > 0 ? (
          <Pressable
            onPress={() => setSearchInput('')}
            style={[styles.clearSearchBtn, { backgroundColor: palette.surfaceElevated, borderColor: palette.border }]}
          >
            <Text style={[typography.caption, { color: palette.textSecondary, fontWeight: '700' }]}>Clear</Text>
          </Pressable>
        ) : null}
      </View>

      {/* Action Bar: Filters + Export PDF + Create Account */}
      <View style={styles.actionRow}>
        <Pressable
          onPress={() => setShowFilters((v) => !v)}
          style={[
            styles.actionChip,
            {
              backgroundColor: activeFilterCount > 0 ? palette.accentSoft : palette.surface,
              borderColor: activeFilterCount > 0 ? palette.accent : palette.border,
            },
          ]}
        >
          <AppIcon
            name="sliders"
            size={15}
            color={activeFilterCount > 0 ? palette.accentBright : palette.textPrimary}
          />
          <Text
            style={[
              styles.actionChipText,
              { color: activeFilterCount > 0 ? palette.accentBright : palette.textPrimary },
            ]}
          >
            Filters{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}
          </Text>
        </Pressable>

        <Pressable
          onPress={handleExportPdf}
          disabled={exporting}
          style={[
            styles.actionChip,
            {
              backgroundColor: palette.surface,
              borderColor: palette.border,
              opacity: exporting ? 0.6 : 1,
            },
          ]}
        >
          <AppIcon name="file-text" size={15} color={palette.accentBright} />
          <Text style={[styles.actionChipText, { color: palette.textPrimary }]}>
            {exporting ? 'Exporting...' : 'Export PDF'}
          </Text>
        </Pressable>

        <Pressable
          onPress={onOpenCreateAccount}
          style={[
            styles.actionChip,
            { backgroundColor: palette.accent, borderColor: palette.accent, marginLeft: 'auto' },
          ]}
        >
          <Text style={[styles.actionChipText, { color: palette.accentText }]}>+ Create</Text>
        </Pressable>
      </View>

      {exportMsg ? (
        <Text
          style={[
            typography.caption,
            { color: exportMsg.ok ? palette.success : palette.danger, fontWeight: '600' },
          ]}
        >
          {exportMsg.text}
        </Text>
      ) : null}

      {/* Expandable Combinable Filter Drawer */}
      {showFilters ? (
        <AppCard glass>
          <Text style={[typography.h3, { color: palette.textPrimary, marginBottom: spacing.xs }]}>
            Filter {dirRole === 'STUDENT' ? 'Students' : 'Teachers'}
          </Text>

          <Text style={[styles.filterLabel, { color: palette.textSecondary }]}>Grade</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipScroll}>
            <Pressable
              onPress={() => setDraftGradeId('')}
              style={[
                styles.chip,
                {
                  backgroundColor: !draftGradeId ? palette.accent : palette.surfaceElevated,
                  borderColor: !draftGradeId ? palette.accent : palette.border,
                },
              ]}
            >
              <Text style={[styles.chipText, { color: !draftGradeId ? palette.accentText : palette.textSecondary }]}>
                All Grades
              </Text>
            </Pressable>
            {grades?.map((g) => (
              <Pressable
                key={g.id}
                onPress={() => setDraftGradeId(g.id)}
                style={[
                  styles.chip,
                  {
                    backgroundColor: draftGradeId === g.id ? palette.accent : palette.surfaceElevated,
                    borderColor: draftGradeId === g.id ? palette.accent : palette.border,
                  },
                ]}
              >
                <Text
                  style={[styles.chipText, { color: draftGradeId === g.id ? palette.accentText : palette.textSecondary }]}
                >
                  {pickLocalized(lang, g.nameEn, g.nameTa)}
                </Text>
              </Pressable>
            ))}
          </ScrollView>

          <Text style={[styles.filterLabel, { color: palette.textSecondary }]}>Subject</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipScroll}>
            <Pressable
              onPress={() => setDraftSubjectId('')}
              style={[
                styles.chip,
                {
                  backgroundColor: !draftSubjectId ? palette.accent : palette.surfaceElevated,
                  borderColor: !draftSubjectId ? palette.accent : palette.border,
                },
              ]}
            >
              <Text style={[styles.chipText, { color: !draftSubjectId ? palette.accentText : palette.textSecondary }]}>
                All Subjects
              </Text>
            </Pressable>
            {subjects?.map((s) => (
              <Pressable
                key={s.id}
                onPress={() => setDraftSubjectId(s.id)}
                style={[
                  styles.chip,
                  {
                    backgroundColor: draftSubjectId === s.id ? palette.accent : palette.surfaceElevated,
                    borderColor: draftSubjectId === s.id ? palette.accent : palette.border,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.chipText,
                    { color: draftSubjectId === s.id ? palette.accentText : palette.textSecondary },
                  ]}
                >
                  {pickLocalized(lang, s.nameEn, s.nameTa)}
                </Text>
              </Pressable>
            ))}
          </ScrollView>

          <Text style={[styles.filterLabel, { color: palette.textSecondary }]}>Account Status</Text>
          <View style={styles.chipWrap}>
            {ACCOUNT_STATUS_OPTIONS.map((opt) => (
              <Pressable
                key={opt.key || 'ALL'}
                onPress={() => setDraftStatus(opt.key)}
                style={[
                  styles.chip,
                  {
                    backgroundColor: draftStatus === opt.key ? palette.accent : palette.surfaceElevated,
                    borderColor: draftStatus === opt.key ? palette.accent : palette.border,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.chipText,
                    { color: draftStatus === opt.key ? palette.accentText : palette.textSecondary },
                  ]}
                >
                  {opt.label}
                </Text>
              </Pressable>
            ))}
          </View>

          {dirRole === 'TEACHER' ? (
            <>
              <Text style={[styles.filterLabel, { color: palette.textSecondary }]}>Employment Status</Text>
              <View style={styles.chipWrap}>
                {EMPLOYMENT_OPTIONS.map((opt) => (
                  <Pressable
                    key={opt.key || 'ALL'}
                    onPress={() => setDraftEmployment(opt.key)}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: draftEmployment === opt.key ? palette.accent : palette.surfaceElevated,
                        borderColor: draftEmployment === opt.key ? palette.accent : palette.border,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        { color: draftEmployment === opt.key ? palette.accentText : palette.textSecondary },
                      ]}
                    >
                      {opt.label}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </>
          ) : null}

          <View style={[styles.btnRow, { marginTop: spacing.md }]}>
            <AppButton title="Clear Filters" variant="outline" onPress={clearFilters} style={{ flex: 1 }} />
            <AppButton title="Apply Filters" onPress={applyFilters} style={{ flex: 1 }} />
          </View>
        </AppCard>
      ) : null}

      {/* Result Count Bar */}
      <View style={styles.resultCountRow}>
        <Text style={[typography.caption, { color: palette.textSecondary, fontWeight: '600' }]}>
          Showing {listData.length} {dirRole === 'STUDENT' ? 'student' : 'teacher'}
          {listData.length === 1 ? '' : 's'}
        </Text>
        {activeFilterCount > 0 ? (
          <Pressable onPress={clearFilters}>
            <Text style={[typography.caption, { color: palette.accentBright, fontWeight: '700' }]}>
              Clear filters
            </Text>
          </Pressable>
        ) : null}
      </View>

      {/* Directory Cards */}
      {isLoading ? (
        <View style={{ gap: spacing.sm }}>
          <SkeletonCard />
          <SkeletonCard />
        </View>
      ) : isError ? (
        <StateNotice title="Unable to load directory." actionLabel="Retry" onAction={refetch} isError />
      ) : listData.length === 0 ? (
        <StateNotice
          title={`No ${dirRole === 'STUDENT' ? 'students' : 'teachers'} match your search or filters.`}
          actionLabel={activeFilterCount > 0 || searchInput ? 'Reset Filters' : 'Refresh'}
          onAction={() => {
            if (activeFilterCount > 0 || searchInput) {
              setSearchInput('');
              clearFilters();
            } else {
              refetch();
            }
          }}
        />
      ) : dirRole === 'STUDENT' ? (
        listData.map((st: any) => {
          const stStatus = st.user?.accountStatus || (st.user?.isActive ? 'ACTIVE' : 'INACTIVE');
          const sc = statusColors(stStatus, palette);
          const subjList = (st.studentSubjects ?? [])
            .map((ss: any) => pickLocalized(lang, ss.subject?.nameEn, ss.subject?.nameTa))
            .filter(Boolean);
          return (
            <Pressable
              key={st.id}
              onPress={() =>
                navigation.navigate('AdminUserProfile', { role: 'STUDENT', recordId: st.id })
              }
              style={({ pressed }) => [
                styles.userCard,
                { backgroundColor: palette.surface, borderColor: palette.border, opacity: pressed ? 0.88 : 1 },
              ]}
            >
              <View style={styles.cardTop}>
                <UserAvatar
                  uri={st.user?.profileImageUrl}
                  role="STUDENT"
                  size={46}
                  borderColor={palette.border}
                />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <View style={styles.nameRow}>
                    <Text style={[styles.userName, { color: palette.textPrimary }]} numberOfLines={1}>
                      {st.user?.fullName}
                    </Text>
                    <View style={[styles.statusBadge, { backgroundColor: sc.bg }]}>
                      <Text style={[styles.statusText, { color: sc.color }]}>{stStatus}</Text>
                    </View>
                  </View>
                  <Text style={[styles.metaLine, { color: palette.textSecondary }]} numberOfLines={1}>
                    {st.admissionNumber} · @{st.user?.username}
                  </Text>
                  <Text style={[styles.metaLine, { color: palette.textMuted }]} numberOfLines={1}>
                    {st.grade ? pickLocalized(lang, st.grade.nameEn, st.grade.nameTa) : 'No grade'}
                    {subjList.length > 0 ? ` · ${subjList.join(', ')}` : ''}
                  </Text>
                </View>
                <AppIcon name="chevron-right" size={18} color={palette.textMuted} />
              </View>
            </Pressable>
          );
        })
      ) : (
        listData.map((tc: any) => {
          const tcStatus = tc.user?.accountStatus || (tc.user?.isActive ? 'ACTIVE' : 'INACTIVE');
          const sc = statusColors(tcStatus, palette);
          const subjNames = [
            ...new Set<string>(
              (tc.teacherAssignments ?? [])
                .map((a: any) => pickLocalized(lang, a.subject?.nameEn, a.subject?.nameTa))
                .filter(Boolean),
            ),
          ];
          const gradeNames = [
            ...new Set<string>(
              (tc.teacherAssignments ?? [])
                .map((a: any) => pickLocalized(lang, a.grade?.nameEn, a.grade?.nameTa))
                .filter(Boolean),
            ),
          ];
          return (
            <Pressable
              key={tc.id}
              onPress={() =>
                navigation.navigate('AdminUserProfile', { role: 'TEACHER', recordId: tc.id })
              }
              style={({ pressed }) => [
                styles.userCard,
                { backgroundColor: palette.surface, borderColor: palette.border, opacity: pressed ? 0.88 : 1 },
              ]}
            >
              <View style={styles.cardTop}>
                <UserAvatar
                  uri={tc.user?.profileImageUrl}
                  role="TEACHER"
                  size={46}
                  borderColor={palette.border}
                />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <View style={styles.nameRow}>
                    <Text style={[styles.userName, { color: palette.textPrimary }]} numberOfLines={1}>
                      {tc.user?.fullName}
                    </Text>
                    <View style={[styles.statusBadge, { backgroundColor: sc.bg }]}>
                      <Text style={[styles.statusText, { color: sc.color }]}>{tcStatus}</Text>
                    </View>
                  </View>
                  <Text style={[styles.metaLine, { color: palette.textSecondary }]} numberOfLines={1}>
                    {tc.employeeNumber} · @{tc.user?.username}
                  </Text>
                  <Text style={[styles.metaLine, { color: palette.textMuted }]} numberOfLines={1}>
                    {subjNames.length > 0 ? subjNames.join(', ') : 'No subjects assigned'}
                    {gradeNames.length > 0 ? ` · ${gradeNames.join(', ')}` : ''}
                  </Text>
                </View>
                <AppIcon name="chevron-right" size={18} color={palette.textMuted} />
              </View>
            </Pressable>
          );
        })
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  searchRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  clearSearchBtn: {
    height: 46,
    paddingHorizontal: 12,
    borderRadius: radii.md,
    borderWidth: 1,
    justifyContent: 'center',
  },
  actionRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  actionChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radii.pill,
    borderWidth: 1,
  },
  actionChipText: { fontSize: 12.5, fontWeight: '700' },
  filterLabel: { fontSize: 12, fontWeight: '600', marginTop: 10, marginBottom: 6 },
  chipScroll: { gap: 6, paddingVertical: 2 },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: radii.pill, borderWidth: 1 },
  chipText: { fontSize: 12, fontWeight: '600' },
  btnRow: { flexDirection: 'row', gap: 8 },
  resultCountRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  userCard: { borderRadius: radii.lg, borderWidth: 1, padding: 14 },
  cardTop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  userName: { fontSize: 15.5, fontWeight: '700', flex: 1 },
  statusBadge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
  statusText: { fontSize: 10.5, fontWeight: '800' },
  metaLine: { fontSize: 12.5, marginTop: 2 },
});
