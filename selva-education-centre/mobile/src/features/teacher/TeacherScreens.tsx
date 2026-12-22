import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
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
import { useAuthStore } from '../../store/authStore';
import { usePreferencesStore } from '../../store/preferencesStore';
import { pickLocalized } from '../../i18n';
import { assignmentsApi, contentApi, examsApi, operationsApi } from '../../api/endpoints';
import { MaterialCategory } from '../../types/domain';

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
        <ActionGridTile label={t('nav.classes')} iconName="classes" onPress={() => navigation.navigate('Timetable')} />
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
  const [statusMsg, setStatusMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const { data: myMaterials } = useQuery({
    queryKey: ['teacher-materials'],
    queryFn: () => contentApi.list(),
  });

  const createMutation = useMutation({
    mutationFn: () =>
      contentApi.create({
        gradeId: activeAssignment!.grade.id,
        subjectId: activeAssignment!.subject.id,
        titleEn: titleEn.trim(),
        titleTa: (titleTa || titleEn).trim(),
        bodyEn: bodyEn.trim(),
        bodyTa: (bodyTa || bodyEn).trim(),
        category,
        videoUrl: videoUrl.trim() || undefined,
        submitForApproval: true,
      }),
    onSuccess: () => {
      setTitleEn('');
      setTitleTa('');
      setBodyEn('');
      setBodyTa('');
      setVideoUrl('');
      setStatusMsg({ ok: true, text: 'Material submitted successfully.' });
      qc.invalidateQueries({ queryKey: ['teacher-materials'] });
    },
    onError: (err: any) => {
      const msg = err?.response?.data?.error?.message || t('common.errorGeneric');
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
            <AppBadge label={m.category} />
          </View>
          <Text style={[typography.h3, { color: palette.textPrimary, marginTop: 6 }]}>
            {pickLocalized(lang, m.titleEn, m.titleTa)}
          </Text>
          {m.rejectionReason ? (
            <Text style={[typography.caption, { color: palette.danger, marginTop: 4 }]}>
              Rejection: {m.rejectionReason}
            </Text>
          ) : null}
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

  const firstAssignment = user?.teacher?.teacherAssignments?.[0];
  const [titleEn, setTitleEn] = useState('');
  const [instructionsEn, setInstructionsEn] = useState('');
  const [selectedAssignmentId, setSelectedAssignmentId] = useState<string | null>(null);
  const [marksInput, setMarksInput] = useState<Record<string, string>>({});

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

  const createAssignment = useMutation({
    mutationFn: () =>
      assignmentsApi.create({
        gradeId: firstAssignment!.grade.id,
        subjectId: firstAssignment!.subject.id,
        titleEn,
        titleTa: titleEn,
        instructionsEn,
        instructionsTa: instructionsEn,
        dueDate: new Date(Date.now() + 7 * 24 * 3600_000).toISOString(),
      }),
    onSuccess: () => {
      setTitleEn('');
      setInstructionsEn('');
      qc.invalidateQueries({ queryKey: ['teacher-assignments-list'] });
    },
  });

  const gradeSub = useMutation({
    mutationFn: ({ subId, marks }: { subId: string; marks: number }) => assignmentsApi.gradeSubmission(subId, marks),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['assignment-submissions', selectedAssignmentId] }),
  });

  return (
    <ScreenContainer>
      <Text style={[typography.h1, { color: palette.textPrimary }]}>{t('nav.grading')}</Text>

      {firstAssignment ? (
        <AppCard>
          <Text style={[typography.h3, { color: palette.textPrimary, marginBottom: 8 }]}>
            {t('teacher.createAssignment')}
          </Text>
          <AppInput label="Title" value={titleEn} onChangeText={setTitleEn} />
          <AppInput label="Instructions" value={instructionsEn} onChangeText={setInstructionsEn} multiline />
          <AppButton title={t('common.save')} onPress={() => createAssignment.mutate()} loading={createAssignment.isPending} />
        </AppCard>
      ) : null}

      <Text style={[typography.h2, { color: palette.textPrimary }]}>{t('student.assignments')}</Text>
      {assignments?.map((a) => (
        <AppCard key={a.id} onPress={() => setSelectedAssignmentId(a.id)}>
          <Text style={[typography.h3, { color: palette.textPrimary }]}>{pickLocalized(lang, a.titleEn, a.titleTa)}</Text>
          <Text style={[typography.caption, { color: palette.textSecondary }]}>
            Tap to review submissions · Max {a.maxMarks}
          </Text>
        </AppCard>
      ))}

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
      {exams?.map((ex) => (
        <AppCard key={ex.id}>
          <Text style={[typography.h3, { color: palette.textPrimary }]}>{pickLocalized(lang, ex.titleEn, ex.titleTa)}</Text>
          <Text style={[typography.caption, { color: palette.textSecondary }]}>
            Attempts: {ex._count?.attempts ?? 0} · Questions: {ex._count?.examQuestions ?? 0}
          </Text>
        </AppCard>
      ))}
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
  const gradeId = user?.teacher?.teacherAssignments?.[0]?.grade.id;
  const [titleEn, setTitleEn] = useState('');
  const [bodyEn, setBodyEn] = useState('');

  const publish = useMutation({
    mutationFn: () =>
      operationsApi.createAnnouncement({
        titleEn,
        titleTa: titleEn,
        bodyEn,
        bodyTa: bodyEn,
        scope: 'GRADE',
        gradeId,
      }),
    onSuccess: () => {
      setTitleEn('');
      setBodyEn('');
    },
  });

  return (
    <ScreenContainer>
      <Text style={[typography.h1, { color: palette.textPrimary }]}>{t('teacher.classAnnouncement')}</Text>
      <AppCard>
        <AppInput label="Title" value={titleEn} onChangeText={setTitleEn} />
        <AppInput label="Message" value={bodyEn} onChangeText={setBodyEn} multiline />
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
