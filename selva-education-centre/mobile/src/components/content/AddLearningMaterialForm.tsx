import React, { useEffect, useMemo, useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as ImagePicker from 'expo-image-picker';
import { useTheme } from '../../theme/ThemeContext';
import { radii, spacing, typography } from '../../theme/tokens';
import { AppBadge, AppButton, AppCard, AppInput } from '../ui/Primitives';
import { SelectDropdown } from '../ui/Pickers';
import { AppIcon } from '../icons/NavIcons';
import { RichContentRenderer } from '../lesson/RichContentRenderer';
import { academicsApi, contentApi, lessonsApi } from '../../api/endpoints';
import { useAuthStore } from '../../store/authStore';
import { usePreferencesStore } from '../../store/preferencesStore';
import { pickLocalized } from '../../i18n';
import {
  LearningMaterial,
  MaterialCategory,
  MaterialResourceFormat,
} from '../../types/domain';
import {
  pickDocumentForUpload,
  PickedDocumentFile,
  uploadFileToStorage,
} from '../../utils/fileManager';
import {
  buildMaterialPayload,
  formatFileSize,
  getMaterialCategoryLabel,
  isValidHttpsUrl,
  MATERIAL_CATEGORY_OPTIONS,
  validateMaterialFormInput,
} from './materialFormUtils';

interface PickedImageAsset {
  uri: string;
  name: string;
  mimeType: string;
  sizeBytes?: number;
}

const FORMAT_CARDS: Array<{
  key: MaterialResourceFormat;
  title: string;
  subtitle: string;
  icon: 'video' | 'file-text' | 'learn';
}> = [
  { key: 'VIDEO', title: 'Video Link', subtitle: 'HTTPS URL', icon: 'video' },
  { key: 'FILE', title: 'Upload File', subtitle: 'PDF / Doc / Img', icon: 'file-text' },
  { key: 'WRITTEN', title: 'Write Content', subtitle: 'Rich Notes', icon: 'learn' },
];

export const AddLearningMaterialForm: React.FC<{
  mode: 'teacher' | 'admin';
  editingMaterial?: LearningMaterial | null;
  onSaved?: (material: LearningMaterial) => void;
  onCancelEdit?: () => void;
}> = ({ mode, editingMaterial, onSaved, onCancelEdit }) => {
  const { palette } = useTheme();
  const user = useAuthStore((s) => s.user);
  const lang = usePreferencesStore((s) => s.language);
  const qc = useQueryClient();

  const teacherAssignments = useMemo(() => user?.teacher?.teacherAssignments ?? [], [user]);

  const { data: adminGrades } = useQuery({
    queryKey: ['grades'],
    enabled: mode === 'admin',
    queryFn: academicsApi.getGrades,
  });

  const gradeOptions = useMemo(() => {
    if (mode === 'teacher') {
      const map = new Map<string, { value: string; label: string }>();
      for (const ta of teacherAssignments) {
        if (!map.has(ta.grade.id)) {
          map.set(ta.grade.id, {
            value: ta.grade.id,
            label: pickLocalized(lang, ta.grade.nameEn, ta.grade.nameTa),
          });
        }
      }
      return [...map.values()];
    }
    return (adminGrades ?? []).map((g) => ({
      value: g.id,
      label: pickLocalized(lang, g.nameEn, g.nameTa),
    }));
  }, [mode, teacherAssignments, adminGrades, lang]);

  const [gradeId, setGradeId] = useState('');
  const [subjectId, setSubjectId] = useState('');
  const [unitId, setUnitId] = useState('');
  const [chapterId, setChapterId] = useState('');
  const [lessonId, setLessonId] = useState('');
  const [moduleId, setModuleId] = useState('');
  const [topicId, setTopicId] = useState('');

  const [category, setCategory] = useState<MaterialCategory>('LESSON');
  const [customCategoryName, setCustomCategoryName] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [marksText, setMarksText] = useState('');
  const [resourceFormat, setResourceFormat] = useState<MaterialResourceFormat>('VIDEO');
  const [videoUrl, setVideoUrl] = useState('');
  const [videoTitle, setVideoTitle] = useState('');
  const [body, setBody] = useState('');
  const [showPreview, setShowPreview] = useState(false);

  const [pickedDoc, setPickedDoc] = useState<PickedDocumentFile | null>(null);
  const [pickedImage, setPickedImage] = useState<PickedImageAsset | null>(null);
  const [uploadPct, setUploadPct] = useState<number | null>(null);
  const [uploadLabel, setUploadLabel] = useState<string | null>(null);
  const [pendingMaterialId, setPendingMaterialId] = useState<string | null>(null);
  const [docUploaded, setDocUploaded] = useState(false);
  const [imgUploaded, setImgUploaded] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ ok: boolean; text: string } | null>(null);

  // Sync form when switching into / out of edit mode
  useEffect(() => {
    if (!editingMaterial) {
      setPendingMaterialId(null);
      setDocUploaded(false);
      setImgUploaded(false);
      return;
    }
    setGradeId(editingMaterial.gradeId);
    setSubjectId(editingMaterial.subjectId);
    setUnitId(editingMaterial.unitId ?? '');
    setChapterId(editingMaterial.chapterId ?? '');
    setLessonId(editingMaterial.lessonId ?? '');
    setModuleId(editingMaterial.moduleId ?? '');
    setTopicId(editingMaterial.topicId ?? '');
    setCategory(editingMaterial.category);
    setCustomCategoryName(editingMaterial.customCategoryName ?? '');
    setTitle(pickLocalized(lang, editingMaterial.titleEn, editingMaterial.titleTa) || editingMaterial.titleEn);
    setDescription(
      pickLocalized(lang, editingMaterial.descriptionEn ?? '', editingMaterial.descriptionTa ?? '') ||
        editingMaterial.descriptionEn ||
        '',
    );
    setMarksText(editingMaterial.marks != null ? String(editingMaterial.marks) : '');

    const existingVideo = editingMaterial.files?.find((f) => f.fileType === 'VIDEO_LINK');
    const inferredFormat: MaterialResourceFormat =
      editingMaterial.resourceFormat ??
      (existingVideo
        ? 'VIDEO'
        : editingMaterial.files && editingMaterial.files.length > 0
          ? 'FILE'
          : 'WRITTEN');
    setResourceFormat(inferredFormat);
    setVideoUrl(existingVideo?.externalUrl ?? '');
    setVideoTitle(existingVideo?.titleEn ?? '');
    setBody(
      pickLocalized(lang, editingMaterial.bodyEn ?? '', editingMaterial.bodyTa ?? '') ||
        editingMaterial.bodyEn ||
        '',
    );
    setPickedDoc(null);
    setPickedImage(null);
    setUploadPct(null);
    setUploadLabel(null);
    setPendingMaterialId(null);
    setDocUploaded(false);
    setImgUploaded(false);
    setStatusMsg(null);
  }, [editingMaterial, lang]);

  // Auto-select grade when only 1 exists (or initial default when creating)
  useEffect(() => {
    if (editingMaterial) return;
    if (gradeOptions.length === 1 && gradeId !== gradeOptions[0].value) {
      setGradeId(gradeOptions[0].value);
    } else if (gradeOptions.length > 0 && !gradeId) {
      setGradeId(gradeOptions[0].value);
    }
  }, [gradeOptions, gradeId, editingMaterial]);

  const { data: adminSubjects } = useQuery({
    queryKey: ['subjects', gradeId],
    enabled: mode === 'admin' && Boolean(gradeId),
    queryFn: () => academicsApi.getSubjects(gradeId),
  });

  const subjectOptions = useMemo(() => {
    if (!gradeId) return [];
    if (mode === 'teacher') {
      const map = new Map<string, { value: string; label: string }>();
      for (const ta of teacherAssignments) {
        if (ta.grade.id === gradeId && !map.has(ta.subject.id)) {
          map.set(ta.subject.id, {
            value: ta.subject.id,
            label: pickLocalized(lang, ta.subject.nameEn, ta.subject.nameTa),
          });
        }
      }
      return [...map.values()];
    }
    return (adminSubjects ?? []).map((s) => ({
      value: s.id,
      label: pickLocalized(lang, s.nameEn, s.nameTa),
    }));
  }, [mode, gradeId, teacherAssignments, adminSubjects, lang]);

  useEffect(() => {
    if (editingMaterial) return;
    if (subjectOptions.length === 1) {
      if (subjectId !== subjectOptions[0].value) setSubjectId(subjectOptions[0].value);
    } else if (subjectId && !subjectOptions.some((o) => o.value === subjectId)) {
      setSubjectId('');
    }
  }, [subjectOptions, subjectId, editingMaterial]);

  const hierarchyEnabled = Boolean(gradeId && subjectId);
  const { data: hierarchy } = useQuery({
    queryKey: ['lesson-hierarchy', gradeId, subjectId],
    enabled: hierarchyEnabled,
    queryFn: () => lessonsApi.getHierarchy({ gradeId, subjectId }),
  });

  const { data: modules } = useQuery({
    queryKey: ['modules', gradeId, subjectId],
    enabled: hierarchyEnabled,
    queryFn: () => academicsApi.getModules({ gradeId, subjectId }),
  });

  const { data: topics } = useQuery({
    queryKey: ['topics', gradeId, subjectId],
    enabled: hierarchyEnabled,
    queryFn: () => academicsApi.getTopics({ gradeId, subjectId }),
  });

  const { unitOptions, chapterOptionsByUnit, lessonOptionsByChapter, allLessonsByUnit } = useMemo(() => {
    const units: Array<{ value: string; label: string; subtitle?: string }> = [];
    const chaptersMap: Record<string, Array<{ value: string; label: string }>> = {};
    const lessonsByCh: Record<string, Array<{ value: string; label: string }>> = {};
    const lessonsByU: Record<string, Array<{ value: string; label: string }>> = {};

    if (Array.isArray(hierarchy)) {
      for (const syl of hierarchy) {
        for (const u of syl.units ?? []) {
          units.push({
            value: u.id,
            label: pickLocalized(lang, u.titleEn, u.titleTa),
            subtitle: syl.titleEn ? pickLocalized(lang, syl.titleEn, syl.titleTa) : undefined,
          });
          chaptersMap[u.id] = [];
          lessonsByU[u.id] = [];
          for (const ch of u.chapters ?? []) {
            chaptersMap[u.id].push({
              value: ch.id,
              label: pickLocalized(lang, ch.titleEn, ch.titleTa),
            });
            lessonsByCh[ch.id] = [];
            for (const les of ch.lessons ?? []) {
              const item = { value: les.id, label: pickLocalized(lang, les.titleEn, les.titleTa) };
              lessonsByCh[ch.id].push(item);
              lessonsByU[u.id].push(item);
            }
          }
        }
      }
    }
    return {
      unitOptions: units,
      chapterOptionsByUnit: chaptersMap,
      lessonOptionsByChapter: lessonsByCh,
      allLessonsByUnit: lessonsByU,
    };
  }, [hierarchy, lang]);

  const moduleOptions = useMemo(
    () =>
      (modules ?? []).map((m) => ({
        value: m.id,
        label: pickLocalized(lang, m.titleEn, m.titleTa),
      })),
    [modules, lang],
  );

  const chapterOptions = useMemo(
    () => (unitId ? chapterOptionsByUnit[unitId] ?? [] : []),
    [unitId, chapterOptionsByUnit],
  );

  const lessonOptions = useMemo(() => {
    if (chapterId) return lessonOptionsByChapter[chapterId] ?? [];
    if (unitId) return allLessonsByUnit[unitId] ?? [];
    return [];
  }, [chapterId, unitId, lessonOptionsByChapter, allLessonsByUnit]);

  const topicOptions = useMemo(() => {
    const filtered = (topics ?? []).filter((tp) => !moduleId || !tp.moduleId || tp.moduleId === moduleId);
    return [
      { value: '', label: 'None (Entire Unit)' },
      ...filtered.map((tp) => ({
        value: tp.id,
        label: pickLocalized(lang, tp.titleEn, tp.titleTa),
      })),
    ];
  }, [topics, moduleId, lang]);

  const categoryOptions = useMemo(() => {
    if (editingMaterial && !MATERIAL_CATEGORY_OPTIONS.some((o) => o.value === editingMaterial.category)) {
      return [
        {
          value: editingMaterial.category,
          label: `${getMaterialCategoryLabel(editingMaterial.category)} (Legacy)`,
        },
        ...MATERIAL_CATEGORY_OPTIONS,
      ];
    }
    return MATERIAL_CATEGORY_OPTIONS;
  }, [editingMaterial]);

  const resetAcademicChildren = () => {
    setUnitId('');
    setChapterId('');
    setLessonId('');
    setModuleId('');
    setTopicId('');
  };

  const resetForm = () => {
    resetAcademicChildren();
    setCategory('LESSON');
    setCustomCategoryName('');
    setTitle('');
    setDescription('');
    setMarksText('');
    setVideoUrl('');
    setVideoTitle('');
    setBody('');
    setShowPreview(false);
    setPickedDoc(null);
    setPickedImage(null);
    setUploadPct(null);
    setUploadLabel(null);
    setPendingMaterialId(null);
    setDocUploaded(false);
    setImgUploaded(false);
  };

  const invalidateContentQueries = () => {
    qc.invalidateQueries({ queryKey: ['teacher-materials'] });
    qc.invalidateQueries({ queryKey: ['admin-materials'] });
    qc.invalidateQueries({ queryKey: ['pending-approvals'] });
  };

  const handlePickDocument = async () => {
    const f = await pickDocumentForUpload();
    if (f) {
      setPickedDoc(f);
      setDocUploaded(false);
    }
  };

  const handlePickImage = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      setStatusMsg({ ok: false, text: 'Gallery permission is required to pick an image.' });
      return;
    }
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.85,
    });
    if (res.canceled || !res.assets?.[0]) return;
    const asset = res.assets[0];
    setPickedImage({
      uri: asset.uri,
      name: asset.fileName || `material_img_${Date.now()}.jpg`,
      mimeType: asset.mimeType || 'image/jpeg',
      sizeBytes: asset.fileSize,
    });
    setImgUploaded(false);
  };

  const uploadAttachments = async (targetMaterialId: string) => {
    if (pickedDoc && !docUploaded) {
      setUploadLabel(`Uploading ${pickedDoc.name}...`);
      setUploadPct(0);
      const uploaded = await uploadFileToStorage({
        fileUri: pickedDoc.uri,
        originalName: pickedDoc.name,
        mimeType: pickedDoc.mimeType,
        sizeBytes: pickedDoc.sizeBytes,
        scope: 'MATERIAL',
        gradeId,
        subjectId,
        onProgress: (frac) => setUploadPct(Math.round(frac * 100)),
      });
      await contentApi.attachFile(targetMaterialId, {
        storedObjectId: uploaded.objectId,
        titleEn: pickedDoc.name,
        titleTa: pickedDoc.name,
      });
      setDocUploaded(true);
    }
    if (pickedImage && !imgUploaded) {
      setUploadLabel(`Uploading image ${pickedImage.name}...`);
      setUploadPct(0);
      await contentApi.uploadImage(targetMaterialId, pickedImage, (pct) => setUploadPct(pct));
      setImgUploaded(true);
    }
    setUploadPct(null);
    setUploadLabel(null);
  };

  const submitMutation = useMutation({
    mutationFn: async (opts: { submitForApproval: boolean; isPublished: boolean; retryOnly?: boolean }) => {
      if (opts.retryOnly && pendingMaterialId) {
        await uploadAttachments(pendingMaterialId);
        return contentApi.getById(pendingMaterialId);
      }

      const payload = buildMaterialPayload(
        {
          gradeId,
          subjectId,
          unitId,
          chapterId,
          lessonId,
          moduleId,
          topicId,
          category,
          customCategoryName,
          title,
          description,
          marksText,
          resourceFormat,
          videoUrl,
          videoTitle,
          body,
        },
        { submitForApproval: opts.submitForApproval, isPublished: opts.isPublished },
      );

      let materialRecord: LearningMaterial;
      if (editingMaterial) {
        materialRecord = await contentApi.update(editingMaterial.id, payload);
      } else if (pendingMaterialId) {
        materialRecord = await contentApi.update(pendingMaterialId, payload);
      } else {
        materialRecord = await contentApi.create(payload);
        if (materialRecord?.id) {
          setPendingMaterialId(materialRecord.id);
        }
      }

      if (resourceFormat === 'FILE' && materialRecord?.id && (pickedDoc || pickedImage)) {
        await uploadAttachments(materialRecord.id);
      }
      return materialRecord;
    },
    onSuccess: (saved, vars) => {
      invalidateContentQueries();
      if (editingMaterial) {
        setStatusMsg({ ok: true, text: 'Learning material updated successfully.' });
      } else if (vars.isPublished && vars.submitForApproval) {
        setStatusMsg({
          ok: true,
          text:
            mode === 'admin'
              ? 'Learning material published.'
              : 'Learning material submitted successfully.',
        });
      } else {
        setStatusMsg({ ok: true, text: 'Saved as draft.' });
      }
      if (!editingMaterial) {
        resetForm();
      }
      onSaved?.(saved);
    },
    onError: (err: any) => {
      setUploadPct(null);
      setUploadLabel(null);
      const msg = err?.response?.data?.error?.message || err?.message || 'Could not save learning material.';
      setStatusMsg({
        ok: false,
        text: pendingMaterialId
          ? `Material saved, but file upload failed: ${msg}. Tap Retry Upload below.`
          : msg,
      });
    },
  });

  const handleSubmit = (submitForApproval: boolean, isPublished: boolean) => {
    setStatusMsg(null);
    const hasConfiguredUnits = unitOptions.length > 0 || moduleOptions.length > 0;
    const validationError = validateMaterialFormInput({
      gradeId,
      subjectId,
      unitId,
      chapterId,
      lessonId,
      moduleId,
      topicId,
      requireUnit: hasConfiguredUnits,
      category,
      customCategoryName,
      title,
      description,
      marksText,
      resourceFormat,
      videoUrl,
      videoTitle,
      body,
      hasDocument: Boolean(pickedDoc),
      hasImage: Boolean(pickedImage),
      isEditing: Boolean(editingMaterial),
      hasExistingFiles: Boolean(editingMaterial?.files && editingMaterial.files.length > 0),
    });
    if (validationError) {
      setStatusMsg({ ok: false, text: validationError });
      return;
    }
    submitMutation.mutate({ submitForApproval, isPublished });
  };

  const noTeacherAssignments = mode === 'teacher' && gradeOptions.length === 0;
  const videoUrlInvalid = resourceFormat === 'VIDEO' && videoUrl.trim().length > 0 && !isValidHttpsUrl(videoUrl);

  return (
    <AppCard glass>
      <View style={styles.headerRow}>
        <Text style={[typography.h2, { color: palette.textPrimary }]}>
          {editingMaterial ? 'Edit Learning Material' : 'Add Learning Material'}
        </Text>
        {editingMaterial ? <AppBadge label="Editing" inverted /> : null}
      </View>

      {noTeacherAssignments ? (
        <Text style={[typography.body, { color: palette.textSecondary, marginTop: spacing.xs }]}>
          No assigned classes or subjects yet. Contact the administrator.
        </Text>
      ) : (
        <>
          {/* Section 1: Academic Details */}
          <Text style={[typography.caption, styles.sectionTitle, { color: palette.accent }]}>
            1. Academic Details
          </Text>

          <SelectDropdown
            label="Grade / Class *"
            placeholder="Select grade"
            value={gradeId}
            options={gradeOptions}
            disabled={Boolean(editingMaterial)}
            onSelect={(val) => {
              setGradeId(val);
              setSubjectId('');
              resetAcademicChildren();
            }}
          />

          <SelectDropdown
            label="Subject *"
            placeholder={gradeId ? 'Select subject' : 'Select grade first'}
            value={subjectId}
            options={subjectOptions}
            disabled={Boolean(editingMaterial) || !gradeId || subjectOptions.length === 0}
            onSelect={(val) => {
              setSubjectId(val);
              resetAcademicChildren();
            }}
          />

          {unitOptions.length > 0 ? (
            <>
              <SelectDropdown
                label="Unit / Chapter *"
                placeholder="Select unit"
                value={unitId}
                options={unitOptions}
                onSelect={(val) => {
                  setUnitId(val);
                  setChapterId('');
                  setLessonId('');
                }}
              />
              {chapterOptions.length > 0 ? (
                <SelectDropdown
                  label="Chapter (Optional)"
                  placeholder="All chapters in unit"
                  value={chapterId}
                  options={[{ value: '', label: 'All chapters in unit' }, ...chapterOptions]}
                  onSelect={(val) => {
                    setChapterId(val);
                    setLessonId('');
                  }}
                />
              ) : null}
              {lessonOptions.length > 0 ? (
                <SelectDropdown
                  label="Lesson (Optional)"
                  placeholder="Link to specific lesson"
                  value={lessonId}
                  options={[{ value: '', label: 'Not linked to a single lesson' }, ...lessonOptions]}
                  onSelect={setLessonId}
                />
              ) : null}
            </>
          ) : moduleOptions.length > 0 ? (
            <SelectDropdown
              label="Unit / Module *"
              placeholder="Select unit / module"
              value={moduleId}
              options={moduleOptions}
              onSelect={(val) => {
                setModuleId(val);
                setTopicId('');
              }}
            />
          ) : gradeId && subjectId ? (
            <Text style={[typography.caption, { color: palette.textSecondary, marginBottom: spacing.sm }]}>
              No units are configured for this subject yet. You can still publish at the subject level.
            </Text>
          ) : null}

          {topics && topics.length > 0 ? (
            <SelectDropdown
              label="Topic (Optional)"
              placeholder="None (Entire Unit)"
              value={topicId}
              options={topicOptions}
              onSelect={setTopicId}
            />
          ) : null}

          {/* Section 2: Material Information */}
          <Text style={[typography.caption, styles.sectionTitle, { color: palette.accent }]}>
            2. Material Information
          </Text>

          <SelectDropdown
            label="Material Category *"
            value={category}
            options={categoryOptions}
            onSelect={(val) => {
              const next = val as MaterialCategory;
              setCategory(next);
              if (next !== 'OTHER') setCustomCategoryName('');
            }}
          />

          {category === 'OTHER' ? (
            <AppInput
              label="Specify Material Type *"
              placeholder="e.g. Revision Guide, Diagram Collection"
              value={customCategoryName}
              onChangeText={setCustomCategoryName}
            />
          ) : null}

          <AppInput
            label="Material Title *"
            placeholder="e.g. Unit 06 – Important Notes / அலகு 06"
            value={title}
            onChangeText={setTitle}
          />

          <AppInput
            label="Description *"
            placeholder="Describe what students will learn or find in this material"
            value={description}
            onChangeText={setDescription}
            multiline
          />

          <AppInput
            label="Marks (Optional)"
            placeholder="e.g. 25"
            value={marksText}
            onChangeText={setMarksText}
            keyboardType="decimal-pad"
          />

          {/* Section 3: Resource Format */}
          <Text style={[typography.caption, styles.sectionTitle, { color: palette.accent }]}>
            3. Resource Format
          </Text>

          <View style={styles.formatRow}>
            {FORMAT_CARDS.map((card) => {
              const active = resourceFormat === card.key;
              return (
                <Pressable
                  key={card.key}
                  onPress={() => setResourceFormat(card.key)}
                  style={[
                    styles.formatCard,
                    {
                      backgroundColor: active ? palette.accentSoft : palette.surface,
                      borderColor: active ? palette.accent : palette.border,
                    },
                  ]}
                >
                  <AppIcon
                    name={card.icon}
                    size={20}
                    color={active ? palette.accent : palette.textSecondary}
                  />
                  <Text
                    style={[
                      typography.caption,
                      {
                        color: active ? palette.accent : palette.textPrimary,
                        fontWeight: active ? '700' : '600',
                        marginTop: 6,
                        textAlign: 'center',
                      },
                    ]}
                    numberOfLines={1}
                  >
                    {card.title}
                  </Text>
                  <Text
                    style={[typography.caption, { color: palette.textSecondary, fontSize: 10, textAlign: 'center' }]}
                    numberOfLines={1}
                  >
                    {card.subtitle}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {resourceFormat === 'VIDEO' ? (
            <View style={styles.formatBody}>
              <AppInput
                label="Video URL (HTTPS) *"
                placeholder="https://www.youtube.com/watch?v=..."
                value={videoUrl}
                onChangeText={setVideoUrl}
                autoCapitalize="none"
                keyboardType="url"
              />
              {videoUrlInvalid ? (
                <Text style={[typography.caption, { color: palette.danger, marginBottom: spacing.xs }]}>
                  Video URL must start with https:// and be valid.
                </Text>
              ) : null}
              <AppInput
                label="Video Title (Optional)"
                placeholder="Defaults to material title"
                value={videoTitle}
                onChangeText={setVideoTitle}
              />
            </View>
          ) : null}

          {resourceFormat === 'FILE' ? (
            <View style={styles.formatBody}>
              <AppButton
                title={
                  pickedDoc
                    ? `Document: ${pickedDoc.name}`
                    : 'Pick Document / Video (PDF, Word, PPT, MP4)'
                }
                variant="outline"
                onPress={handlePickDocument}
                style={{ marginBottom: spacing.xs }}
              />
              {pickedDoc ? (
                <Text style={[typography.caption, { color: palette.textSecondary, marginBottom: spacing.xs }]}>
                  {pickedDoc.name} · {formatFileSize(pickedDoc.sizeBytes)}
                  {docUploaded ? ' · Uploaded ✓' : ' · Backblaze B2 / R2'}
                </Text>
              ) : null}

              <AppButton
                title={
                  pickedImage ? `Image: ${pickedImage.name}` : 'Pick Image / Diagram (Cloudinary)'
                }
                variant="outline"
                onPress={handlePickImage}
                style={{ marginBottom: spacing.xs }}
              />
              {pickedImage ? (
                <View style={styles.imagePreviewRow}>
                  <Image source={{ uri: pickedImage.uri }} style={styles.thumb} />
                  <View style={{ flex: 1 }}>
                    <Text style={[typography.caption, { color: palette.textPrimary }]} numberOfLines={1}>
                      {pickedImage.name}
                    </Text>
                    <Text style={[typography.caption, { color: palette.textSecondary }]}>
                      {pickedImage.sizeBytes ? `${formatFileSize(pickedImage.sizeBytes)} · ` : ''}
                      {imgUploaded ? 'Uploaded ✓' : 'Cloudinary lessons/resources'}
                    </Text>
                  </View>
                </View>
              ) : null}

              {editingMaterial?.files && editingMaterial.files.length > 0 ? (
                <Text style={[typography.caption, { color: palette.textSecondary, marginTop: 4 }]}>
                  Existing attachments: {editingMaterial.files.length} file(s)
                </Text>
              ) : null}

              {uploadPct != null ? (
                <View style={{ marginTop: spacing.xs }}>
                  <Text style={[typography.caption, { color: palette.accent, marginBottom: 4 }]}>
                    {uploadLabel || 'Uploading...'} {uploadPct}%
                  </Text>
                  <View style={[styles.progressTrack, { backgroundColor: palette.border }]}>
                    <View
                      style={[
                        styles.progressFill,
                        { backgroundColor: palette.accent, width: `${Math.min(100, Math.max(0, uploadPct))}%` },
                      ]}
                    />
                  </View>
                </View>
              ) : null}
            </View>
          ) : null}

          {resourceFormat === 'WRITTEN' ? (
            <View style={styles.formatBody}>
              <AppInput
                label="Written Content (Tamil / English / Math / Science) *"
                placeholder="Write structured notes, formulas, worked examples..."
                value={body}
                onChangeText={setBody}
                multiline
              />
              <AppButton
                title={showPreview ? 'Hide Preview' : 'Preview Math/Science Formatting'}
                variant="outline"
                onPress={() => setShowPreview((p) => !p)}
                style={{ marginBottom: spacing.xs }}
              />
              {showPreview && body.trim() ? (
                <View
                  style={[
                    styles.previewBox,
                    { backgroundColor: palette.surface, borderColor: palette.border },
                  ]}
                >
                  <RichContentRenderer sectionType="EXPLANATION" content={body} />
                </View>
              ) : null}
            </View>
          ) : null}

          {statusMsg ? (
            <Text
              style={[
                typography.caption,
                {
                  color: statusMsg.ok ? palette.success : palette.danger,
                  marginTop: spacing.xs,
                  marginBottom: spacing.xs,
                },
              ]}
            >
              {statusMsg.text}
            </Text>
          ) : null}

          {pendingMaterialId && !editingMaterial && resourceFormat === 'FILE' && ((pickedDoc && !docUploaded) || (pickedImage && !imgUploaded)) ? (
            <AppButton
              title="Retry Upload"
              onPress={() => submitMutation.mutate({ submitForApproval: true, isPublished: true, retryOnly: true })}
              loading={submitMutation.isPending}
              style={{ marginTop: spacing.xs }}
            />
          ) : editingMaterial ? (
            <View style={styles.btnRow}>
              <AppButton
                title="Save Changes"
                onPress={() => handleSubmit(true, editingMaterial.isPublished ?? true)}
                loading={submitMutation.isPending}
                style={{ flex: 1 }}
              />
              <AppButton
                title="Cancel Edit"
                variant="outline"
                onPress={() => {
                  resetForm();
                  onCancelEdit?.();
                }}
              />
            </View>
          ) : (
            <View style={styles.btnRow}>
              <AppButton
                title={mode === 'admin' ? 'Publish' : 'Publish / Submit'}
                onPress={() => handleSubmit(true, true)}
                loading={submitMutation.isPending}
                style={{ flex: 1 }}
              />
              <AppButton
                title="Save as Draft"
                variant="outline"
                onPress={() => handleSubmit(false, false)}
                disabled={submitMutation.isPending}
              />
            </View>
          )}
        </>
      )}
    </AppCard>
  );
};

const styles = StyleSheet.create({
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: spacing.xs },
  sectionTitle: { fontWeight: '700', marginTop: spacing.sm, marginBottom: spacing.xs },
  formatRow: { flexDirection: 'row', gap: 8, marginBottom: spacing.sm },
  formatCard: {
    flex: 1,
    paddingVertical: spacing.sm,
    paddingHorizontal: 6,
    borderRadius: radii.md,
    borderWidth: 1.2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  formatBody: { marginBottom: spacing.xs },
  imagePreviewRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: spacing.xs },
  thumb: { width: 48, height: 48, borderRadius: radii.sm },
  progressTrack: { height: 6, borderRadius: 3, overflow: 'hidden' },
  progressFill: { height: 6, borderRadius: 3 },
  previewBox: { padding: spacing.sm, borderRadius: radii.md, borderWidth: 1, marginBottom: spacing.xs },
  btnRow: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.sm },
});
