import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Image, Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import Svg, { Defs, LinearGradient, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import { useTheme } from '../../theme/ThemeContext';
import { radii, spacing, typography } from '../../theme/tokens';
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
import { RichContentRenderer } from '../../components/lesson/RichContentRenderer';
import {
  formatFileSize,
  getMaterialCategoryLabel,
  MATERIAL_CATEGORY_OPTIONS,
} from '../../components/content/materialFormUtils';
import { academicsApi, contentApi, lessonsApi } from '../../api/endpoints';
import { usePreferencesStore } from '../../store/preferencesStore';
import { pickLocalized } from '../../i18n';
import { LearningMaterial, MaterialCategory, MaterialFile } from '../../types/domain';
import {
  downloadMaterialFile,
  downloadMaterialPdf,
  downloadRemoteUrlToPhone,
  getLocalMaterialFilePath,
  getLocalPdfPath,
  isMaterialFileDownloaded,
  isPdfDownloaded,
  saveOrShareLocalFile,
} from '../../utils/fileManager';
import {
  FileActionIcons,
  isImageFile,
  isInAppViewableFile,
  isPdfFile,
} from '../../components/media/FileActionIcons';
import { getMaterialStudyStatus, isInlineImageFile } from '../../utils/videoHelpers';

export const LearningHubScreen: React.FC<{ navigation: any; route?: { params?: { initialSubjectCode?: string } } }> = ({
  navigation,
  route,
}) => {
  const { t } = useTranslation();
  const { palette } = useTheme();
  const lang = usePreferencesStore((s) => s.language);

  const [subjectCode, setSubjectCode] = useState<string>(route?.params?.initialSubjectCode || '');
  const [selectedUnitId, setSelectedUnitId] = useState<string | undefined>(undefined);
  const [selectedModuleId, setSelectedModuleId] = useState<string | undefined>(undefined);
  const [selectedTopicId, setSelectedTopicId] = useState<string | undefined>(undefined);
  const [selectedCategory, setSelectedCategory] = useState<MaterialCategory | undefined>(undefined);
  const [search, setSearch] = useState('');

  useEffect(() => {
    if (route?.params?.initialSubjectCode) {
      setSubjectCode(route.params.initialSubjectCode);
      setSelectedUnitId(undefined);
      setSelectedModuleId(undefined);
      setSelectedTopicId(undefined);
      setSelectedCategory(undefined);
    }
  }, [route?.params?.initialSubjectCode]);

  const { data: subjects } = useQuery({ queryKey: ['subjects'], queryFn: () => academicsApi.getSubjects() });
  const activeSubject =
    (subjectCode
      ? subjects?.find(
          (s) => s.code === subjectCode || s.code.toUpperCase().startsWith(subjectCode.toUpperCase()),
        )
      : undefined) ?? subjects?.[0];

  const { data: learningTree } = useQuery({
    queryKey: ['learning-tree', activeSubject?.id],
    enabled: Boolean(activeSubject?.id),
    queryFn: () => academicsApi.getLearningTree({ subjectId: activeSubject!.id }),
  });

  const { data: lessonHierarchy } = useQuery({
    queryKey: ['lesson-hierarchy', activeSubject?.id],
    enabled: Boolean(activeSubject?.id),
    queryFn: () => lessonsApi.getHierarchy({ subjectId: activeSubject!.id }),
  });

  const { data: recommendations } = useQuery({
    queryKey: ['lesson-recommendations'],
    queryFn: () => lessonsApi.getRecommendations(),
  });

  const units = useMemo(() => {
    if (!Array.isArray(lessonHierarchy)) return [];
    const list: Array<{ id: string; titleEn: string; titleTa: string }> = [];
    for (const syl of lessonHierarchy) {
      for (const u of syl.units ?? []) {
        list.push({ id: u.id, titleEn: u.titleEn, titleTa: u.titleTa });
      }
    }
    return list;
  }, [lessonHierarchy]);

  const modules = learningTree?.[0]?.modules ?? [];
  const activeModule = modules.find((m) => m.id === selectedModuleId);
  const topics = activeModule ? activeModule.topics : learningTree?.[0]?.ungroupedTopics ?? [];

  const trimmedSearch = search.trim();
  const isCrossSearch = trimmedSearch.length >= 2;

  const { data: searchResults, isLoading: searchLoading } = useQuery({
    queryKey: ['content-search', activeSubject?.id, trimmedSearch],
    enabled: Boolean(activeSubject?.id) && isCrossSearch,
    queryFn: () => contentApi.search({ q: trimmedSearch, subjectId: activeSubject?.id }),
  });

  const { data: listMaterials, isLoading: listLoading, isError, refetch } = useQuery({
    queryKey: ['learning-materials', activeSubject?.id, selectedUnitId, selectedModuleId, selectedTopicId, selectedCategory],
    enabled: Boolean(activeSubject?.id) && !isCrossSearch,
    queryFn: () =>
      contentApi.list({
        subjectId: activeSubject!.id,
        unitId: selectedUnitId,
        moduleId: selectedModuleId,
        topicId: selectedTopicId,
        category: selectedCategory,
      }),
  });

  const materials = isCrossSearch ? searchResults?.materials : listMaterials;
  const isLoading = isCrossSearch ? searchLoading : listLoading;

  const isScience = activeSubject?.code?.toUpperCase().startsWith('SCI') ?? false;
  const bannerTheme = isScience ? palette.scienceHero : palette.mathHero;
  const bannerGradId = `learnHeroGrad-${isScience ? 'sci' : 'math'}-${palette.name}`;
  const bannerSpotId = `learnHeroSpot-${isScience ? 'sci' : 'math'}-${palette.name}`;

  return (
    <ScreenContainer>
      <Text style={[typography.h1, { color: palette.textPrimary }]}>{t('nav.learn')}</Text>

      {/* Subject Switch (Dynamic Registered Subjects) */}
      {subjects && subjects.length >= 2 && subjects.length <= 4 ? (
        <SegmentedTabs
          options={subjects.map((sub) => ({
            key: sub.code,
            label: pickLocalized(lang, sub.nameEn, sub.nameTa),
          }))}
          activeKey={activeSubject?.code ?? subjectCode}
          onSelect={(code) => {
            setSubjectCode(code);
            setSelectedUnitId(undefined);
            setSelectedModuleId(undefined);
            setSelectedTopicId(undefined);
            setSelectedCategory(undefined);
          }}
        />
      ) : (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipsRow}>
          {subjects?.map((sub) => {
            const active = sub.id === activeSubject?.id;
            return (
              <Pressable
                key={sub.id}
                onPress={() => {
                  setSubjectCode(sub.code);
                  setSelectedUnitId(undefined);
                  setSelectedModuleId(undefined);
                  setSelectedTopicId(undefined);
                  setSelectedCategory(undefined);
                }}
                style={[
                  styles.chip,
                  {
                    backgroundColor: active ? palette.accent : palette.surface,
                    borderColor: palette.borderStrong,
                  },
                ]}
              >
                <Text style={[typography.bodyMedium, { color: active ? palette.accentText : palette.textPrimary }]}>
                  {pickLocalized(lang, sub.nameEn, sub.nameTa)}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      )}

      {/* Theme-Adaptive Subject Hero Banner */}
      {activeSubject ? (
        <View style={[styles.heroBanner, { borderColor: bannerTheme.borderColor, backgroundColor: bannerTheme.gradMid }]}>
          <View pointerEvents="none" style={StyleSheet.absoluteFill}>
            <Svg width="100%" height="100%" viewBox="0 0 360 92" preserveAspectRatio="xMidYMid slice">
              <Defs>
                <LinearGradient id={bannerGradId} x1="0" y1="0" x2="1" y2="1">
                  <Stop offset="0" stopColor={bannerTheme.gradStart} stopOpacity="1" />
                  <Stop offset="0.55" stopColor={bannerTheme.gradMid} stopOpacity="1" />
                  <Stop offset="1" stopColor={bannerTheme.gradEnd} stopOpacity="1" />
                </LinearGradient>
                <RadialGradient id={bannerSpotId} cx="88%" cy="25%" r="60%">
                  <Stop offset="0" stopColor={bannerTheme.spotlight} stopOpacity={bannerTheme.spotlightOpacity} />
                  <Stop offset="1" stopColor={bannerTheme.spotlight} stopOpacity="0" />
                </RadialGradient>
              </Defs>
              <Rect x="0" y="0" width="360" height="92" fill={`url(#${bannerGradId})`} />
              <Rect x="0" y="0" width="360" height="92" fill={`url(#${bannerSpotId})`} />
              <Path
                d="M190 92 C 235 42, 290 88, 360 32"
                stroke={bannerTheme.meshStroke}
                strokeWidth="1.2"
                fill="none"
              />
            </Svg>
          </View>
          <View pointerEvents="none" style={[styles.heroSpecular, { backgroundColor: bannerTheme.specularColor }]} />
          <View style={styles.heroBannerContent}>
            <View style={{ flex: 1 }}>
              <Text style={[typography.h3, { color: bannerTheme.textColor, fontWeight: '800' }]}>
                {pickLocalized(lang, activeSubject.nameEn, activeSubject.nameTa)}
              </Text>
              <Text style={[typography.caption, { color: bannerTheme.subtextColor, marginTop: 2 }]} numberOfLines={1}>
                {pickLocalized(lang, activeSubject.descriptionEn, activeSubject.descriptionTa) ||
                  (isScience ? 'Grades 6 – 11 Curriculum & Practical' : 'Grades 1 – 11 & GCE A/L')}
              </Text>
            </View>
            <View style={[styles.heroCountPill, { backgroundColor: bannerTheme.tagBg }]}>
              <Text style={[typography.overline, { color: bannerTheme.tagText }]}>
                {materials ? `${materials.length} ITEMS` : isScience ? 'G6–11' : 'G1–11'}
              </Text>
            </View>
          </View>
        </View>
      ) : null}

      <AppInput leftIcon="search" placeholder={t('common.search')} value={search} onChangeText={setSearch} />

      {/* Transparent Rule-Based Learning Recommendations */}
      {!isCrossSearch && Array.isArray(recommendations) && recommendations.length > 0 ? (
        <AppCard glass>
          <Text style={[typography.h3, { color: palette.textPrimary, marginBottom: 6 }]}>
            Recommended for You
          </Text>
          {recommendations.slice(0, 3).map((rec: any, idx: number) => (
            <Pressable
              key={`${rec.type}-${rec.targetId}-${idx}`}
              onPress={() =>
                rec.targetType === 'LESSON'
                  ? navigation.navigate('LessonDetail', { lessonId: rec.targetId })
                  : navigation.navigate('Assignments')
              }
              style={{
                paddingVertical: 6,
                borderTopWidth: idx === 0 ? 0 : 1,
                borderTopColor: palette.border,
              }}
            >
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                <Text style={[typography.bodyMedium, { color: palette.textPrimary, flex: 1 }]} numberOfLines={1}>
                  {pickLocalized(lang, rec.titleEn, rec.titleTa)}
                </Text>
                <AppBadge label={rec.type.replace(/_/g, ' ')} />
              </View>
              <Text style={[typography.caption, { color: palette.textSecondary }]} numberOfLines={2}>
                {rec.reason}
              </Text>
            </Pressable>
          ))}
        </AppCard>
      ) : null}

      {/* Structured Lessons Browser (Syllabus → Unit → Chapter → Lesson) */}
      {!isCrossSearch && Array.isArray(lessonHierarchy) && lessonHierarchy.length > 0 ? (
        <AppCard>
          <Text style={[typography.h3, { color: palette.textPrimary, marginBottom: 6 }]}>
            Structured Lessons
          </Text>
          {lessonHierarchy.map((syl: any) => (
            <View key={syl.id} style={{ gap: 6 }}>
              {syl.units?.map((unit: any) => (
                <View key={unit.id} style={{ gap: 4 }}>
                  <Text style={[typography.caption, { color: palette.accent, fontWeight: '700' }]}>
                    {pickLocalized(lang, unit.titleEn, unit.titleTa)}
                  </Text>
                  {unit.chapters?.map((ch: any) =>
                    ch.lessons?.length ? (
                      <View key={ch.id} style={{ gap: 4, paddingLeft: 8 }}>
                        <Text style={[typography.caption, { color: palette.textSecondary, fontWeight: '600' }]}>
                          {pickLocalized(lang, ch.titleEn, ch.titleTa)}
                        </Text>
                        {ch.lessons.map((les: any) => (
                          <Pressable
                            key={les.id}
                            onPress={() => navigation.navigate('LessonDetail', { lessonId: les.id })}
                            style={{
                              paddingVertical: 8,
                              paddingHorizontal: 10,
                              borderWidth: 1,
                              borderColor: palette.border,
                              borderRadius: radii.sm,
                              flexDirection: 'row',
                              justifyContent: 'space-between',
                              alignItems: 'center',
                              gap: 8,
                            }}
                          >
                            <Text style={[typography.bodyMedium, { color: palette.textPrimary, flex: 1 }]} numberOfLines={1}>
                              {pickLocalized(lang, les.titleEn, les.titleTa)}
                            </Text>
                            <AppBadge label={`${les.estimatedMinutes}m`} />
                          </Pressable>
                        ))}
                      </View>
                    ) : null,
                  )}
                </View>
              ))}
            </View>
          ))}
        </AppCard>
      ) : null}

      {/* Unit Filter Chips (Grade → Subject → Unit → Materials) */}
      {!isCrossSearch && units.length > 0 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipsRow}>
          <Pressable
            onPress={() => setSelectedUnitId(undefined)}
            style={[
              styles.chip,
              {
                backgroundColor: !selectedUnitId ? palette.accent : palette.surface,
                borderColor: !selectedUnitId ? palette.accent : palette.border,
              },
            ]}
          >
            <Text style={[typography.caption, { color: !selectedUnitId ? palette.accentText : palette.textPrimary }]}>
              All Units
            </Text>
          </Pressable>
          {units.map((u) => {
            const active = selectedUnitId === u.id;
            return (
              <Pressable
                key={u.id}
                onPress={() => setSelectedUnitId(u.id)}
                style={[
                  styles.chip,
                  {
                    backgroundColor: active ? palette.accent : palette.surface,
                    borderColor: active ? palette.accent : palette.border,
                  },
                ]}
              >
                <Text style={[typography.caption, { color: active ? palette.accentText : palette.textPrimary }]}>
                  {pickLocalized(lang, u.titleEn, u.titleTa)}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      ) : null}

      {/* Module Filter Chips (Subject → Grade → Module → Topic) */}
      {!isCrossSearch && modules.length > 0 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipsRow}>
          <Pressable
            onPress={() => {
              setSelectedModuleId(undefined);
              setSelectedTopicId(undefined);
            }}
            style={[
              styles.chip,
              {
                backgroundColor: !selectedModuleId ? palette.accent : palette.surface,
                borderColor: palette.border,
              },
            ]}
          >
            <Text style={[typography.caption, { color: !selectedModuleId ? palette.accentText : palette.textPrimary }]}>
              All Modules
            </Text>
          </Pressable>
          {modules.map((mod) => {
            const active = selectedModuleId === mod.id;
            return (
              <Pressable
                key={mod.id}
                onPress={() => {
                  setSelectedModuleId(mod.id);
                  setSelectedTopicId(undefined);
                }}
                style={[
                  styles.chip,
                  {
                    backgroundColor: active ? palette.accent : palette.surface,
                    borderColor: palette.border,
                  },
                ]}
              >
                <Text style={[typography.caption, { color: active ? palette.accentText : palette.textPrimary }]}>
                  {pickLocalized(lang, mod.titleEn, mod.titleTa)}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      ) : null}

      {/* Topic Filter Chips */}
      {!isCrossSearch && topics.length > 0 && selectedModuleId ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipsRow}>
          <Pressable
            onPress={() => setSelectedTopicId(undefined)}
            style={[
              styles.chip,
              {
                backgroundColor: !selectedTopicId ? palette.accent : palette.surface,
                borderColor: palette.border,
              },
            ]}
          >
            <Text style={[typography.caption, { color: !selectedTopicId ? palette.accentText : palette.textPrimary }]}>
              All Topics
            </Text>
          </Pressable>
          {topics.map((tp) => {
            const active = selectedTopicId === tp.id;
            return (
              <Pressable
                key={tp.id}
                onPress={() => setSelectedTopicId(tp.id)}
                style={[
                  styles.chip,
                  {
                    backgroundColor: active ? palette.accent : palette.surface,
                    borderColor: palette.border,
                  },
                ]}
              >
                <Text style={[typography.caption, { color: active ? palette.accentText : palette.textPrimary }]}>
                  {pickLocalized(lang, tp.titleEn, tp.titleTa)}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      ) : null}

      {/* Category Filter Chips (5 Unified Categories) */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipsRow}>
        <Pressable
          onPress={() => setSelectedCategory(undefined)}
          style={[
            styles.chip,
            {
              backgroundColor: !selectedCategory ? palette.accent : palette.surface,
              borderColor: !selectedCategory ? palette.accent : palette.border,
            },
          ]}
        >
          <Text style={[typography.caption, { color: !selectedCategory ? palette.accentText : palette.textPrimary }]}>
            {t('common.all')}
          </Text>
        </Pressable>
        {MATERIAL_CATEGORY_OPTIONS.map((opt) => {
          const active = selectedCategory === opt.value;
          return (
            <Pressable
              key={opt.value}
              onPress={() => setSelectedCategory(opt.value)}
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
      </ScrollView>

      {isLoading ? (
        <>
          <SkeletonCard />
          <SkeletonCard />
          <SkeletonCard />
        </>
      ) : null}
      {isError ? <StateNotice title={t('common.errorGeneric')} actionLabel={t('common.retry')} onAction={refetch} isError /> : null}
      {materials && materials.length === 0 ? <StateNotice title={t('common.noData')} /> : null}

      {materials?.map((mat: LearningMaterial) => {
        const studyStatus = getMaterialStudyStatus(mat.views);
        const catLabel = getMaterialCategoryLabel(mat.category, mat.customCategoryName);
        const breadcrumb = [
          mat.unit ? pickLocalized(lang, mat.unit.titleEn, mat.unit.titleTa) : null,
          mat.module && !mat.unit ? pickLocalized(lang, mat.module.titleEn, mat.module.titleTa) : null,
          mat.topic ? pickLocalized(lang, mat.topic.titleEn, mat.topic.titleTa) : null,
        ]
          .filter(Boolean)
          .join(' · ');
        const fileCount = mat.files?.length ?? 0;
        const hasVideo = mat.resourceFormat === 'VIDEO' || mat.files?.some((f) => f.fileType === 'VIDEO_LINK');

        return (
          <AppCard glass key={mat.id} onPress={() => navigation.navigate('MaterialDetail', { materialId: mat.id })}>
            <View style={styles.metaWrap}>
              <AppBadge label={catLabel} />
              {mat.resourceFormat ? <AppBadge label={mat.resourceFormat} /> : null}
              {mat.marks != null ? <AppBadge label={`${mat.marks} marks`} /> : null}
              {studyStatus === 'COMPLETED' ? <AppBadge label="Completed ✓" inverted /> : null}
              {studyStatus === 'VIEWED' ? <AppBadge label="Viewed" /> : null}
              {mat.bookmarks && mat.bookmarks.length > 0 ? <AppBadge label={t('common.bookmarked')} inverted /> : null}
            </View>
            <Text style={[typography.h3, { color: palette.textPrimary, marginTop: 8 }]}>
              {pickLocalized(lang, mat.titleEn, mat.titleTa)}
            </Text>
            {breadcrumb ? (
              <Text style={[typography.caption, { color: palette.accent, marginTop: 2 }]}>
                {breadcrumb}
              </Text>
            ) : null}
            {mat.descriptionEn || mat.descriptionTa ? (
              <Text style={[typography.body, { color: palette.textSecondary, marginTop: 6 }]} numberOfLines={2}>
                {pickLocalized(lang, mat.descriptionEn ?? '', mat.descriptionTa ?? '')}
              </Text>
            ) : null}
            {fileCount > 0 || hasVideo ? (
              <Text style={[typography.caption, { color: palette.textSecondary, marginTop: 6 }]}>
                {hasVideo ? 'Includes video' : ''}
                {hasVideo && fileCount > 0 ? ' · ' : ''}
                {fileCount > 0 ? `${fileCount} attachment(s)` : ''}
              </Text>
            ) : null}
          </AppCard>
        );
      })}
    </ScreenContainer>
  );
};

export const MaterialDetailScreen: React.FC<{ navigation: any; route: { params: { materialId: string } } }> = ({
  navigation,
  route,
}) => {
  const { t } = useTranslation();
  const { palette } = useTheme();
  const lang = usePreferencesStore((s) => s.language);
  const qc = useQueryClient();
  const { materialId } = route.params;
  const viewedIdRef = useRef<string | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [downloadPct, setDownloadPct] = useState<Record<string, number>>({});
  const [fileError, setFileError] = useState<string | null>(null);

  const { data: material, isLoading, isError, refetch } = useQuery({
    queryKey: ['material-detail', materialId],
    queryFn: () => contentApi.getById(materialId),
  });

  useEffect(() => {
    if (!material?.id || viewedIdRef.current === material.id) return;
    viewedIdRef.current = material.id;
    contentApi
      .recordView(material.id)
      .then(() => {
        qc.invalidateQueries({ queryKey: ['learning-materials'] });
      })
      .catch(() => {
        // Non-blocking view telemetry.
      });
  }, [material?.id, qc]);

  const isBookmarked = Boolean(material?.bookmarks && material.bookmarks.length > 0);
  const studyStatus = getMaterialStudyStatus(material?.views);

  const toggleBookmark = useMutation({
    mutationFn: () => (isBookmarked ? contentApi.removeBookmark(materialId) : contentApi.addBookmark(materialId)),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['material-detail', materialId] });
      qc.invalidateQueries({ queryKey: ['learning-materials'] });
      qc.invalidateQueries({ queryKey: ['bookmarks'] });
    },
  });

  const markCompletedMutation = useMutation({
    mutationFn: () => contentApi.recordView(materialId, true),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['material-detail', materialId] });
      qc.invalidateQueries({ queryKey: ['learning-materials'] });
    },
  });

  const [viewingId, setViewingId] = useState<string | null>(null);
  const [fileSuccess, setFileSuccess] = useState<string | null>(null);

  const handleViewFile = async (f: MaterialFile) => {
    setFileError(null);
    setFileSuccess(null);
    setViewingId(f.id);
    try {
      const title = pickLocalized(lang, f.titleEn, f.titleTa);
      if (isPdfFile({ fileType: f.fileType, mimeType: f.mimeType, fileName: f.originalName })) {
        const exists = await isPdfDownloaded(f.id);
        const localPath = exists
          ? getLocalPdfPath(f.id)
          : await downloadMaterialPdf(materialId, f.id, (frac) =>
              setDownloadPct((p) => ({ ...p, [f.id]: Math.round(frac * 100) })),
            );
        navigation.navigate('PdfViewer', { filePath: localPath, title });
        return;
      }

      if (isImageFile({ fileType: f.fileType, mimeType: f.mimeType, fileName: f.originalName })) {
        if (f.externalUrl) {
          navigation.navigate('ImageViewer', {
            uri: f.externalUrl,
            title,
            fileName: f.originalName,
            mimeType: f.mimeType,
          });
          return;
        }
        const exists = await isMaterialFileDownloaded(f.id, f.originalName, f.mimeType);
        const localPath = exists
          ? getLocalMaterialFilePath(f.id, f.originalName, f.mimeType)
          : (
              await downloadMaterialFile({
                materialId,
                fileId: f.id,
                originalName: f.originalName,
                mimeType: f.mimeType,
                onProgress: (frac) => setDownloadPct((p) => ({ ...p, [f.id]: Math.round(frac * 100) })),
              })
            ).uri;
        navigation.navigate('ImageViewer', {
          uri: localPath,
          title,
          fileName: f.originalName,
          mimeType: f.mimeType,
        });
      }
    } catch (err: any) {
      setFileError(err?.message || 'Unable to open preview. Please check your connection and try again.');
    } finally {
      setViewingId(null);
    }
  };

  const handleDownloadFile = async (f: MaterialFile) => {
    setFileError(null);
    setFileSuccess(null);
    setDownloadingId(f.id);
    try {
      const displayName = pickLocalized(lang, f.titleEn, f.titleTa);
      if (f.externalUrl && isImageFile({ fileType: f.fileType, mimeType: f.mimeType, fileName: f.originalName })) {
        await downloadRemoteUrlToPhone({
          url: f.externalUrl,
          cacheKey: `mat-img-${f.id}`,
          fileName: f.originalName || `${f.id}.jpg`,
          mimeType: f.mimeType || 'image/jpeg',
        });
        setFileSuccess(`Downloaded ${displayName} successfully.`);
        return;
      }

      const exists = await isMaterialFileDownloaded(f.id, f.originalName, f.mimeType);
      if (exists) {
        const localPath = getLocalMaterialFilePath(f.id, f.originalName, f.mimeType);
        setFileSuccess(`${displayName} is ready on your device.`);
        await saveOrShareLocalFile(localPath, f.mimeType);
        return;
      }

      const downloaded = await downloadMaterialFile({
        materialId,
        fileId: f.id,
        originalName: f.originalName,
        mimeType: f.mimeType,
        onProgress: (frac) => setDownloadPct((p) => ({ ...p, [f.id]: Math.round(frac * 100) })),
      });
      setFileSuccess(`Downloaded ${displayName} successfully.`);
      await saveOrShareLocalFile(downloaded.uri, downloaded.mimeType);
    } catch (err: any) {
      setFileError(err?.message || 'Download failed. Please check your connection and tap again to retry.');
    } finally {
      setDownloadingId(null);
    }
  };

  if (isLoading) return <ScreenContainer><StateNotice title={t('common.loading')} /></ScreenContainer>;
  if (isError || !material) {
    return (
      <ScreenContainer>
        <StateNotice title={t('common.errorGeneric')} actionLabel={t('common.retry')} onAction={refetch} isError />
      </ScreenContainer>
    );
  }

  const catLabel = getMaterialCategoryLabel(material.category, material.customCategoryName);
  const breadcrumb = [
    material.grade ? pickLocalized(lang, material.grade.nameEn, material.grade.nameTa) : null,
    material.subject ? pickLocalized(lang, material.subject.nameEn, material.subject.nameTa) : null,
    material.unit ? pickLocalized(lang, material.unit.titleEn, material.unit.titleTa) : null,
    material.chapter ? pickLocalized(lang, material.chapter.titleEn, material.chapter.titleTa) : null,
    material.topic ? pickLocalized(lang, material.topic.titleEn, material.topic.titleTa) : null,
  ]
    .filter(Boolean)
    .join(' · ');
  const descriptionText = pickLocalized(lang, material.descriptionEn ?? '', material.descriptionTa ?? '');
  const bodyText = pickLocalized(lang, material.bodyEn ?? '', material.bodyTa ?? '');

  return (
    <ScreenContainer>
      <View style={styles.metaRow}>
        <View style={[styles.metaWrap, { flex: 1 }]}>
          <AppBadge label={catLabel} inverted />
          {material.resourceFormat ? <AppBadge label={material.resourceFormat} /> : null}
          {material.marks != null ? <AppBadge label={`${material.marks} marks`} /> : null}
        </View>
        <AppButton
          title={isBookmarked ? t('common.bookmarked') : t('common.bookmark')}
          onPress={() => toggleBookmark.mutate()}
          variant="outline"
          loading={toggleBookmark.isPending}
        />
      </View>

      <Text style={[typography.h1, { color: palette.textPrimary }]}>
        {pickLocalized(lang, material.titleEn, material.titleTa)}
      </Text>
      {breadcrumb ? (
        <Text style={[typography.caption, { color: palette.accent }]}>{breadcrumb}</Text>
      ) : null}
      {material.createdBy?.fullName ? (
        <Text style={[typography.caption, { color: palette.textSecondary }]}>
          By {material.createdBy.fullName}
        </Text>
      ) : null}

      {material.lesson?.id ? (
        <AppButton
          title={`Open Linked Lesson: ${pickLocalized(lang, material.lesson.titleEn, material.lesson.titleTa)} →`}
          variant="outline"
          onPress={() => navigation.navigate('LessonDetail', { lessonId: material.lesson!.id })}
        />
      ) : null}

      <AppCard>
        {descriptionText ? (
          <Text style={[typography.bodyMedium, { color: palette.textSecondary, marginBottom: bodyText ? spacing.sm : 0 }]}>
            {descriptionText}
          </Text>
        ) : null}
        {bodyText ? (
          <RichContentRenderer sectionType="EXPLANATION" content={bodyText} />
        ) : null}
        {!descriptionText && !bodyText ? (
          <Text style={[typography.body, { color: palette.textSecondary }]}>
            See the attached learning resources below.
          </Text>
        ) : null}
      </AppCard>

      {fileError ? <StateNotice title={fileError} isError /> : null}
      {fileSuccess ? (
        <Text style={[typography.caption, { color: palette.success, fontWeight: '600', textAlign: 'center' }]}>
          {fileSuccess}
        </Text>
      ) : null}

      {material.files?.map((f) => {
        const pct = downloadPct[f.id];
        const sizeLabel = formatFileSize(f.sizeBytes);
        const inlineImage = isInlineImageFile(f);
        const canViewInApp = isInAppViewableFile({
          fileType: f.fileType,
          mimeType: f.mimeType,
          fileName: f.originalName,
        });
        return (
          <AppCard glass key={f.id}>
            <View style={styles.metaRow}>
              <View style={{ flex: 1 }}>
                <Text style={[typography.h3, { color: palette.textPrimary }]}>
                  {pickLocalized(lang, f.titleEn, f.titleTa)}
                </Text>
                <Text style={[typography.caption, { color: palette.textSecondary }]}>
                  {f.fileType}
                  {sizeLabel ? ` · ${sizeLabel}` : ''}
                  {(downloadingId === f.id || viewingId === f.id) && pct != null ? ` · ${pct}%` : ''}
                </Text>
              </View>

              {f.fileType !== 'VIDEO_LINK' ? (
                <FileActionIcons
                  canView={canViewInApp}
                  onView={canViewInApp ? () => handleViewFile(f) : undefined}
                  onDownload={() => handleDownloadFile(f)}
                  viewLoading={viewingId === f.id}
                  downloadLoading={downloadingId === f.id}
                />
              ) : null}
            </View>

            {(downloadingId === f.id || viewingId === f.id) && pct != null ? (
              <View style={[styles.progressTrack, { backgroundColor: palette.border, marginTop: spacing.sm }]}>
                <View
                  style={[
                    styles.progressFill,
                    { backgroundColor: palette.accent, width: `${Math.min(100, Math.max(0, pct))}%` },
                  ]}
                />
              </View>
            ) : null}

            {inlineImage && f.externalUrl ? (
              <Pressable onPress={() => handleViewFile(f)} style={{ marginTop: spacing.sm }}>
                <Image
                  source={{ uri: f.externalUrl }}
                  style={styles.inlineImage}
                  resizeMode="contain"
                />
              </Pressable>
            ) : f.fileType === 'VIDEO_LINK' && f.externalUrl ? (
              <AppButton
                title={t('common.watchVideo')}
                style={{ marginTop: spacing.sm }}
                onPress={() =>
                  navigation.navigate('VideoLesson', {
                    url: f.externalUrl!,
                    title: pickLocalized(lang, f.titleEn, f.titleTa),
                  })
                }
              />
            ) : null}
          </AppCard>
        );
      })}

      <AppCard>
        <AppButton
          title={studyStatus === 'COMPLETED' ? 'Completed ✓' : 'Mark as Completed'}
          variant={studyStatus === 'COMPLETED' ? 'outline' : 'primary'}
          onPress={() => markCompletedMutation.mutate()}
          loading={markCompletedMutation.isPending}
          disabled={studyStatus === 'COMPLETED'}
        />
        <Text style={[typography.caption, { color: palette.textSecondary, marginTop: 6, textAlign: 'center' }]}>
          Material progress is tracked independently of assignments and exams.
        </Text>
      </AppCard>
    </ScreenContainer>
  );
};

const styles = StyleSheet.create({
  subjectRow: { flexDirection: 'row', gap: spacing.sm },
  subjectPill: {
    flex: 1,
    minHeight: 48,
    borderRadius: radii.md,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroBanner: {
    borderRadius: radii.lg,
    borderWidth: 1.2,
    overflow: 'hidden',
    minHeight: 82,
    justifyContent: 'center',
  },
  heroSpecular: {
    position: 'absolute',
    top: 0,
    left: 14,
    right: 14,
    height: 1,
    borderRadius: 1,
  },
  heroBannerContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
  heroCountPill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radii.pill,
  },
  chipsRow: { gap: 8, paddingVertical: 4 },
  chip: {
    minHeight: 40,
    paddingHorizontal: 14,
    borderRadius: radii.pill,
    borderWidth: 1,
    justifyContent: 'center',
  },
  metaRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.sm },
  metaWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'center' },
  progressTrack: { height: 6, borderRadius: 3, overflow: 'hidden' },
  progressFill: { height: 6, borderRadius: 3 },
  inlineImage: { width: '100%', height: 220, borderRadius: radii.md },
});
