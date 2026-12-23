import React, { useState } from 'react';
import { Image, Text, View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import * as ImagePicker from 'expo-image-picker';
import { useTheme } from '../../theme/ThemeContext';
import { radii, spacing, typography } from '../../theme/tokens';
import { AppBadge, AppButton, AppCard, AppInput, ScreenContainer, StateNotice } from '../../components/ui/Primitives';
import { assignmentsApi, contentApi, operationsApi, studentApi } from '../../api/endpoints';
import { usePreferencesStore } from '../../store/preferencesStore';
import { pickLocalized } from '../../i18n';
import { pickDocumentForUpload, uploadFileToStorage } from '../../utils/fileManager';

function extractApiError(err: unknown, fallback: string): string {
  return (
    (err as { response?: { data?: { error?: { message?: string } } } })?.response?.data?.error?.message || fallback
  );
}

const AssignmentPartsPanel: React.FC<{ assignmentId: string; gradeId: string; subjectId: string }> = ({
  assignmentId,
  gradeId,
  subjectId,
}) => {
  const { palette } = useTheme();
  const qc = useQueryClient();
  const [partText, setPartText] = useState<Record<string, string>>({});
  const [partPhotos, setPartPhotos] = useState<Record<string, Array<{ uri: string; name: string; mimeType: string }>>>({});
  const [partFiles, setPartFiles] = useState<Record<string, Array<{ objectId: string; name: string }>>>({});
  const [partMsg, setPartMsg] = useState<Record<string, { ok: boolean; text: string }>>({});
  const [busyPartId, setBusyPartId] = useState<string | null>(null);

  const { data, isLoading, isError } = useQuery({
    queryKey: ['assignment-parts', assignmentId],
    queryFn: () => assignmentsApi.getParts(assignmentId),
  });

  const handlePickPhotos = async (partId: string) => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      setPartMsg((p) => ({ ...p, [partId]: { ok: false, text: 'Gallery permission is required.' } }));
      return;
    }
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsMultipleSelection: true,
      quality: 0.85,
    });
    if (res.canceled || !res.assets?.length) return;
    const picked = res.assets.map((asset, i) => ({
      uri: asset.uri,
      name: asset.fileName || `handwritten_${Date.now()}_${i}.jpg`,
      mimeType: asset.mimeType || 'image/jpeg',
    }));
    setPartPhotos((p) => ({ ...p, [partId]: [...(p[partId] ?? []), ...picked] }));
  };

  const handleAttachDoc = async (partId: string) => {
    const picked = await pickDocumentForUpload([
      'application/pdf',
      'application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    ]);
    if (!picked) return;
    setBusyPartId(partId);
    try {
      const uploaded = await uploadFileToStorage({
        fileUri: picked.uri,
        originalName: picked.name,
        mimeType: picked.mimeType,
        sizeBytes: picked.sizeBytes,
        scope: 'ASSIGNMENT_SUBMISSION',
        gradeId,
        subjectId,
      });
      setPartFiles((p) => ({
        ...p,
        [partId]: [...(p[partId] ?? []), { objectId: uploaded.objectId, name: picked.name }],
      }));
      setPartMsg((p) => ({ ...p, [partId]: { ok: true, text: `Attached ${picked.name}` } }));
    } catch (err: any) {
      setPartMsg((p) => ({ ...p, [partId]: { ok: false, text: extractApiError(err, 'File upload failed.') } }));
    } finally {
      setBusyPartId(null);
    }
  };

  const handleSubmitPart = async (partId: string, mode: 'DRAFT' | 'SUBMIT', existingText?: string | null) => {
    setBusyPartId(partId);
    try {
      let uploadedPhotoUrls: string[] = [];
      const photos = partPhotos[partId] ?? [];
      if (photos.length > 0) {
        const res = await assignmentsApi.uploadPartPhotos(assignmentId, partId, photos);
        uploadedPhotoUrls = (res?.photos ?? []).map((ph: any) => ph.url);
      }

      const fileObjectIds = (partFiles[partId] ?? []).map((f) => f.objectId);
      const answerText = (partText[partId] ?? existingText ?? '').trim() || undefined;
      const result = await assignmentsApi.submitPart(assignmentId, partId, {
        mode,
        answerText,
        ...(uploadedPhotoUrls.length > 0 ? { photoUrls: uploadedPhotoUrls } : {}),
        ...(fileObjectIds.length > 0 ? { fileObjectIds } : {}),
      });

      setPartPhotos((p) => ({ ...p, [partId]: [] }));
      setPartFiles((p) => ({ ...p, [partId]: [] }));
      setPartMsg((p) => ({
        ...p,
        [partId]: {
          ok: true,
          text:
            mode === 'DRAFT'
              ? 'Draft saved (does not count as completed).'
              : `Submitted (v${result?.partSubmission?.version ?? 1}).`,
        },
      }));
      qc.invalidateQueries({ queryKey: ['assignment-parts', assignmentId] });
      qc.invalidateQueries({ queryKey: ['student-assignments'] });
    } catch (err: any) {
      setPartMsg((p) => ({ ...p, [partId]: { ok: false, text: extractApiError(err, 'Submission failed.') } }));
    } finally {
      setBusyPartId(null);
    }
  };

  if (isLoading) return <Text style={[typography.caption, { color: palette.textSecondary, marginTop: 8 }]}>Loading parts...</Text>;
  if (isError || !data) return <Text style={[typography.caption, { color: palette.danger, marginTop: 8 }]}>Unable to load parts.</Text>;

  const completion = data.completion;
  const pct = completion?.applicable && completion?.percentage != null ? Math.min(100, Math.max(0, completion.percentage)) : 0;
  const refAttachments: any[] = data.attachments ?? [];

  return (
    <View style={{ marginTop: spacing.sm, gap: spacing.sm }}>
      {data.assignment?.hasExtension ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <AppBadge label="Extended" inverted />
          <Text style={[typography.caption, { color: palette.accent }]}>
            New deadline: {String(data.assignment.effectiveDueDate).slice(0, 10)}
          </Text>
        </View>
      ) : null}

      {refAttachments.length > 0 ? (
        <View style={{ gap: 6 }}>
          <Text style={[typography.caption, { color: palette.textPrimary, fontWeight: '700' }]}>Reference Materials</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {refAttachments.map((att) =>
              att.storageProvider === 'cloudinary' && att.cloudinaryUrl ? (
                <Image
                  key={att.id}
                  source={{ uri: att.cloudinaryUrl }}
                  style={{ width: 90, height: 90, borderRadius: radii.sm }}
                  resizeMode="cover"
                />
              ) : (
                <AppBadge key={att.id} label={att.fileName || 'Document'} />
              ),
            )}
          </View>
        </View>
      ) : null}

      {completion ? (
        <View style={{ gap: 4 }}>
          <Text style={[typography.caption, { color: palette.textPrimary, fontWeight: '700' }]}>
            Completion: {completion.label}
          </Text>
          {completion.applicable ? (
            <View style={{ height: 8, borderRadius: 4, backgroundColor: palette.surfaceMuted, overflow: 'hidden' }}>
              <View style={{ height: 8, width: `${pct}%`, backgroundColor: palette.accent }} />
            </View>
          ) : null}
          <Text style={[typography.caption, { color: palette.textSecondary }]}>
            Note: Completion percentage is separate from academic marks.
          </Text>
        </View>
      ) : null}

      {Array.isArray(data.parts) && data.parts.length > 0 ? (
        data.parts.map((part: any) => {
          const statusInfo = completion?.partStatuses?.find((ps: any) => ps.partId === part.id);
          const status: string = statusInfo?.status ?? 'NOT_STARTED';
          const latestSub = (data.partSubmissions ?? []).find((ps: any) => ps.partId === part.id);
          const localPhotos = partPhotos[part.id] ?? [];
          const localFiles = partFiles[part.id] ?? [];
          const msg = partMsg[part.id];
          const busy = busyPartId === part.id;

          return (
            <View
              key={part.id}
              style={{
                borderWidth: 1,
                borderColor: palette.border,
                borderRadius: radii.md,
                padding: spacing.sm,
                gap: 6,
              }}
            >
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                <Text style={[typography.bodyMedium, { color: palette.textPrimary, flex: 1, fontWeight: '700' }]}>
                  {part.title}
                </Text>
                <AppBadge label={part.isRequired ? 'Required' : 'Optional'} />
              </View>
              <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                <AppBadge label={status.replace(/_/g, ' ')} inverted={status === 'NEEDS_CORRECTION'} />
                {statusInfo?.latestVersion > 0 ? (
                  <Text style={[typography.caption, { color: palette.textSecondary }]}>v{statusInfo.latestVersion}</Text>
                ) : null}
                {statusInfo?.isLate ? <AppBadge label="LATE" /> : null}
                {statusInfo?.marks != null ? (
                  <Text style={[typography.caption, { color: palette.success }]}>
                    Marks: {statusInfo.marks}{part.maxMarks != null ? `/${part.maxMarks}` : ''}
                  </Text>
                ) : null}
              </View>
              {part.instructions ? (
                <Text style={[typography.caption, { color: palette.textSecondary }]}>{part.instructions}</Text>
              ) : null}
              {statusInfo?.feedback ? (
                <Text style={[typography.caption, { color: palette.accent }]}>Feedback: {statusInfo.feedback}</Text>
              ) : null}

              <AppInput
                placeholder="Type answer for this part..."
                value={partText[part.id] ?? latestSub?.answerText ?? ''}
                onChangeText={(txt: string) => setPartText((p) => ({ ...p, [part.id]: txt }))}
                multiline
              />

              {localPhotos.length > 0 ? (
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                  {localPhotos.map((ph, i) => (
                    <Image
                      key={i}
                      source={{ uri: ph.uri }}
                      style={{ width: 64, height: 64, borderRadius: radii.sm }}
                      resizeMode="cover"
                    />
                  ))}
                </View>
              ) : null}

              {localFiles.length > 0 ? (
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                  {localFiles.map((f, i) => (
                    <AppBadge key={i} label={f.name} />
                  ))}
                </View>
              ) : null}

              <View style={{ flexDirection: 'row', gap: 6 }}>
                <AppButton
                  title={`Add Photos${localPhotos.length ? ` (${localPhotos.length})` : ''}`}
                  variant="outline"
                  onPress={() => handlePickPhotos(part.id)}
                  style={{ flex: 1 }}
                />
                <AppButton
                  title="Attach PDF/Word"
                  variant="outline"
                  onPress={() => handleAttachDoc(part.id)}
                  loading={busy}
                  style={{ flex: 1 }}
                />
              </View>

              {msg ? (
                <Text style={[typography.caption, { color: msg.ok ? palette.success : palette.danger }]}>
                  {msg.text}
                </Text>
              ) : null}

              <View style={{ flexDirection: 'row', gap: 6 }}>
                <AppButton
                  title="Save Draft"
                  variant="outline"
                  onPress={() => handleSubmitPart(part.id, 'DRAFT', latestSub?.answerText)}
                  loading={busy}
                  style={{ flex: 1 }}
                />
                <AppButton
                  title="Submit Part"
                  onPress={() => handleSubmitPart(part.id, 'SUBMIT', latestSub?.answerText)}
                  loading={busy}
                  style={{ flex: 1 }}
                />
              </View>
            </View>
          );
        })
      ) : (
        <Text style={[typography.caption, { color: palette.textSecondary }]}>No parts configured for this assignment.</Text>
      )}
    </View>
  );
};

export const AssignmentsScreen: React.FC = () => {
  const { t } = useTranslation();
  const { palette } = useTheme();
  const lang = usePreferencesStore((s) => s.language);
  const qc = useQueryClient();
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [feedbackMap, setFeedbackMap] = useState<Record<string, { ok: boolean; text: string }>>({});
  const [expandedPartsId, setExpandedPartsId] = useState<string | null>(null);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['student-assignments'],
    queryFn: () => assignmentsApi.list(),
  });

  const submitMutation = useMutation({
    mutationFn: ({ id, answerText }: { id: string; answerText: string }) => assignmentsApi.submitText(id, answerText),
    onSuccess: (_data, vars) => {
      setFeedbackMap((p) => ({ ...p, [vars.id]: { ok: true, text: 'Assignment submitted successfully.' } }));
      qc.invalidateQueries({ queryKey: ['student-assignments'] });
      qc.invalidateQueries({ queryKey: ['student-dashboard'] });
    },
    onError: (err, vars) => {
      setFeedbackMap((p) => ({ ...p, [vars.id]: { ok: false, text: extractApiError(err, t('common.errorGeneric')) } }));
    },
  });

  const handleSubmit = (id: string, existingAnswer?: string | null) => {
    const text = (drafts[id] ?? existingAnswer ?? '').trim();
    if (!text) {
      setFeedbackMap((p) => ({ ...p, [id]: { ok: false, text: 'Please enter your answer before submitting.' } }));
      return;
    }
    submitMutation.mutate({ id, answerText: text });
  };

  return (
    <ScreenContainer>
      <Text style={[typography.h1, { color: palette.textPrimary }]}>{t('student.assignments')}</Text>
      {isLoading ? <StateNotice title={t('common.loading')} /> : null}
      {isError ? <StateNotice title={t('common.errorGeneric')} actionLabel={t('common.retry')} onAction={refetch} isError /> : null}
      {data && data.length === 0 ? <StateNotice title={t('common.noData')} /> : null}

      {data?.map((a) => {
        const sub = a.submissions?.[0];
        const msg = feedbackMap[a.id];
        const value = drafts[a.id] ?? sub?.answerText ?? '';
        const showParts = expandedPartsId === a.id;
        return (
          <AppCard key={a.id}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
              <AppBadge label={sub ? sub.status : 'PENDING'} inverted={!sub} />
              {a.workCategory ? <AppBadge label={a.workCategory.replace(/_/g, ' ')} /> : null}
            </View>
            <Text style={[typography.h3, { color: palette.textPrimary, marginTop: 8 }]}>
              {pickLocalized(lang, a.titleEn, a.titleTa)}
            </Text>
            <Text style={[typography.caption, { color: palette.textSecondary }]}>
              Due: {a.dueDate.slice(0, 10)} · {a.isGraded === false ? 'Practice (Non-graded)' : `Max: ${a.maxMarks}`}
            </Text>
            <Text style={[typography.body, { color: palette.textSecondary, marginTop: 6, marginBottom: 10 }]}>
              {pickLocalized(lang, a.instructionsEn, a.instructionsTa)}
            </Text>

            <AppButton
              title={showParts ? 'Hide Parts & Photos' : 'Parts & Photos'}
              variant="outline"
              onPress={() => setExpandedPartsId(showParts ? null : a.id)}
              style={{ marginBottom: spacing.sm }}
            />

            {showParts ? (
              <AssignmentPartsPanel assignmentId={a.id} gradeId={a.gradeId} subjectId={a.subjectId} />
            ) : null}

            {!showParts && (
              sub?.status === 'GRADED' ? (
                <Text style={[typography.bodyMedium, { color: palette.success }]}>
                  Marks: {sub.marks}/{a.maxMarks} {sub.feedback ? `· ${sub.feedback}` : ''}
                </Text>
              ) : (
                <>
                  <AppInput
                    placeholder="Enter your answer..."
                    value={value}
                    onChangeText={(txt: string) => setDrafts((p) => ({ ...p, [a.id]: txt }))}
                    multiline
                  />
                  {msg ? (
                    <Text
                      style={[
                        typography.caption,
                        { color: msg.ok ? palette.success : palette.danger, marginBottom: spacing.sm },
                      ]}
                    >
                      {msg.text}
                    </Text>
                  ) : null}
                  <AppButton
                    title={sub ? 'Update Submission' : t('common.submit')}
                    onPress={() => handleSubmit(a.id, sub?.answerText)}
                    loading={submitMutation.isPending && submitMutation.variables?.id === a.id}
                  />
                </>
              )
            )}
          </AppCard>
        );
      })}
    </ScreenContainer>
  );
};

export const BookmarksScreen: React.FC<{ navigation: any }> = ({ navigation }) => {
  const { t } = useTranslation();
  const { palette } = useTheme();
  const lang = usePreferencesStore((s) => s.language);
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['bookmarks'],
    queryFn: contentApi.listBookmarks,
  });

  return (
    <ScreenContainer>
      <Text style={[typography.h1, { color: palette.textPrimary }]}>{t('student.bookmarks')}</Text>
      {isLoading ? <StateNotice title={t('common.loading')} /> : null}
      {isError ? <StateNotice title={t('common.errorGeneric')} actionLabel={t('common.retry')} onAction={refetch} isError /> : null}
      {data && data.length === 0 ? <StateNotice title={t('common.noData')} /> : null}
      {data?.map((bm: any) => (
        <AppCard
          key={bm.id}
          onPress={() => navigation.navigate('MaterialDetail', { materialId: bm.materialId })}
        >
          <AppBadge label={bm.material.category} />
          <Text style={[typography.h3, { color: palette.textPrimary, marginTop: 6 }]}>
            {pickLocalized(lang, bm.material.titleEn, bm.material.titleTa)}
          </Text>
        </AppCard>
      ))}
    </ScreenContainer>
  );
};

export const AttendanceScreen: React.FC = () => {
  const { t } = useTranslation();
  const { palette } = useTheme();
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['student-attendance'],
    queryFn: () => operationsApi.getAttendance(),
  });

  return (
    <ScreenContainer>
      <Text style={[typography.h1, { color: palette.textPrimary }]}>{t('student.attendance')}</Text>
      {isLoading ? <StateNotice title={t('common.loading')} /> : null}
      {isError ? <StateNotice title={t('common.errorGeneric')} actionLabel={t('common.retry')} onAction={refetch} isError /> : null}
      {data?.summary ? (
        <AppCard>
          <Text style={[typography.display, { color: palette.textPrimary }]}>{data.summary.percentage}%</Text>
          <Text style={[typography.caption, { color: palette.textSecondary }]}>
            {data.summary.presentDays} / {data.summary.totalDays} days
          </Text>
        </AppCard>
      ) : null}
      {data?.records && data.records.length === 0 ? <StateNotice title={t('common.noData')} /> : null}
      {data?.records?.map((r: any) => (
        <AppCard key={r.id} style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <Text style={[typography.bodyMedium, { color: palette.textPrimary }]}>{r.date.slice(0, 10)}</Text>
          <AppBadge label={r.status} inverted={r.status === 'ABSENT'} />
        </AppCard>
      ))}
    </ScreenContainer>
  );
};

const DAY_ORDER: Record<string, number> = {
  MONDAY: 1,
  TUESDAY: 2,
  WEDNESDAY: 3,
  THURSDAY: 4,
  FRIDAY: 5,
  SATURDAY: 6,
  SUNDAY: 7,
};

export const TimetableScreen: React.FC = () => {
  const { t } = useTranslation();
  const { palette } = useTheme();
  const lang = usePreferencesStore((s) => s.language);
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['timetable'],
    queryFn: () => operationsApi.getTimetable(),
  });

  const sorted = [...(data ?? [])].sort((a: any, b: any) => {
    const dDiff = (DAY_ORDER[a.dayOfWeek] ?? 99) - (DAY_ORDER[b.dayOfWeek] ?? 99);
    if (dDiff !== 0) return dDiff;
    return String(a.startTime).localeCompare(String(b.startTime));
  });

  return (
    <ScreenContainer>
      <Text style={[typography.h1, { color: palette.textPrimary }]}>{t('student.timetable')}</Text>
      {isLoading ? <StateNotice title={t('common.loading')} /> : null}
      {isError ? <StateNotice title={t('common.errorGeneric')} actionLabel={t('common.retry')} onAction={refetch} isError /> : null}
      {data && sorted.length === 0 ? <StateNotice title={t('common.noData')} /> : null}
      {sorted.map((entry: any) => {
        const isCancelled = entry.status === 'CANCELLED';
        const isRescheduled = entry.status === 'RESCHEDULED';
        const statusColor = isCancelled ? palette.danger : isRescheduled ? palette.warning : palette.accent;
        return (
          <AppCard glass key={entry.id} style={{ borderLeftWidth: 4, borderLeftColor: statusColor }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <AppBadge label={entry.dayOfWeek} />
              {entry.status && entry.status !== 'SCHEDULED' ? (
                <AppBadge label={entry.status} inverted={isCancelled} />
              ) : null}
            </View>
            <Text
              style={[
                typography.h3,
                {
                  color: palette.textPrimary,
                  marginTop: 6,
                  textDecorationLine: isCancelled ? 'line-through' : 'none',
                },
              ]}
            >
              {pickLocalized(lang, entry.subject.nameEn, entry.subject.nameTa)}
            </Text>
            <Text style={[typography.caption, { color: palette.textSecondary }]}>
              {entry.startTime} – {entry.endTime} · {entry.teacher?.user?.fullName} {entry.room ? `· ${entry.room}` : ''}
            </Text>
            {isCancelled && entry.cancelReason ? (
              <Text style={[typography.caption, { color: palette.danger, marginTop: 4, fontWeight: '600' }]}>
                Cancelled: {entry.cancelReason}
                {entry.cancelledDate ? ` (${String(entry.cancelledDate).slice(0, 10)})` : ''}
              </Text>
            ) : null}
            {isRescheduled && entry.rescheduledNote ? (
              <Text style={[typography.caption, { color: palette.warning, marginTop: 4, fontWeight: '600' }]}>
                Note: {entry.rescheduledNote}
              </Text>
            ) : null}
          </AppCard>
        );
      })}
    </ScreenContainer>
  );
};

export const FeesScreen: React.FC = () => {
  const { t } = useTranslation();
  const { palette } = useTheme();
  const lang = usePreferencesStore((s) => s.language);
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['student-fees'],
    queryFn: () => operationsApi.getFees(),
  });

  return (
    <ScreenContainer>
      <Text style={[typography.h1, { color: palette.textPrimary }]}>{t('student.fees')}</Text>
      {isLoading ? <StateNotice title={t('common.loading')} /> : null}
      {isError ? <StateNotice title={t('common.errorGeneric')} actionLabel={t('common.retry')} onAction={refetch} isError /> : null}
      {data && data.length === 0 ? <StateNotice title={t('common.noData')} /> : null}
      {data?.map((f: any) => (
        <AppCard key={f.id}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <Text style={[typography.h3, { color: palette.textPrimary }]}>{pickLocalized(lang, f.titleEn, f.titleTa)}</Text>
            <AppBadge label={f.status} inverted={f.status !== 'PAID'} />
          </View>
          <Text style={[typography.body, { color: palette.textSecondary, marginTop: 6 }]}>
            {f.currency} {f.paidAmount} / {f.amount} · Due {f.dueDate.slice(0, 10)}
          </Text>
          {f.receiptNumber ? (
            <Text style={[typography.caption, { color: palette.textSecondary }]}>Receipt: {f.receiptNumber}</Text>
          ) : null}
        </AppCard>
      ))}
    </ScreenContainer>
  );
};

export const ProgressScreen: React.FC = () => {
  const { t } = useTranslation();
  const { palette } = useTheme();
  const lang = usePreferencesStore((s) => s.language);
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['student-progress'],
    queryFn: () => studentApi.getProgress(),
  });

  return (
    <ScreenContainer>
      <Text style={[typography.h1, { color: palette.textPrimary }]}>{t('student.progress')}</Text>
      {isLoading ? <StateNotice title={t('common.loading')} /> : null}
      {isError ? <StateNotice title={t('common.errorGeneric')} actionLabel={t('common.retry')} onAction={refetch} isError /> : null}
      {data ? (
        <>
          <AppCard>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <Text style={[typography.overline, { color: palette.textSecondary }]}>Examinations</Text>
              {(data.examSummary?.provisionalCount ?? 0) > 0 ? (
                <AppBadge label={`${data.examSummary.provisionalCount} Provisional`} inverted />
              ) : null}
            </View>
            <Text style={[typography.display, { color: palette.textPrimary, marginTop: 4 }]}>
              {data.averageExamPercentage}%
            </Text>
            <Text style={[typography.caption, { color: palette.textSecondary }]}>
              Finalized Exam Average ({data.examSummary?.finalizedCount ?? data.examsCompleted} exams)
            </Text>
          </AppCard>

          <AppCard>
            <Text style={[typography.overline, { color: palette.textSecondary }]}>Graded Assignments</Text>
            <Text style={[typography.h1, { color: palette.accent, marginTop: 4 }]}>
              {data.gradedAssignmentSummary?.averagePercentage ?? 0}%
            </Text>
            <Text style={[typography.caption, { color: palette.textSecondary }]}>
              Separate from exams ({data.gradedAssignmentSummary?.gradedCount ?? 0} graded)
            </Text>
          </AppCard>

          <AppCard>
            <Text style={[typography.h2, { color: palette.textPrimary }]}>Attendance: {data.attendanceRate}%</Text>
            <Text style={[typography.caption, { color: palette.textSecondary, marginTop: 4 }]}>
              Non-graded practice completed: {data.practiceSummary?.completedCount ?? 0} (excluded from academic averages)
            </Text>
          </AppCard>

          {data.assignmentPartProgress?.length ? (
            <>
              <Text style={[typography.h2, { color: palette.textPrimary }]}>Assignment Part Completion</Text>
              {data.assignmentPartProgress.map((ap: any) => {
                const pct =
                  ap.completion?.applicable && ap.completion?.percentage != null
                    ? Math.min(100, Math.max(0, ap.completion.percentage))
                    : 0;
                return (
                  <AppCard key={ap.assignmentId}>
                    <Text style={[typography.h3, { color: palette.textPrimary }]}>
                      {pickLocalized(lang, ap.titleEn, ap.titleTa)}
                    </Text>
                    <Text style={[typography.caption, { color: palette.textSecondary, marginTop: 4 }]}>
                      {ap.completion?.label}
                    </Text>
                    {ap.completion?.applicable ? (
                      <View
                        style={{
                          height: 8,
                          borderRadius: 4,
                          backgroundColor: palette.surfaceMuted,
                          overflow: 'hidden',
                          marginTop: 6,
                        }}
                      >
                        <View style={{ height: 8, width: `${pct}%`, backgroundColor: palette.accent }} />
                      </View>
                    ) : null}
                    {ap.isGraded && ap.marks != null ? (
                      <Text style={[typography.caption, { color: palette.success, marginTop: 4 }]}>
                        Marks: {ap.marks}/{ap.maxMarks} (separate from completion)
                      </Text>
                    ) : null}
                  </AppCard>
                );
              })}
            </>
          ) : null}

          {data.recentExamScores?.length ? (
            <>
              <Text style={[typography.h2, { color: palette.textPrimary }]}>{t('student.recentResults')}</Text>
              {data.recentExamScores.map((att: any) => (
                <AppCard key={att.id}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                    <Text style={[typography.h3, { color: palette.textPrimary, flex: 1 }]}>
                      {pickLocalized(lang, att.examination?.titleEn, att.examination?.titleTa)}
                    </Text>
                    {att.isProvisional ? <AppBadge label="Provisional" inverted /> : null}
                  </View>
                  <Text style={[typography.caption, { color: palette.textSecondary, marginTop: 4 }]}>
                    {att.isPublishedResult === false
                      ? 'Result not published yet'
                      : att.isProvisional
                        ? 'Pending manual marking (excluded from final average)'
                        : `${att.totalMarks} · ${att.percentage}% (${att.status})`}
                  </Text>
                </AppCard>
              ))}
            </>
          ) : null}
        </>
      ) : null}
    </ScreenContainer>
  );
};
