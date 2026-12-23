import React, { useEffect, useMemo, useState } from 'react';
import { Image, Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as ImagePicker from 'expo-image-picker';
import { useTheme } from '../../theme/ThemeContext';
import { radii, spacing, typography } from '../../theme/tokens';
import {
  AppBadge,
  AppButton,
  AppCard,
  AppInput,
  ScreenContainer,
  SegmentedTabs,
  StateNotice,
} from '../../components/ui/Primitives';
import { SelectDropdown, TimePickerBox } from '../../components/ui/Pickers';
import { CoverageSelector, type CoverageValue } from '../../components/assessment/CoverageSelector';
import { useAuthStore } from '../../store/authStore';
import { usePreferencesStore } from '../../store/preferencesStore';
import { pickLocalized } from '../../i18n';
import { assessmentsApi, examsApi, lessonsApi } from '../../api/endpoints';
import { pickDocumentForUpload, uploadFileToStorage } from '../../utils/fileManager';
import type { ExamPolicyCategory, ResultReleaseMode } from '../../types/domain';

const POLICY_CATEGORIES: ExamPolicyCategory[] = [
  'WEEKLY',
  'MOCK',
  'PRACTICE',
  'MONTHLY',
  'TERM',
  'FINAL',
  'MODEL',
  'CUSTOM',
];

const RELEASE_MODES: Array<{ key: ResultReleaseMode; label: string }> = [
  { key: 'IMMEDIATE', label: 'Immediate' },
  { key: 'DELAYED', label: 'Delayed' },
  { key: 'SCHEDULED_AT', label: 'Scheduled' },
  { key: 'AFTER_ADMIN_APPROVAL', label: 'Admin Approval' },
];

const DATE_OFFSETS = [
  { days: 0, label: 'Today' },
  { days: 1, label: 'Tomorrow' },
  { days: 7, label: '+7 Days' },
];

function combineDateOffsetAndTime(daysOffset: number, hhmm: string): string {
  const [hStr, mStr] = hhmm.split(':');
  const d = new Date();
  d.setDate(d.getDate() + daysOffset);
  d.setHours(Number(hStr) || 9, Number(mStr) || 0, 0, 0);
  return d.toISOString();
}

function mapPolicyToExamType(cat: ExamPolicyCategory): 'PRACTICE_TEST' | 'UNIT_EXAM' | 'MODEL_PAPER' | 'TERM_EXAM' {
  switch (cat) {
    case 'PRACTICE':
    case 'WEEKLY':
      return 'PRACTICE_TEST';
    case 'MODEL':
    case 'MOCK':
      return 'MODEL_PAPER';
    case 'TERM':
    case 'FINAL':
      return 'TERM_EXAM';
    default:
      return 'UNIT_EXAM';
  }
}

function computeClientQuestionMarks(
  q: any,
  overrideVal: string | undefined,
  defaultMarkNum: number | null,
): number | null {
  const parsedOverride = overrideVal != null && overrideVal.trim() !== '' ? Number(overrideVal) : null;
  if (parsedOverride != null) {
    return Number.isFinite(parsedOverride) && parsedOverride > 0 ? parsedOverride : null;
  }
  if (q.questionType === 'STRUCTURED' && Array.isArray(q.subQuestionsJson) && q.subQuestionsJson.length > 0) {
    const sum = q.subQuestionsJson.reduce((acc: number, sp: any) => acc + (Number(sp?.marks) || 0), 0);
    return sum > 0 ? Number(sum.toFixed(2)) : null;
  }
  if (defaultMarkNum != null && defaultMarkNum > 0) {
    return defaultMarkNum;
  }
  const base = Number(q.marks);
  return Number.isFinite(base) && base > 0 ? base : null;
}

export const TeacherExamBuilderScreen: React.FC<{ navigation?: any }> = () => {
  const { palette } = useTheme();
  const user = useAuthStore((s) => s.user);
  const lang = usePreferencesStore((s) => s.language);
  const qc = useQueryClient();

  const assignments = useMemo(() => user?.teacher?.teacherAssignments ?? [], [user]);

  // Unique assigned grades
  const gradeOptions = useMemo(() => {
    const map = new Map<string, { value: string; label: string }>();
    for (const a of assignments) {
      if (!map.has(a.grade.id)) {
        map.set(a.grade.id, {
          value: a.grade.id,
          label: pickLocalized(lang, a.grade.nameEn, a.grade.nameTa),
        });
      }
    }
    return [...map.values()];
  }, [assignments, lang]);

  const [step, setStep] = useState<'setup' | 'questions' | 'preview'>('setup');
  const [previewTab, setPreviewTab] = useState<'cover' | 'questions' | 'finish'>('cover');

  // --- Page 1: Setup ---
  const [gradeId, setGradeId] = useState(() => gradeOptions[0]?.value ?? '');
  const subjectOptions = useMemo(() => {
    const map = new Map<string, { value: string; label: string }>();
    for (const a of assignments) {
      if (a.grade.id === gradeId && !map.has(a.subject.id)) {
        map.set(a.subject.id, {
          value: a.subject.id,
          label: pickLocalized(lang, a.subject.nameEn, a.subject.nameTa),
        });
      }
    }
    return [...map.values()];
  }, [assignments, gradeId, lang]);

  const [subjectId, setSubjectId] = useState('');
  useEffect(() => {
    if (subjectOptions.length === 1) {
      setSubjectId(subjectOptions[0].value);
    } else if (!subjectOptions.some((o) => o.value === subjectId)) {
      setSubjectId(subjectOptions[0]?.value ?? '');
    }
  }, [subjectOptions, subjectId]);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [instructions, setInstructions] = useState('Read all questions carefully and check your answers before submitting.');
  const [policyCategory, setPolicyCategory] = useState<ExamPolicyCategory>('WEEKLY');
  const [customCategory, setCustomCategory] = useState('');
  const [durationMinutes, setDurationMinutes] = useState('30');
  const [passMarks, setPassMarks] = useState('1');
  const [maxAttempts, setMaxAttempts] = useState('1');
  const [dateOffsetDays, setDateOffsetDays] = useState(0);
  const [startTimeHHMM, setStartTimeHHMM] = useState('09:00');
  const [endTimeHHMM, setEndTimeHHMM] = useState('12:00');
  const [randomizeQuestions, setRandomizeQuestions] = useState(false);
  const [randomizeOptions, setRandomizeOptions] = useState(false);
  const [resultReleaseMode, setResultReleaseMode] = useState<ResultReleaseMode>('IMMEDIATE');
  const [delayMinutes, setDelayMinutes] = useState('30');

  // --- Page 2: Questions ---
  const [defaultMark, setDefaultMark] = useState('');
  const [marksOverrides, setMarksOverrides] = useState<Record<string, string>>({});
  const [selectedQIds, setSelectedQIds] = useState<string[]>([]);

  // Import state
  const [importProgress, setImportProgress] = useState<number | null>(null);
  const [importMessage, setImportMessage] = useState<string | null>(null);
  const [importWarnings, setImportWarnings] = useState<string[]>([]);
  const [importBusy, setImportBusy] = useState(false);

  // Manual question form
  const [questionType, setQuestionType] = useState<'MCQ' | 'SHORT_ANSWER' | 'STRUCTURED' | 'ESSAY'>('MCQ');
  const [prompt, setPrompt] = useState('');
  const [qMarks, setQMarks] = useState('2');
  const [optA, setOptA] = useState('');
  const [optB, setOptB] = useState('');
  const [optC, setOptC] = useState('');
  const [optD, setOptD] = useState('');
  const [correctOption, setCorrectOption] = useState('A');
  const [subA, setSubA] = useState('');
  const [subAMarks, setSubAMarks] = useState('2');
  const [subB, setSubB] = useState('');
  const [subBMarks, setSubBMarks] = useState('3');
  const [pickedDiagram, setPickedDiagram] = useState<{ uri: string; name: string; mimeType: string } | null>(null);
  const [qLessonIds, setQLessonIds] = useState<string[]>([]);
  const [qMessage, setQMessage] = useState<string | null>(null);

  // Coverage selector state (shared Assessment -> Lesson/Chapter/Unit linking)
  const [coverage, setCoverage] = useState<CoverageValue>({
    coverageType: 'SUBJECT_WIDE',
    visibilityScope: 'BOTH',
    lessonIds: [],
    chapterIds: [],
    unitIds: [],
  });

  const { data: lessonHierarchy } = useQuery({
    queryKey: ['lesson-hierarchy', gradeId, subjectId],
    enabled: Boolean(gradeId && subjectId),
    queryFn: () => lessonsApi.getHierarchy({ gradeId, subjectId }),
  });

  const availableLessons = useMemo(() => {
    const out: Array<{ id: string; label: string }> = [];
    if (Array.isArray(lessonHierarchy)) {
      for (const syl of lessonHierarchy) {
        for (const u of syl.units ?? []) {
          for (const ch of u.chapters ?? []) {
            for (const les of ch.lessons ?? []) {
              out.push({ id: les.id, label: pickLocalized(lang, les.titleEn, les.titleTa) });
            }
          }
        }
      }
    }
    return out;
  }, [lessonHierarchy, lang]);

  // Submission / draft state
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [createdDraftId, setCreatedDraftId] = useState<string | null>(null);

  const { data: policies } = useQuery({
    queryKey: ['assessment-policies'],
    queryFn: assessmentsApi.getPolicies,
  });

  const activePolicyMode = useMemo(() => {
    const key = policyCategory === 'CUSTOM' && customCategory.trim()
      ? customCategory.trim().toUpperCase()
      : policyCategory;
    const found = policies?.examinations?.find((p) => p.categoryKey === key);
    if (found) return found.policyMode;
    if (policyCategory === 'WEEKLY' || policyCategory === 'MOCK' || policyCategory === 'PRACTICE') {
      return 'DIRECT_PUBLISH';
    }
    if (policyCategory === 'TERM' || policyCategory === 'FINAL') {
      return 'MANDATORY_ADMIN_APPROVAL';
    }
    return 'OPTIONAL_APPROVAL';
  }, [policies, policyCategory, customCategory]);

  const canDirectPublish = activePolicyMode === 'DIRECT_PUBLISH';

  const { data: questions, isLoading: questionsLoading } = useQuery({
    queryKey: ['teacher-questions', gradeId, subjectId],
    enabled: Boolean(gradeId && subjectId),
    queryFn: () => examsApi.listQuestions({ gradeId, subjectId }),
  });

  const selectedQuestions = useMemo(() => {
    if (!questions) return [];
    const byId = new Map<string, any>(questions.map((q: any) => [q.id, q]));
    return selectedQIds.map((id) => byId.get(id)).filter(Boolean);
  }, [questions, selectedQIds]);

  const defaultMarkNum = useMemo(() => {
    const n = Number(defaultMark);
    return defaultMark.trim() !== '' && Number.isFinite(n) && n > 0 ? n : null;
  }, [defaultMark]);

  const marksSummary = useMemo(() => {
    let total = 0;
    const invalidIds: string[] = [];
    for (const q of selectedQuestions) {
      const m = computeClientQuestionMarks(q, marksOverrides[q.id], defaultMarkNum);
      if (m == null || m <= 0) invalidIds.push(q.id);
      else total += m;
    }
    return { total: Number(total.toFixed(2)), invalidIds };
  }, [selectedQuestions, marksOverrides, defaultMarkNum]);

  const pickDiagramImage = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      setQMessage('Photo library permission is required to attach a question diagram.');
      return;
    }
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.85,
      allowsEditing: true,
    });
    if (res.canceled || !res.assets?.[0]) return;
    const asset = res.assets[0];
    setPickedDiagram({
      uri: asset.uri,
      name: asset.fileName || `diagram_${Date.now()}.jpg`,
      mimeType: asset.mimeType || 'image/jpeg',
    });
  };

  const handleImportPaper = async () => {
    if (!gradeId || !subjectId) {
      setImportMessage('Select Grade and Subject on Page 1 first.');
      return;
    }
    setImportWarnings([]);
    setImportMessage(null);
    const picked = await pickDocumentForUpload([
      'application/pdf',
      'application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    ]);
    if (!picked) return;

    setImportBusy(true);
    setImportProgress(0);
    try {
      const uploaded = await uploadFileToStorage({
        fileUri: picked.uri,
        originalName: picked.name,
        mimeType: picked.mimeType,
        sizeBytes: picked.sizeBytes,
        scope: 'EXAM_DOCUMENT',
        gradeId,
        subjectId,
        onProgress: (fraction) => setImportProgress(Math.round(fraction * 100)),
      });

      const ext = picked.name.toLowerCase().endsWith('.pdf') ? 'PDF_PAPER' : 'WORD_PAPER';
      const startIso = combineDateOffsetAndTime(dateOffsetDays, startTimeHHMM);
      const endIso = combineDateOffsetAndTime(dateOffsetDays, endTimeHHMM);

      const paper = await assessmentsApi.createPaper({
        gradeId,
        subjectId,
        titleEn: title.trim() || picked.name.replace(/\.[^.]+$/, ''),
        titleTa: title.trim() || picked.name.replace(/\.[^.]+$/, ''),
        category: ext,
        totalMarks: marksSummary.total || 10,
        passMarks: Number(passMarks) || 1,
        durationMinutes: Number(durationMinutes) || 60,
        startTime: startIso,
        endTime: endIso,
        attachmentObjectId: uploaded.objectId,
        submitForApproval: false,
      });

      const extracted = await assessmentsApi.extractQuestions('EXAMINATION', paper.id, { saveToBank: true });
      setImportWarnings(Array.isArray(extracted?.warnings) ? extracted.warnings : []);
      setImportMessage(
        `Extracted ${extracted?.extractedCount ?? 0} question(s) (${extracted?.savedCount ?? 0} added to bank).${
          extracted?.isLikelyScanned ? ' Scanned PDF detected — manual review required.' : ''
        }`,
      );

      await qc.invalidateQueries({ queryKey: ['teacher-questions', gradeId, subjectId] });
      const refreshed: any[] = await examsApi.listQuestions({ gradeId, subjectId });
      const importedCount = Number(extracted?.savedCount ?? 0);
      if (importedCount > 0 && Array.isArray(refreshed)) {
        const newestIds = refreshed.slice(0, importedCount).map((q: any) => q.id);
        setSelectedQIds((prev) => [...new Set([...prev, ...newestIds])]);
      }
    } catch (err: any) {
      setImportMessage(err?.response?.data?.error?.message || err?.message || 'Paper import failed.');
    } finally {
      setImportBusy(false);
      setImportProgress(null);
    }
  };

  const createQuestion = useMutation({
    mutationFn: async () => {
      if (!prompt.trim()) throw new Error('Enter a question prompt (Tamil, English, or mixed).');

      const subParts =
        questionType === 'STRUCTURED'
          ? [
              ...(subA.trim() ? [{ label: '(a)', prompt: subA.trim(), marks: Number(subAMarks) || 2 }] : []),
              ...(subB.trim() ? [{ label: '(b)', prompt: subB.trim(), marks: Number(subBMarks) || 3 }] : []),
            ]
          : undefined;

      if (questionType === 'STRUCTURED' && (!subParts || subParts.length === 0)) {
        throw new Error('Add at least one subpart (a) for a structured question.');
      }

      const payload: Record<string, unknown> = {
        gradeId,
        subjectId,
        questionType,
        prompt: prompt.trim(),
        marks:
          questionType === 'STRUCTURED' && subParts
            ? subParts.reduce((s, p) => s + p.marks, 0)
            : Number(qMarks) || 2,
        ...(questionType === 'MCQ'
          ? {
              optionsJson: [
                { key: 'A', text: optA.trim() || 'Option A' },
                { key: 'B', text: optB.trim() || 'Option B' },
                { key: 'C', text: optC.trim() || 'Option C' },
                { key: 'D', text: optD.trim() || 'Option D' },
              ],
              correctOption,
            }
          : {}),
        ...(subParts ? { subQuestionsJson: subParts } : {}),
        ...(qLessonIds.length > 0 ? { lessonIds: qLessonIds } : {}),
      };

      const created = await examsApi.createQuestion(payload);
      if (pickedDiagram) {
        await examsApi.uploadQuestionDiagram(created.id, pickedDiagram);
      }
      return created;
    },
    onSuccess: (created) => {
      setPrompt('');
      setOptA('');
      setOptB('');
      setOptC('');
      setOptD('');
      setSubA('');
      setSubB('');
      setPickedDiagram(null);
      setQLessonIds([]);
      setQMessage('Question saved and selected.');
      setSelectedQIds((p) => (p.includes(created.id) ? p : [...p, created.id]));
      qc.invalidateQueries({ queryKey: ['teacher-questions', gradeId, subjectId] });
    },
    onError: (err: any) => {
      setQMessage(err?.response?.data?.error?.message || err?.message || 'Failed to save question.');
    },
  });

  const createExamMutation = useMutation({
    mutationFn: () => {
      const overridesPayload: Record<string, number> = {};
      for (const qId of selectedQIds) {
        const raw = marksOverrides[qId];
        if (raw && raw.trim() !== '') {
          const val = Number(raw);
          if (Number.isFinite(val) && val > 0) overridesPayload[qId] = val;
        }
      }
      const startIso = combineDateOffsetAndTime(dateOffsetDays, startTimeHHMM);
      let endIso = combineDateOffsetAndTime(dateOffsetDays, endTimeHHMM);
      if (new Date(endIso) <= new Date(startIso)) {
        endIso = new Date(new Date(startIso).getTime() + (Number(durationMinutes) || 60) * 60_000).toISOString();
      }
      return examsApi.createExam({
        gradeId,
        subjectId,
        title: title.trim(),
        description: description.trim() || undefined,
        instructions: instructions.trim() || undefined,
        examType: mapPolicyToExamType(policyCategory),
        policyCategoryKey: policyCategory,
        customCategory: policyCategory === 'CUSTOM' ? customCategory.trim() || null : null,
        coverageType: coverage.coverageType,
        visibilityScope: coverage.visibilityScope,
        ...(coverage.lessonIds.length > 0 ? { lessonIds: coverage.lessonIds } : {}),
        ...(coverage.chapterIds.length > 0 ? { chapterIds: coverage.chapterIds } : {}),
        ...(coverage.unitIds.length > 0 ? { unitIds: coverage.unitIds } : {}),
        defaultMarkPerQuestion: defaultMarkNum,
        marksOverrides: Object.keys(overridesPayload).length > 0 ? overridesPayload : undefined,
        durationMinutes: Number(durationMinutes) || 30,
        passMarks: Number(passMarks) || 1,
        maxAttempts: Math.max(1, Number(maxAttempts) || 1),
        startTime: startIso,
        endTime: endIso,
        randomizeQuestions,
        randomizeOptions,
        resultReleaseMode,
        resultReleaseDelayMinutes: resultReleaseMode === 'DELAYED' ? Number(delayMinutes) || 30 : null,
        isPublished: canDirectPublish,
        questionIds: selectedQIds,
      });
    },
    onSuccess: (created) => {
      qc.invalidateQueries({ queryKey: ['teacher-exams'] });
      qc.invalidateQueries({ queryKey: ['teacher-assessments-mine'] });
      if (created?.isPublished) {
        setSaveMessage('Exam published directly to registered students.');
        setCreatedDraftId(null);
      } else {
        setSaveMessage('Exam saved as DRAFT. Admin approval is required before students can view it.');
        setCreatedDraftId(created?.id ?? null);
      }
    },
    onError: (err: any) => {
      setSaveMessage(err?.response?.data?.error?.message || err?.message || 'Could not create exam.');
    },
  });

  const submitForApprovalMutation = useMutation({
    mutationFn: (examId: string) => assessmentsApi.submitForApproval('EXAMINATION', examId),
    onSuccess: () => {
      setSaveMessage('Submitted to Administrator for review.');
      setCreatedDraftId(null);
      qc.invalidateQueries({ queryKey: ['teacher-assessments-mine'] });
    },
    onError: (err: any) => {
      setSaveMessage(err?.response?.data?.error?.message || 'Failed to submit for approval.');
    },
  });

  const selectedGradeLabel = gradeOptions.find((g) => g.value === gradeId)?.label ?? 'Grade';
  const selectedSubjectLabel = subjectOptions.find((s) => s.value === subjectId)?.label ?? 'Subject';

  if (assignments.length === 0) {
    return (
      <ScreenContainer>
        <Text style={[typography.h1, { color: palette.textPrimary }]}>Exam Builder</Text>
        <StateNotice title="No classes or subjects are assigned to your teacher account yet." />
      </ScreenContainer>
    );
  }

  return (
    <ScreenContainer>
      <Text style={[typography.h1, { color: palette.textPrimary }]}>Exam Builder</Text>

      <SegmentedTabs
        options={[
          { key: 'setup', label: '1. Setup' },
          { key: 'questions', label: '2. Questions', badgeCount: selectedQIds.length || undefined },
          { key: 'preview', label: '3. Preview' },
        ]}
        activeKey={step}
        onSelect={(key) => setStep(key as 'setup' | 'questions' | 'preview')}
      />

      {step === 'setup' ? (
        <>
          <AppCard>
            <Text style={[typography.h3, { color: palette.textPrimary, marginBottom: spacing.sm }]}>
              Class, Subject & Details
            </Text>
            <SelectDropdown
              label="Assigned Class / Grade"
              value={gradeId}
              options={gradeOptions}
              onSelect={setGradeId}
            />
            <SelectDropdown
              label="Assigned Subject"
              value={subjectId}
              options={subjectOptions}
              disabled={subjectOptions.length <= 1}
              onSelect={setSubjectId}
            />
            <AppInput
              label="Exam Title (Tamil / English / Mixed)"
              value={title}
              onChangeText={setTitle}
              placeholder="e.g. Grade 10 Algebra Weekly Test"
            />
            <AppInput
              label="Description"
              value={description}
              onChangeText={setDescription}
              multiline
            />
            <AppInput
              label="Student Instructions"
              value={instructions}
              onChangeText={setInstructions}
              multiline
            />
            {gradeId && subjectId ? (
              <CoverageSelector
                gradeId={gradeId}
                subjectId={subjectId}
                value={coverage}
                hasExistingQuestions={selectedQIds.length > 0}
                onChange={setCoverage}
              />
            ) : null}
          </AppCard>

          <AppCard>
            <View style={styles.rowBetween}>
              <Text style={[typography.h3, { color: palette.textPrimary }]}>Category & Approval Policy</Text>
              <AppBadge
                label={canDirectPublish ? 'Direct Publish' : 'Admin Approval'}
                inverted={!canDirectPublish}
              />
            </View>
            <View style={[styles.chipRow, { marginTop: spacing.sm }]}>
              {POLICY_CATEGORIES.map((cat) => {
                const active = policyCategory === cat;
                return (
                  <Pressable
                    key={cat}
                    onPress={() => setPolicyCategory(cat)}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: active ? palette.accent : palette.surface,
                        borderColor: active ? palette.accent : palette.border,
                      },
                    ]}
                  >
                    <Text style={[typography.caption, { color: active ? palette.accentText : palette.textPrimary }]}>
                      {cat}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            {policyCategory === 'CUSTOM' ? (
              <AppInput
                label="Custom Category Name"
                value={customCategory}
                onChangeText={setCustomCategory}
                placeholder="e.g. Revision Drill"
              />
            ) : null}
          </AppCard>

          <AppCard>
            <Text style={[typography.h3, { color: palette.textPrimary, marginBottom: spacing.sm }]}>
              Schedule & Rules
            </Text>
            <View style={styles.chipRow}>
              {DATE_OFFSETS.map((d) => {
                const active = dateOffsetDays === d.days;
                return (
                  <Pressable
                    key={d.days}
                    onPress={() => setDateOffsetDays(d.days)}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: active ? palette.accent : palette.surface,
                        borderColor: palette.border,
                      },
                    ]}
                  >
                    <Text style={[typography.caption, { color: active ? palette.accentText : palette.textPrimary }]}>
                      {d.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            <View style={styles.rowGap}>
              <TimePickerBox label="Start Time" value={startTimeHHMM} onChange={setStartTimeHHMM} />
              <TimePickerBox label="End Time" value={endTimeHHMM} onChange={setEndTimeHHMM} />
            </View>
            <View style={styles.rowGap}>
              <View style={{ flex: 1 }}>
                <AppInput
                  label="Duration (min)"
                  value={durationMinutes}
                  onChangeText={setDurationMinutes}
                  keyboardType="numeric"
                />
              </View>
              <View style={{ flex: 1 }}>
                <AppInput
                  label="Pass Marks"
                  value={passMarks}
                  onChangeText={setPassMarks}
                  keyboardType="numeric"
                />
              </View>
              <View style={{ flex: 1 }}>
                <AppInput
                  label="Max Attempts"
                  value={maxAttempts}
                  onChangeText={setMaxAttempts}
                  keyboardType="numeric"
                />
              </View>
            </View>

            <View style={styles.switchRow}>
              <Text style={[typography.body, { color: palette.textPrimary }]}>Shuffle Questions</Text>
              <Switch value={randomizeQuestions} onValueChange={setRandomizeQuestions} />
            </View>
            <View style={styles.switchRow}>
              <Text style={[typography.body, { color: palette.textPrimary }]}>Shuffle MCQ Options</Text>
              <Switch value={randomizeOptions} onValueChange={setRandomizeOptions} />
            </View>

            <Text style={[typography.caption, { color: palette.textSecondary, marginTop: spacing.sm, marginBottom: 6 }]}>
              Result Release Policy
            </Text>
            <View style={styles.chipRow}>
              {RELEASE_MODES.map((rm) => {
                const active = resultReleaseMode === rm.key;
                return (
                  <Pressable
                    key={rm.key}
                    onPress={() => setResultReleaseMode(rm.key)}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: active ? palette.accent : palette.surface,
                        borderColor: palette.border,
                      },
                    ]}
                  >
                    <Text style={[typography.caption, { color: active ? palette.accentText : palette.textPrimary }]}>
                      {rm.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            {resultReleaseMode === 'DELAYED' ? (
              <AppInput
                label="Release Delay (Minutes after submission)"
                value={delayMinutes}
                onChangeText={setDelayMinutes}
                keyboardType="numeric"
              />
            ) : null}
          </AppCard>

          <AppButton title="Next: Build Questions →" onPress={() => setStep('questions')} />
        </>
      ) : null}

      {step === 'questions' ? (
        <>
          <AppCard>
            <Text style={[typography.h3, { color: palette.textPrimary }]}>Import Question Paper (PDF / Word)</Text>
            <Text style={[typography.caption, { color: palette.textSecondary, marginVertical: 6 }]}>
              Original paper stays safely stored in private Backblaze B2. Extracted questions are flagged for review.
            </Text>
            <AppButton
              title={importBusy && importProgress != null ? `Uploading ${importProgress}%...` : 'Import PDF / DOC / DOCX'}
              variant="outline"
              onPress={handleImportPaper}
              loading={importBusy}
            />
            {importMessage ? (
              <Text style={[typography.caption, { color: palette.accent, marginTop: 8 }]}>{importMessage}</Text>
            ) : null}
            {importWarnings.map((w, i) => (
              <Text key={i} style={[typography.caption, { color: palette.warning, marginTop: 4 }]}>
                ⚠ {w}
              </Text>
            ))}
          </AppCard>

          <AppCard>
            <Text style={[typography.h3, { color: palette.textPrimary, marginBottom: 8 }]}>Add Question Manually</Text>
            <View style={styles.chipRow}>
              {(['MCQ', 'SHORT_ANSWER', 'STRUCTURED', 'ESSAY'] as const).map((qt) => (
                <Pressable
                  key={qt}
                  onPress={() => setQuestionType(qt)}
                  style={[
                    styles.chip,
                    {
                      backgroundColor: questionType === qt ? palette.accent : palette.surface,
                      borderColor: palette.border,
                    },
                  ]}
                >
                  <Text style={[typography.caption, { color: questionType === qt ? palette.accentText : palette.textPrimary }]}>
                    {qt.replace(/_/g, ' ')}
                  </Text>
                </Pressable>
              ))}
            </View>
            <AppInput
              label="Question Prompt (Tamil / English / Mixed Unicode)"
              value={prompt}
              onChangeText={setPrompt}
              multiline
            />

            <View style={{ marginBottom: spacing.sm }}>
              <AppButton
                title={pickedDiagram ? `Diagram: ${pickedDiagram.name}` : 'Attach Diagram Image (Cloudinary)'}
                variant="outline"
                onPress={pickDiagramImage}
              />
              {pickedDiagram ? (
                <Image
                  source={{ uri: pickedDiagram.uri }}
                  style={styles.diagramPreview}
                  resizeMode="contain"
                />
              ) : null}
            </View>

            {questionType === 'MCQ' ? (
              <>
                <AppInput label="Option A" value={optA} onChangeText={setOptA} />
                <AppInput label="Option B" value={optB} onChangeText={setOptB} />
                <AppInput label="Option C" value={optC} onChangeText={setOptC} />
                <AppInput label="Option D" value={optD} onChangeText={setOptD} />
                <View style={styles.chipRow}>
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

            {questionType === 'STRUCTURED' ? (
              <>
                <View style={styles.rowGap}>
                  <View style={{ flex: 2 }}>
                    <AppInput label="Subpart (a)" value={subA} onChangeText={setSubA} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <AppInput label="Marks" value={subAMarks} onChangeText={setSubAMarks} keyboardType="numeric" />
                  </View>
                </View>
                <View style={styles.rowGap}>
                  <View style={{ flex: 2 }}>
                    <AppInput label="Subpart (b)" value={subB} onChangeText={setSubB} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <AppInput label="Marks" value={subBMarks} onChangeText={setSubBMarks} keyboardType="numeric" />
                  </View>
                </View>
              </>
            ) : (
              <AppInput label="Question Marks" value={qMarks} onChangeText={setQMarks} keyboardType="numeric" />
            )}

            {availableLessons.length > 0 ? (
              <View style={{ marginBottom: spacing.sm }}>
                <Text style={[typography.caption, { color: palette.textSecondary, marginBottom: 4 }]}>
                  Tag Lessons (optional, supports multi-lesson mapping):
                </Text>
                <View style={styles.chipRow}>
                  {availableLessons.map((les) => {
                    const picked = qLessonIds.includes(les.id);
                    return (
                      <Pressable
                        key={les.id}
                        onPress={() =>
                          setQLessonIds((prev) =>
                            picked ? prev.filter((id) => id !== les.id) : [...prev, les.id],
                          )
                        }
                        style={[
                          styles.chip,
                          {
                            backgroundColor: picked ? palette.accentSoft : palette.surface,
                            borderColor: picked ? palette.accent : palette.border,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            typography.caption,
                            { color: picked ? palette.accent : palette.textPrimary, fontWeight: picked ? '700' : '400' },
                          ]}
                        >
                          {picked ? '✓ ' : ''}{les.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            ) : null}

            {qMessage ? (
              <Text style={[typography.caption, { color: palette.accent, marginBottom: 6 }]}>{qMessage}</Text>
            ) : null}
            <AppButton title="Save Question" onPress={() => createQuestion.mutate()} loading={createQuestion.isPending} />
          </AppCard>

          <AppCard>
            <View style={styles.rowBetween}>
              <Text style={[typography.h3, { color: palette.textPrimary }]}>
                Marks & Bank ({selectedQIds.length} selected)
              </Text>
              <AppBadge label={`Total: ${marksSummary.total}`} inverted />
            </View>
            <AppInput
              label="Default Mark (applies to non-structured questions unless overridden)"
              value={defaultMark}
              onChangeText={setDefaultMark}
              keyboardType="numeric"
              placeholder="e.g. 2"
            />
            {marksSummary.invalidIds.length > 0 ? (
              <StateNotice
                title={`${marksSummary.invalidIds.length} selected question(s) have missing/invalid marks.`}
                isError
              />
            ) : null}
            {questionsLoading ? <StateNotice title="Loading question bank..." /> : null}
            {questions?.map((q: any) => {
              const picked = selectedQIds.includes(q.id);
              const effMarks = computeClientQuestionMarks(q, marksOverrides[q.id], defaultMarkNum);
              return (
                <View
                  key={q.id}
                  style={[
                    styles.qRow,
                    { borderColor: picked ? palette.borderStrong : palette.border, backgroundColor: palette.surface },
                  ]}
                >
                  <Pressable
                    onPress={() =>
                      setSelectedQIds((prev) => (picked ? prev.filter((id) => id !== q.id) : [...prev, q.id]))
                    }
                  >
                    <Text style={[typography.caption, { color: palette.textPrimary, fontWeight: picked ? '700' : '400' }]}>
                      {picked ? '✓ ' : ''}
                      [{q.questionType}] {pickLocalized(lang, q.promptEn, q.promptTa)}
                    </Text>
                    <Text style={[typography.caption, { color: effMarks == null ? palette.danger : palette.textSecondary, marginTop: 2 }]}>
                      Effective marks: {effMarks ?? 'INVALID'}
                    </Text>
                  </Pressable>
                  {picked ? (
                    <AppInput
                      label="Override Mark"
                      value={marksOverrides[q.id] ?? ''}
                      onChangeText={(txt: string) => setMarksOverrides((p) => ({ ...p, [q.id]: txt }))}
                      keyboardType="numeric"
                      placeholder={String(effMarks ?? '')}
                    />
                  ) : null}
                </View>
              );
            })}
          </AppCard>

          <View style={styles.rowGap}>
            <AppButton title="← Setup" variant="outline" onPress={() => setStep('setup')} style={{ flex: 1 }} />
            <AppButton title="Next: Preview →" onPress={() => setStep('preview')} style={{ flex: 1 }} />
          </View>
        </>
      ) : null}

      {step === 'preview' ? (
        <>
          <SegmentedTabs
            options={[
              { key: 'cover', label: 'Page 1: Cover' },
              { key: 'questions', label: 'Page 2: Paper' },
              { key: 'finish', label: 'Page 3: Finish' },
            ]}
            activeKey={previewTab}
            onSelect={(k) => setPreviewTab(k as 'cover' | 'questions' | 'finish')}
          />

          {previewTab === 'cover' ? (
            <AppCard glass>
              <View style={styles.rowBetween}>
                <AppBadge label={selectedSubjectLabel} />
                <AppBadge label={policyCategory} inverted={!canDirectPublish} />
              </View>
              <Text style={[typography.h2, { color: palette.textPrimary, marginTop: 8 }]}>
                {title.trim() || 'Untitled Examination'}
              </Text>
              <Text style={[typography.caption, { color: palette.textSecondary, marginTop: 4 }]}>
                {selectedGradeLabel} · {durationMinutes || 30} min · {marksSummary.total} marks · Max attempts: {maxAttempts || 1}
              </Text>
              <Text style={[typography.body, { color: palette.textPrimary, marginTop: spacing.md }]}>
                {instructions}
              </Text>
            </AppCard>
          ) : null}

          {previewTab === 'questions' ? (
            selectedQuestions.length === 0 ? (
              <StateNotice title="Select at least one question on Page 2 to preview." />
            ) : (
              selectedQuestions.map((q: any, idx: number) => {
                const effMarks = computeClientQuestionMarks(q, marksOverrides[q.id], defaultMarkNum);
                return (
                  <AppCard key={q.id}>
                    <Text style={[typography.overline, { color: palette.textSecondary }]}>
                      Q{idx + 1} · {q.questionType.replace(/_/g, ' ')} · {effMarks ?? 'INVALID'} marks
                    </Text>
                    <Text style={[typography.h3, { color: palette.textPrimary, marginTop: 6 }]}>
                      {pickLocalized(lang, q.promptEn, q.promptTa)}
                    </Text>
                    {q.diagramUrl ? (
                      <Image source={{ uri: q.diagramUrl }} style={styles.diagramPreview} resizeMode="contain" />
                    ) : null}
                    {q.questionType === 'MCQ' && Array.isArray(q.optionsJson) ? (
                      <View style={{ gap: 4, marginTop: 8 }}>
                        {q.optionsJson.map((opt: any) => (
                          <Text key={opt.key} style={[typography.body, { color: palette.textSecondary }]}>
                            {opt.key}. {pickLocalized(lang, opt.textEn, opt.textTa)}
                          </Text>
                        ))}
                      </View>
                    ) : null}
                    {q.questionType === 'STRUCTURED' && Array.isArray(q.subQuestionsJson) ? (
                      <View style={{ gap: 4, marginTop: 8 }}>
                        {q.subQuestionsJson.map((sp: any, si: number) => (
                          <Text key={si} style={[typography.body, { color: palette.textSecondary }]}>
                            {sp.label} {pickLocalized(lang, sp.promptEn ?? sp.text, sp.promptTa ?? sp.text)} ({sp.marks}m)
                          </Text>
                        ))}
                      </View>
                    ) : null}
                  </AppCard>
                );
              })
            )
          ) : null}

          {previewTab === 'finish' ? (
            <AppCard>
              <Text style={[typography.h3, { color: palette.textPrimary }]}>Submission Instructions</Text>
              <Text style={[typography.body, { color: palette.textSecondary, marginTop: 6 }]}>
                Review all {selectedQuestions.length} question(s) totaling {marksSummary.total} marks before submitting.
                Correct answers and marking schemes are strictly hidden from students in preview mode.
              </Text>
            </AppCard>
          ) : null}

          {saveMessage ? <StateNotice title={saveMessage} /> : null}
          {marksSummary.invalidIds.length > 0 ? (
            <StateNotice title="Fix invalid question marks on Page 2 before saving." isError />
          ) : null}

          <View style={styles.rowGap}>
            <AppButton title="← Questions" variant="outline" onPress={() => setStep('questions')} style={{ flex: 1 }} />
            <AppButton
              title={canDirectPublish ? 'Publish Exam' : 'Save Draft'}
              onPress={() => createExamMutation.mutate()}
              loading={createExamMutation.isPending}
              disabled={
                !title.trim() ||
                selectedQIds.length === 0 ||
                marksSummary.invalidIds.length > 0 ||
                marksSummary.total <= 0
              }
              style={{ flex: 1 }}
            />
          </View>

          {createdDraftId ? (
            <AppButton
              title="Submit Draft for Admin Approval"
              onPress={() => submitForApprovalMutation.mutate(createdDraftId)}
              loading={submitForApprovalMutation.isPending}
            />
          ) : null}
        </>
      ) : null}
    </ScreenContainer>
  );
};

const styles = StyleSheet.create({
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  rowGap: { flexDirection: 'row', gap: 8, alignItems: 'flex-start' },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: spacing.sm },
  chip: { minHeight: 36, paddingHorizontal: 12, borderRadius: radii.pill, borderWidth: 1, justifyContent: 'center' },
  switchRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 6,
  },
  qRow: { padding: 12, borderWidth: 1, borderRadius: radii.md, marginBottom: 8, gap: 6 },
  diagramPreview: { width: '100%', height: 180, marginTop: 8, borderRadius: radii.md },
});
