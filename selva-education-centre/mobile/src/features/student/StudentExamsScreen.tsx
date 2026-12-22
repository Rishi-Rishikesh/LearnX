import React, { useEffect, useRef, useState } from 'react';
import { Image, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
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
        <Text
          style={[typography.h1, { color: palette.textPrimary, flex: 1, flexShrink: 1 }]}
          numberOfLines={1}
          adjustsFontSizeToFit
        >
          {t('nav.exams')}
        </Text>
        <AppButton
          title={t('exams.history')}
          onPress={() => navigation.navigate('ExamHistory')}
          variant="outline"
          style={{ flexShrink: 0 }}
        />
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
    exam: { id: string; titleEn: string; titleTa: string; instructions?: string | null };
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
  const [autosaveStatus, setAutosaveStatus] = useState<string | null>(null);
  const [extOpen, setExtOpen] = useState(false);
  const [extReason, setExtReason] = useState('');
  const [extMinutes, setExtMinutes] = useState('20');
  const [extFeedback, setExtFeedback] = useState<string | null>(null);

  const extMutation = useMutation({
    mutationFn: () =>
      examsApi.requestExtension(exam.id, {
        reason: extReason.trim(),
        requestedMinutes: Math.max(5, Number(extMinutes) || 20),
      }),
    onSuccess: () => {
      setExtFeedback('Extra-time request submitted for review.');
      setExtReason('');
      setExtOpen(false);
    },
    onError: (err) => setExtFeedback(extractApiError(err, 'Failed to request extra time.')),
  });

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
        examsApi
          .saveAnswers(attempt.id, payload)
          .then(() => setAutosaveStatus('Autosaved'))
          .catch(() => setAutosaveStatus('Offline — will retry'));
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

      <View style={styles.rowBetween}>
        <Text style={[typography.caption, { color: palette.textSecondary }]}>
          {autosaveStatus ?? 'Answers autosave every 20s'}
        </Text>
        <AppButton title="Extra Time" variant="outline" onPress={() => setExtOpen(true)} />
      </View>

      {exam.instructions ? (
        <AppCard>
          <Text style={[typography.caption, { color: palette.textSecondary }]}>{exam.instructions}</Text>
        </AppCard>
      ) : null}

      {extFeedback ? <StateNotice title={extFeedback} /> : null}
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
            <Text style={[typography.h3, { color: palette.textPrimary, marginTop: 8, marginBottom: 8 }]}>
              {pickLocalized(lang, q.promptEn, q.promptTa)}
            </Text>

            {q.diagramUrl ? (
              <Image source={{ uri: q.diagramUrl }} style={styles.diagramImage} resizeMode="contain" />
            ) : null}

            {q.questionType === 'STRUCTURED' && Array.isArray(q.subQuestionsJson) && q.subQuestionsJson.length > 0 ? (
              <View style={{ gap: 4, marginBottom: 10 }}>
                {q.subQuestionsJson.map((sp, sIdx) => (
                  <Text key={sIdx} style={[typography.body, { color: palette.textSecondary }]}>
                    {sp.label} {pickLocalized(lang, sp.promptEn ?? sp.text, sp.promptTa ?? sp.text)}
                    {sp.marks != null ? ` (${sp.marks}m)` : ''}
                  </Text>
                ))}
              </View>
            ) : null}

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

      <Modal visible={extOpen} transparent animationType="fade" onRequestClose={() => setExtOpen(false)}>
        <Pressable style={styles.modalBackdrop} onPress={() => setExtOpen(false)}>
          <Pressable
            style={[styles.modalSheet, { backgroundColor: palette.surfaceElevated, borderColor: palette.border }]}
            onPress={() => {}}
          >
            <Text style={[typography.h3, { color: palette.textPrimary, marginBottom: spacing.sm }]}>
              Request Extra Time
            </Text>
            <AppInput
              label="Requested Minutes"
              value={extMinutes}
              onChangeText={setExtMinutes}
              keyboardType="numeric"
            />
            <AppInput
              label="Reason (e.g. network drop, device issue)"
              value={extReason}
              onChangeText={setExtReason}
              multiline
            />
            <View style={styles.rowBetween}>
              <AppButton title="Cancel" variant="outline" onPress={() => setExtOpen(false)} style={{ flex: 1 }} />
              <AppButton
                title="Send Request"
                onPress={() => extMutation.mutate()}
                loading={extMutation.isPending}
                disabled={extReason.trim().length < 3}
                style={{ flex: 1 }}
              />
            </View>
          </Pressable>
        </Pressable>
      </Modal>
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

  const isProvisional = Boolean(data.attempt?.isProvisional || data.visibility?.isProvisional);
  const marksVisible = data.visibility?.marksVisible !== false;

  return (
    <ScreenContainer>
      <Text style={[typography.h1, { color: palette.textPrimary }]}>
        {pickLocalized(lang, data.examination.titleEn, data.examination.titleTa)}
      </Text>

      {isProvisional ? (
        <AppCard>
          <AppBadge label="Provisional Result — Pending Teacher Marking" inverted />
        </AppCard>
      ) : null}

      {!marksVisible ? (
        <StateNotice
          title={
            `${data.visibility?.reason || 'Results are not released yet.'}` +
            (data.visibility?.availableAt ? ` Available at: ${new Date(data.visibility.availableAt).toLocaleString()}` : '')
          }
        />
      ) : (
        <AppCard>
          <AppBadge label={data.attempt.status} inverted />
          <Text style={[typography.display, { color: palette.textPrimary, marginTop: 8 }]}>
            {data.attempt.totalMarks ?? '—'} / {data.attempt.examTotalMarks} ({data.attempt.percentage ?? '—'}%)
          </Text>
          <Text style={[typography.caption, { color: palette.textSecondary, marginTop: 6 }]}>
            {t('exams.autoMarked')}: {data.attempt.autoMarks ?? '—'} · {t('exams.teacherMarked')}: {data.attempt.manualMarks ?? (isProvisional ? 'Pending' : '—')}
          </Text>
        </AppCard>
      )}

      {marksVisible && data.topicAnalysis?.length > 0 ? (
        <>
          <Text style={[typography.h2, { color: palette.textPrimary }]}>{t('exams.topicAnalysis')}</Text>
          {data.topicAnalysis.map((tp: any, i: number) => (
            <AppCard key={i}>
              <Text style={[typography.bodyMedium, { color: palette.textPrimary }]}>
                {pickLocalized(lang, tp.topicTitleEn, tp.topicTitleTa)}
              </Text>
              <Text style={[typography.caption, { color: palette.textSecondary }]}>
                {tp.earned} / {tp.max} marks
              </Text>
            </AppCard>
          ))}
        </>
      ) : null}

      {data.questions?.map((q: any, idx: number) => (
        <AppCard key={q.questionId}>
          <AppBadge label={q.markingMode === 'AUTO_MARKED' ? t('exams.autoMarked') : t('exams.teacherMarked')} />
          <Text style={[typography.h3, { color: palette.textPrimary, marginTop: 6 }]}>
            Q{idx + 1}. {pickLocalized(lang, q.promptEn, q.promptTa)}
          </Text>
          {q.diagramUrl ? (
            <Image source={{ uri: q.diagramUrl }} style={styles.diagramImage} resizeMode="contain" />
          ) : null}
          <Text style={[typography.caption, { color: palette.textSecondary, marginTop: 4 }]}>
            Marks: {q.marksAwarded ?? t('exams.pendingManual')} / {q.maxMarks}
          </Text>
          {q.teacherFeedback ? (
            <Text style={[typography.caption, { color: palette.accent, marginTop: 4 }]}>
              Feedback: {q.teacherFeedback}
            </Text>
          ) : null}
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
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.sm },
  optionRow: {
    minHeight: 48,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    borderRadius: radii.md,
    borderWidth: 1,
    justifyContent: 'center',
  },
  diagramImage: {
    width: '100%',
    height: 180,
    marginTop: 8,
    marginBottom: 8,
    borderRadius: radii.md,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'center',
    padding: spacing.lg,
  },
  modalSheet: {
    borderRadius: radii.lg,
    borderWidth: 1,
    padding: spacing.lg,
  },
});
