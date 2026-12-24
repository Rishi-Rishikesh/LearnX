import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../theme/ThemeContext';
import { radii, spacing, typography } from '../../theme/tokens';
import { AppBadge, AppButton, AppCard, AppInput, ScreenContainer, StateNotice } from '../../components/ui/Primitives';
import { DropdownOption, SelectDropdown, TimePickerBox } from '../../components/ui/Pickers';
import { academicsApi, operationsApi } from '../../api/endpoints';
import { useAuthStore } from '../../store/authStore';
import { usePreferencesStore } from '../../store/preferencesStore';
import { pickLocalized } from '../../i18n';

const DAYS = ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY'] as const;
type DayKey = (typeof DAYS)[number];

const DAY_ORDER: Record<string, number> = {
  MONDAY: 1,
  TUESDAY: 2,
  WEDNESDAY: 3,
  THURSDAY: 4,
  FRIDAY: 5,
  SATURDAY: 6,
  SUNDAY: 7,
};

function extractApiError(err: unknown, fallback: string): string {
  return (
    (err as { response?: { data?: { error?: { message?: string } } } })?.response?.data?.error?.message || fallback
  );
}

/**
 * Shared dynamic Timetable creation & management screen for Admin and Teacher:
 *  - Admin: selects Grade, Day, Start/End Time (time-only), Subject, Teacher, Room.
 *  - Teacher: auto-assigned as teacher; selects only assigned Grades & Subjects
 *    (if only 1 subject is assigned for that grade, auto-selects it).
 */
export const TimetableManageScreen: React.FC = () => {
  const { t } = useTranslation();
  const { palette } = useTheme();
  const lang = usePreferencesStore((s) => s.language);
  const user = useAuthStore((s) => s.user);
  const qc = useQueryClient();

  const isAdmin = user?.role === 'ADMIN';
  const isTeacher = user?.role === 'TEACHER';
  const teacherAssignments = user?.teacher?.teacherAssignments ?? [];

  const [gradeId, setGradeId] = useState('');
  const [subjectId, setSubjectId] = useState('');
  const [teacherId, setTeacherId] = useState('');
  const [dayOfWeek, setDayOfWeek] = useState<DayKey>('MONDAY');
  const [startTime, setStartTime] = useState('09:00');
  const [endTime, setEndTime] = useState('10:00');
  const [room, setRoom] = useState('');
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const { data: allGrades } = useQuery({
    queryKey: ['grades'],
    queryFn: academicsApi.getGrades,
    enabled: isAdmin,
  });
  const { data: allSubjects } = useQuery({
    queryKey: ['subjects'],
    queryFn: () => academicsApi.getSubjects(),
    enabled: isAdmin,
  });
  const { data: allTeachers } = useQuery({
    queryKey: ['admin-teachers'],
    queryFn: () => operationsApi.listTeachers(),
    enabled: isAdmin,
  });

  const { data: entries, isLoading, refetch, isRefetching } = useQuery({
    queryKey: ['timetable'],
    queryFn: () => operationsApi.getTimetable(),
  });

  // Grade options (scoped to assigned grades for Teachers)
  const gradeOptions: DropdownOption[] = useMemo(() => {
    if (isTeacher) {
      const seen = new Map<string, DropdownOption>();
      for (const a of teacherAssignments) {
        if (!seen.has(a.grade.id)) {
          seen.set(a.grade.id, {
            value: a.grade.id,
            label: pickLocalized(lang, a.grade.nameEn, a.grade.nameTa),
          });
        }
      }
      return Array.from(seen.values());
    }
    return (allGrades ?? []).map((g) => ({
      value: g.id,
      label: pickLocalized(lang, g.nameEn, g.nameTa),
    }));
  }, [isTeacher, teacherAssignments, allGrades, lang]);

  // Default selected grade when options load
  useEffect(() => {
    if (!gradeId && gradeOptions.length > 0) {
      setGradeId(gradeOptions[0].value);
    }
  }, [gradeId, gradeOptions]);

  // Subject options (dynamically filtered by teacher assignment for selected grade)
  const subjectOptions: DropdownOption[] = useMemo(() => {
    if (isTeacher) {
      const seen = new Map<string, DropdownOption>();
      for (const a of teacherAssignments) {
        if ((!gradeId || a.grade.id === gradeId) && !seen.has(a.subject.id)) {
          seen.set(a.subject.id, {
            value: a.subject.id,
            label: pickLocalized(lang, a.subject.nameEn, a.subject.nameTa),
            subtitle: a.subject.code,
          });
        }
      }
      return Array.from(seen.values());
    }
    return (allSubjects ?? []).map((s) => ({
      value: s.id,
      label: pickLocalized(lang, s.nameEn, s.nameTa),
      subtitle: s.code,
    }));
  }, [isTeacher, teacherAssignments, gradeId, allSubjects, lang]);

  // Auto-select subject when only 1 exists or reset if current selection is no longer valid
  useEffect(() => {
    if (subjectOptions.length === 1) {
      if (subjectId !== subjectOptions[0].value) {
        setSubjectId(subjectOptions[0].value);
      }
    } else if (subjectOptions.length > 1) {
      const stillValid = subjectOptions.some((o) => o.value === subjectId);
      if (!stillValid) setSubjectId(subjectOptions[0].value);
    } else {
      setSubjectId('');
    }
  }, [subjectOptions, subjectId]);

  const teacherOptions: DropdownOption[] = useMemo(() => {
    if (!isAdmin) return [];
    return (allTeachers ?? []).map((tc: any) => ({
      value: tc.id,
      label: tc.user?.fullName || tc.employeeNumber,
      subtitle: tc.employeeNumber,
    }));
  }, [isAdmin, allTeachers]);

  useEffect(() => {
    if (isAdmin && !teacherId && teacherOptions.length > 0) {
      setTeacherId(teacherOptions[0].value);
    }
  }, [isAdmin, teacherId, teacherOptions]);

  const createEntry = useMutation({
    mutationFn: () =>
      operationsApi.createTimetable({
        gradeId,
        subjectId,
        ...(isAdmin ? { teacherId } : {}),
        dayOfWeek,
        startTime,
        endTime,
        ...(room.trim() ? { room: room.trim() } : {}),
      }),
    onSuccess: () => {
      setFeedback({ ok: true, text: 'Timetable entry saved successfully.' });
      setRoom('');
      qc.invalidateQueries({ queryKey: ['timetable'] });
    },
    onError: (err) => {
      setFeedback({ ok: false, text: extractApiError(err, t('common.errorGeneric')) });
    },
  });

  const cancelEntry = useMutation({
    mutationFn: (id: string) =>
      operationsApi.cancelTimetable(id, {
        cancelReason: isAdmin ? 'Cancelled by Academy Admin' : 'Cancelled by Teacher',
      }),
    onSuccess: () => {
      setFeedback({ ok: true, text: 'Class cancelled and students notified.' });
      qc.invalidateQueries({ queryKey: ['timetable'] });
    },
    onError: (err) => {
      setFeedback({ ok: false, text: extractApiError(err, t('common.errorGeneric')) });
    },
  });

  const handleSave = () => {
    setFeedback(null);
    if (!gradeId) {
      setFeedback({ ok: false, text: 'Please select a class / grade.' });
      return;
    }
    if (!subjectId) {
      setFeedback({ ok: false, text: 'Please select a subject.' });
      return;
    }
    if (isAdmin && !teacherId) {
      setFeedback({ ok: false, text: 'Please select a teacher.' });
      return;
    }
    if (startTime >= endTime) {
      setFeedback({ ok: false, text: 'End time must be later than start time.' });
      return;
    }
    createEntry.mutate();
  };

  const sortedEntries = useMemo(() => {
    return [...(entries ?? [])].sort((a: any, b: any) => {
      const dDiff = (DAY_ORDER[a.dayOfWeek] ?? 99) - (DAY_ORDER[b.dayOfWeek] ?? 99);
      if (dDiff !== 0) return dDiff;
      return String(a.startTime).localeCompare(String(b.startTime));
    });
  }, [entries]);

  const singleSubjectAuto = isTeacher && subjectOptions.length === 1;

  return (
    <ScreenContainer
      refreshControl={
        <RefreshControl refreshing={isRefetching} onRefresh={() => { refetch(); }} tintColor={palette.accent} />
      }
    >
      <Text style={[typography.h1, { color: palette.textPrimary }]}>
        {isAdmin ? t('admin.timetableMgmt') : t('student.timetable')}
      </Text>

      {isTeacher && gradeOptions.length === 0 ? (
        <StateNotice title="No classes assigned to you yet. Contact Academy Admin." />
      ) : (
        <AppCard glass>
          <Text style={[typography.h3, { color: palette.textPrimary, marginBottom: spacing.sm }]}>
            Add Timetable Entry
          </Text>

          <SelectDropdown
            label="Class / Grade"
            placeholder="Select grade"
            value={gradeId}
            options={gradeOptions}
            onSelect={setGradeId}
          />

          <Text style={[typography.caption, { color: palette.textSecondary, marginBottom: 6, fontWeight: '600' }]}>
            Day of Week
          </Text>
          <View style={styles.chipRow}>
            {DAYS.map((d) => {
              const active = dayOfWeek === d;
              return (
                <Pressable
                  key={d}
                  onPress={() => setDayOfWeek(d)}
                  style={[
                    styles.chip,
                    {
                      backgroundColor: active ? palette.accent : palette.surface,
                      borderColor: active ? palette.accent : palette.border,
                    },
                  ]}
                >
                  <Text style={[typography.caption, { color: active ? palette.accentText : palette.textPrimary, fontWeight: '600' }]}>
                    {d.slice(0, 3)}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <View style={styles.timeRow}>
            <TimePickerBox label="Start Time" value={startTime} onChange={setStartTime} />
            <TimePickerBox label="End Time" value={endTime} onChange={setEndTime} />
          </View>

          {singleSubjectAuto ? (
            <View style={{ marginBottom: spacing.sm }}>
              <Text style={[typography.caption, { color: palette.textSecondary, marginBottom: 4, fontWeight: '600' }]}>
                Subject (auto-selected)
              </Text>
              <View style={[styles.autoSubjectBox, { backgroundColor: palette.accentSoft, borderColor: palette.accent }]}>
                <Text style={[typography.bodyMedium, { color: palette.accent, fontWeight: '700' }]}>
                  {subjectOptions[0].label}
                </Text>
                <AppBadge label="Assigned" inverted />
              </View>
            </View>
          ) : (
            <SelectDropdown
              label="Subject"
              placeholder={subjectOptions.length ? 'Select subject' : 'No subjects available'}
              value={subjectId}
              options={subjectOptions}
              disabled={subjectOptions.length === 0}
              onSelect={setSubjectId}
            />
          )}

          {isAdmin ? (
            <SelectDropdown
              label="Teacher"
              placeholder="Select teacher"
              value={teacherId}
              options={teacherOptions}
              onSelect={setTeacherId}
            />
          ) : (
            <Text style={[typography.caption, { color: palette.textSecondary, marginBottom: spacing.sm }]}>
              Teacher: <Text style={{ color: palette.textPrimary, fontWeight: '700' }}>{user?.fullName}</Text> (assigned automatically)
            </Text>
          )}

          <AppInput label="Room (Optional)" value={room} onChangeText={setRoom} placeholder="Hall A" />

          {feedback ? (
            <Text
              style={[
                typography.caption,
                { color: feedback.ok ? palette.success : palette.danger, marginBottom: spacing.sm, fontWeight: '600' },
              ]}
            >
              {feedback.text}
            </Text>
          ) : null}

          <AppButton title={t('common.save')} onPress={handleSave} loading={createEntry.isPending} />
        </AppCard>
      )}

      <Text style={[typography.h2, { color: palette.textPrimary }]}>
        {isAdmin ? 'All Scheduled Classes' : 'My Timetable'}
      </Text>

      {isLoading ? <StateNotice title={t('common.loading')} /> : null}
      {!isLoading && sortedEntries.length === 0 ? <StateNotice title={t('common.noData')} /> : null}

      {sortedEntries.map((entry: any) => {
        const isCancelled = entry.status === 'CANCELLED';
        const isRescheduled = entry.status === 'RESCHEDULED';
        const statusColor = isCancelled ? palette.danger : isRescheduled ? palette.warning : palette.accent;
        return (
          <AppCard glass key={entry.id} style={{ borderLeftWidth: 4, borderLeftColor: statusColor }}>
            <View style={styles.rowBetween}>
              <AppBadge label={entry.dayOfWeek} />
              {entry.status && entry.status !== 'SCHEDULED' ? (
                <AppBadge label={entry.status} inverted={isCancelled} />
              ) : null}
            </View>
            <Text
              style={[
                typography.h3,
                {
                  color: palette.textPrimary,
                  marginTop: 6,
                  textDecorationLine: isCancelled ? 'line-through' : 'none',
                },
              ]}
            >
              {pickLocalized(lang, entry.grade?.nameEn, entry.grade?.nameTa)} ·{' '}
              {pickLocalized(lang, entry.subject?.nameEn, entry.subject?.nameTa)}
            </Text>
            <Text style={[typography.caption, { color: palette.textSecondary, marginTop: 2 }]}>
              {entry.startTime} – {entry.endTime} · {entry.teacher?.user?.fullName ?? 'Teacher'}
              {entry.room ? ` · ${entry.room}` : ''}
            </Text>
            {isCancelled && entry.cancelReason ? (
              <Text style={[typography.caption, { color: palette.danger, marginTop: 4, fontWeight: '600' }]}>
                Cancelled: {entry.cancelReason}
              </Text>
            ) : null}
            {!isCancelled ? (
              <View style={{ marginTop: spacing.sm }}>
                <AppButton
                  title="Cancel Class"
                  variant="outline"
                  onPress={() => cancelEntry.mutate(entry.id)}
                  loading={cancelEntry.isPending && cancelEntry.variables === entry.id}
                />
              </View>
            ) : null}
          </AppCard>
        );
      })}
    </ScreenContainer>
  );
};

const styles = StyleSheet.create({
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: spacing.md },
  chip: {
    minHeight: 36,
    paddingHorizontal: 11,
    borderRadius: radii.pill,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  timeRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  autoSubjectBox: {
    minHeight: 48,
    borderRadius: radii.md,
    borderWidth: 1.2,
    paddingHorizontal: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.sm,
  },
});
