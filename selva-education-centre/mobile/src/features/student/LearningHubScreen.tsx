import React, { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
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
import { academicsApi, contentApi } from '../../api/endpoints';
import { usePreferencesStore } from '../../store/preferencesStore';
import { pickLocalized } from '../../i18n';
import { LearningMaterial, MaterialCategory } from '../../types/domain';
import { downloadMaterialPdf, getLocalPdfPath, isPdfDownloaded } from '../../utils/fileManager';

const MATH_CATEGORIES: MaterialCategory[] = [
  'TOPIC_LESSON',
  'NOTES',
  'FORMULA',
  'QUICK_MATH',
  'MENTAL_MATH',
  'IQ',
  'MATH_TRICK',
  'STEP_SOLUTION',
  'PRACTICE',
];

const SCIENCE_CATEGORIES: MaterialCategory[] = [
  'TOPIC_LESSON',
  'NOTES',
  'DIAGRAM',
  'VIDEO_LESSON',
  'PRACTICAL',
  'MODEL_PAPER',
];

export const LearningHubScreen: React.FC<{ navigation: any; route?: { params?: { initialSubjectCode?: string } } }> = ({
  navigation,
  route,
}) => {
  const { t } = useTranslation();
  const { palette } = useTheme();
  const lang = usePreferencesStore((s) => s.language);

  const [subjectCode, setSubjectCode] = useState<string>(route?.params?.initialSubjectCode || 'MATH');
  const [selectedCategory, setSelectedCategory] = useState<MaterialCategory | undefined>(undefined);
  const [search, setSearch] = useState('');

  useEffect(() => {
    if (route?.params?.initialSubjectCode) {
      setSubjectCode(route.params.initialSubjectCode);
      setSelectedCategory(undefined);
    }
  }, [route?.params?.initialSubjectCode]);

  const { data: subjects } = useQuery({ queryKey: ['subjects'], queryFn: academicsApi.getSubjects });
  const activeSubject =
    subjects?.find(
      (s) =>
        s.code === subjectCode ||
        s.code.toUpperCase().startsWith(subjectCode.toUpperCase()),
    ) ?? subjects?.[0];

  const { data: materials, isLoading, isError, refetch } = useQuery({
    queryKey: ['learning-materials', activeSubject?.id, selectedCategory, search],
    enabled: Boolean(activeSubject?.id),
    queryFn: () =>
      contentApi.list({
        subjectId: activeSubject!.id,
        category: selectedCategory,
        q: search.trim() || undefined,
      }),
  });

  const categories = activeSubject?.code === 'SCIENCE' ? SCIENCE_CATEGORIES : MATH_CATEGORIES;
  const catPrefix = activeSubject?.code === 'SCIENCE' ? 'scienceCategories' : 'mathCategories';
  const isScience = activeSubject?.code?.toUpperCase().startsWith('SCI') ?? false;
  const bannerTheme = isScience ? palette.scienceHero : palette.mathHero;
  const bannerGradId = `learnHeroGrad-${isScience ? 'sci' : 'math'}-${palette.name}`;
  const bannerSpotId = `learnHeroSpot-${isScience ? 'sci' : 'math'}-${palette.name}`;

  return (
    <ScreenContainer>
      <Text style={[typography.h1, { color: palette.textPrimary }]}>{t('nav.learn')}</Text>

      {/* Subject Switch */}
      {subjects && subjects.length >= 2 ? (
        <SegmentedTabs
          options={subjects.map((sub) => ({
            key: sub.code,
            label: pickLocalized(lang, sub.nameEn, sub.nameTa),
          }))}
          activeKey={activeSubject?.code ?? subjectCode}
          onSelect={(code) => {
            setSubjectCode(code);
            setSelectedCategory(undefined);
          }}
        />
      ) : (
        <View style={styles.subjectRow}>
          {subjects?.map((sub) => {
            const active = sub.id === activeSubject?.id;
            return (
              <Pressable
                key={sub.id}
                onPress={() => {
                  setSubjectCode(sub.code);
                  setSelectedCategory(undefined);
                }}
                style={[
                  styles.subjectPill,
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
        </View>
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

      {/* Category Filter Chips */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipsRow}>
        <Pressable
          onPress={() => setSelectedCategory(undefined)}
          style={[
            styles.chip,
            {
              backgroundColor: !selectedCategory ? palette.accent : palette.surface,
              borderColor: palette.border,
            },
          ]}
        >
          <Text style={[typography.caption, { color: !selectedCategory ? palette.accentText : palette.textPrimary }]}>
            {t('common.all')}
          </Text>
        </Pressable>
        {categories.map((cat) => {
          const active = selectedCategory === cat;
          return (
            <Pressable
              key={cat}
              onPress={() => setSelectedCategory(cat)}
              style={[
                styles.chip,
                {
                  backgroundColor: active ? palette.accent : palette.surface,
                  borderColor: palette.border,
                },
              ]}
            >
              <Text style={[typography.caption, { color: active ? palette.accentText : palette.textPrimary }]}>
                {t(`${catPrefix}.${cat}`)}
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

      {materials?.map((mat: LearningMaterial) => (
        <AppCard glass key={mat.id} onPress={() => navigation.navigate('MaterialDetail', { materialId: mat.id })}>
          <View style={styles.metaRow}>
            <AppBadge label={mat.category} />
            {mat.bookmarks && mat.bookmarks.length > 0 ? <AppBadge label={t('common.bookmarked')} inverted /> : null}
          </View>
          <Text style={[typography.h3, { color: palette.textPrimary, marginTop: 8 }]}>
            {pickLocalized(lang, mat.titleEn, mat.titleTa)}
          </Text>
          {mat.topic ? (
            <Text style={[typography.caption, { color: palette.textSecondary, marginTop: 2 }]}>
              {pickLocalized(lang, mat.topic.titleEn, mat.topic.titleTa)}
            </Text>
          ) : null}
          {mat.descriptionEn ? (
            <Text style={[typography.body, { color: palette.textSecondary, marginTop: 6 }]} numberOfLines={2}>
              {pickLocalized(lang, mat.descriptionEn, mat.descriptionTa)}
            </Text>
          ) : null}
        </AppCard>
      ))}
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
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  const { data: material, isLoading, isError, refetch } = useQuery({
    queryKey: ['material-detail', materialId],
    queryFn: () => contentApi.getById(materialId),
  });

  const isBookmarked = Boolean(material?.bookmarks && material.bookmarks.length > 0);

  const toggleBookmark = useMutation({
    mutationFn: () => (isBookmarked ? contentApi.removeBookmark(materialId) : contentApi.addBookmark(materialId)),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['material-detail', materialId] });
      qc.invalidateQueries({ queryKey: ['learning-materials'] });
      qc.invalidateQueries({ queryKey: ['bookmarks'] });
    },
  });

  const handleOpenPdf = async (fileId: string, title: string) => {
    setDownloadingId(fileId);
    try {
      const exists = await isPdfDownloaded(fileId);
      const localPath = exists ? getLocalPdfPath(fileId) : await downloadMaterialPdf(materialId, fileId);
      navigation.navigate('PdfViewer', { filePath: localPath, title });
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

  return (
    <ScreenContainer>
      <View style={styles.metaRow}>
        <AppBadge label={material.category} inverted />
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
      {material.topic ? (
        <Text style={[typography.caption, { color: palette.textSecondary }]}>
          {pickLocalized(lang, material.topic.titleEn, material.topic.titleTa)}
        </Text>
      ) : null}

      <AppCard>
        <Text style={[typography.body, { color: palette.textPrimary }]}>
          {pickLocalized(lang, material.bodyEn || material.descriptionEn, material.bodyTa || material.descriptionTa)}
        </Text>
      </AppCard>

      {material.files?.map((f) => (
        <AppCard key={f.id}>
          <Text style={[typography.h3, { color: palette.textPrimary }]}>{pickLocalized(lang, f.titleEn, f.titleTa)}</Text>
          <Text style={[typography.caption, { color: palette.textSecondary, marginBottom: spacing.sm }]}>{f.fileType}</Text>
          {f.fileType === 'PDF' ? (
            <AppButton
              title={t('common.viewPdf')}
              onPress={() => handleOpenPdf(f.id, pickLocalized(lang, f.titleEn, f.titleTa))}
              loading={downloadingId === f.id}
            />
          ) : null}
          {f.fileType === 'VIDEO_LINK' && f.externalUrl ? (
            <AppButton
              title={t('common.watchVideo')}
              onPress={() =>
                navigation.navigate('VideoLesson', {
                  url: f.externalUrl!,
                  title: pickLocalized(lang, f.titleEn, f.titleTa),
                })
              }
            />
          ) : null}
        </AppCard>
      ))}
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
  metaRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
});
