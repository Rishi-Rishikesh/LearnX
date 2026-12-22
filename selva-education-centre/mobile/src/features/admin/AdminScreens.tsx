import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../theme/ThemeContext';
import { radii, spacing, typography } from '../../theme/tokens';
import {
  AppBadge,
  AppButton,
  AppCard,
  AppInput,
  BrandHeader,
  ManagementRow,
  ScreenContainer,
  StateNotice,
} from '../../components/ui/Primitives';
import { academicsApi, contentApi, operationsApi } from '../../api/endpoints';
import { useAuthStore } from '../../store/authStore';
import { usePreferencesStore } from '../../store/preferencesStore';
import { pickLocalized } from '../../i18n';

export const AdminDashboardScreen: React.FC<{ navigation: any }> = ({ navigation }) => {
  const { t } = useTranslation();
  const { palette } = useTheme();
  const user = useAuthStore((s) => s.user);
  const { data: report } = useQuery({
    queryKey: ['admin-monthly-report'],
    queryFn: () => operationsApi.getMonthlyReport(),
  });
  const { data: teachers } = useQuery({ queryKey: ['admin-teachers'], queryFn: operationsApi.listTeachers });
  const { data: grades } = useQuery({ queryKey: ['grades'], queryFn: academicsApi.getGrades });

  return (
    <ScreenContainer>
      <BrandHeader subtitle="Academy Administration" />

      <Text style={[typography.caption, { color: palette.textSecondary }]}>
        Signed in as {user?.fullName}
      </Text>

      {/* 3-column Glass KPI Row */}
      <AppCard glass glow style={{ paddingVertical: spacing.md, paddingHorizontal: spacing.sm }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-around' }}>
          <View style={{ alignItems: 'center', flex: 1 }}>
            <Text style={[typography.h1, { color: palette.activeNavTint }]}>{report?.studentsCount ?? '—'}</Text>
            <Text style={[typography.caption, { color: palette.textSecondary }]}>Students</Text>
          </View>
          <View style={{ width: 1, backgroundColor: palette.border }} />
          <View style={{ alignItems: 'center', flex: 1 }}>
            <Text style={[typography.h1, { color: palette.textPrimary }]}>{teachers?.length ?? '—'}</Text>
            <Text style={[typography.caption, { color: palette.textSecondary }]}>Teachers</Text>
          </View>
          <View style={{ width: 1, backgroundColor: palette.border }} />
          <View style={{ alignItems: 'center', flex: 1 }}>
            <Text style={[typography.h1, { color: palette.textPrimary }]}>{grades?.length ?? '—'}</Text>
            <Text style={[typography.caption, { color: palette.textSecondary }]}>Classes</Text>
          </View>
        </View>
      </AppCard>

      {/* Stacked Management List Rows */}
      <ManagementRow
        iconName="users"
        label="Students & Teachers"
        subtitle="Manage accounts & grade assignments"
        onPress={() => navigation.navigate('AdminUsers')}
      />
      <ManagementRow
        iconName="approvals"
        label={t('nav.approvals')}
        subtitle="Review submitted teaching content"
        onPress={() => navigation.navigate('AdminApprovals')}
      />
      <ManagementRow
        iconName="calendar"
        label={t('admin.timetableMgmt')}
        subtitle="Schedules & clash detection"
        onPress={() => navigation.navigate('AdminTimetable')}
      />
      <ManagementRow
        iconName="wallet"
        label={t('admin.feeRecords')}
        subtitle="Categories, payments & receipts"
        onPress={() => navigation.navigate('AdminFees')}
      />
      <ManagementRow
        iconName="file-text"
        label={t('admin.monthlyReports')}
        subtitle={`Attendance rate: ${report?.attendanceRate ?? 0}%`}
        onPress={() => navigation.navigate('AdminReports')}
      />
      <ManagementRow
        iconName="megaphone"
        label={t('admin.broadcast')}
        subtitle="Send institution announcements"
        onPress={() => navigation.navigate('AdminBroadcast')}
      />
      <ManagementRow
        iconName="shield"
        label={t('admin.auditLogs')}
        subtitle="Security & activity trail"
        onPress={() => navigation.navigate('AdminAuditLogs')}
      />
      <ManagementRow
        iconName="clock"
        label={t('admin.calendarMgmt')}
        subtitle="Terms, holidays & events"
        onPress={() => navigation.navigate('Calendar')}
      />
    </ScreenContainer>
  );
};

export const AdminUsersScreen: React.FC = () => {
  const { t } = useTranslation();
  const { palette } = useTheme();
  const lang = usePreferencesStore((s) => s.language);
  const qc = useQueryClient();

  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [admissionNumber, setAdmissionNumber] = useState('');
  const [gradeId, setGradeId] = useState('');
  const [statusMsg, setStatusMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const { data: grades } = useQuery({ queryKey: ['grades'], queryFn: academicsApi.getGrades });
  const { data: students } = useQuery({ queryKey: ['admin-students'], queryFn: () => operationsApi.listStudents() });
  const { data: teachers } = useQuery({ queryKey: ['admin-teachers'], queryFn: operationsApi.listTeachers });

  const selectedGrade = gradeId || grades?.[0]?.id || '';

  const createStudent = useMutation({
    mutationFn: () =>
      operationsApi.createStudent({
        fullName: fullName.trim(),
        username: username.trim(),
        password,
        admissionNumber: admissionNumber.trim(),
        gradeId: selectedGrade,
      }),
    onSuccess: () => {
      setFullName('');
      setUsername('');
      setPassword('');
      setAdmissionNumber('');
      setStatusMsg({ ok: true, text: 'Student registered successfully.' });
      qc.invalidateQueries({ queryKey: ['admin-students'] });
    },
    onError: (err: any) => {
      const msg = err?.response?.data?.error?.message || t('common.errorGeneric');
      setStatusMsg({ ok: false, text: msg });
    },
  });

  return (
    <ScreenContainer>
      <Text style={[typography.h1, { color: palette.textPrimary }]}>{t('nav.users')}</Text>

      <AppCard>
        <Text style={[typography.h3, { color: palette.textPrimary, marginBottom: 8 }]}>{t('admin.registerStudent')}</Text>
        <AppInput label="Full Name" value={fullName} onChangeText={setFullName} />
        <AppInput label="Username" value={username} onChangeText={setUsername} autoCapitalize="none" />
        <AppInput label="Admission Number" value={admissionNumber} onChangeText={setAdmissionNumber} />
        <AppInput label="Initial Password" value={password} onChangeText={setPassword} secureTextEntry />

        <View style={styles.chipRow}>
          {grades?.map((g) => (
            <Pressable
              key={g.id}
              onPress={() => setGradeId(g.id)}
              style={[
                styles.chip,
                { backgroundColor: selectedGrade === g.id ? palette.accent : palette.surface, borderColor: palette.border },
              ]}
            >
              <Text style={[typography.caption, { color: selectedGrade === g.id ? palette.accentText : palette.textPrimary }]}>
                {pickLocalized(lang, g.nameEn, g.nameTa)}
              </Text>
            </Pressable>
          ))}
        </View>

        {statusMsg ? (
          <Text style={[typography.caption, { color: statusMsg.ok ? palette.success : palette.danger, marginBottom: 8 }]}>
            {statusMsg.text}
          </Text>
        ) : null}

        <AppButton
          title={t('admin.registerStudent')}
          onPress={() => {
            if (!fullName.trim() || !username.trim() || !admissionNumber.trim() || password.length < 8) {
              setStatusMsg({ ok: false, text: 'Enter name, username, admission number, and 8+ char password.' });
              return;
            }
            createStudent.mutate();
          }}
          loading={createStudent.isPending}
        />
      </AppCard>

      <Text style={[typography.h2, { color: palette.textPrimary }]}>Students ({students?.length ?? 0})</Text>
      {students?.map((st: any) => (
        <AppCard key={st.id}>
          <Text style={[typography.h3, { color: palette.textPrimary }]}>{st.user.fullName}</Text>
          <Text style={[typography.caption, { color: palette.textSecondary }]}>
            {st.admissionNumber} · {pickLocalized(lang, st.grade.nameEn, st.grade.nameTa)}
          </Text>
        </AppCard>
      ))}

      <Text style={[typography.h2, { color: palette.textPrimary }]}>Teachers ({teachers?.length ?? 0})</Text>
      {teachers?.map((tc: any) => (
        <AppCard key={tc.id}>
          <Text style={[typography.h3, { color: palette.textPrimary }]}>{tc.user.fullName}</Text>
          <Text style={[typography.caption, { color: palette.textSecondary }]}>{tc.employeeNumber}</Text>
        </AppCard>
      ))}
    </ScreenContainer>
  );
};

export const AdminApprovalsScreen: React.FC = () => {
  const { t } = useTranslation();
  const { palette } = useTheme();
  const lang = usePreferencesStore((s) => s.language);
  const qc = useQueryClient();
  const [reasons, setReasons] = useState<Record<string, string>>({});

  const { data: pending, isLoading } = useQuery({
    queryKey: ['pending-approvals'],
    queryFn: contentApi.listPendingApprovals,
  });

  const decide = useMutation({
    mutationFn: ({ id, decision }: { id: string; decision: 'APPROVE' | 'REJECT' }) =>
      contentApi.decideApproval(id, decision, decision === 'REJECT' ? reasons[id] || 'Needs revision' : undefined),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['pending-approvals'] }),
  });

  return (
    <ScreenContainer>
      <Text style={[typography.h1, { color: palette.textPrimary }]}>{t('admin.approvalQueue')}</Text>
      {isLoading ? <StateNotice title={t('common.loading')} /> : null}
      {pending && pending.length === 0 ? <StateNotice title="All content reviewed" /> : null}

      {pending?.map((item: any) => (
        <AppCard key={item.id}>
          <AppBadge label={item.category} inverted />
          <Text style={[typography.h3, { color: palette.textPrimary, marginTop: 8 }]}>
            {pickLocalized(lang, item.titleEn, item.titleTa)}
          </Text>
          <Text style={[typography.caption, { color: palette.textSecondary }]}>
            By {item.createdBy?.fullName} · {pickLocalized(lang, item.grade?.nameEn, item.grade?.nameTa)}
          </Text>
          <AppInput
            placeholder="Rejection reason (if rejecting)"
            value={reasons[item.id] ?? ''}
            onChangeText={(txt: string) => setReasons((p) => ({ ...p, [item.id]: txt }))}
            style={{ marginTop: 10 }}
          />
          <View style={styles.rowGap}>
            <AppButton
              title={t('admin.approve')}
              onPress={() => decide.mutate({ id: item.id, decision: 'APPROVE' })}
              style={{ flex: 1 }}
            />
            <AppButton
              title={t('admin.reject')}
              onPress={() => decide.mutate({ id: item.id, decision: 'REJECT' })}
              variant="outline"
              style={{ flex: 1 }}
            />
          </View>
        </AppCard>
      ))}
    </ScreenContainer>
  );
};

export const AdminReportsScreen: React.FC = () => {
  const { t } = useTranslation();
  const { palette } = useTheme();
  const { data } = useQuery({ queryKey: ['admin-monthly-report'], queryFn: () => operationsApi.getMonthlyReport() });

  return (
    <ScreenContainer>
      <Text style={[typography.h1, { color: palette.textPrimary }]}>{t('admin.monthlyReports')}</Text>
      {data ? (
        <AppCard>
          <Text style={[typography.h2, { color: palette.textPrimary }]}>
            {data.year}-{String(data.month).padStart(2, '0')}
          </Text>
          <Text style={[typography.body, { color: palette.textSecondary, marginTop: 8 }]}>
            Students: {data.studentsCount}{'\n'}
            Attendance Rate: {data.attendanceRate}% ({data.attendanceRecordsCount} records){'\n'}
            Exams Completed: {data.examsCompletedCount} (Avg {data.averageExamPercentage}%){'\n'}
            Materials Published: {data.materialsPublishedCount}
          </Text>
        </AppCard>
      ) : null}
    </ScreenContainer>
  );
};

export const AdminAuditLogsScreen: React.FC = () => {
  const { t } = useTranslation();
  const { palette } = useTheme();
  const { data } = useQuery({ queryKey: ['audit-logs'], queryFn: () => operationsApi.getAuditLogs(1) });

  return (
    <ScreenContainer>
      <Text style={[typography.h1, { color: palette.textPrimary }]}>{t('admin.auditLogs')}</Text>
      {data?.data?.map((log: any) => (
        <AppCard key={log.id}>
          <AppBadge label={log.action} />
          <Text style={[typography.bodyMedium, { color: palette.textPrimary, marginTop: 6 }]}>
            {log.entityType} {log.entityId ? `· ${log.entityId}` : ''}
          </Text>
          <Text style={[typography.caption, { color: palette.textSecondary }]}>
            {log.actor?.username ?? 'system'} · {log.createdAt.slice(0, 19).replace('T', ' ')}
          </Text>
        </AppCard>
      ))}
    </ScreenContainer>
  );
};

export const AdminFeesScreen: React.FC = () => {
  const { t } = useTranslation();
  const { palette } = useTheme();
  const qc = useQueryClient();
  const [titleEn, setTitleEn] = useState('');
  const [amount, setAmount] = useState('');
  const [selectedStudentId, setSelectedStudentId] = useState('');

  const { data: students } = useQuery({ queryKey: ['admin-students'], queryFn: () => operationsApi.listStudents() });
  const { data } = useQuery({ queryKey: ['admin-fees'], queryFn: () => operationsApi.getFees() });
  const activeStudentId = selectedStudentId || students?.[0]?.id || '';

  const createFee = useMutation({
    mutationFn: () =>
      operationsApi.createFee({
        studentId: activeStudentId,
        titleEn,
        titleTa: titleEn,
        amount: Number(amount),
        dueDate: new Date(Date.now() + 14 * 24 * 3600_000).toISOString().slice(0, 10),
        status: 'PENDING',
      }),
    onSuccess: () => {
      setTitleEn('');
      setAmount('');
      qc.invalidateQueries({ queryKey: ['admin-fees'] });
    },
  });

  return (
    <ScreenContainer>
      <Text style={[typography.h1, { color: palette.textPrimary }]}>{t('admin.feeRecords')}</Text>
      {students && students.length > 0 ? (
        <AppCard>
          <Text style={[typography.h3, { color: palette.textPrimary, marginBottom: 8 }]}>Create Fee Record</Text>
          <View style={styles.chipRow}>
            {students.slice(0, 5).map((st: any) => (
              <Pressable
                key={st.id}
                onPress={() => setSelectedStudentId(st.id)}
                style={[
                  styles.chip,
                  { backgroundColor: activeStudentId === st.id ? palette.accent : palette.surface, borderColor: palette.border },
                ]}
              >
                <Text style={[typography.caption, { color: activeStudentId === st.id ? palette.accentText : palette.textPrimary }]}>
                  {st.user.fullName}
                </Text>
              </Pressable>
            ))}
          </View>
          <AppInput label="Fee Title" value={titleEn} onChangeText={setTitleEn} placeholder="Term 1 Tuition Fee" />
          <AppInput label="Amount (LKR)" value={amount} onChangeText={setAmount} keyboardType="numeric" />
          <AppButton title={t('common.save')} onPress={() => createFee.mutate()} loading={createFee.isPending} />
        </AppCard>
      ) : null}

      {data?.map((f: any) => (
        <AppCard key={f.id}>
          <View style={styles.rowBetween}>
            <Text style={[typography.h3, { color: palette.textPrimary }]}>{f.student?.user?.fullName}</Text>
            <AppBadge label={f.status} inverted={f.status !== 'PAID'} />
          </View>
          <Text style={[typography.body, { color: palette.textSecondary, marginTop: 4 }]}>
            {f.titleEn} · {f.currency} {f.paidAmount}/{f.amount}
          </Text>
        </AppCard>
      ))}
    </ScreenContainer>
  );
};

export const AdminTimetableManageScreen: React.FC = () => {
  const { t } = useTranslation();
  const { palette } = useTheme();
  const lang = usePreferencesStore((s) => s.language);
  const qc = useQueryClient();

  const [dayOfWeek, setDayOfWeek] = useState<'MONDAY' | 'TUESDAY' | 'WEDNESDAY' | 'THURSDAY' | 'FRIDAY' | 'SATURDAY'>('MONDAY');
  const [startTime, setStartTime] = useState('16:00');
  const [endTime, setEndTime] = useState('17:30');
  const [room, setRoom] = useState('Hall A');

  const { data: grades } = useQuery({ queryKey: ['grades'], queryFn: academicsApi.getGrades });
  const { data: subjects } = useQuery({ queryKey: ['subjects'], queryFn: academicsApi.getSubjects });
  const { data: teachers } = useQuery({ queryKey: ['admin-teachers'], queryFn: operationsApi.listTeachers });
  const { data: entries } = useQuery({ queryKey: ['timetable'], queryFn: () => operationsApi.getTimetable() });

  const createEntry = useMutation({
    mutationFn: () =>
      operationsApi.createTimetable({
        gradeId: grades![0].id,
        subjectId: subjects![0].id,
        teacherId: teachers![0].id,
        dayOfWeek,
        startTime,
        endTime,
        room,
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['timetable'] }),
  });

  return (
    <ScreenContainer>
      <Text style={[typography.h1, { color: palette.textPrimary }]}>{t('admin.timetableMgmt')}</Text>
      {grades?.length && subjects?.length && teachers?.length ? (
        <AppCard>
          <View style={styles.chipRow}>
            {(['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY'] as const).map((d) => (
              <Pressable
                key={d}
                onPress={() => setDayOfWeek(d)}
                style={[
                  styles.chip,
                  { backgroundColor: dayOfWeek === d ? palette.accent : palette.surface, borderColor: palette.border },
                ]}
              >
                <Text style={[typography.caption, { color: dayOfWeek === d ? palette.accentText : palette.textPrimary }]}>
                  {d.slice(0, 3)}
                </Text>
              </Pressable>
            ))}
          </View>
          <AppInput label="Start Time (HH:MM)" value={startTime} onChangeText={setStartTime} />
          <AppInput label="End Time (HH:MM)" value={endTime} onChangeText={setEndTime} />
          <AppInput label="Room" value={room} onChangeText={setRoom} />
          <AppButton title={t('common.save')} onPress={() => createEntry.mutate()} loading={createEntry.isPending} />
        </AppCard>
      ) : null}

      {entries?.map((entry: any) => (
        <AppCard key={entry.id}>
          <AppBadge label={entry.dayOfWeek} />
          <Text style={[typography.h3, { color: palette.textPrimary, marginTop: 6 }]}>
            {pickLocalized(lang, entry.grade?.nameEn, entry.grade?.nameTa)} ·{' '}
            {pickLocalized(lang, entry.subject?.nameEn, entry.subject?.nameTa)}
          </Text>
          <Text style={[typography.caption, { color: palette.textSecondary }]}>
            {entry.startTime} – {entry.endTime} · {entry.room}
          </Text>
        </AppCard>
      ))}
    </ScreenContainer>
  );
};

export const AdminBroadcastScreen: React.FC = () => {
  const { t } = useTranslation();
  const { palette } = useTheme();
  const [titleEn, setTitleEn] = useState('');
  const [bodyEn, setBodyEn] = useState('');
  const [sent, setSent] = useState(false);

  const sendMutation = useMutation({
    mutationFn: () =>
      operationsApi.broadcastNotification({
        titleEn,
        titleTa: titleEn,
        bodyEn,
        bodyTa: bodyEn,
      }),
    onSuccess: () => {
      setTitleEn('');
      setBodyEn('');
      setSent(true);
    },
  });

  return (
    <ScreenContainer>
      <Text style={[typography.h1, { color: palette.textPrimary }]}>{t('admin.broadcast')}</Text>
      <AppCard>
        <AppInput label="Title" value={titleEn} onChangeText={setTitleEn} />
        <AppInput label="Message" value={bodyEn} onChangeText={setBodyEn} multiline />
        {sent ? <Text style={[typography.caption, { color: palette.success, marginBottom: 8 }]}>Broadcast sent.</Text> : null}
        <AppButton title={t('common.submit')} onPress={() => sendMutation.mutate()} loading={sendMutation.isPending} />
      </AppCard>
    </ScreenContainer>
  );
};

const styles = StyleSheet.create({
  gridRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
  halfCard: { flexBasis: '47%', flexGrow: 1 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: spacing.md },
  chip: { minHeight: 38, paddingHorizontal: 12, borderRadius: radii.pill, borderWidth: 1, justifyContent: 'center' },
  rowGap: { flexDirection: 'row', gap: 10 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
});
