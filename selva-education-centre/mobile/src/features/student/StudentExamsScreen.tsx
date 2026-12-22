import React, { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../theme/ThemeContext';
import { radii, spacing, typography } from '../../theme/tokens';
import { AppBadge, AppButton, AppCard, AppInput, ScreenContainer, StateNotice } from '../../components/ui/Primitives';
import { examsApi } from '../../api/endpoints';
import { usePreferencesStore } from '../../store/preferencesStore';
import { pickLocalized } from '../../i18n';
import { ExamQuestionItem, Examination } from '../../types/domain';

function extractApiError(err: unknown, fallback: string): string {
  return (
    (err as { response?: { data?: { error?: { message?: string } } } })?.response?.data?.error?.message || fallback
  );
}

export const StudentExamsScreen: React.FC<{ navigation: any }> = ({ navigation }) => {
  const { t } = useTranslation();
  const { palette } = useTheme();
  const lang = usePreferencesStore((s) => s.language);
  const [startError, setStartError] = useState<string | null>(null);

  const { data: exams, isLoading, isError, refetch } = useQuery({
    queryKey: ['student-exams'],
    queryFn: () => examsApi.list(),
  });

  const startMutation = useMutation({
    mutationFn: (examId: string) => examsApi.start(examId),
    onSuccess: (session) => {
      setStartError(null);
      navigation.navigate('ExamRunner', { session });
    },
    onError: (err) => {
      setStartError(extractApiError(err, t('common.errorGeneric')));
    },
  });

  return (
    <ScreenContainer>
      <View style={styles.rowBetween}>
        <Text style={[typography.h1, { color: palette.textPrimary }]}>{t('nav.exams')}</Text>
        <AppButton title={t('exams.history')} onPress={() => navigation.navigate('ExamHistory')} variant="outline" />
      </View>

      {startError ? <StateNotice title={startError} isError /> : null}
      {isLoading ? <StateNotice title={t('common.loading')} /> : null}
      {isError ? <StateNotice title={t('common.errorGeneric')} actionLabel={t('common.retry')} onAction={refetch} isError /> : null}
      {exams && exams.length === 0 ? <StateNotice title={t('common.noData')} /> : null}

      {exams?.map((exam: Examination) => {
        const latestAttempt = exam.attempts?.[0];
        return (
          <AppCard key={exam.id}>
            <View style={styles.rowBetween}>
              <AppBadge label={pickLocalized(lang, exam.subject?.nameEn, exam.subject?.nameTa)} />
              <Text style={[typography.caption, { color: palette.textSecondary }]}>
                {exam.durationMinutes} min · {exam.totalMarks} marks
              </Text>
            </View>
            <Text style={[typography.h3, { color: palette.textPrimary, marginTop: 8 }]}>
              {pickLocalized(lang, exam.titleEn, exam.titleTa)}
            </Text>
            <Text style={[typography.body, { color: palette.textSecondary, marginTop: 4 }]}>
              {pickLocalized(lang, exam.descriptionEn, exam.descriptionTa)}
            </Text>

            <View style={[styles.rowBetween, { marginTop: spacing.md, gap: 8 }]}>
              <AppButton
                title={latestAttempt?.status === 'IN_PROGRESS' ? t('exams.resumeExam') : t('exams.startExam')}
                onPress={() => startMutation.mutate(exam.id)}
                loading={startMutation.isPending && startMutation.variables === exam.id}
                style={{ flex: 1 }}
              />
              {latestAttempt && latestAttempt.status !== 'IN_PROGRESS' ? (
                <AppButton
                  title="Result"
                  onPress={() => navigation.navigate('ExamResult', { attemptId: latestAttempt.id, examId: exam.id })}
                  variant="outline"
                />
              ) : null}
            </View>
          </AppCard>
        );
      })}
    </ScreenContainer>
  );
};

export const ExamRunnerScreen: React.FC<{ navigation: any; route: { params: { session: any } } }> = ({
  navigation,
  route,
}) => {
  const { t } = useTranslation();
  const { palette } = useTheme();
  const lang = usePreferencesStore((s) => s.language);
  const qc = useQueryClient();

  const { attempt, exam, questions } = route.params.session as {
    attempt: { id: string; expiresAt: string; answers?: any[] };
    exam: { id: string; titleEn: string; titleTa: string };
    questions: ExamQuestionItem[];
  };

  const [answers, setAnswers] = useState<Record<string, { selectedOption?: string; shortAnswerText?: string }>>(() => {
    const init: Record<string, { selectedOption?: string; shortAnswerText?: string }> = {};
    for (const a of attempt.answers || []) {
      init[a.questionId] = {
        selectedOption: a.selectedOption || undefined,
        shortAnswerText: a.shortAnswerText || undefined,
      };
    }
    return init;
  });

  const [secondsLeft, setSecondsLeft] = useState(() =>
    Math.max(0, Math.floor((new Date(attempt.expiresAt).getTime() - Date.now()) / 1000)),
  );
  const [submitError, setSubmitError] = useState<string | null>(null);

  const answersRef = useRef(answers);
  answersRef.current = answers;
  const submittedRef = useRef(false);

  const submitMutation = useMutation({
    mutationFn: () => {
      const payload = Object.entries(answersRef.current).map(([questionId, val]) => ({ questionId, ...val }));
      return examsApi.submit(attempt.id, payload);
    },
    onSuccess: () => {
      setSubmitError(null);
      qc.invalidateQueries({ queryKey: ['student-exams'] });
      qc.invalidateQueries({ queryKey: ['student-dashboard'] });
      navigation.replace('ExamResult', { attemptId: attempt.id, examId: exam.id });
    },
    onError: (err) => {
      submittedRef.current = false;
      setSubmitError(extractApiError(err, t('common.errorGeneric')));
    },
  });

  // Countdown tick
  useEffect(() => {
    const timer = setInterval(() => {
      setSecondsLeft((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  // Periodic background autosave every 20s
  useEffect(() => {
    const autosave = setInterval(() => {
      const payload = Object.entries(answersRef.current).map(([questionId, val]) => ({ questionId, ...val }));
      if (payload.length > 0 && !submittedRef.current) {
        examsApi.saveAnswers(attempt.id, payload).catch(() => {});
      }
    }, 20_000);
    return () => clearInterval(autosave);
  }, [attempt.id]);

  useEffect(() => {
    if (secondsLeft === 0 && !submittedRef.current) {
      submittedRef.current = true;
      submitMutation.mutate();
    }
  }, [secondsLeft, submitMutation]);

  const mins = String(Math.floor(secondsLeft / 60)).padStart(2, '0');
  const secs = String(secondsLeft % 60).padStart(2, '0');

  return (
    <ScreenContainer>
      <View style={styles.rowBetween}>
        <Text style={[typography.h2, { color: palette.textPrimary, flex: 1 }]}>
          {pickLocalized(lang, exam.titleEn, exam.titleTa)}
        </Text>
        <AppBadge label={`${mins}:${secs}`} inverted />
      </View>

      {submitError ? <StateNotice title={submitError} isError /> : null}

      {questions.map((q, idx) => {
        const current = answers[q.id] || {};
        return (
          <AppCard key={q.id}>
            <View style={styles.rowBetween}>
              <Text style={[typography.overline, { color: palette.textSecondary }]}>
                Q{idx + 1} · {q.marks} marks
              </Text>
              <AppBadge label={q.questionType === 'MCQ' ? t('exams.autoMarked') : t('exams.teacherMarked')} />
            </View>
            <Text style={[typography.h3, { color: palette.textPrimary, marginTop: 8, marginBottom: 12 }]}>
              {pickLocalized(lang, q.promptEn, q.promptTa)}
            </Text>

            {q.questionType === 'MCQ' ? (
              <View style={{ gap: 8 }}>
                {q.optionsJson?.map((opt) => {
                  const selected = current.selectedOption === opt.key;
                  return (
                    <Pressable
                      key={opt.key}
                      onPress={() => setAnswers((p) => ({ ...p, [q.id]: { selectedOption: opt.key } }))}
                      style={[
                        styles.optionRow,
                        {
                          borderColor: selected ? palette.borderStrong : palette.border,
                          backgroundColor: selected ? palette.accent : palette.surface,
                        },
                      ]}
                    >
                      <Text style={[typography.body, { color: selected ? palette.accentText : palette.textPrimary }]}>
                        {opt.key}. {pickLocalized(lang, opt.textEn, opt.textTa)}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            ) : (
              <AppInput
                placeholder="Write your answer..."
                value={current.shortAnswerText ?? ''}
                onChangeText={(txt: string) => setAnswers((p) => ({ ...p, [q.id]: { shortAnswerText: txt } }))}
                multiline
              />
            )}
          </AppCard>
        );
      })}

      <AppButton
        title={t('exams.submitExam')}
        onPress={() => {
          submittedRef.current = true;
          submitMutation.mutate();
        }}
        loading={submitMutation.isPending}
      />
    </ScreenContainer>
  );
};

export const ExamResultScreen: React.FC<{ route: { params: { attemptId: string; examId?: string } } }> = ({ route }) => {
  const { t } = useTranslation();
  const { palette } = useTheme();
  const lang = usePreferencesStore((s) => s.language);
  const { attemptId, examId } = route.params;

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['exam-result', attemptId],
    queryFn: () => examsApi.getResult(attemptId),
  });

  const { data: leaderboard } = useQuery({
    queryKey: ['exam-leaderboard', examId],
    enabled: Boolean(examId),
    queryFn: () => examsApi.getLeaderboard(examId!),
  });

  if (isLoading) return <ScreenContainer><StateNotice title={t('common.loading')} /></ScreenContainer>;
  if (isError || !data) {
    return (
      <ScreenContainer>
        <StateNotice title={t('common.errorGeneric')} actionLabel={t('common.retry')} onAction={refetch} isError />
      </ScreenContainer>
    );
  }

  return (
    <ScreenContainer>
      <Text style={[typography.h1, { color: palette.textPrimary }]}>
        {pickLocalized(lang, data.examination.titleEn, data.examination.titleTa)}
      </Text>

      <AppCard>
        <AppBadge label={data.attempt.status} inverted />
        <Text style={[typography.display, { color: palette.textPrimary, marginTop: 8 }]}>
          {data.attempt.totalMarks} / {data.attempt.examTotalMarks} ({data.attempt.percentage}%)
        </Text>
        <Text style={[typography.caption, { color: palette.textSecondary, marginTop: 6 }]}>
          {t('exams.autoMarked')}: {data.attempt.autoMarks} · {t('exams.teacherMarked')}: {data.attempt.manualMarks}
        </Text>
      </AppCard>

      <Text style={[typography.h2, { color: palette.textPrimary }]}>{t('exams.topicAnalysis')}</Text>
      {data.topicAnalysis?.map((tp: any, i: number) => (
        <AppCard key={i}>
          <Text style={[typography.bodyMedium, { color: palette.textPrimary }]}>
            {pickLocalized(lang, tp.topicTitleEn, tp.topicTitleTa)}
          </Text>
          <Text style={[typography.caption, { color: palette.textSecondary }]}>
            {tp.earned} / {tp.max} marks
          </Text>
        </AppCard>
      ))}

      {data.questions?.map((q: any, idx: number) => (
        <AppCard key={q.questionId}>
          <AppBadge label={q.markingMode === 'AUTO_MARKED' ? t('exams.autoMarked') : t('exams.teacherMarked')} />
          <Text style={[typography.h3, { color: palette.textPrimary, marginTop: 6 }]}>
            Q{idx + 1}. {pickLocalized(lang, q.promptEn, q.promptTa)}
          </Text>
          <Text style={[typography.caption, { color: palette.textSecondary, marginTop: 4 }]}>
            Marks: {q.marksAwarded ?? t('exams.pendingManual')} / {q.maxMarks}
          </Text>
          {q.explanationEn ? (
            <Text style={[typography.body, { color: palette.textSecondary, marginTop: 6 }]}>
              {pickLocalized(lang, q.explanationEn, q.explanationTa)}
            </Text>
          ) : null}
        </AppCard>
      ))}

      {leaderboard && leaderboard.length > 0 ? (
        <>
          <Text style={[typography.h2, { color: palette.textPrimary }]}>{t('exams.leaderboard')}</Text>
          {leaderboard.map((row: any) => (
            <AppCard key={row.studentId} style={styles.rowBetween}>
              <Text style={[typography.bodyMedium, { color: palette.textPrimary }]}>
                #{row.rank} {row.studentName}
              </Text>
              <Text style={[typography.bodyMedium, { color: palette.textPrimary }]}>{row.percentage}%</Text>
            </AppCard>
          ))}
        </>
      ) : null}
    </ScreenContainer>
  );
};

export const ExamHistoryScreen: React.FC<{ navigation: any }> = ({ navigation }) => {
  const { t } = useTranslation();
  const { palette } = useTheme();
  const lang = usePreferencesStore((s) => s.language);
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['exam-history'],
    queryFn: examsApi.getMyHistory,
  });

  return (
    <ScreenContainer>
      <Text style={[typography.h1, { color: palette.textPrimary }]}>{t('exams.history')}</Text>
      {isLoading ? <StateNotice title={t('common.loading')} /> : null}
      {isError ? <StateNotice title={t('common.errorGeneric')} actionLabel={t('common.retry')} onAction={refetch} isError /> : null}
      {data && data.length === 0 ? <StateNotice title={t('common.noData')} /> : null}
      {data?.map((att: any) => (
        <AppCard
          key={att.id}
          onPress={() => navigation.navigate('ExamResult', { attemptId: att.id, examId: att.examinationId })}
        >
          <AppBadge label={att.status} />
          <Text style={[typography.h3, { color: palette.textPrimary, marginTop: 6 }]}>
            {pickLocalized(lang, att.examination.titleEn, att.examination.titleTa)}
          </Text>
          <Text style={[typography.caption, { color: palette.textSecondary }]}>
            {att.totalMarks} / {att.examination.totalMarks} ({att.percentage}%)
          </Text>
        </AppCard>
      ))}
    </ScreenContainer>
  );
};

const styles = StyleSheet.create({
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  optionRow: {
    minHeight: 48,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    borderRadius: radii.md,
    borderWidth: 1,
    justifyContent: 'center',
  },
});
