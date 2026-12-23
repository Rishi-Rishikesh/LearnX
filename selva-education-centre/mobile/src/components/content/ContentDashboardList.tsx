import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTheme } from '../../theme/ThemeContext';
import { radii, spacing, typography } from '../../theme/tokens';
import { AppBadge, AppButton, AppCard, AppInput, StateNotice } from '../ui/Primitives';
import { SelectDropdown } from '../ui/Pickers';
import { academicsApi, contentApi } from '../../api/endpoints';
import { useAuthStore } from '../../store/authStore';
import { usePreferencesStore } from '../../store/preferencesStore';
import { pickLocalized } from '../../i18n';
import { LearningMaterial, MaterialCategory } from '../../types/domain';
import { getMaterialCategoryLabel, MATERIAL_CATEGORY_OPTIONS } from './materialFormUtils';

const STATUS_OPTIONS = ['ALL', 'APPROVED', 'PENDING', 'DRAFT', 'REJECTED'] as const;

export const ContentDashboardList: React.FC<{
  mode: 'teacher' | 'admin';
  onEdit: (material: LearningMaterial) => void;
}> = ({ mode, onEdit }) => {
  const { palette } = useTheme();
  const user = useAuthStore((s) => s.user);
  const lang = usePreferencesStore((s) => s.language);
  const qc = useQueryClient();

  const [searchQ, setSearchQ] = useState('');
  const [gradeFilter, setGradeFilter] = useState('');
  const [subjectFilter, setSubjectFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<MaterialCategory | 'ALL'>('ALL');
  const [statusFilter, setStatusFilter] = useState<(typeof STATUS_OPTIONS)[number]>('ALL');
  const [includeArchived, setIncludeArchived] = useState(false);
  const [actionMsg, setActionMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const teacherAssignments = useMemo(() => user?.teacher?.teacherAssignments ?? [], [user]);

  const { data: adminGrades } = useQuery({
    queryKey: ['grades'],
    enabled: mode === 'admin',
    queryFn: academicsApi.getGrades,
  });

  const { data: adminSubjects } = useQuery({
    queryKey: ['subjects', gradeFilter],
    enabled: mode === 'admin',
    queryFn: () => academicsApi.getSubjects(gradeFilter || undefined),
  });

  const gradeFilterOptions = useMemo(() => {
    const base = [{ value: '', label: 'All Grades' }];
    if (mode === 'teacher') {
      const seen = new Set<string>();
      for (const ta of teacherAssignments) {
        if (!seen.has(ta.grade.id)) {
          seen.add(ta.grade.id);
          base.push({ value: ta.grade.id, label: pickLocalized(lang, ta.grade.nameEn, ta.grade.nameTa) });
        }
      }
      return base;
    }
    return [
      ...base,
      ...(adminGrades ?? []).map((g) => ({
        value: g.id,
        label: pickLocalized(lang, g.nameEn, g.nameTa),
      })),
    ];
  }, [mode, teacherAssignments, adminGrades, lang]);

  const subjectFilterOptions = useMemo(() => {
    const base = [{ value: '', label: 'All Subjects' }];
    if (mode === 'teacher') {
      const seen = new Set<string>();
      for (const ta of teacherAssignments) {
        if ((!gradeFilter || ta.grade.id === gradeFilter) && !seen.has(ta.subject.id)) {
          seen.add(ta.subject.id);
          base.push({ value: ta.subject.id, label: pickLocalized(lang, ta.subject.nameEn, ta.subject.nameTa) });
        }
      }
      return base;
    }
    return [
      ...base,
      ...(adminSubjects ?? []).map((s) => ({
        value: s.id,
        label: pickLocalized(lang, s.nameEn, s.nameTa),
      })),
    ];
  }, [mode, gradeFilter, teacherAssignments, adminSubjects, lang]);

  const queryKey = [
    mode === 'teacher' ? 'teacher-materials' : 'admin-materials',
    gradeFilter,
    subjectFilter,
    categoryFilter,
    statusFilter,
    includeArchived,
    searchQ.trim(),
  ];

  const { data: materials, isLoading } = useQuery({
    queryKey,
    queryFn: () =>
      contentApi.list({
        ...(gradeFilter ? { gradeId: gradeFilter } : {}),
        ...(subjectFilter ? { subjectId: subjectFilter } : {}),
        ...(categoryFilter !== 'ALL' ? { category: categoryFilter } : {}),
        ...(statusFilter !== 'ALL' ? { approvalStatus: statusFilter } : {}),
        ...(includeArchived ? { includeArchived: true } : {}),
        ...(searchQ.trim() ? { q: searchQ.trim() } : {}),
      }),
  });

  const invalidateAll = () => {
    qc.invalidateQueries({ queryKey: ['teacher-materials'] });
    qc.invalidateQueries({ queryKey: ['admin-materials'] });
    qc.invalidateQueries({ queryKey: ['pending-approvals'] });
  };

  const togglePublish = useMutation({
    mutationFn: ({ id, isPublished }: { id: string; isPublished: boolean }) =>
      contentApi.setPublish(id, isPublished),
    onSuccess: (_d, vars) => {
      setActionMsg({ ok: true, text: vars.isPublished ? 'Material published.' : 'Material unpublished.' });
      invalidateAll();
    },
    onError: (err: any) => {
      setActionMsg({ ok: false, text: err?.response?.data?.error?.message || 'Unable to update publish state.' });
    },
  });

  const submitForApproval = useMutation({
    mutationFn: (id: string) => contentApi.submitApproval(id),
    onSuccess: () => {
      setActionMsg({ ok: true, text: 'Submitted for admin approval.' });
      invalidateAll();
    },
    onError: (err: any) => {
      setActionMsg({ ok: false, text: err?.response?.data?.error?.message || 'Unable to submit material.' });
    },
  });

  const archiveMutation = useMutation({
    mutationFn: (id: string) => contentApi.archive(id),
    onSuccess: () => {
      setActionMsg({ ok: true, text: 'Material archived.' });
      invalidateAll();
    },
    onError: (err: any) => {
      setActionMsg({ ok: false, text: err?.response?.data?.error?.message || 'Unable to archive material.' });
    },
  });

  return (
    <View style={{ marginTop: spacing.md }}>
      <Text style={[typography.h2, { color: palette.textPrimary, marginBottom: spacing.xs }]}>
        {mode === 'admin' ? 'All Learning Materials' : 'My Content Dashboard'}
      </Text>

      <AppCard>
        <AppInput
          label="Search"
          placeholder="Search title, unit, topic..."
          value={searchQ}
          onChangeText={setSearchQ}
        />

        <View style={styles.filterRow}>
          <View style={{ flex: 1 }}>
            <SelectDropdown
              label="Grade"
              value={gradeFilter}
              options={gradeFilterOptions}
              onSelect={(val) => {
                setGradeFilter(val);
                setSubjectFilter('');
              }}
            />
          </View>
          <View style={{ flex: 1 }}>
            <SelectDropdown
              label="Subject"
              value={subjectFilter}
              options={subjectFilterOptions}
              onSelect={setSubjectFilter}
            />
          </View>
        </View>

        <View style={styles.chipRow}>
          <Pressable
            onPress={() => setCategoryFilter('ALL')}
            style={[
              styles.chip,
              {
                backgroundColor: categoryFilter === 'ALL' ? palette.accent : palette.surface,
                borderColor: categoryFilter === 'ALL' ? palette.accent : palette.border,
              },
            ]}
          >
            <Text style={[typography.caption, { color: categoryFilter === 'ALL' ? palette.accentText : palette.textPrimary }]}>
              All
            </Text>
          </Pressable>
          {MATERIAL_CATEGORY_OPTIONS.map((opt) => {
            const active = categoryFilter === opt.value;
            return (
              <Pressable
                key={opt.value}
                onPress={() => setCategoryFilter(opt.value)}
                style={[
                  styles.chip,
                  {
                    backgroundColor: active ? palette.accent : palette.surface,
                    borderColor: active ? palette.accent : palette.border,
                  },
                ]}
              >
                <Text style={[typography.caption, { color: active ? palette.accentText : palette.textPrimary }]}>
                  {opt.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <View style={styles.chipRow}>
          {STATUS_OPTIONS.map((st) => {
            const active = statusFilter === st;
            return (
              <Pressable
                key={st}
                onPress={() => setStatusFilter(st)}
                style={[
                  styles.chip,
                  {
                    backgroundColor: active ? palette.accentSoft : palette.surface,
                    borderColor: active ? palette.accent : palette.border,
                  },
                ]}
              >
                <Text style={[typography.caption, { color: active ? palette.accent : palette.textSecondary }]}>
                  {st}
                </Text>
              </Pressable>
            );
          })}
          <Pressable
            onPress={() => setIncludeArchived((p) => !p)}
            style={[
              styles.chip,
              {
                backgroundColor: includeArchived ? palette.accent : palette.surface,
                borderColor: includeArchived ? palette.accent : palette.border,
              },
            ]}
          >
            <Text style={[typography.caption, { color: includeArchived ? palette.accentText : palette.textSecondary }]}>
              Archived
            </Text>
          </Pressable>
        </View>
      </AppCard>

      {actionMsg ? (
        <Text
          style={[
            typography.caption,
            { color: actionMsg.ok ? palette.success : palette.danger, marginVertical: spacing.xs },
          ]}
        >
          {actionMsg.text}
        </Text>
      ) : null}

      {isLoading ? <StateNotice title="Loading materials..." /> : null}
      {!isLoading && (!materials || materials.length === 0) ? (
        <StateNotice title="No learning materials match these filters" />
      ) : null}

      {materials?.map((m) => {
        const isArchived = m.isActive === false || Boolean(m.archivedAt);
        const catLabel = getMaterialCategoryLabel(m.category, m.customCategoryName);
        const fileCount = m.files?.length ?? 0;
        const hasVideo = m.resourceFormat === 'VIDEO' || m.files?.some((f) => f.fileType === 'VIDEO_LINK');
        const breadcrumb = [
          m.grade ? pickLocalized(lang, m.grade.nameEn, m.grade.nameTa) : null,
          m.subject ? pickLocalized(lang, m.subject.nameEn, m.subject.nameTa) : null,
          m.unit ? pickLocalized(lang, m.unit.titleEn, m.unit.titleTa) : null,
          m.module && !m.unit ? pickLocalized(lang, m.module.titleEn, m.module.titleTa) : null,
          m.topic ? pickLocalized(lang, m.topic.titleEn, m.topic.titleTa) : null,
        ]
          .filter(Boolean)
          .join(' · ');
        const desc = pickLocalized(lang, m.descriptionEn ?? '', m.descriptionTa ?? '') || m.descriptionEn;

        return (
          <AppCard key={m.id}>
            <View style={styles.badgeWrap}>
              <AppBadge label={m.approvalStatus} inverted={m.approvalStatus === 'PENDING'} />
              <AppBadge label={isArchived ? 'ARCHIVED' : m.isPublished === false ? 'UNPUBLISHED' : 'PUBLISHED'} />
              <AppBadge label={catLabel} />
              {m.marks != null ? <AppBadge label={`${m.marks} marks`} /> : null}
              {m.resourceFormat ? <AppBadge label={m.resourceFormat} /> : null}
            </View>

            <Text style={[typography.h3, { color: palette.textPrimary, marginTop: 8 }]}>
              {pickLocalized(lang, m.titleEn, m.titleTa)}
            </Text>

            {desc ? (
              <Text style={[typography.body, { color: palette.textSecondary, marginTop: 4 }]} numberOfLines={2}>
                {desc}
              </Text>
            ) : null}

            {breadcrumb ? (
              <Text style={[typography.caption, { color: palette.accent, marginTop: 4 }]}>
                {breadcrumb}
              </Text>
            ) : null}

            <Text style={[typography.caption, { color: palette.textSecondary, marginTop: 4 }]}>
              {m.createdBy?.fullName ? `By ${m.createdBy.fullName} · ` : ''}
              {m.createdAt ? m.createdAt.slice(0, 10) : ''}
              {fileCount > 0 ? ` · ${fileCount} attachment(s)` : ''}
              {hasVideo ? ' · Video' : ''}
            </Text>

            {m.rejectionReason ? (
              <Text style={[typography.caption, { color: palette.danger, marginTop: 4 }]}>
                Rejection: {m.rejectionReason}
              </Text>
            ) : null}

            {!isArchived ? (
              <View style={styles.actionsRow}>
                <AppButton
                  title="Edit"
                  variant="outline"
                  onPress={() => onEdit(m)}
                  style={{ flex: 1 }}
                />
                {m.approvalStatus === 'APPROVED' ? (
                  <AppButton
                    title={m.isPublished === false ? 'Publish' : 'Unpublish'}
                    variant="outline"
                    onPress={() => togglePublish.mutate({ id: m.id, isPublished: m.isPublished === false })}
                    loading={togglePublish.isPending && togglePublish.variables?.id === m.id}
                    style={{ flex: 1 }}
                  />
                ) : null}
                {mode === 'teacher' && (m.approvalStatus === 'DRAFT' || m.approvalStatus === 'REJECTED') ? (
                  <AppButton
                    title="Submit"
                    onPress={() => submitForApproval.mutate(m.id)}
                    loading={submitForApproval.isPending && submitForApproval.variables === m.id}
                    style={{ flex: 1 }}
                  />
                ) : null}
                <AppButton
                  title="Archive"
                  variant="outline"
                  onPress={() => archiveMutation.mutate(m.id)}
                  loading={archiveMutation.isPending && archiveMutation.variables === m.id}
                />
              </View>
            ) : null}
          </AppCard>
        );
      })}
    </View>
  );
};

const styles = StyleSheet.create({
  filterRow: { flexDirection: 'row', gap: spacing.sm },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: spacing.xs },
  chip: { minHeight: 34, paddingHorizontal: 10, borderRadius: radii.pill, borderWidth: 1, justifyContent: 'center' },
  badgeWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  actionsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: spacing.sm },
});
