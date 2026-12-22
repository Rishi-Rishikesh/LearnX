import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTheme } from '../../theme/ThemeContext';
import { radii, spacing, typography } from '../../theme/tokens';
import { AppButton, AppCard, AppInput, ScreenContainer } from '../../components/ui/Primitives';
import { useAuthStore } from '../../store/authStore';
import { usePreferencesStore } from '../../store/preferencesStore';
import { pickLocalized } from '../../i18n';
import { examsApi } from '../../api/endpoints';

export const TeacherExamBuilderScreen: React.FC = () => {
  const { palette } = useTheme();
  const user = useAuthStore((s) => s.user);
  const lang = usePreferencesStore((s) => s.language);
  const qc = useQueryClient();

  const firstAssignment = user?.teacher?.teacherAssignments?.[0];
  const [promptEn, setPromptEn] = useState('');
  const [promptTa, setPromptTa] = useState('');
  const [optA, setOptA] = useState('');
  const [optB, setOptB] = useState('');
  const [optC, setOptC] = useState('');
  const [optD, setOptD] = useState('');
  const [correctOption, setCorrectOption] = useState('A');
  const [questionType, setQuestionType] = useState<'MCQ' | 'SHORT_ANSWER'>('MCQ');

  const [examTitleEn, setExamTitleEn] = useState('');
  const [durationMinutes, setDurationMinutes] = useState('30');
  const [selectedQIds, setSelectedQIds] = useState<string[]>([]);

  const { data: questions } = useQuery({
    queryKey: ['teacher-questions', firstAssignment?.grade.id],
    enabled: Boolean(firstAssignment),
    queryFn: () => examsApi.listQuestions({ gradeId: firstAssignment!.grade.id, subjectId: firstAssignment!.subject.id }),
  });

  const createQuestion = useMutation({
    mutationFn: () =>
      examsApi.createQuestion({
        gradeId: firstAssignment!.grade.id,
        subjectId: firstAssignment!.subject.id,
        questionType,
        promptEn,
        promptTa: promptTa || promptEn,
        ...(questionType === 'MCQ'
          ? {
              optionsJson: [
                { key: 'A', textEn: optA, textTa: optA },
                { key: 'B', textEn: optB, textTa: optB },
                { key: 'C', textEn: optC, textTa: optC },
                { key: 'D', textEn: optD, textTa: optD },
              ],
              correctOption,
            }
          : {}),
        marks: questionType === 'MCQ' ? 2 : 5,
      }),
    onSuccess: (created) => {
      setPromptEn('');
      setPromptTa('');
      setSelectedQIds((p) => [...p, created.id]);
      qc.invalidateQueries({ queryKey: ['teacher-questions'] });
    },
  });

  const createExam = useMutation({
    mutationFn: () =>
      examsApi.createExam({
        gradeId: firstAssignment!.grade.id,
        subjectId: firstAssignment!.subject.id,
        titleEn: examTitleEn,
        titleTa: examTitleEn,
        durationMinutes: Number(durationMinutes) || 30,
        passMarks: 1,
        startTime: new Date().toISOString(),
        endTime: new Date(Date.now() + 14 * 24 * 3600_000).toISOString(),
        questionIds: selectedQIds,
      }),
    onSuccess: () => {
      setExamTitleEn('');
      setSelectedQIds([]);
      qc.invalidateQueries({ queryKey: ['teacher-exams'] });
    },
  });

  return (
    <ScreenContainer>
      <Text style={[typography.h1, { color: palette.textPrimary }]}>Exam & Question Builder</Text>

      <AppCard>
        <Text style={[typography.h3, { color: palette.textPrimary, marginBottom: 8 }]}>Add Question</Text>
        <View style={styles.row}>
          {(['MCQ', 'SHORT_ANSWER'] as const).map((qt) => (
            <Pressable
              key={qt}
              onPress={() => setQuestionType(qt)}
              style={[
                styles.chip,
                { backgroundColor: questionType === qt ? palette.accent : palette.surface, borderColor: palette.border },
              ]}
            >
              <Text style={[typography.caption, { color: questionType === qt ? palette.accentText : palette.textPrimary }]}>
                {qt}
              </Text>
            </Pressable>
          ))}
        </View>
        <AppInput label="Prompt (English)" value={promptEn} onChangeText={setPromptEn} />
        <AppInput label="Prompt (Tamil)" value={promptTa} onChangeText={setPromptTa} />
        {questionType === 'MCQ' ? (
          <>
            <AppInput label="Option A" value={optA} onChangeText={setOptA} />
            <AppInput label="Option B" value={optB} onChangeText={setOptB} />
            <AppInput label="Option C" value={optC} onChangeText={setOptC} />
            <AppInput label="Option D" value={optD} onChangeText={setOptD} />
            <View style={styles.row}>
              {['A', 'B', 'C', 'D'].map((k) => (
                <Pressable
                  key={k}
                  onPress={() => setCorrectOption(k)}
                  style={[
                    styles.chip,
                    { backgroundColor: correctOption === k ? palette.accent : palette.surface, borderColor: palette.border },
                  ]}
                >
                  <Text style={[typography.caption, { color: correctOption === k ? palette.accentText : palette.textPrimary }]}>
                    Correct: {k}
                  </Text>
                </Pressable>
              ))}
            </View>
          </>
        ) : null}
        <AppButton title="Save Question" onPress={() => createQuestion.mutate()} loading={createQuestion.isPending} />
      </AppCard>

      <AppCard>
        <Text style={[typography.h3, { color: palette.textPrimary, marginBottom: 8 }]}>
          Publish Exam ({selectedQIds.length} questions selected)
        </Text>
        <AppInput label="Exam Title" value={examTitleEn} onChangeText={setExamTitleEn} />
        <AppInput label="Duration (Minutes)" value={durationMinutes} onChangeText={setDurationMinutes} keyboardType="numeric" />
        {questions?.map((q: any) => {
          const picked = selectedQIds.includes(q.id);
          return (
            <Pressable
              key={q.id}
              onPress={() =>
                setSelectedQIds((prev) => (picked ? prev.filter((id) => id !== q.id) : [...prev, q.id]))
              }
              style={[
                styles.qRow,
                { borderColor: picked ? palette.borderStrong : palette.border, backgroundColor: palette.surface },
              ]}
            >
              <Text style={[typography.caption, { color: palette.textPrimary }]}>
                {picked ? '✓ ' : ''}
                [{q.questionType}] {pickLocalized(lang, q.promptEn, q.promptTa)}
              </Text>
            </Pressable>
          );
        })}
        <AppButton
          title="Publish Examination"
          onPress={() => createExam.mutate()}
          loading={createExam.isPending}
          disabled={!examTitleEn.trim() || selectedQIds.length === 0}
          style={{ marginTop: spacing.md }}
        />
      </AppCard>
    </ScreenContainer>
  );
};

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: spacing.sm },
  chip: { minHeight: 38, paddingHorizontal: 12, borderRadius: radii.pill, borderWidth: 1, justifyContent: 'center' },
  qRow: { padding: 12, borderWidth: 1, borderRadius: radii.md, marginBottom: 8 },
});
