import React, { useEffect, useMemo, useState } from 'react';
import { Image, Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import * as ImagePicker from 'expo-image-picker';
import { useTheme } from '../../theme/ThemeContext';
import { radii, spacing, typography } from '../../theme/tokens';
import {
  ActionGridTile,
  AppBadge,
  AppButton,
  AppCard,
  AppInput,
  BrandHeader,
  ManagementRow,
  ScreenContainer,
  StateNotice,
} from '../../components/ui/Primitives';
import { SelectDropdown } from '../../components/ui/Pickers';
import { useAuthStore } from '../../store/authStore';
import { usePreferencesStore } from '../../store/preferencesStore';
import { pickLocalized } from '../../i18n';
import { assessmentsApi, assignmentsApi, contentApi, examsApi, operationsApi } from '../../api/endpoints';
import { AssignmentWorkCategory, MaterialCategory } from '../../types/domain';
import {
  downloadExamReport,
  pickDocumentForUpload,
  PickedDocumentFile,
  uploadFileToStorage,
} from '../../utils/fileManager';

export const TeacherDashboardScreen: React.FC<{ navigation: any }> = ({ navigation }) => {
  const { t } = useTranslation();
  const { palette } = useTheme();
  const user = useAuthStore((s) => s.user);
  const lang = usePreferencesStore((s) => s.language);
  const assignments = user?.teacher?.teacherAssignments ?? [];

  return (
    <ScreenContainer>
      <BrandHeader subtitle={user?.teacher?.employeeNumber || 'Faculty Dashboard'} />

      <View style={{ marginBottom: spacing.xs }}>
        <Text style={[typography.body, { color: palette.textSecondary }]}>Welcome,</Text>
        <Text style={[typography.display, { color: palette.textPrimary }]}>{user?.fullName}</Text>
      </View>

      {/* 3x2 Teacher Action Tile Grid */}
      <View style={styles.gridRow}>
        <ActionGridTile label={t('student.timetable')} iconName="calendar" onPress={() => navigation.navigate('TeacherTimetable')} />
        <ActionGridTile label={t('nav.content')} iconName="content" onPress={() => navigation.navigate('TeacherContent')} />
        <ActionGridTile label={t('teacher.markAttendance')} iconName="check-circle" onPress={() => navigation.navigate('TeacherAttendance')} />
        <ActionGridTile
          label={t('teacher.createExam')}
          iconName="exams"
          onPress={() => navigation.navigate('TeacherExamBuilder')}
          accent
        />
        <ActionGridTile label={t('nav.grading')} iconName="grading" onPress={() => navigation.navigate('TeacherGrading')} />
        <ActionGridTile
          label={t('teacher.classAnnouncement')}
          iconName="megaphone"
          onPress={() => navigation.navigate('TeacherAnnouncement')}
        />
      </View>

      <Text style={[typography.h2, { color: palette.textPrimary, marginTop: spacing.sm }]}>
        {t('teacher.assignedClasses')}
      </Text>
      {assignments.length === 0 ? <StateNotice title={t('common.noData')} /> : null}
      {assignments.map((a) => (
        <ManagementRow
          key={a.id}
          iconText={a.subject.code.slice(0, 2).toUpperCase()}
          label={`${pickLocalized(lang, a.grade.nameEn, a.grade.nameTa)} — ${pickLocalized(lang, a.subject.nameEn, a.subject.nameTa)}`}
          subtitle="Tap to mark attendance or view schedule"
          onPress={() => navigation.navigate('TeacherAttendance')}
        />
      ))}
    </ScreenContainer>
  );
};

export const TeacherContentScreen: React.FC = () => {
  const { t } = useTranslation();
  const { palette } = useTheme();
  const user = useAuthStore((s) => s.user);
  const lang = usePreferencesStore((s) => s.language);
  const qc = useQueryClient();

  const firstAssignment = user?.teacher?.teacherAssignments?.[0];
  const [selectedAssignmentId, setSelectedAssignmentId] = useState(firstAssignment?.id ?? '');
  const activeAssignment =
    user?.teacher?.teacherAssignments?.find((a) => a.id === selectedAssignmentId) ?? firstAssignment;

  const [titleEn, setTitleEn] = useState('');
  const [titleTa, setTitleTa] = useState('');
  const [bodyEn, setBodyEn] = useState('');
  const [bodyTa, setBodyTa] = useState('');
  const [videoUrl, setVideoUrl] = useState('');
  const [category, setCategory] = useState<MaterialCategory>('NOTES');
  const [pickedFile, setPickedFile] = useState<PickedDocumentFile | null>(null);
  const [uploadPct, setUploadPct] = useState<number | null>(null);
  const [statusMsg, setStatusMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const { data: myMaterials } = useQuery({
    queryKey: ['teacher-materials'],
    queryFn: () => contentApi.list(),
  });

  const togglePublish = useMutation({
    mutationFn: ({ id, isPublished }: { id: string; isPublished: boolean }) => contentApi.setPublish(id, isPublished),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['teacher-materials'] }),
  });

  const createMutation = useMutation({
    mutationFn: async () => {
      const created = await contentApi.create({
        gradeId: activeAssignment!.grade.id,
        subjectId: activeAssignment!.subject.id,
        titleEn: titleEn.trim(),
        titleTa: (titleTa || titleEn).trim(),
        bodyEn: bodyEn.trim(),
        bodyTa: (bodyTa || bodyEn).trim(),
        category,
        videoUrl: videoUrl.trim() || undefined,
        submitForApproval: true,
      });

      if (pickedFile && created?.id) {
        setUploadPct(0);
        const uploaded = await uploadFileToStorage({
          fileUri: pickedFile.uri,
          originalName: pickedFile.name,
          mimeType: pickedFile.mimeType,
          sizeBytes: pickedFile.sizeBytes,
          scope: 'MATERIAL',
          gradeId: activeAssignment!.grade.id,
          subjectId: activeAssignment!.subject.id,
          onProgress: (frac) => setUploadPct(Math.round(frac * 100)),
        });
        await contentApi.attachFile(created.id, {
          objectId: uploaded.objectId,
          titleEn: pickedFile.name,
        });
      }
      return created;
    },
    onSuccess: () => {
      setTitleEn('');
      setTitleTa('');
      setBodyEn('');
      setBodyTa('');
      setVideoUrl('');
      setPickedFile(null);
      setUploadPct(null);
      setStatusMsg({ ok: true, text: 'Material submitted successfully.' });
      qc.invalidateQueries({ queryKey: ['teacher-materials'] });
    },
    onError: (err: any) => {
      setUploadPct(null);
      const msg = err?.response?.data?.error?.message || err?.message || t('common.errorGeneric');
      setStatusMsg({ ok: false, text: msg });
    },
  });

  return (
    <ScreenContainer>
      <Text style={[typography.h1, { color: palette.textPrimary }]}>{t('teacher.uploadContent')}</Text>

      <View style={styles.chipRow}>
        {user?.teacher?.teacherAssignments?.map((a) => {
          const active = a.id === activeAssignment?.id;
          return (
            <Pressable
              key={a.id}
              onPress={() => setSelectedAssignmentId(a.id)}
              style={[
                styles.chip,
                { backgroundColor: active ? palette.accent : palette.surface, borderColor: palette.borderStrong },
              ]}
            >
              <Text style={[typography.caption, { color: active ? palette.accentText : palette.textPrimary }]}>
                {pickLocalized(lang, a.grade.nameEn, a.grade.nameTa)} · {a.subject.code}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {activeAssignment ? (
        <AppCard>
          <View style={styles.chipRow}>
            {(['NOTES', 'FORMULA', 'TOPIC_LESSON', 'PRACTICAL', 'MODEL_PAPER', 'VIDEO_LESSON'] as MaterialCategory[]).map(
              (cat) => (
                <Pressable
                  key={cat}
                  onPress={() => setCategory(cat)}
                  style={[
                    styles.chip,
                    { backgroundColor: category === cat ? palette.accent : palette.surface, borderColor: palette.border },
                  ]}
                >
                  <Text style={[typography.caption, { color: category === cat ? palette.accentText : palette.textPrimary }]}>
                    {cat}
                  </Text>
                </Pressable>
              ),
            )}
          </View>
          <AppInput label="Title (English)" value={titleEn} onChangeText={setTitleEn} />
          <AppInput label="Title (Tamil)" value={titleTa} onChangeText={setTitleTa} />
          <AppInput label="Lesson Notes (English)" value={bodyEn} onChangeText={setBodyEn} multiline />
          <AppInput label="Lesson Notes (Tamil)" value={bodyTa} onChangeText={setBodyTa} multiline />
          <AppInput label="Video URL (Optional)" value={videoUrl} onChangeText={setVideoUrl} autoCapitalize="none" />
          <AppButton
            title={pickedFile ? `Attached: ${pickedFile.name}` : 'Attach File (PDF/DOCX/PPTX/Image/Video)'}
            variant="outline"
            onPress={async () => {
              const f = await pickDocumentForUpload();
              if (f) setPickedFile(f);
            }}
            style={{ marginBottom: spacing.sm }}
          />
          {uploadPct != null ? (
            <Text style={[typography.caption, { color: palette.accent, marginBottom: 8 }]}>
              Uploading to Backblaze B2... {uploadPct}%
            </Text>
          ) : null}
          {statusMsg ? (
            <Text style={[typography.caption, { color: statusMsg.ok ? palette.success : palette.danger, marginBottom: 8 }]}>
              {statusMsg.text}
            </Text>
          ) : null}
          <AppButton
            title={t('common.submit')}
            onPress={() => {
              if (!titleEn.trim()) {
                setStatusMsg({ ok: false, text: 'Title (English) is required.' });
                return;
              }
              createMutation.mutate();
            }}
            loading={createMutation.isPending}
          />
        </AppCard>
      ) : (
        <StateNotice title="No assigned classes yet" />
      )}

      <Text style={[typography.h2, { color: palette.textPrimary }]}>My Submissions</Text>
      {myMaterials?.map((m) => (
        <AppCard key={m.id}>
          <View style={styles.rowBetween}>
            <AppBadge label={m.approvalStatus} inverted={m.approvalStatus === 'PENDING'} />
            <AppBadge label={m.isPublished === false ? 'UNPUBLISHED' : m.category} />
          </View>
          <Text style={[typography.h3, { color: palette.textPrimary, marginTop: 6 }]}>
            {pickLocalized(lang, m.titleEn, m.titleTa)}
          </Text>
          {m.rejectionReason ? (
            <Text style={[typography.caption, { color: palette.danger, marginTop: 4 }]}>
              Rejection: {m.rejectionReason}
            </Text>
          ) : null}
          <View style={{ marginTop: spacing.sm }}>
            <AppButton
              title={m.isPublished === false ? 'Publish' : 'Unpublish'}
              variant="outline"
              onPress={() => togglePublish.mutate({ id: m.id, isPublished: m.isPublished === false })}
              loading={togglePublish.isPending && togglePublish.variables?.id === m.id}
            />
          </View>
        </AppCard>
      ))}
    </ScreenContainer>
  );
};

export const TeacherGradingScreen: React.FC = () => {
  const { t } = useTranslation();
  const { palette } = useTheme();
  const user = useAuthStore((s) => s.user);
  const lang = usePreferencesStore((s) => s.language);
  const qc = useQueryClient();

  const teacherAssignments = useMemo(() => user?.teacher?.teacherAssignments ?? [], [user]);
  const gradeOptions = useMemo(() => {
    const map = new Map<string, { value: string; label: string }>();
    for (const ta of teacherAssignments) {
      if (!map.has(ta.grade.id)) {
        map.set(ta.grade.id, { value: ta.grade.id, label: pickLocalized(lang, ta.grade.nameEn, ta.grade.nameTa) });
      }
    }
    return [...map.values()];
  }, [teacherAssignments, lang]);

  const [asgGradeId, setAsgGradeId] = useState(() => gradeOptions[0]?.value ?? '');
  const subjectOptions = useMemo(() => {
    const map = new Map<string, { value: string; label: string }>();
    for (const ta of teacherAssignments) {
      if (ta.grade.id === asgGradeId && !map.has(ta.subject.id)) {
        map.set(ta.subject.id, {
          value: ta.subject.id,
          label: pickLocalized(lang, ta.subject.nameEn, ta.subject.nameTa),
        });
      }
    }
    return [...map.values()];
  }, [teacherAssignments, asgGradeId, lang]);

  const [asgSubjectId, setAsgSubjectId] = useState('');
  useEffect(() => {
    if (subjectOptions.length === 1) {
      setAsgSubjectId(subjectOptions[0].value);
    } else if (!subjectOptions.some((o) => o.value === asgSubjectId)) {
      setAsgSubjectId(subjectOptions[0]?.value ?? '');
    }
  }, [subjectOptions, asgSubjectId]);

  const [titleEn, setTitleEn] = useState('');
  const [instructionsEn, setInstructionsEn] = useState('');
  const [workCategory, setWorkCategory] = useState<AssignmentWorkCategory>('HOMEWORK');
  const [isGraded, setIsGraded] = useState(true);
  const [allowLate, setAllowLate] = useState(true);
  const [draftParts, setDraftParts] = useState<Array<{ title: string; isRequired: boolean }>>([]);
  const [newPartTitle, setNewPartTitle] = useState('');
  const [newPartRequired, setNewPartRequired] = useState(true);
  const [refImage, setRefImage] = useState<{ uri: string; name: string; mimeType: string } | null>(null);
  const [selectedAssignmentId, setSelectedAssignmentId] = useState<string | null>(null);
  const [marksInput, setMarksInput] = useState<Record<string, string>>({});
  const [asgAnalyticsId, setAsgAnalyticsId] = useState<string | null>(null);
  const [asgStatusFilter, setAsgStatusFilter] = useState<string>('ALL');
  const [asgMsg, setAsgMsg] = useState<string | null>(null);

  const { data: policies } = useQuery({
    queryKey: ['assessment-policies'],
    queryFn: assessmentsApi.getPolicies,
  });

  const assignmentPolicyMode = useMemo(() => {
    const found = policies?.assignments?.find((p) => p.categoryKey === workCategory);
    if (found) return found.policyMode;
    if (workCategory === 'HOMEWORK' || workCategory === 'WORKSHEET') return 'DIRECT_PUBLISH';
    if (workCategory === 'PROJECT' || workCategory === 'RESEARCH') return 'MANDATORY_ADMIN_APPROVAL';
    return 'OPTIONAL_APPROVAL';
  }, [policies, workCategory]);

  const asgCanDirectPublish = assignmentPolicyMode === 'DIRECT_PUBLISH';

  const { data: asgAnalytics, isLoading: asgAnalyticsLoading } = useQuery({
    queryKey: ['assignment-analytics', asgAnalyticsId, asgStatusFilter],
    enabled: Boolean(asgAnalyticsId),
    queryFn: () => assignmentsApi.getAnalytics(asgAnalyticsId!, asgStatusFilter),
  });

  const grantExtMutation = useMutation({
    mutationFn: ({ assignmentId, studentId }: { assignmentId: string; studentId: string }) =>
      assignmentsApi.grantExtension(assignmentId, {
        studentId,
        revisedDueDate: new Date(Date.now() + 3 * 24 * 3600_000).toISOString(),
        reason: 'Individual +3 day extension',
      }),
    onSuccess: () => {
      setAsgMsg('Granted +3 day individual extension.');
      qc.invalidateQueries({ queryKey: ['assignment-analytics', asgAnalyticsId, asgStatusFilter] });
    },
    onError: (err: any) => setAsgMsg(err?.response?.data?.error?.message || t('common.errorGeneric')),
  });

  const pickRefImage = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) return;
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.85,
    });
    if (res.canceled || !res.assets?.[0]) return;
    const asset = res.assets[0];
    setRefImage({
      uri: asset.uri,
      name: asset.fileName || `ref_${Date.now()}.jpg`,
      mimeType: asset.mimeType || 'image/jpeg',
    });
  };

  const { data: assignments } = useQuery({
    queryKey: ['teacher-assignments-list'],
    queryFn: () => assignmentsApi.list(),
  });

  const { data: submissions } = useQuery({
    queryKey: ['assignment-submissions', selectedAssignmentId],
    enabled: Boolean(selectedAssignmentId),
    queryFn: () => assignmentsApi.listSubmissions(selectedAssignmentId!),
  });

  const { data: exams } = useQuery({ queryKey: ['teacher-exams'], queryFn: () => examsApi.list() });
  const { data: myAssessments } = useQuery({
    queryKey: ['teacher-assessments-mine'],
    queryFn: () => assessmentsApi.getTeacherMine(),
  });
  const [approvalMsg, setApprovalMsg] = useState<string | null>(null);
  const [analyticsExamId, setAnalyticsExamId] = useState<string | null>(null);
  const [extExamId, setExtExamId] = useState<string | null>(null);
  const [reportBusy, setReportBusy] = useState<string | null>(null);

  const { data: examAnalytics, isLoading: analyticsLoading } = useQuery({
    queryKey: ['exam-analytics', analyticsExamId],
    enabled: Boolean(analyticsExamId),
    queryFn: () => examsApi.getAnalytics(analyticsExamId!),
  });

  const { data: extRequests, isLoading: extLoading } = useQuery({
    queryKey: ['exam-ext-requests', extExamId],
    enabled: Boolean(extExamId),
    queryFn: () => examsApi.listExtensionRequests(extExamId!),
  });

  const decideExtMutation = useMutation({
    mutationFn: ({
      requestId,
      decision,
      approvedMinutes,
    }: {
      requestId: string;
      decision: 'APPROVE' | 'REJECT';
      approvedMinutes?: number;
    }) =>
      examsApi.decideExtensionRequest(requestId, {
        decision,
        approvedMinutes,
        comment: decision === 'APPROVE' ? `Granted +${approvedMinutes ?? 20}m` : 'Rejected by teacher',
      }),
    onSuccess: () => {
      setApprovalMsg('Extension decision saved.');
      qc.invalidateQueries({ queryKey: ['exam-ext-requests', extExamId] });
    },
    onError: (err: any) => setApprovalMsg(err?.response?.data?.error?.message || t('common.errorGeneric')),
  });

  const handleDownloadReport = async (examId: string, format: 'pdf' | 'xlsx') => {
    const busyKey = `${examId}-${format}`;
    setReportBusy(busyKey);
    try {
      await downloadExamReport(examId, format);
    } catch (err: any) {
      setApprovalMsg(err?.message || 'Failed to download report.');
    } finally {
      setReportBusy(null);
    }
  };

  const submitApprovalMutation = useMutation({
    mutationFn: ({ entityType, id }: { entityType: 'EXAMINATION' | 'ASSIGNMENT'; id: string }) =>
      assessmentsApi.submitForApproval(entityType, id),
    onSuccess: () => {
      setApprovalMsg('Submitted for Admin approval.');
      qc.invalidateQueries({ queryKey: ['teacher-assessments-mine'] });
    },
    onError: (err: any) => setApprovalMsg(err?.response?.data?.error?.message || t('common.errorGeneric')),
  });

  const publishApprovedMutation = useMutation({
    mutationFn: ({ entityType, id }: { entityType: 'EXAMINATION' | 'ASSIGNMENT'; id: string }) =>
      assessmentsApi.publish(entityType, id),
    onSuccess: () => {
      setApprovalMsg('Assessment published to students.');
      qc.invalidateQueries({ queryKey: ['teacher-assessments-mine'] });
    },
    onError: (err: any) => setApprovalMsg(err?.response?.data?.error?.message || t('common.errorGeneric')),
  });

  const createAssignment = useMutation({
    mutationFn: async () => {
      const created = await assignmentsApi.create({
        gradeId: asgGradeId,
        subjectId: asgSubjectId,
        title: titleEn.trim(),
        instructions: instructionsEn.trim(),
        workCategory,
        isGraded,
        allowLateSubmission: allowLate,
        isPublished: asgCanDirectPublish,
        dueDate: new Date(Date.now() + 7 * 24 * 3600_000).toISOString(),
        ...(draftParts.length > 0
          ? { parts: draftParts.map((p, idx) => ({ title: p.title, isRequired: p.isRequired, sortOrder: idx })) }
          : {}),
      });
      if (refImage && created?.id) {
        await assignmentsApi.uploadReferenceImage(created.id, refImage);
      }
      return created;
    },
    onSuccess: (created) => {
      setTitleEn('');
      setInstructionsEn('');
      setDraftParts([]);
      setNewPartTitle('');
      setRefImage(null);
      setAsgMsg(
        created?.isPublished
          ? 'Assignment published directly.'
          : 'Assignment saved as DRAFT (Admin approval required).',
      );
      qc.invalidateQueries({ queryKey: ['teacher-assignments-list'] });
      qc.invalidateQueries({ queryKey: ['teacher-assessments-mine'] });
    },
    onError: (err: any) => setAsgMsg(err?.response?.data?.error?.message || t('common.errorGeneric')),
  });

  const gradeSub = useMutation({
    mutationFn: ({ subId, marks }: { subId: string; marks: number }) => assignmentsApi.gradeSubmission(subId, marks),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['assignment-submissions', selectedAssignmentId] }),
  });

  return (
    <ScreenContainer>
      <Text style={[typography.h1, { color: palette.textPrimary }]}>{t('nav.grading')}</Text>

      {teacherAssignments.length > 0 ? (
        <AppCard>
          <View style={styles.rowBetween}>
            <Text style={[typography.h3, { color: palette.textPrimary }]}>
              {t('teacher.createAssignment')}
            </Text>
            <AppBadge label={asgCanDirectPublish ? 'Direct Publish' : 'Admin Approval'} inverted={!asgCanDirectPublish} />
          </View>
          <View style={{ marginTop: spacing.sm }}>
            <SelectDropdown label="Class / Grade" value={asgGradeId} options={gradeOptions} onSelect={setAsgGradeId} />
            <SelectDropdown
              label="Subject"
              value={asgSubjectId}
              options={subjectOptions}
              disabled={subjectOptions.length <= 1}
              onSelect={setAsgSubjectId}
            />
          </View>
          <View style={styles.chipRow}>
            {(['HOMEWORK', 'WORKSHEET', 'WRITTEN_WORK', 'PRACTICAL', 'PROJECT', 'RESEARCH', 'CUSTOM'] as const).map(
              (wc) => (
                <Pressable
                  key={wc}
                  onPress={() => setWorkCategory(wc)}
                  style={[
                    styles.chip,
                    {
                      backgroundColor: workCategory === wc ? palette.accent : palette.surface,
                      borderColor: palette.border,
                    },
                  ]}
                >
                  <Text style={[typography.caption, { color: workCategory === wc ? palette.accentText : palette.textPrimary }]}>
                    {wc.replace(/_/g, ' ')}
                  </Text>
                </Pressable>
              ),
            )}
          </View>
          <AppInput label="Title" value={titleEn} onChangeText={setTitleEn} />
          <AppInput label="Instructions" value={instructionsEn} onChangeText={setInstructionsEn} multiline />

          <View style={styles.rowBetween}>
            <Text style={[typography.body, { color: palette.textPrimary }]}>Graded Assignment</Text>
            <Switch value={isGraded} onValueChange={setIsGraded} />
          </View>
          <View style={[styles.rowBetween, { marginBottom: spacing.sm }]}>
            <Text style={[typography.body, { color: palette.textPrimary }]}>Allow Late Submission</Text>
            <Switch value={allowLate} onValueChange={setAllowLate} />
          </View>

          <AppButton
            title={refImage ? `Ref Image: ${refImage.name}` : 'Attach Reference Image'}
            variant="outline"
            onPress={pickRefImage}
            style={{ marginBottom: spacing.sm }}
          />
          {refImage ? (
            <Image
              source={{ uri: refImage.uri }}
              style={{ width: '100%', height: 140, borderRadius: radii.md, marginBottom: spacing.sm }}
              resizeMode="contain"
            />
          ) : null}

          <Text style={[typography.caption, { color: palette.textSecondary, fontWeight: '700', marginBottom: 4 }]}>
            Parts ({draftParts.length})
          </Text>
          {draftParts.map((p, i) => (
            <Text key={i} style={[typography.caption, { color: palette.textPrimary }]}>
              • {p.title} ({p.isRequired ? 'Required' : 'Optional'})
            </Text>
          ))}
          <AppInput
            placeholder="Add part title (e.g. Part 1 - Questions 1-5)"
            value={newPartTitle}
            onChangeText={setNewPartTitle}
          />
          <View style={{ flexDirection: 'row', gap: 8, marginBottom: spacing.sm, alignItems: 'center' }}>
            <Pressable
              onPress={() => setNewPartRequired((v) => !v)}
              style={[
                styles.chip,
                { backgroundColor: newPartRequired ? palette.accent : palette.surface, borderColor: palette.border },
              ]}
            >
              <Text style={[typography.caption, { color: newPartRequired ? palette.accentText : palette.textPrimary }]}>
                {newPartRequired ? 'Required' : 'Optional'}
              </Text>
            </Pressable>
            <AppButton
              title="+ Add Part"
              variant="outline"
              onPress={() => {
                if (!newPartTitle.trim()) return;
                setDraftParts((prev) => [...prev, { title: newPartTitle.trim(), isRequired: newPartRequired }]);
                setNewPartTitle('');
              }}
              style={{ flex: 1 }}
            />
          </View>

          {asgMsg ? <Text style={[typography.caption, { color: palette.accent, marginBottom: 6 }]}>{asgMsg}</Text> : null}
          <AppButton
            title={asgCanDirectPublish ? 'Publish Assignment' : 'Save Draft'}
            onPress={() => createAssignment.mutate()}
            loading={createAssignment.isPending}
            disabled={!titleEn.trim() || !instructionsEn.trim() || !asgGradeId || !asgSubjectId}
          />
        </AppCard>
      ) : null}

      <Text style={[typography.h2, { color: palette.textPrimary }]}>{t('student.assignments')}</Text>
      {assignments?.map((a) => {
        const showAnalytics = asgAnalyticsId === a.id;
        return (
          <AppCard key={a.id}>
            <Pressable onPress={() => setSelectedAssignmentId(a.id)}>
              <View style={styles.rowBetween}>
                <Text style={[typography.h3, { color: palette.textPrimary, flex: 1 }]}>
                  {pickLocalized(lang, a.titleEn, a.titleTa)}
                </Text>
                {a.workCategory ? <AppBadge label={a.workCategory.replace(/_/g, ' ')} /> : null}
              </View>
              <Text style={[typography.caption, { color: palette.textSecondary }]}>
                Tap to review submissions · {a.isGraded === false ? 'Practice' : `Max ${a.maxMarks}`}
              </Text>
            </Pressable>
            <AppButton
              title={showAnalytics ? 'Hide Analytics' : 'Completion Analytics'}
              variant="outline"
              onPress={() => setAsgAnalyticsId(showAnalytics ? null : a.id)}
              style={{ marginTop: spacing.sm }}
            />
            {showAnalytics ? (
              <View style={{ marginTop: spacing.sm, gap: 6 }}>
                <View style={styles.chipRow}>
                  {(['ALL', 'NOT_STARTED', 'IN_PROGRESS', 'SUBMITTED', 'NEEDS_CORRECTION', 'COMPLETED'] as const).map(
                    (st) => (
                      <Pressable
                        key={st}
                        onPress={() => setAsgStatusFilter(st)}
                        style={[
                          styles.chip,
                          {
                            backgroundColor: asgStatusFilter === st ? palette.accent : palette.surface,
                            borderColor: palette.border,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            typography.caption,
                            { color: asgStatusFilter === st ? palette.accentText : palette.textPrimary },
                          ]}
                        >
                          {st.replace(/_/g, ' ')}
                        </Text>
                      </Pressable>
                    ),
                  )}
                </View>
                {asgAnalyticsLoading ? (
                  <Text style={[typography.caption, { color: palette.textSecondary }]}>Loading analytics...</Text>
                ) : asgAnalytics ? (
                  <>
                    <Text style={[typography.caption, { color: palette.textPrimary }]}>
                      Completed: {asgAnalytics.counts.completedCount} · In Progress: {asgAnalytics.counts.inProgressCount} ·
                      Correction: {asgAnalytics.counts.needsCorrectionCount} · Not Started:{' '}
                      {asgAnalytics.counts.notStartedCount} · Late: {asgAnalytics.counts.lateCount}
                    </Text>
                    <Text style={[typography.caption, { color: palette.textSecondary }]}>
                      {asgAnalytics.marksSummary.isGraded
                        ? `Avg Marks: ${asgAnalytics.marksSummary.averageMarks ?? 'N/A'} (${asgAnalytics.marksSummary.averagePercentage ?? 'N/A'}%)`
                        : 'Non-graded practice assignment (excluded from averages)'}
                    </Text>
                    {asgAnalytics.commonlyIncompleteParts?.length > 0 ? (
                      <Text style={[typography.caption, { color: palette.textSecondary }]}>
                        Most Incomplete: {asgAnalytics.commonlyIncompleteParts[0].title} (
                        {asgAnalytics.commonlyIncompleteParts[0].incompleteCount} students)
                      </Text>
                    ) : null}
                    {asgAnalytics.students?.map((st: any) => (
                      <View
                        key={st.studentId}
                        style={{
                          padding: 8,
                          borderWidth: 1,
                          borderColor: palette.border,
                          borderRadius: radii.sm,
                          gap: 4,
                        }}
                      >
                        <View style={styles.rowBetween}>
                          <Text style={[typography.caption, { color: palette.textPrimary, fontWeight: '700' }]}>
                            {st.studentName}
                          </Text>
                          <AppBadge label={st.overallStatus.replace(/_/g, ' ')} />
                        </View>
                        <Text style={[typography.caption, { color: palette.textSecondary }]}>
                          {st.completion.label}
                          {st.marks != null ? ` · Marks: ${st.marks}` : ''}
                        </Text>
                        <AppButton
                          title="Grant +3d Extension"
                          variant="outline"
                          onPress={() =>
                            grantExtMutation.mutate({ assignmentId: a.id, studentId: st.studentId })
                          }
                        />
                      </View>
                    ))}
                  </>
                ) : null}
              </View>
            ) : null}
          </AppCard>
        );
      })}

      {submissions?.map((s: any) => (
        <AppCard key={s.id}>
          <Text style={[typography.h3, { color: palette.textPrimary }]}>{s.student.user.fullName}</Text>
          <Text style={[typography.body, { color: palette.textSecondary, marginVertical: 6 }]}>{s.answerText}</Text>
          <AppInput
            label="Marks"
            keyboardType="numeric"
            value={marksInput[s.id] ?? (s.marks != null ? String(s.marks) : '')}
            onChangeText={(val: string) => setMarksInput((p) => ({ ...p, [s.id]: val }))}
          />
          <AppButton
            title="Save Grade"
            onPress={() => gradeSub.mutate({ subId: s.id, marks: Number(marksInput[s.id] || 0) })}
          />
        </AppCard>
      ))}

      <Text style={[typography.h2, { color: palette.textPrimary }]}>{t('nav.exams')}</Text>
      {exams?.map((ex) => {
        const showAnalytics = analyticsExamId === ex.id;
        const showExtensions = extExamId === ex.id;
        return (
          <AppCard key={ex.id}>
            <Text style={[typography.h3, { color: palette.textPrimary }]}>
              {pickLocalized(lang, ex.titleEn, ex.titleTa)}
            </Text>
            <Text style={[typography.caption, { color: palette.textSecondary }]}>
              Attempts: {ex._count?.attempts ?? 0} · Questions: {ex._count?.examQuestions ?? 0} · Total: {ex.totalMarks}
            </Text>
            <View style={{ flexDirection: 'row', gap: 8, marginTop: spacing.sm }}>
              <AppButton
                title={showAnalytics ? 'Hide Analytics' : 'Analytics'}
                variant="outline"
                onPress={() => setAnalyticsExamId(showAnalytics ? null : ex.id)}
                style={{ flex: 1 }}
              />
              <AppButton
                title={showExtensions ? 'Hide Extensions' : 'Extensions'}
                variant="outline"
                onPress={() => setExtExamId(showExtensions ? null : ex.id)}
                style={{ flex: 1 }}
              />
            </View>

            {showAnalytics ? (
              <View style={{ marginTop: spacing.sm, gap: 6 }}>
                {analyticsLoading ? (
                  <Text style={[typography.caption, { color: palette.textSecondary }]}>Loading analytics...</Text>
                ) : examAnalytics ? (
                  <>
                    {examAnalytics.isProvisional ? (
                      <AppBadge label="Provisional — Pending Manual Grading" inverted />
                    ) : null}
                    <Text style={[typography.caption, { color: palette.textPrimary }]}>
                      Eligible: {examAnalytics.counts.eligibleCount} · Submitted: {examAnalytics.counts.submittedCount} · Absent:{' '}
                      {examAnalytics.counts.absentCount} · Pending Manual: {examAnalytics.counts.pendingManualCount}
                    </Text>
                    <Text style={[typography.caption, { color: palette.textSecondary }]}>
                      Avg: {examAnalytics.averageMarks ?? 'N/A'} · High: {examAnalytics.highestMarks ?? 'N/A'} · Low:{' '}
                      {examAnalytics.lowestMarks ?? 'N/A'} · Pass Rate:{' '}
                      {examAnalytics.passRate != null ? `${examAnalytics.passRate}%` : 'N/A'}
                    </Text>
                    {examAnalytics.hardestQuestions?.length > 0 ? (
                      <View style={{ marginTop: 4 }}>
                        <Text style={[typography.caption, { color: palette.textPrimary, fontWeight: '700' }]}>
                          Most Missed Questions:
                        </Text>
                        {examAnalytics.hardestQuestions.slice(0, 3).map((hq: any) => (
                          <Text key={hq.questionId} style={[typography.caption, { color: palette.textSecondary }]}>
                            • Q{hq.order} ({hq.accuracyPct}% correct): {hq.promptEn.slice(0, 60)}
                          </Text>
                        ))}
                      </View>
                    ) : null}
                    {examAnalytics.topicPerformance?.length > 0 ? (
                      <View style={{ marginTop: 4 }}>
                        <Text style={[typography.caption, { color: palette.textPrimary, fontWeight: '700' }]}>
                          Topic Performance:
                        </Text>
                        {examAnalytics.topicPerformance.map((tp: any) => (
                          <Text key={tp.topicId} style={[typography.caption, { color: palette.textSecondary }]}>
                            • {pickLocalized(lang, tp.topicTitleEn, tp.topicTitleTa)}: {tp.accuracyPct}% ({tp.classification})
                          </Text>
                        ))}
                      </View>
                    ) : null}
                    <View style={{ flexDirection: 'row', gap: 8, marginTop: 6 }}>
                      <AppButton
                        title="Download PDF"
                        variant="outline"
                        onPress={() => handleDownloadReport(ex.id, 'pdf')}
                        loading={reportBusy === `${ex.id}-pdf`}
                        style={{ flex: 1 }}
                      />
                      <AppButton
                        title="Download Excel"
                        variant="outline"
                        onPress={() => handleDownloadReport(ex.id, 'xlsx')}
                        loading={reportBusy === `${ex.id}-xlsx`}
                        style={{ flex: 1 }}
                      />
                    </View>
                  </>
                ) : null}
              </View>
            ) : null}

            {showExtensions ? (
              <View style={{ marginTop: spacing.sm, gap: 6 }}>
                {extLoading ? (
                  <Text style={[typography.caption, { color: palette.textSecondary }]}>Loading requests...</Text>
                ) : !extRequests || extRequests.length === 0 ? (
                  <Text style={[typography.caption, { color: palette.textSecondary }]}>No extra-time requests.</Text>
                ) : (
                  extRequests.map((reqItem: any) => (
                    <View
                      key={reqItem.id}
                      style={{
                        padding: 8,
                        borderWidth: 1,
                        borderColor: palette.border,
                        borderRadius: radii.sm,
                        gap: 4,
                      }}
                    >
                      <View style={styles.rowBetween}>
                        <Text style={[typography.caption, { color: palette.textPrimary, fontWeight: '700' }]}>
                          {reqItem.student?.user?.fullName || 'Student'} (+{reqItem.requestedMinutes}m)
                        </Text>
                        <AppBadge label={reqItem.status} />
                      </View>
                      <Text style={[typography.caption, { color: palette.textSecondary }]}>{reqItem.reason}</Text>
                      {reqItem.status === 'PENDING' ? (
                        <View style={{ flexDirection: 'row', gap: 8, marginTop: 4 }}>
                          <AppButton
                            title={`Approve +${reqItem.requestedMinutes}m`}
                            onPress={() =>
                              decideExtMutation.mutate({
                                requestId: reqItem.id,
                                decision: 'APPROVE',
                                approvedMinutes: reqItem.requestedMinutes,
                              })
                            }
                            style={{ flex: 1 }}
                          />
                          <AppButton
                            title="Reject"
                            variant="outline"
                            onPress={() =>
                              decideExtMutation.mutate({
                                requestId: reqItem.id,
                                decision: 'REJECT',
                              })
                            }
                          />
                        </View>
                      ) : null}
                    </View>
                  ))
                )}
              </View>
            ) : null}
          </AppCard>
        );
      })}

      <Text style={[typography.h2, { color: palette.textPrimary }]}>My Assessments & Approval Status</Text>
      {approvalMsg ? <Text style={[typography.caption, { color: palette.accent }]}>{approvalMsg}</Text> : null}
      {myAssessments?.map((item: any) => {
        const canSubmit =
          item.approvalStatus === 'DRAFT' ||
          item.approvalStatus === 'REJECTED' ||
          item.approvalStatus === 'REVISION_REQUIRED';
        const canPublish = item.approvalStatus === 'APPROVED';
        return (
          <AppCard glass key={`mine-${item.entityType}-${item.id}`}>
            <View style={styles.rowBetween}>
              <AppBadge label={item.category || item.entityType} />
              <AppBadge label={(item.approvalStatus || 'DRAFT').replace(/_/g, ' ')} inverted={canSubmit} />
            </View>
            <Text style={[typography.h3, { color: palette.textPrimary, marginTop: 6 }]}>
              {pickLocalized(lang, item.titleEn, item.titleTa)}
            </Text>
            {item.reviewComment ? (
              <Text style={[typography.caption, { color: palette.danger, marginTop: 4 }]}>
                Admin Feedback: {item.reviewComment}
              </Text>
            ) : null}
            <View style={{ flexDirection: 'row', gap: 8, marginTop: spacing.sm }}>
              {canSubmit ? (
                <AppButton
                  title={item.approvalStatus === 'DRAFT' ? 'Submit for Approval' : 'Resubmit'}
                  onPress={() => submitApprovalMutation.mutate({ entityType: item.entityType, id: item.id })}
                  loading={submitApprovalMutation.isPending && submitApprovalMutation.variables?.id === item.id}
                  style={{ flex: 1 }}
                />
              ) : null}
              {canPublish ? (
                <AppButton
                  title="Publish"
                  onPress={() => publishApprovedMutation.mutate({ entityType: item.entityType, id: item.id })}
                  loading={publishApprovedMutation.isPending && publishApprovedMutation.variables?.id === item.id}
                  style={{ flex: 1 }}
                />
              ) : null}
            </View>
          </AppCard>
        );
      })}
    </ScreenContainer>
  );
};

export const TeacherAttendanceScreen: React.FC = () => {
  const { t } = useTranslation();
  const { palette } = useTheme();
  const user = useAuthStore((s) => s.user);
  const gradeId = user?.teacher?.teacherAssignments?.[0]?.grade.id;
  const [statuses, setStatuses] = useState<Record<string, 'PRESENT' | 'ABSENT' | 'LATE'>>({});

  const { data: students } = useQuery({
    queryKey: ['grade-students', gradeId],
    enabled: Boolean(gradeId),
    queryFn: () => operationsApi.listStudents({ gradeId }),
  });

  const saveMutation = useMutation({
    mutationFn: () =>
      operationsApi.saveBulkAttendance({
        gradeId: gradeId!,
        date: new Date().toISOString().slice(0, 10),
        records: (students || []).map((st: any) => ({
          studentId: st.id,
          status: statuses[st.id] || 'PRESENT',
        })),
      }),
  });

  return (
    <ScreenContainer>
      <Text style={[typography.h1, { color: palette.textPrimary }]}>{t('teacher.markAttendance')}</Text>
      {students?.map((st: any) => {
        const current = statuses[st.id] || 'PRESENT';
        return (
          <AppCard key={st.id}>
            <Text style={[typography.h3, { color: palette.textPrimary }]}>{st.user.fullName}</Text>
            <View style={[styles.chipRow, { marginTop: 8 }]}>
              {(['PRESENT', 'ABSENT', 'LATE'] as const).map((status) => (
                <Pressable
                  key={status}
                  onPress={() => setStatuses((p) => ({ ...p, [st.id]: status }))}
                  style={[
                    styles.chip,
                    { backgroundColor: current === status ? palette.accent : palette.surface, borderColor: palette.border },
                  ]}
                >
                  <Text style={[typography.caption, { color: current === status ? palette.accentText : palette.textPrimary }]}>
                    {status}
                  </Text>
                </Pressable>
              ))}
            </View>
          </AppCard>
        );
      })}
      {students && students.length > 0 ? (
        <AppButton title={t('common.save')} onPress={() => saveMutation.mutate()} loading={saveMutation.isPending} />
      ) : null}
    </ScreenContainer>
  );
};

export const TeacherAnnouncementScreen: React.FC = () => {
  const { t } = useTranslation();
  const { palette } = useTheme();
  const user = useAuthStore((s) => s.user);
  const firstAssignment = user?.teacher?.teacherAssignments?.[0];
  const [scope, setScope] = useState<'GRADE' | 'SUBJECT'>('SUBJECT');
  const [priority, setPriority] = useState<'MEDIUM' | 'IMPORTANT' | 'HIGHEST'>('MEDIUM');
  const [titleEn, setTitleEn] = useState('');
  const [bodyEn, setBodyEn] = useState('');
  const [sent, setSent] = useState(false);

  const publish = useMutation({
    mutationFn: () =>
      operationsApi.createAnnouncement({
        titleEn,
        titleTa: titleEn,
        bodyEn,
        bodyTa: bodyEn,
        scope,
        priority,
        gradeId: firstAssignment?.grade.id,
        ...(scope === 'SUBJECT' ? { subjectId: firstAssignment?.subject.id } : {}),
      }),
    onSuccess: () => {
      setTitleEn('');
      setBodyEn('');
      setSent(true);
    },
  });

  return (
    <ScreenContainer>
      <Text style={[typography.h1, { color: palette.textPrimary }]}>{t('teacher.classAnnouncement')}</Text>
      <AppCard>
        <View style={styles.chipRow}>
          {(['SUBJECT', 'GRADE'] as const).map((sc) => (
            <Pressable
              key={sc}
              onPress={() => setScope(sc)}
              style={[
                styles.chip,
                { backgroundColor: scope === sc ? palette.accent : palette.surface, borderColor: palette.border },
              ]}
            >
              <Text style={[typography.caption, { color: scope === sc ? palette.accentText : palette.textPrimary }]}>
                {sc}
              </Text>
            </Pressable>
          ))}
        </View>
        <View style={styles.chipRow}>
          {([
            { key: 'MEDIUM', color: '#2563EB' },
            { key: 'IMPORTANT', color: '#F97316' },
            { key: 'HIGHEST', color: '#DC2626' },
          ] as const).map((pr) => (
            <Pressable
              key={pr.key}
              onPress={() => setPriority(pr.key)}
              style={[
                styles.chip,
                { backgroundColor: priority === pr.key ? pr.color : palette.surface, borderColor: pr.color },
              ]}
            >
              <Text style={[typography.caption, { color: priority === pr.key ? '#FFFFFF' : palette.textPrimary }]}>
                {pr.key}
              </Text>
            </Pressable>
          ))}
        </View>
        <AppInput label="Title" value={titleEn} onChangeText={setTitleEn} />
        <AppInput label="Message" value={bodyEn} onChangeText={setBodyEn} multiline />
        {sent ? <Text style={[typography.caption, { color: palette.success, marginBottom: 8 }]}>Announcement published.</Text> : null}
        <AppButton title={t('common.submit')} onPress={() => publish.mutate()} loading={publish.isPending} />
      </AppCard>
    </ScreenContainer>
  );
};

const styles = StyleSheet.create({
  gridRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
  halfCard: { flexBasis: '47%', flexGrow: 1 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: spacing.sm },
  chip: { minHeight: 38, paddingHorizontal: 12, borderRadius: radii.pill, borderWidth: 1, justifyContent: 'center' },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
});
