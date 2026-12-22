import React, { useState } from 'react';
import { Text, View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../theme/ThemeContext';
import { spacing, typography } from '../../theme/tokens';
import { AppBadge, AppButton, AppCard, AppInput, ScreenContainer, StateNotice } from '../../components/ui/Primitives';
import { assignmentsApi, contentApi, operationsApi, studentApi } from '../../api/endpoints';
import { usePreferencesStore } from '../../store/preferencesStore';
import { pickLocalized } from '../../i18n';

function extractApiError(err: unknown, fallback: string): string {
  return (
    (err as { response?: { data?: { error?: { message?: string } } } })?.response?.data?.error?.message || fallback
  );
}

export const AssignmentsScreen: React.FC = () => {
  const { t } = useTranslation();
  const { palette } = useTheme();
  const lang = usePreferencesStore((s) => s.language);
  const qc = useQueryClient();
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [feedbackMap, setFeedbackMap] = useState<Record<string, { ok: boolean; text: string }>>({});

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['student-assignments'],
    queryFn: () => assignmentsApi.list(),
  });

  const submitMutation = useMutation({
    mutationFn: ({ id, answerText }: { id: string; answerText: string }) => assignmentsApi.submitText(id, answerText),
    onSuccess: (_data, vars) => {
      setFeedbackMap((p) => ({ ...p, [vars.id]: { ok: true, text: 'Assignment submitted successfully.' } }));
      qc.invalidateQueries({ queryKey: ['student-assignments'] });
      qc.invalidateQueries({ queryKey: ['student-dashboard'] });
    },
    onError: (err, vars) => {
      setFeedbackMap((p) => ({ ...p, [vars.id]: { ok: false, text: extractApiError(err, t('common.errorGeneric')) } }));
    },
  });

  const handleSubmit = (id: string, existingAnswer?: string | null) => {
    const text = (drafts[id] ?? existingAnswer ?? '').trim();
    if (!text) {
      setFeedbackMap((p) => ({ ...p, [id]: { ok: false, text: 'Please enter your answer before submitting.' } }));
      return;
    }
    submitMutation.mutate({ id, answerText: text });
  };

  return (
    <ScreenContainer>
      <Text style={[typography.h1, { color: palette.textPrimary }]}>{t('student.assignments')}</Text>
      {isLoading ? <StateNotice title={t('common.loading')} /> : null}
      {isError ? <StateNotice title={t('common.errorGeneric')} actionLabel={t('common.retry')} onAction={refetch} isError /> : null}
      {data && data.length === 0 ? <StateNotice title={t('common.noData')} /> : null}

      {data?.map((a) => {
        const sub = a.submissions?.[0];
        const msg = feedbackMap[a.id];
        const value = drafts[a.id] ?? sub?.answerText ?? '';
        return (
          <AppCard key={a.id}>
            <AppBadge label={sub ? sub.status : 'PENDING'} inverted={!sub} />
            <Text style={[typography.h3, { color: palette.textPrimary, marginTop: 8 }]}>
              {pickLocalized(lang, a.titleEn, a.titleTa)}
            </Text>
            <Text style={[typography.caption, { color: palette.textSecondary }]}>
              Due: {a.dueDate.slice(0, 10)} · Max: {a.maxMarks}
            </Text>
            <Text style={[typography.body, { color: palette.textSecondary, marginTop: 6, marginBottom: 10 }]}>
              {pickLocalized(lang, a.instructionsEn, a.instructionsTa)}
            </Text>
            {sub?.status === 'GRADED' ? (
              <Text style={[typography.bodyMedium, { color: palette.success }]}>
                Marks: {sub.marks}/{a.maxMarks} {sub.feedback ? `· ${sub.feedback}` : ''}
              </Text>
            ) : (
              <>
                <AppInput
                  placeholder="Enter your answer..."
                  value={value}
                  onChangeText={(txt: string) => setDrafts((p) => ({ ...p, [a.id]: txt }))}
                  multiline
                />
                {msg ? (
                  <Text
                    style={[
                      typography.caption,
                      { color: msg.ok ? palette.success : palette.danger, marginBottom: spacing.sm },
                    ]}
                  >
                    {msg.text}
                  </Text>
                ) : null}
                <AppButton
                  title={sub ? 'Update Submission' : t('common.submit')}
                  onPress={() => handleSubmit(a.id, sub?.answerText)}
                  loading={submitMutation.isPending && submitMutation.variables?.id === a.id}
                />
              </>
            )}
          </AppCard>
        );
      })}
    </ScreenContainer>
  );
};

export const BookmarksScreen: React.FC<{ navigation: any }> = ({ navigation }) => {
  const { t } = useTranslation();
  const { palette } = useTheme();
  const lang = usePreferencesStore((s) => s.language);
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['bookmarks'],
    queryFn: contentApi.listBookmarks,
  });

  return (
    <ScreenContainer>
      <Text style={[typography.h1, { color: palette.textPrimary }]}>{t('student.bookmarks')}</Text>
      {isLoading ? <StateNotice title={t('common.loading')} /> : null}
      {isError ? <StateNotice title={t('common.errorGeneric')} actionLabel={t('common.retry')} onAction={refetch} isError /> : null}
      {data && data.length === 0 ? <StateNotice title={t('common.noData')} /> : null}
      {data?.map((bm: any) => (
        <AppCard
          key={bm.id}
          onPress={() => navigation.navigate('MaterialDetail', { materialId: bm.materialId })}
        >
          <AppBadge label={bm.material.category} />
          <Text style={[typography.h3, { color: palette.textPrimary, marginTop: 6 }]}>
            {pickLocalized(lang, bm.material.titleEn, bm.material.titleTa)}
          </Text>
        </AppCard>
      ))}
    </ScreenContainer>
  );
};

export const AttendanceScreen: React.FC = () => {
  const { t } = useTranslation();
  const { palette } = useTheme();
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['student-attendance'],
    queryFn: () => operationsApi.getAttendance(),
  });

  return (
    <ScreenContainer>
      <Text style={[typography.h1, { color: palette.textPrimary }]}>{t('student.attendance')}</Text>
      {isLoading ? <StateNotice title={t('common.loading')} /> : null}
      {isError ? <StateNotice title={t('common.errorGeneric')} actionLabel={t('common.retry')} onAction={refetch} isError /> : null}
      {data?.summary ? (
        <AppCard>
          <Text style={[typography.display, { color: palette.textPrimary }]}>{data.summary.percentage}%</Text>
          <Text style={[typography.caption, { color: palette.textSecondary }]}>
            {data.summary.presentDays} / {data.summary.totalDays} days
          </Text>
        </AppCard>
      ) : null}
      {data?.records && data.records.length === 0 ? <StateNotice title={t('common.noData')} /> : null}
      {data?.records?.map((r: any) => (
        <AppCard key={r.id} style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <Text style={[typography.bodyMedium, { color: palette.textPrimary }]}>{r.date.slice(0, 10)}</Text>
          <AppBadge label={r.status} inverted={r.status === 'ABSENT'} />
        </AppCard>
      ))}
    </ScreenContainer>
  );
};

export const TimetableScreen: React.FC = () => {
  const { t } = useTranslation();
  const { palette } = useTheme();
  const lang = usePreferencesStore((s) => s.language);
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['timetable'],
    queryFn: () => operationsApi.getTimetable(),
  });

  return (
    <ScreenContainer>
      <Text style={[typography.h1, { color: palette.textPrimary }]}>{t('student.timetable')}</Text>
      {isLoading ? <StateNotice title={t('common.loading')} /> : null}
      {isError ? <StateNotice title={t('common.errorGeneric')} actionLabel={t('common.retry')} onAction={refetch} isError /> : null}
      {data && data.length === 0 ? <StateNotice title={t('common.noData')} /> : null}
      {data?.map((entry: any) => (
        <AppCard key={entry.id}>
          <AppBadge label={entry.dayOfWeek} />
          <Text style={[typography.h3, { color: palette.textPrimary, marginTop: 6 }]}>
            {pickLocalized(lang, entry.subject.nameEn, entry.subject.nameTa)}
          </Text>
          <Text style={[typography.caption, { color: palette.textSecondary }]}>
            {entry.startTime} – {entry.endTime} · {entry.teacher?.user?.fullName} {entry.room ? `· ${entry.room}` : ''}
          </Text>
        </AppCard>
      ))}
    </ScreenContainer>
  );
};

export const FeesScreen: React.FC = () => {
  const { t } = useTranslation();
  const { palette } = useTheme();
  const lang = usePreferencesStore((s) => s.language);
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['student-fees'],
    queryFn: () => operationsApi.getFees(),
  });

  return (
    <ScreenContainer>
      <Text style={[typography.h1, { color: palette.textPrimary }]}>{t('student.fees')}</Text>
      {isLoading ? <StateNotice title={t('common.loading')} /> : null}
      {isError ? <StateNotice title={t('common.errorGeneric')} actionLabel={t('common.retry')} onAction={refetch} isError /> : null}
      {data && data.length === 0 ? <StateNotice title={t('common.noData')} /> : null}
      {data?.map((f: any) => (
        <AppCard key={f.id}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <Text style={[typography.h3, { color: palette.textPrimary }]}>{pickLocalized(lang, f.titleEn, f.titleTa)}</Text>
            <AppBadge label={f.status} inverted={f.status !== 'PAID'} />
          </View>
          <Text style={[typography.body, { color: palette.textSecondary, marginTop: 6 }]}>
            {f.currency} {f.paidAmount} / {f.amount} · Due {f.dueDate.slice(0, 10)}
          </Text>
          {f.receiptNumber ? (
            <Text style={[typography.caption, { color: palette.textSecondary }]}>Receipt: {f.receiptNumber}</Text>
          ) : null}
        </AppCard>
      ))}
    </ScreenContainer>
  );
};

export const ProgressScreen: React.FC = () => {
  const { t } = useTranslation();
  const { palette } = useTheme();
  const lang = usePreferencesStore((s) => s.language);
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['student-progress'],
    queryFn: () => studentApi.getProgress(),
  });

  return (
    <ScreenContainer>
      <Text style={[typography.h1, { color: palette.textPrimary }]}>{t('student.progress')}</Text>
      {isLoading ? <StateNotice title={t('common.loading')} /> : null}
      {isError ? <StateNotice title={t('common.errorGeneric')} actionLabel={t('common.retry')} onAction={refetch} isError /> : null}
      {data ? (
        <>
          <AppCard>
            <Text style={[typography.display, { color: palette.textPrimary }]}>{data.averageExamPercentage}%</Text>
            <Text style={[typography.caption, { color: palette.textSecondary }]}>
              Average Exam Score ({data.examsCompleted} exams)
            </Text>
          </AppCard>
          <AppCard>
            <Text style={[typography.h2, { color: palette.textPrimary }]}>Attendance: {data.attendanceRate}%</Text>
            <Text style={[typography.caption, { color: palette.textSecondary }]}>
              Assignments Submitted: {data.assignmentsSubmitted}
            </Text>
          </AppCard>
          {data.recentExamScores?.length ? (
            <>
              <Text style={[typography.h2, { color: palette.textPrimary }]}>{t('student.recentResults')}</Text>
              {data.recentExamScores.map((att: any) => (
                <AppCard key={att.id}>
                  <Text style={[typography.h3, { color: palette.textPrimary }]}>
                    {pickLocalized(lang, att.examination?.titleEn, att.examination?.titleTa)}
                  </Text>
                  <Text style={[typography.caption, { color: palette.textSecondary }]}>
                    {att.totalMarks} · {att.percentage}% ({att.status})
                  </Text>
                </AppCard>
              ))}
            </>
          ) : null}
        </>
      ) : null}
    </ScreenContainer>
  );
};
