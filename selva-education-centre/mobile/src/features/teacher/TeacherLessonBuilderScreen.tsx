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
  StateNotice,
} from '../../components/ui/Primitives';
import { SelectDropdown } from '../../components/ui/Pickers';
import { useAuthStore } from '../../store/authStore';
import { usePreferencesStore } from '../../store/preferencesStore';
import { pickLocalized } from '../../i18n';
import { lessonsApi } from '../../api/endpoints';
import { pickDocumentForUpload, uploadFileToStorage } from '../../utils/fileManager';
import type { LessonDifficulty, LessonSectionType } from '../../types/domain';

const SECTION_TYPES: LessonSectionType[] = [
  'INTRODUCTION',
  'EXPLANATION',
  'DEFINITION',
  'FORMULA',
  'WORKED_EXAMPLE',
  'STEP_SOLUTION',
  'DIAGRAM',
  'EXPERIMENT',
  'OBSERVATION',
  'SUMMARY',
  'PRACTICE',
];

const DIFFICULTIES: LessonDifficulty[] = ['BEGINNER', 'INTERMEDIATE', 'ADVANCED'];

export const TeacherLessonBuilderScreen: React.FC<{ navigation: any }> = ({ navigation }) => {
  const { palette } = useTheme();
  const user = useAuthStore((s) => s.user);
  const lang = usePreferencesStore((s) => s.language);
  const qc = useQueryClient();

  const assignments = useMemo(() => user?.teacher?.teacherAssignments ?? [], [user]);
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
    if (subjectOptions.length === 1) setSubjectId(subjectOptions[0].value);
    else if (!subjectOptions.some((o) => o.value === subjectId)) setSubjectId(subjectOptions[0]?.value ?? '');
  }, [subjectOptions, subjectId]);

  const { data: hierarchy } = useQuery({
    queryKey: ['lesson-hierarchy', gradeId, subjectId],
    enabled: Boolean(gradeId && subjectId),
    queryFn: () => lessonsApi.getHierarchy({ gradeId, subjectId }),
  });

  const { data: myLessons } = useQuery({
    queryKey: ['teacher-lessons', gradeId, subjectId],
    enabled: Boolean(gradeId && subjectId),
    queryFn: () => lessonsApi.list({ gradeId, subjectId }),
  });

  const syllabusOptions = useMemo(
    () =>
      Array.isArray(hierarchy)
        ? hierarchy.map((s: any) => ({
            value: s.id,
            label: `${pickLocalized(lang, s.titleEn, s.titleTa)} (${s.versionLabel})`,
          }))
        : [],
    [hierarchy, lang],
  );
  const [syllabusId, setSyllabusId] = useState('');
  useEffect(() => {
    if (!syllabusOptions.some((s: any) => s.value === syllabusId)) {
      setSyllabusId(syllabusOptions[0]?.value ?? '');
    }
  }, [syllabusOptions, syllabusId]);

  const activeSyllabus = useMemo(
    () => (Array.isArray(hierarchy) ? hierarchy.find((s: any) => s.id === syllabusId) : undefined),
    [hierarchy, syllabusId],
  );
  const unitOptions = useMemo(
    () =>
      activeSyllabus?.units?.map((u: any) => ({
        value: u.id,
        label: pickLocalized(lang, u.titleEn, u.titleTa),
      })) ?? [],
    [activeSyllabus, lang],
  );
  const [unitId, setUnitId] = useState('');
  useEffect(() => {
    if (!unitOptions.some((u: any) => u.value === unitId)) {
      setUnitId(unitOptions[0]?.value ?? '');
    }
  }, [unitOptions, unitId]);

  const activeUnit = useMemo(
    () => activeSyllabus?.units?.find((u: any) => u.id === unitId),
    [activeSyllabus, unitId],
  );
  const chapterOptions = useMemo(
    () =>
      activeUnit?.chapters?.map((c: any) => ({
        value: c.id,
        label: pickLocalized(lang, c.titleEn, c.titleTa),
      })) ?? [],
    [activeUnit, lang],
  );
  const [chapterId, setChapterId] = useState('');
  useEffect(() => {
    if (!chapterOptions.some((c: any) => c.value === chapterId)) {
      setChapterId(chapterOptions[0]?.value ?? '');
    }
  }, [chapterOptions, chapterId]);

  // Quick-add Unit / Chapter
  const [newUnitTitle, setNewUnitTitle] = useState('');
  const [newChapterTitle, setNewChapterTitle] = useState('');

  // Lesson draft fields
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [objectivesRaw, setObjectivesRaw] = useState('');
  const [estimatedMinutes, setEstimatedMinutes] = useState('30');
  const [difficulty, setDifficulty] = useState<LessonDifficulty>('BEGINNER');
  const [createdLessonId, setCreatedLessonId] = useState<string | null>(null);

  // Section draft
  const [sectionType, setSectionType] = useState<LessonSectionType>('EXPLANATION');
  const [sectionTitle, setSectionTitle] = useState('');
  const [sectionContent, setSectionContent] = useState('');
  const [sectionIsPractice, setSectionIsPractice] = useState(false);
  const [sectionDiagram, setSectionDiagram] = useState<{ uri: string; name: string; mimeType: string } | null>(null);

  // External link / resource
  const [extUrl, setExtUrl] = useState('');
  const [extName, setExtName] = useState('');
  const [uploadPct, setUploadPct] = useState<number | null>(null);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  const createUnitMut = useMutation({
    mutationFn: () => lessonsApi.createUnit({ syllabusId, title: newUnitTitle.trim() }),
    onSuccess: (created) => {
      setNewUnitTitle('');
      setUnitId(created.id);
      setNotice({ ok: true, text: 'Unit created.' });
      qc.invalidateQueries({ queryKey: ['lesson-hierarchy', gradeId, subjectId] });
    },
    onError: (err: any) => setNotice({ ok: false, text: err?.response?.data?.error?.message || 'Failed to create unit.' }),
  });

  const createChapterMut = useMutation({
    mutationFn: () => lessonsApi.createChapter({ unitId, title: newChapterTitle.trim() }),
    onSuccess: (created) => {
      setNewChapterTitle('');
      setChapterId(created.id);
      setNotice({ ok: true, text: 'Chapter created.' });
      qc.invalidateQueries({ queryKey: ['lesson-hierarchy', gradeId, subjectId] });
    },
    onError: (err: any) =>
      setNotice({ ok: false, text: err?.response?.data?.error?.message || 'Failed to create chapter.' }),
  });

  const createLessonMut = useMutation({
    mutationFn: () => {
      const objectives = objectivesRaw
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean);
      return lessonsApi.create({
        gradeId,
        subjectId,
        syllabusId,
        unitId,
        chapterId,
        title: title.trim(),
        description: description.trim() || undefined,
        ...(objectives.length > 0 ? { objectivesJson: objectives } : {}),
        estimatedMinutes: Number(estimatedMinutes) || 30,
        difficulty,
        isPublished: false,
      });
    },
    onSuccess: (created) => {
      setCreatedLessonId(created.id);
      setTitle('');
      setDescription('');
      setObjectivesRaw('');
      setNotice({ ok: true, text: 'Lesson draft created. Add sections or resources below.' });
      qc.invalidateQueries({ queryKey: ['teacher-lessons', gradeId, subjectId] });
      qc.invalidateQueries({ queryKey: ['lesson-hierarchy', gradeId, subjectId] });
    },
    onError: (err: any) =>
      setNotice({ ok: false, text: err?.response?.data?.error?.message || 'Failed to create lesson.' }),
  });

  const addSectionMut = useMutation({
    mutationFn: async () => {
      if (!createdLessonId) throw new Error('Select or create a lesson first.');
      const section = await lessonsApi.createSection(createdLessonId, {
        sectionType,
        title: sectionTitle.trim(),
        content: sectionContent.trim(),
        isPractice: sectionIsPractice || sectionType === 'PRACTICE',
      });
      if (sectionDiagram && section?.id) {
        await lessonsApi.uploadSectionDiagram(createdLessonId, section.id, sectionDiagram);
      }
      return section;
    },
    onSuccess: () => {
      setSectionTitle('');
      setSectionContent('');
      setSectionDiagram(null);
      setSectionIsPractice(false);
      setNotice({ ok: true, text: 'Section added to lesson.' });
      qc.invalidateQueries({ queryKey: ['teacher-lessons', gradeId, subjectId] });
    },
    onError: (err: any) =>
      setNotice({ ok: false, text: err?.response?.data?.error?.message || err?.message || 'Failed to add section.' }),
  });

  const pickSectionDiagram = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) return;
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.85 });
    if (res.canceled || !res.assets?.[0]) return;
    const asset = res.assets[0];
    setSectionDiagram({
      uri: asset.uri,
      name: asset.fileName || `sec_diagram_${Date.now()}.jpg`,
      mimeType: asset.mimeType || 'image/jpeg',
    });
  };

  const handleAttachB2Doc = async () => {
    if (!createdLessonId) return;
    const picked = await pickDocumentForUpload();
    if (!picked) return;
    setUploadPct(0);
    try {
      const uploaded = await uploadFileToStorage({
        fileUri: picked.uri,
        originalName: picked.name,
        mimeType: picked.mimeType,
        sizeBytes: picked.sizeBytes,
        scope: 'MATERIAL',
        gradeId,
        subjectId,
        onProgress: (frac) => setUploadPct(Math.round(frac * 100)),
      });
      await lessonsApi.attachResource(createdLessonId, {
        storedObjectId: uploaded.objectId,
        fileName: picked.name,
        mimeType: picked.mimeType,
        resourceType: picked.mimeType.startsWith('video/') ? 'VIDEO' : 'DOCUMENT',
      });
      setNotice({ ok: true, text: `Attached ${picked.name}` });
    } catch (err: any) {
      setNotice({ ok: false, text: err?.response?.data?.error?.message || 'Failed to upload resource.' });
    } finally {
      setUploadPct(null);
    }
  };

  const handleUploadResourceImg = async () => {
    if (!createdLessonId) return;
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) return;
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.85 });
    if (res.canceled || !res.assets?.[0]) return;
    const asset = res.assets[0];
    try {
      await lessonsApi.uploadResourceImage(createdLessonId, {
        uri: asset.uri,
        name: asset.fileName || `res_${Date.now()}.jpg`,
        mimeType: asset.mimeType || 'image/jpeg',
      });
      setNotice({ ok: true, text: 'Image resource attached to lesson.' });
    } catch (err: any) {
      setNotice({ ok: false, text: err?.response?.data?.error?.message || 'Failed to upload image.' });
    }
  };

  const addExternalLinkMut = useMutation({
    mutationFn: () =>
      lessonsApi.attachResource(createdLessonId!, {
        externalUrl: extUrl.trim(),
        fileName: extName.trim() || 'External Link',
        resourceType: 'LINK',
      }),
    onSuccess: () => {
      setExtUrl('');
      setExtName('');
      setNotice({ ok: true, text: 'External link added.' });
    },
    onError: (err: any) =>
      setNotice({ ok: false, text: err?.response?.data?.error?.message || 'Failed to attach link.' }),
  });

  const submitReviewMut = useMutation({
    mutationFn: (id: string) => lessonsApi.submitReview(id),
    onSuccess: () => {
      setNotice({ ok: true, text: 'Lesson submitted for Admin review.' });
      qc.invalidateQueries({ queryKey: ['teacher-lessons', gradeId, subjectId] });
    },
    onError: (err: any) => setNotice({ ok: false, text: err?.response?.data?.error?.message || 'Submit failed.' }),
  });

  if (assignments.length === 0) {
    return (
      <ScreenContainer>
        <Text style={[typography.h1, { color: palette.textPrimary }]}>Lesson Builder</Text>
        <StateNotice title="No classes or subjects assigned to your account yet." />
      </ScreenContainer>
    );
  }

  return (
    <ScreenContainer>
      <Text style={[typography.h1, { color: palette.textPrimary }]}>Lesson Builder</Text>
      {notice ? <StateNotice title={notice.text} isError={!notice.ok} /> : null}

      <AppCard>
        <Text style={[typography.h3, { color: palette.textPrimary, marginBottom: spacing.sm }]}>
          1. Syllabus Hierarchy
        </Text>
        <SelectDropdown label="Grade / Class" value={gradeId} options={gradeOptions} onSelect={setGradeId} />
        <SelectDropdown
          label="Subject"
          value={subjectId}
          options={subjectOptions}
          disabled={subjectOptions.length <= 1}
          onSelect={setSubjectId}
        />
        {syllabusOptions.length === 0 ? (
          <Text style={[typography.caption, { color: palette.warning }]}>
            No active syllabus configured yet. Ask an Admin to create a syllabus in Admin Approvals → Lessons.
          </Text>
        ) : (
          <>
            <SelectDropdown label="Syllabus" value={syllabusId} options={syllabusOptions} onSelect={setSyllabusId} />
            <SelectDropdown label="Unit" value={unitId} options={unitOptions} onSelect={setUnitId} />
            <View style={styles.rowGap}>
              <View style={{ flex: 1 }}>
                <AppInput placeholder="New Unit title" value={newUnitTitle} onChangeText={setNewUnitTitle} />
              </View>
              <AppButton
                title="+ Unit"
                variant="outline"
                disabled={!syllabusId || newUnitTitle.trim().length < 2}
                loading={createUnitMut.isPending}
                onPress={() => createUnitMut.mutate()}
              />
            </View>
            <SelectDropdown label="Chapter" value={chapterId} options={chapterOptions} onSelect={setChapterId} />
            <View style={styles.rowGap}>
              <View style={{ flex: 1 }}>
                <AppInput placeholder="New Chapter title" value={newChapterTitle} onChangeText={setNewChapterTitle} />
              </View>
              <AppButton
                title="+ Ch."
                variant="outline"
                disabled={!unitId || newChapterTitle.trim().length < 2}
                loading={createChapterMut.isPending}
                onPress={() => createChapterMut.mutate()}
              />
            </View>
          </>
        )}
      </AppCard>

      <AppCard>
        <Text style={[typography.h3, { color: palette.textPrimary, marginBottom: spacing.sm }]}>
          2. Create Lesson Draft
        </Text>
        <AppInput label="Lesson Title (Tamil / English / Mixed)" value={title} onChangeText={setTitle} />
        <AppInput label="Description" value={description} onChangeText={setDescription} multiline />
        <AppInput
          label="Learning Objectives (one per line)"
          value={objectivesRaw}
          onChangeText={setObjectivesRaw}
          multiline
        />
        <AppInput
          label="Estimated Duration (Minutes)"
          value={estimatedMinutes}
          onChangeText={setEstimatedMinutes}
          keyboardType="numeric"
        />
        <View style={styles.chipRow}>
          {DIFFICULTIES.map((d) => (
            <Pressable
              key={d}
              onPress={() => setDifficulty(d)}
              style={[
                styles.chip,
                { backgroundColor: difficulty === d ? palette.accent : palette.surface, borderColor: palette.border },
              ]}
            >
              <Text style={[typography.caption, { color: difficulty === d ? palette.accentText : palette.textPrimary }]}>
                {d}
              </Text>
            </Pressable>
          ))}
        </View>
        <AppButton
          title="Save Lesson Draft"
          onPress={() => createLessonMut.mutate()}
          loading={createLessonMut.isPending}
          disabled={!syllabusId || !unitId || !chapterId || title.trim().length < 2}
        />
      </AppCard>

      {createdLessonId ? (
        <AppCard glass>
          <Text style={[typography.h3, { color: palette.textPrimary, marginBottom: spacing.sm }]}>
            3. Add Sections & Resources (Active Lesson)
          </Text>
          <View style={styles.chipRow}>
            {SECTION_TYPES.map((st) => (
              <Pressable
                key={st}
                onPress={() => setSectionType(st)}
                style={[
                  styles.chip,
                  { backgroundColor: sectionType === st ? palette.accent : palette.surface, borderColor: palette.border },
                ]}
              >
                <Text style={[typography.caption, { color: sectionType === st ? palette.accentText : palette.textPrimary }]}>
                  {st.replace(/_/g, ' ')}
                </Text>
              </Pressable>
            ))}
          </View>
          <AppInput label="Section Title" value={sectionTitle} onChangeText={setSectionTitle} />
          <AppInput
            label="Content (supports x^2, H_2O, sqrt(...), ->, pipe | tables)"
            value={sectionContent}
            onChangeText={setSectionContent}
            multiline
          />
          <View style={styles.switchRow}>
            <Text style={[typography.body, { color: palette.textPrimary }]}>Practice Activity Section</Text>
            <Switch value={sectionIsPractice} onValueChange={setSectionIsPractice} />
          </View>
          <AppButton
            title={sectionDiagram ? `Diagram: ${sectionDiagram.name}` : 'Attach Section Diagram (Cloudinary)'}
            variant="outline"
            onPress={pickSectionDiagram}
            style={{ marginBottom: spacing.xs }}
          />
          {sectionDiagram ? (
            <Image source={{ uri: sectionDiagram.uri }} style={styles.previewImg} resizeMode="contain" />
          ) : null}
          <AppButton
            title="Add Section"
            onPress={() => addSectionMut.mutate()}
            loading={addSectionMut.isPending}
            disabled={!sectionTitle.trim() || !sectionContent.trim()}
            style={{ marginBottom: spacing.md }}
          />

          <Text style={[typography.caption, { color: palette.textSecondary, fontWeight: '700', marginBottom: 6 }]}>
            Lesson Resources
          </Text>
          <View style={styles.rowGap}>
            <AppButton
              title={uploadPct != null ? `Uploading ${uploadPct}%` : 'Attach PDF/Doc/Video'}
              variant="outline"
              onPress={handleAttachB2Doc}
              style={{ flex: 1 }}
            />
            <AppButton
              title="Attach Image"
              variant="outline"
              onPress={handleUploadResourceImg}
              style={{ flex: 1 }}
            />
          </View>
          <AppInput placeholder="External URL (https://...)" value={extUrl} onChangeText={setExtUrl} style={{ marginTop: spacing.xs }} />
          <AppInput placeholder="Link label" value={extName} onChangeText={setExtName} />
          <AppButton
            title="Add External Link"
            variant="outline"
            disabled={!extUrl.trim()}
            loading={addExternalLinkMut.isPending}
            onPress={() => addExternalLinkMut.mutate()}
          />
        </AppCard>
      ) : null}

      <Text style={[typography.h2, { color: palette.textPrimary }]}>Lessons in Selected Subject</Text>
      {myLessons?.map((les: any) => {
        const selected = createdLessonId === les.id;
        return (
          <AppCard key={les.id} glass={selected}>
            <View style={styles.rowBetween}>
              <Text style={[typography.h3, { color: palette.textPrimary, flex: 1 }]}>
                {pickLocalized(lang, les.titleEn, les.titleTa)}
              </Text>
              <AppBadge label={les.status.replace(/_/g, ' ')} inverted={les.status === 'PUBLISHED'} />
            </View>
            <Text style={[typography.caption, { color: palette.textSecondary, marginTop: 4 }]}>
              {les._count?.sections ?? 0} sections · {les._count?.resources ?? 0} resources · v{les.version}
            </Text>
            <View style={[styles.rowGap, { marginTop: spacing.sm }]}>
              <AppButton
                title={selected ? 'Editing ✓' : 'Add Sections'}
                variant="outline"
                onPress={() => setCreatedLessonId(les.id)}
                style={{ flex: 1 }}
              />
              <AppButton
                title="Preview"
                variant="outline"
                onPress={() => navigation.navigate('LessonDetail', { lessonId: les.id })}
              />
              {les.status === 'DRAFT' || les.status === 'CHANGES_REQUESTED' ? (
                <AppButton
                  title="Submit"
                  onPress={() => submitReviewMut.mutate(les.id)}
                  loading={submitReviewMut.isPending && submitReviewMut.variables === les.id}
                />
              ) : null}
            </View>
          </AppCard>
        );
      })}
    </ScreenContainer>
  );
};

const styles = StyleSheet.create({
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  rowGap: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: spacing.sm },
  chip: { minHeight: 34, paddingHorizontal: 10, borderRadius: radii.pill, borderWidth: 1, justifyContent: 'center' },
  switchRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 6 },
  previewImg: { width: '100%', height: 150, marginVertical: 6, borderRadius: radii.md },
});
