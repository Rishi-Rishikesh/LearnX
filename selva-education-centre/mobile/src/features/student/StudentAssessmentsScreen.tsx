import React, { useEffect, useState } from 'react';
import { RefreshControl, StyleSheet, Text, View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../theme/ThemeContext';
import { spacing, typography } from '../../theme/tokens';
import {
  AppBadge,
  AppButton,
  AppCard,
  AppInput,
  ScreenContainer,
  SegmentedTabs,
  SkeletonCard,
  StateNotice,
} from '../../components/ui/Primitives';
import { assessmentsApi, assignmentsApi, examsApi } from '../../api/endpoints';
import { usePreferencesStore } from '../../store/preferencesStore';
import { pickLocalized } from '../../i18n';
import { AssessmentKind, UnifiedAssessmentItem } from '../../types/domain';
import { downloadSignedFile, openLocalFile } from '../../utils/fileManager';

type FilterKey = 'ALL' | AssessmentKind;

function extractApiError(err: unknown, fallback: string): string {
  return (
    (err as { response?: { data?: { error?: { message?: string } } } })?.response?.data?.error?.message || fallback
  );
}

/**
 * Unified Student Assessments screen combining:
 *  1. MCQ Quizzes (ExamType.PRACTICE_TEST)
 *  2. Assignments & submissions
 *  3. Examinations & results
 *
 * Scoped automatically by the backend to the student's registered subjects.
 */
export const StudentAssessmentsScreen: React.FC<{
  navigation: any;
  route?: { params?: { initialFilter?: FilterKey } };
}> = ({ navigation, route }) => {
  const { t } = useTranslation();
  const { palette } = useTheme();
  const lang = usePreferencesStore((s) => s.language);
  const qc = useQueryClient();

  const [filter, setFilter] = useState<FilterKey>(route?.params?.initialFilter ?? 'ALL');
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [feedbackMap, setFeedbackMap] = useState<Record<string, { ok: boolean; text: string }>>({});
  const [startError, setStartError] = useState<string | null>(null);
  const [expandedAssignmentId, setExpandedAssignmentId] = useState<string | null>(null);

  useEffect(() => {
    if (route?.params?.initialFilter) {
      setFilter(route.params.initialFilter);
    }
  }, [route?.params?.initialFilter]);

  const { data, isLoading, isError, refetch, isRefetching } = useQuery({
    queryKey: ['student-assessments', filter],
    queryFn: () => assessmentsApi.list(filter === 'ALL' ? undefined : { kind: filter }),
  });

  const startExamMutation = useMutation({
    mutationFn: (examId: string) => examsApi.start(examId),
    onSuccess: (session) => {
      setStartError(null);
      navigation.navigate('ExamRunner', { session });
    },
    onError: (err) => {
      setStartError(extractApiError(err, t('common.errorGeneric')));
    },
  });

  const submitAssignmentMutation = useMutation({
    mutationFn: ({ id, answerText }: { id: string; answerText: string }) => assignmentsApi.submitText(id, answerText),
    onSuccess: (_res, vars) => {
      setFeedbackMap((p) => ({ ...p, [vars.id]: { ok: true, text: 'Assignment submitted successfully.' } }));
      setExpandedAssignmentId(null);
      qc.invalidateQueries({ queryKey: ['student-assessments'] });
      qc.invalidateQueries({ queryKey: ['student-assignments'] });
      qc.invalidateQueries({ queryKey: ['student-dashboard'] });
    },
    onError: (err, vars) => {
      setFeedbackMap((p) => ({ ...p, [vars.id]: { ok: false, text: extractApiError(err, t('common.errorGeneric')) } }));
    },
  });

  const summary = data?.summary;
  const items = data?.items ?? [];

  const [downloadingPaperId, setDownloadingPaperId] = useState<string | null>(null);

  const handleOpenPaper = async (item: UnifiedAssessmentItem) => {
    setStartError(null);
    setDownloadingPaperId(item.id);
    try {
      const entityType = item.entityType ?? 'EXAMINATION';
      const signed = await assessmentsApi.getAttachmentUrl(entityType, item.id, 'attachment');
      const dl = await downloadSignedFile({
        signedUrl: signed.url,
        cacheKey: `paper-${signed.objectId}`,
        fileName: signed.fileName,
        mimeType: signed.mimeType,
      });
      await openLocalFile(dl.uri, dl.mimeType);
    } catch (err) {
      setStartError(extractApiError(err, t('common.errorGeneric')));
    } finally {
      setDownloadingPaperId(null);
    }
  };

  const renderExamCard = (item: UnifiedAssessmentItem) => {
    const latest = item.latestAttempt;
    const isQuiz = item.kind === 'MCQ_QUIZ';
    const isPaper = item.kind === 'QUESTION_PAPER';
    const hasCompleted = Boolean(latest && latest.status !== 'IN_PROGRESS');
    const resultsHidden = hasCompleted && item.resultsPublished === false;

    return (
      <AppCard glass key={`${item.kind}-${item.id}`}>
        <View style={styles.rowBetween}>
          <View style={styles.badgeGroup}>
            <AppBadge label={isPaper ? (item.category || 'PAPER') : isQuiz ? 'MCQ QUIZ' : 'EXAM'} inverted={isQuiz || isPaper} />
            {item.subject ? (
              <AppBadge label={pickLocalized(lang, item.subject.nameEn, item.subject.nameTa)} />
            ) : null}
          </View>
          <Text style={[typography.caption, { color: palette.textSecondary }]}>
            {item.durationMinutes ?? 0} min · {item.totalMarks ?? 0} marks
          </Text>
        </View>

        <Text style={[typography.h3, { color: palette.textPrimary, marginTop: 8 }]}>
          {pickLocalized(lang, item.titleEn, item.titleTa)}
        </Text>
        {item.descriptionEn || item.descriptionTa ? (
          <Text style={[typography.body, { color: palette.textSecondary, marginTop: 4 }]} numberOfLines={2}>
            {pickLocalized(lang, item.descriptionEn, item.descriptionTa)}
          </Text>
        ) : null}
        {item.attachmentName ? (
          <Text style={[typography.caption, { color: palette.accent, marginTop: 4 }]}>
            Document: {item.attachmentName}
          </Text>
        ) : null}
        {item.dueDate ? (
          <Text style={[typography.caption, { color: palette.textSecondary, marginTop: 4 }]}>
            Due: {String(item.dueDate).slice(0, 10)}
          </Text>
        ) : null}

        {hasCompleted ? (
          <Text style={[typography.caption, { color: resultsHidden ? palette.warning : palette.success, marginTop: 6 }]}>
            {resultsHidden
              ? t('assessments.pendingRelease')
              : `Score: ${latest?.totalMarks ?? '—'} / ${item.totalMarks ?? '—'} (${latest?.percentage ?? '—'}%)`}
          </Text>
        ) : null}

        <View style={[styles.rowBetween, { marginTop: spacing.md, gap: 8 }]}>
          {item.hasAttachment ? (
            <AppButton
              title={isPaper ? 'Open Paper' : 'Paper PDF'}
              onPress={() => handleOpenPaper(item)}
              loading={downloadingPaperId === item.id}
              variant={isPaper && !(item.questionCount && item.questionCount > 0) ? 'primary' : 'outline'}
              style={{ flex: 1 }}
            />
          ) : null}
          {!isPaper || (item.questionCount && item.questionCount > 0) ? (
            <AppButton
              title={latest?.status === 'IN_PROGRESS' ? t('exams.resumeExam') : t('exams.startExam')}
              onPress={() => startExamMutation.mutate(item.id)}
              loading={startExamMutation.isPending && startExamMutation.variables === item.id}
              style={{ flex: 1 }}
            />
          ) : null}
          {hasCompleted && !resultsHidden && latest ? (
            <AppButton
              title="Result"
              onPress={() => navigation.navigate('ExamResult', { attemptId: latest.id, examId: item.id })}
              variant="outline"
            />
          ) : null}
        </View>
      </AppCard>
    );
  };

  const renderAssignmentCard = (item: UnifiedAssessmentItem) => {
    const sub = item.submission;
    const isExpanded = expandedAssignmentId === item.id;
    const msg = feedbackMap[item.id];

    return (
      <AppCard glass key={`ASSIGNMENT-${item.id}`}>
        <View style={styles.rowBetween}>
          <View style={styles.badgeGroup}>
            <AppBadge label={sub ? sub.status : 'ASSIGNMENT'} inverted={!sub} />
            {item.subject ? (
              <AppBadge label={pickLocalized(lang, item.subject.nameEn, item.subject.nameTa)} />
            ) : null}
          </View>
          <Text style={[typography.caption, { color: palette.textSecondary }]}>
            Max {item.totalMarks ?? 0}
          </Text>
        </View>

        <Text style={[typography.h3, { color: palette.textPrimary, marginTop: 8 }]}>
          {pickLocalized(lang, item.titleEn, item.titleTa)}
        </Text>
        {item.dueDate ? (
          <Text style={[typography.caption, { color: palette.textSecondary, marginTop: 2 }]}>
            Due: {String(item.dueDate).slice(0, 10)}
          </Text>
        ) : null}
        {item.descriptionEn || item.descriptionTa ? (
          <Text style={[typography.body, { color: palette.textSecondary, marginTop: 6 }]} numberOfLines={3}>
            {pickLocalized(lang, item.descriptionEn, item.descriptionTa)}
          </Text>
        ) : null}

        {sub?.status === 'GRADED' ? (
          <Text style={[typography.bodyMedium, { color: palette.success, marginTop: 8 }]}>
            Marks: {sub.marks}/{item.totalMarks} {sub.feedback ? `· ${sub.feedback}` : ''}
          </Text>
        ) : isExpanded ? (
          <View style={{ marginTop: spacing.sm }}>
            <AppInput
              placeholder="Enter your answer..."
              value={drafts[item.id] ?? ''}
              onChangeText={(txt: string) => setDrafts((p) => ({ ...p, [item.id]: txt }))}
              multiline
            />
            {msg ? (
              <Text style={[typography.caption, { color: msg.ok ? palette.success : palette.danger, marginBottom: 8 }]}>
                {msg.text}
              </Text>
            ) : null}
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <AppButton
                title={t('common.submit')}
                onPress={() => {
                  const answerText = (drafts[item.id] ?? '').trim();
                  if (!answerText) {
                    setFeedbackMap((p) => ({ ...p, [item.id]: { ok: false, text: 'Please enter your answer.' } }));
                    return;
                  }
                  submitAssignmentMutation.mutate({ id: item.id, answerText });
                }}
                loading={submitAssignmentMutation.isPending && submitAssignmentMutation.variables?.id === item.id}
                style={{ flex: 1 }}
              />
              <AppButton title={t('common.cancel')} variant="outline" onPress={() => setExpandedAssignmentId(null)} />
            </View>
          </View>
        ) : (
          <View style={[styles.rowBetween, { marginTop: spacing.md, gap: 8 }]}>
            <AppButton
              title={sub ? 'Update Submission' : t('common.submit')}
              onPress={() => setExpandedAssignmentId(item.id)}
              style={{ flex: 1 }}
            />
            <AppButton
              title="Open All"
              variant="outline"
              onPress={() => navigation.navigate('Assignments')}
            />
          </View>
        )}
      </AppCard>
    );
  };

  return (
    <ScreenContainer
      refreshControl={
        <RefreshControl refreshing={isRefetching} onRefresh={() => { refetch(); }} tintColor={palette.accent} />
      }
    >
      <View style={styles.rowBetween}>
        <Text
          style={[typography.h1, { color: palette.textPrimary, flex: 1, flexShrink: 1 }]}
          numberOfLines={1}
          adjustsFontSizeToFit
        >
          {t('assessments.title')}
        </Text>
        <AppButton
          title={t('exams.history')}
          onPress={() => navigation.navigate('ExamHistory')}
          variant="outline"
          style={{ flexShrink: 0 }}
        />
      </View>

      <SegmentedTabs
        options={[
          { key: 'ALL', label: t('assessments.all'), badgeCount: summary?.pendingCount ?? 0 },
          { key: 'ASSIGNMENT', label: 'Assign' },
          { key: 'EXAM', label: t('assessments.exams') },
          { key: 'MCQ_QUIZ', label: t('assessments.mcq') },
          { key: 'QUESTION_PAPER', label: 'Papers' },
        ]}
        activeKey={filter}
        onSelect={(key) => setFilter(key as FilterKey)}
      />

      {startError ? <StateNotice title={startError} isError /> : null}
      {isLoading ? (
        <>
          <SkeletonCard />
          <SkeletonCard />
        </>
      ) : null}
      {isError ? (
        <StateNotice title={t('common.errorGeneric')} actionLabel={t('common.retry')} onAction={refetch} isError />
      ) : null}
      {!isLoading && !isError && items.length === 0 ? <StateNotice title={t('common.noData')} /> : null}

      {items.map((item) => (item.kind === 'ASSIGNMENT' ? renderAssignmentCard(item) : renderExamCard(item)))}
    </ScreenContainer>
  );
};

const styles = StyleSheet.create({
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.sm },
  badgeGroup: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap', flex: 1 },
});
