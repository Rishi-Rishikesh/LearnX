import React, { useState } from 'react';
import { Image, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTheme } from '../../theme/ThemeContext';
import { radii, spacing, typography } from '../../theme/tokens';
import { AppBadge, AppButton, AppCard, ScreenContainer, StateNotice } from '../../components/ui/Primitives';
import { RichContentRenderer } from '../../components/lesson/RichContentRenderer';
import { filesApi, lessonsApi } from '../../api/endpoints';
import { usePreferencesStore } from '../../store/preferencesStore';
import { pickLocalized } from '../../i18n';
import { downloadRemoteUrlToPhone, downloadSignedFile, saveOrShareLocalFile } from '../../utils/fileManager';
import {
  FileActionIcons,
  isImageFile,
  isInAppViewableFile,
  isPdfFile,
} from '../../components/media/FileActionIcons';
import { getMaterialCategoryLabel } from '../../components/content/materialFormUtils';
import { formatMaterialLinkScopeLabel, getMaterialStudyStatus } from '../../utils/videoHelpers';
import type { LessonDetailResponse } from '../../types/domain';

export const LessonDetailScreen: React.FC<{
  navigation: any;
  route: { params: { lessonId: string } };
}> = ({ navigation, route }) => {
  const { lessonId } = route.params;
  const { palette } = useTheme();
  const lang = usePreferencesStore((s) => s.language);
  const qc = useQueryClient();
  const [resourceViewBusyId, setResourceViewBusyId] = useState<string | null>(null);
  const [resourceBusyId, setResourceBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const { data: lesson, isLoading, isError, refetch } = useQuery<LessonDetailResponse>({
    queryKey: ['lesson-detail', lessonId],
    queryFn: () => lessonsApi.getById(lessonId),
  });

  const progressMutation = useMutation({
    mutationFn: (payload: {
      lastSectionId?: string | null;
      completedSectionIds?: string[];
      practiceCompleted?: boolean;
      markCompleted?: boolean;
    }) => lessonsApi.updateProgress(lessonId, payload),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['lesson-detail', lessonId] });
      qc.invalidateQueries({ queryKey: ['lesson-recommendations'] });
    },
  });

  const bookmarkMutation = useMutation({
    mutationFn: (currentlyBookmarked: boolean) =>
      currentlyBookmarked ? lessonsApi.removeBookmark(lessonId) : lessonsApi.addBookmark(lessonId),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['lesson-detail', lessonId] }),
  });

  const handleViewResource = async (res: LessonDetailResponse['resources'][number]) => {
    setNotice(null);
    if (res.storageProvider === 'cloudinary' && res.cloudinaryUrl) {
      navigation.navigate('ImageViewer', {
        uri: res.cloudinaryUrl,
        title: res.fileName,
        fileName: res.fileName,
        mimeType: res.mimeType,
      });
      return;
    }
    if (res.storageProvider === 'b2' && res.storedObjectId) {
      setResourceViewBusyId(res.id);
      try {
        const signed = await filesApi.getSignedUrl(res.storedObjectId);
        const dl = await downloadSignedFile({
          signedUrl: signed.url,
          cacheKey: `lesson-res-${res.storedObjectId}`,
          fileName: res.fileName,
          mimeType: res.mimeType,
        });
        if (isPdfFile({ fileType: res.resourceType, mimeType: res.mimeType, fileName: res.fileName })) {
          navigation.navigate('PdfViewer', { filePath: dl.uri, title: res.fileName });
        } else if (isImageFile({ fileType: res.resourceType, mimeType: res.mimeType, fileName: res.fileName })) {
          navigation.navigate('ImageViewer', {
            uri: dl.uri,
            title: res.fileName,
            fileName: res.fileName,
            mimeType: dl.mimeType,
          });
        }
      } catch {
        setNotice('Failed to open preview.');
      } finally {
        setResourceViewBusyId(null);
      }
    }
  };

  const handleDownloadResource = async (res: LessonDetailResponse['resources'][number]) => {
    setNotice(null);
    if (res.storageProvider === 'external' && res.externalUrl) {
      Linking.openURL(res.externalUrl).catch(() => setNotice('Unable to open external link.'));
      return;
    }
    if (res.storageProvider === 'cloudinary' && res.cloudinaryUrl) {
      setResourceBusyId(res.id);
      try {
        await downloadRemoteUrlToPhone({
          url: res.cloudinaryUrl,
          cacheKey: `lesson-img-${res.id}`,
          fileName: res.fileName,
          mimeType: res.mimeType || 'image/jpeg',
        });
      } catch {
        setNotice('Failed to download image.');
      } finally {
        setResourceBusyId(null);
      }
      return;
    }
    if (res.storageProvider === 'b2' && res.storedObjectId) {
      setResourceBusyId(res.id);
      try {
        const signed = await filesApi.getSignedUrl(res.storedObjectId);
        const dl = await downloadSignedFile({
          signedUrl: signed.url,
          cacheKey: `lesson-res-${res.storedObjectId}`,
          fileName: res.fileName,
          mimeType: res.mimeType,
        });
        await saveOrShareLocalFile(dl.uri, dl.mimeType);
      } catch {
        setNotice('Failed to download resource.');
      } finally {
        setResourceBusyId(null);
      }
    }
  };

  if (isLoading) {
    return (
      <ScreenContainer>
        <StateNotice title="Loading lesson..." />
      </ScreenContainer>
    );
  }
  if (isError || !lesson) {
    return (
      <ScreenContainer>
        <StateNotice title="Unable to load lesson" actionLabel="Retry" onAction={refetch} isError />
      </ScreenContainer>
    );
  }

  const completedIds = Array.isArray(lesson.studentProgress?.completedSectionIdsJson)
    ? lesson.studentProgress!.completedSectionIdsJson!
    : [];
  const totalSections = lesson.sections.length;
  const completedCount = lesson.sections.filter((s) => completedIds.includes(s.id)).length;
  const sectionPct = totalSections > 0 ? Math.round((completedCount / totalSections) * 100) : 0;
  const isCompleted = Boolean(lesson.studentProgress?.completedAt);

  const toggleSectionDone = (sectionId: string) => {
    const next = completedIds.includes(sectionId)
      ? completedIds.filter((id) => id !== sectionId)
      : [...completedIds, sectionId];
    progressMutation.mutate({ lastSectionId: sectionId, completedSectionIds: next });
  };

  return (
    <ScreenContainer>
      <Text style={[typography.caption, { color: palette.textSecondary }]}>
        {lesson.unit ? pickLocalized(lang, lesson.unit.titleEn, lesson.unit.titleTa) : ''}
        {lesson.chapter ? `  ›  ${pickLocalized(lang, lesson.chapter.titleEn, lesson.chapter.titleTa)}` : ''}
      </Text>
      <Text style={[typography.h1, { color: palette.textPrimary }]}>
        {pickLocalized(lang, lesson.titleEn, lesson.titleTa)}
      </Text>

      <View style={styles.badgeRow}>
        <AppBadge label={lesson.difficulty} />
        <AppBadge label={`${lesson.estimatedMinutes} min`} />
        <AppButton
          title={lesson.isBookmarked ? '★ Bookmarked' : '☆ Bookmark'}
          variant="outline"
          onPress={() => bookmarkMutation.mutate(lesson.isBookmarked)}
          style={{ marginLeft: 'auto' }}
        />
      </View>

      {lesson.descriptionEn || lesson.descriptionTa ? (
        <Text style={[typography.body, { color: palette.textSecondary }]}>
          {pickLocalized(lang, lesson.descriptionEn, lesson.descriptionTa)}
        </Text>
      ) : null}

      {/* Independent Learning Progress Card */}
      <AppCard glass>
        <View style={styles.rowBetween}>
          <Text style={[typography.h3, { color: palette.textPrimary }]}>Learning Progress</Text>
          <AppBadge label={isCompleted ? 'Completed' : `${sectionPct}%`} inverted={isCompleted} />
        </View>
        <View style={[styles.progressTrack, { backgroundColor: palette.surfaceMuted }]}>
          <View style={[styles.progressFill, { width: `${isCompleted ? 100 : sectionPct}%`, backgroundColor: palette.accent }]} />
        </View>
        <Text style={[typography.caption, { color: palette.textSecondary, marginTop: 4 }]}>
          {completedCount} of {totalSections} sections read · Completing a lesson does not auto-complete related assessments.
        </Text>
        <View style={[styles.rowGap, { marginTop: spacing.sm }]}>
          <AppButton
            title={lesson.studentProgress?.practiceCompleted ? 'Practice Done ✓' : 'Mark Practice Done'}
            variant="outline"
            onPress={() =>
              progressMutation.mutate({ practiceCompleted: !lesson.studentProgress?.practiceCompleted })
            }
            style={{ flex: 1 }}
          />
          <AppButton
            title={isCompleted ? 'Completed ✓' : 'Complete Lesson'}
            onPress={() => progressMutation.mutate({ markCompleted: !isCompleted })}
            style={{ flex: 1 }}
          />
        </View>
      </AppCard>

      {/* Objectives & Outcomes */}
      {(lesson.objectivesJson?.length || lesson.outcomesJson?.length || lesson.prerequisitesText) ? (
        <AppCard>
          {lesson.objectivesJson?.length ? (
            <>
              <Text style={[typography.h3, { color: palette.textPrimary, marginBottom: 4 }]}>Learning Objectives</Text>
              {lesson.objectivesJson.map((obj, i) => (
                <Text key={i} style={[typography.body, { color: palette.textSecondary }]}>
                  • {obj}
                </Text>
              ))}
            </>
          ) : null}
          {lesson.prerequisitesText ? (
            <Text style={[typography.caption, { color: palette.textSecondary, marginTop: 8 }]}>
              Prerequisites: {lesson.prerequisitesText}
            </Text>
          ) : null}
        </AppCard>
      ) : null}

      {/* Ordered Structured Lesson Sections */}
      {lesson.sections.map((sec, idx) => {
        const done = completedIds.includes(sec.id);
        return (
          <AppCard key={sec.id}>
            <View style={[styles.rowBetween, { marginBottom: spacing.sm }]}>
              <View style={{ flex: 1 }}>
                <AppBadge label={sec.sectionType.replace(/_/g, ' ')} />
                <Text style={[typography.h3, { color: palette.textPrimary, marginTop: 6 }]}>
                  {idx + 1}. {sec.title}
                </Text>
              </View>
              <AppButton
                title={done ? 'Done ✓' : 'Mark Done'}
                variant={done ? 'primary' : 'outline'}
                onPress={() => toggleSectionDone(sec.id)}
              />
            </View>
            <RichContentRenderer
              sectionType={sec.sectionType}
              content={sec.content}
              diagramUrl={sec.diagramUrl}
            />
          </AppCard>
        );
      })}

      {/* Lesson Resources */}
      {lesson.resources.length > 0 ? (
        <>
          <Text style={[typography.h2, { color: palette.textPrimary }]}>Lesson Materials</Text>
          {notice ? <StateNotice title={notice} isError /> : null}
          {lesson.resources.map((res) => {
            const canView =
              res.storageProvider !== 'external' &&
              isInAppViewableFile({
                fileType: res.resourceType,
                mimeType: res.mimeType,
                fileName: res.fileName,
              });
            return (
              <AppCard key={res.id}>
                <View style={styles.rowBetween}>
                  <View style={{ flex: 1 }}>
                    <AppBadge label={res.resourceType} />
                    <Text style={[typography.bodyMedium, { color: palette.textPrimary, marginTop: 4 }]}>
                      {res.fileName}
                    </Text>
                  </View>
                  {res.storageProvider === 'external' ? (
                    <AppButton
                      title="Open Link"
                      variant="outline"
                      onPress={() => handleDownloadResource(res)}
                    />
                  ) : (
                    <FileActionIcons
                      canView={canView}
                      onView={canView ? () => handleViewResource(res) : undefined}
                      onDownload={() => handleDownloadResource(res)}
                      viewLoading={resourceViewBusyId === res.id}
                      downloadLoading={resourceBusyId === res.id}
                    />
                  )}
                </View>
                {res.storageProvider === 'cloudinary' && res.cloudinaryUrl ? (
                  <Pressable onPress={() => handleViewResource(res)}>
                    <Image source={{ uri: res.cloudinaryUrl }} style={styles.resourceThumb} resizeMode="contain" />
                  </Pressable>
                ) : null}
              </AppCard>
            );
          })}
        </>
      ) : null}

      {/* Published Study Materials (Linked without Duplication) */}
      {lesson.relatedMaterials && lesson.relatedMaterials.length > 0 ? (
        <>
          <Text style={[typography.h2, { color: palette.textPrimary }]}>Published Study Materials</Text>
          {lesson.relatedMaterials.map((mat) => {
            const scopeLabel = formatMaterialLinkScopeLabel(mat.linkScope);
            const catLabel = getMaterialCategoryLabel(mat.category, mat.customCategoryName);
            const studyStatus = getMaterialStudyStatus(mat.views);
            const fileCount = mat.files?.length ?? 0;
            const hasVideo =
              mat.resourceFormat === 'VIDEO' || mat.files?.some((f) => f.fileType === 'VIDEO_LINK');
            const desc = pickLocalized(lang, mat.descriptionEn ?? '', mat.descriptionTa ?? '');
            return (
              <AppCard
                glass
                key={mat.id}
                onPress={() => navigation.navigate('MaterialDetail', { materialId: mat.id })}
              >
                <View style={styles.badgeRow}>
                  <AppBadge label={catLabel} />
                  {scopeLabel ? <AppBadge label={scopeLabel} /> : null}
                  {mat.resourceFormat ? <AppBadge label={mat.resourceFormat} /> : null}
                  {mat.marks != null ? <AppBadge label={`${mat.marks} marks`} /> : null}
                  {studyStatus === 'COMPLETED' ? <AppBadge label="Completed ✓" inverted /> : null}
                  {studyStatus === 'VIEWED' ? <AppBadge label="Viewed" /> : null}
                </View>
                <Text style={[typography.h3, { color: palette.textPrimary, marginTop: 6 }]}>
                  {pickLocalized(lang, mat.titleEn, mat.titleTa)}
                </Text>
                {desc ? (
                  <Text
                    style={[typography.body, { color: palette.textSecondary, marginTop: 4 }]}
                    numberOfLines={2}
                  >
                    {desc}
                  </Text>
                ) : null}
                {hasVideo || fileCount > 0 ? (
                  <Text style={[typography.caption, { color: palette.textSecondary, marginTop: 4 }]}>
                    {hasVideo ? 'Includes video' : ''}
                    {hasVideo && fileCount > 0 ? ' · ' : ''}
                    {fileCount > 0 ? `${fileCount} attachment(s)` : ''}
                  </Text>
                ) : null}
              </AppCard>
            );
          })}
        </>
      ) : null}

      {/* Embedded Shared Assignments & Examinations */}
      {lesson.relatedAssessments?.assignments?.length ? (
        <>
          <Text style={[typography.h2, { color: palette.textPrimary }]}>Related Assignments</Text>
          {lesson.relatedAssessments.assignments.map((asg) => (
            <AppCard key={asg.id} onPress={() => navigation.navigate('Assignments')}>
              <View style={styles.rowBetween}>
                <AppBadge label={asg.availabilityStatus.replace(/_/g, ' ')} inverted={asg.availabilityStatus === 'AVAILABLE'} />
                <AppBadge label={asg.coverageType.replace(/_/g, ' ')} />
              </View>
              <Text style={[typography.h3, { color: palette.textPrimary, marginTop: 6 }]}>
                {pickLocalized(lang, asg.titleEn, asg.titleTa)}
              </Text>
              <Text style={[typography.caption, { color: palette.textSecondary }]}>
                Due: {String(asg.dueDate).slice(0, 10)} · {asg.isGraded ? `Max ${asg.maxMarks}` : 'Practice'}
                {asg.marks != null ? ` · Marks: ${asg.marks}` : ''}
              </Text>
            </AppCard>
          ))}
        </>
      ) : null}

      {lesson.relatedAssessments?.examinations?.length ? (
        <>
          <Text style={[typography.h2, { color: palette.textPrimary }]}>Related Examinations</Text>
          {lesson.relatedAssessments.examinations.map((ex) => (
            <AppCard key={ex.id} onPress={() => navigation.navigate('Exams')}>
              <View style={styles.rowBetween}>
                <AppBadge label={ex.availabilityStatus.replace(/_/g, ' ')} inverted={ex.availabilityStatus === 'AVAILABLE'} />
                <AppBadge label={ex.coverageType.replace(/_/g, ' ')} />
              </View>
              <Text style={[typography.h3, { color: palette.textPrimary, marginTop: 6 }]}>
                {pickLocalized(lang, ex.titleEn, ex.titleTa)}
              </Text>
              <Text style={[typography.caption, { color: palette.textSecondary }]}>
                {ex.durationMinutes}m · {ex.totalMarks} marks
                {ex.percentage != null ? ` · Score: ${ex.percentage}%` : ''}
              </Text>
            </AppCard>
          ))}
        </>
      ) : null}

      {/* Prev / Next Lesson Navigation */}
      <View style={styles.rowGap}>
        {lesson.prevLesson ? (
          <AppButton
            title={`← ${pickLocalized(lang, lesson.prevLesson.titleEn, lesson.prevLesson.titleTa).slice(0, 18)}`}
            variant="outline"
            onPress={() => navigation.replace('LessonDetail', { lessonId: lesson.prevLesson!.id })}
            style={{ flex: 1 }}
          />
        ) : null}
        {lesson.nextLesson ? (
          <AppButton
            title={`${pickLocalized(lang, lesson.nextLesson.titleEn, lesson.nextLesson.titleTa).slice(0, 18)} →`}
            onPress={() => navigation.replace('LessonDetail', { lessonId: lesson.nextLesson!.id })}
            style={{ flex: 1 }}
          />
        ) : null}
      </View>
    </ScreenContainer>
  );
};

const styles = StyleSheet.create({
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  rowGap: { flexDirection: 'row', gap: 8 },
  badgeRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  progressTrack: { height: 8, borderRadius: 4, overflow: 'hidden', marginTop: 8 },
  progressFill: { height: 8, borderRadius: 4 },
  resourceThumb: { width: '100%', height: 180, marginTop: 8, borderRadius: radii.md },
});
