import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTheme } from '../../theme/ThemeContext';
import { radii, spacing, typography } from '../../theme/tokens';
import { AppButton, AppCard, AppInput, SegmentedTabs } from '../../components/ui/Primitives';
import { academicsApi, operationsApi } from '../../api/endpoints';
import { usePreferencesStore } from '../../store/preferencesStore';
import { pickLocalized } from '../../i18n';

export const AdminCreateAccountPanel: React.FC<{ onCreated?: () => void }> = ({ onCreated }) => {
  const { palette } = useTheme();
  const lang = usePreferencesStore((s) => s.language);
  const qc = useQueryClient();

  const [role, setRole] = useState<'STUDENT' | 'TEACHER'>('STUDENT');
  const [statusMsg, setStatusMsg] = useState<{ ok: boolean; text: string } | null>(null);

  // Student fields
  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [admissionNumber, setAdmissionNumber] = useState('');
  const [password, setPassword] = useState('');
  const [gradeId, setGradeId] = useState('');
  const [studentSubjectIds, setStudentSubjectIds] = useState<string[]>([]);
  const [guardianName, setGuardianName] = useState('');
  const [guardianPhone, setGuardianPhone] = useState('');

  // Teacher fields
  const [tFullName, setTFullName] = useState('');
  const [tUsername, setTUsername] = useState('');
  const [tEmail, setTEmail] = useState('');
  const [tPhone, setTPhone] = useState('');
  const [tEmployeeNo, setTEmployeeNo] = useState('');
  const [tQualification, setTQualification] = useState('');
  const [tPassword, setTPassword] = useState('');
  const [tGradeIds, setTGradeIds] = useState<string[]>([]);
  const [tSubjectIds, setTSubjectIds] = useState<string[]>([]);

  const { data: grades } = useQuery({ queryKey: ['grades'], queryFn: academicsApi.getGrades });
  const { data: allSubjects } = useQuery({ queryKey: ['subjects'], queryFn: () => academicsApi.getSubjects() });

  const selectedGrade = gradeId || grades?.[0]?.id || '';
  const { data: gradeSubjects } = useQuery({
    queryKey: ['subjects', selectedGrade],
    enabled: Boolean(selectedGrade) && role === 'STUDENT',
    queryFn: () => academicsApi.getSubjects(selectedGrade),
  });

  const toggleId = (list: string[], id: string) =>
    list.includes(id) ? list.filter((x) => x !== id) : [...list, id];

  const createStudentMut = useMutation({
    mutationFn: () =>
      operationsApi.createStudent({
        fullName: fullName.trim(),
        ...(username.trim() ? { username: username.trim() } : {}),
        ...(email.trim() ? { email: email.trim() } : {}),
        ...(phone.trim() ? { phone: phone.trim() } : {}),
        ...(admissionNumber.trim() ? { admissionNumber: admissionNumber.trim() } : {}),
        password,
        gradeId: selectedGrade,
        ...(studentSubjectIds.length > 0 ? { subjectIds: studentSubjectIds } : {}),
        ...(guardianName.trim() ? { guardianName: guardianName.trim() } : {}),
        ...(guardianPhone.trim() ? { guardianPhone: guardianPhone.trim() } : {}),
      }),
    onSuccess: (created: any) => {
      setFullName('');
      setUsername('');
      setEmail('');
      setPhone('');
      setAdmissionNumber('');
      setPassword('');
      setStudentSubjectIds([]);
      setGuardianName('');
      setGuardianPhone('');
      setStatusMsg({
        ok: true,
        text: `Student account created & active (username: @${created?.username || 'ready'}).`,
      });
      qc.invalidateQueries({ queryKey: ['admin-students-dir'] });
      qc.invalidateQueries({ queryKey: ['admin-students'] });
      onCreated?.();
    },
    onError: (err: any) =>
      setStatusMsg({ ok: false, text: err?.response?.data?.error?.message || 'Unable to create student.' }),
  });

  const createTeacherMut = useMutation({
    mutationFn: () => {
      const assignments: Array<{ gradeId: string; subjectId: string }> = [];
      for (const gId of tGradeIds) {
        for (const sId of tSubjectIds) {
          assignments.push({ gradeId: gId, subjectId: sId });
        }
      }
      return operationsApi.createTeacher({
        fullName: tFullName.trim(),
        username: tUsername.trim(),
        password: tPassword,
        ...(tEmail.trim() ? { email: tEmail.trim() } : {}),
        ...(tPhone.trim() ? { phone: tPhone.trim() } : {}),
        ...(tEmployeeNo.trim() ? { employeeNumber: tEmployeeNo.trim() } : {}),
        ...(tQualification.trim() ? { qualification: tQualification.trim() } : {}),
        ...(assignments.length > 0 ? { assignments } : {}),
      });
    },
    onSuccess: (created: any) => {
      setTFullName('');
      setTUsername('');
      setTEmail('');
      setTPhone('');
      setTEmployeeNo('');
      setTQualification('');
      setTPassword('');
      setTGradeIds([]);
      setTSubjectIds([]);
      setStatusMsg({
        ok: true,
        text: `Teacher account created & active (username: @${created?.username || 'ready'}).`,
      });
      qc.invalidateQueries({ queryKey: ['admin-teachers-dir'] });
      qc.invalidateQueries({ queryKey: ['admin-teachers'] });
      onCreated?.();
    },
    onError: (err: any) =>
      setStatusMsg({ ok: false, text: err?.response?.data?.error?.message || 'Unable to create teacher.' }),
  });

  return (
    <AppCard glass>
      <Text style={[typography.h2, { color: palette.textPrimary }]}>Create Account</Text>
      <Text style={[typography.caption, { color: palette.textSecondary, marginTop: 2, marginBottom: spacing.md }]}>
        Manually created accounts are immediately Active with hashed passwords and auto-generated IDs when omitted.
      </Text>

      <SegmentedTabs
        options={[
          { key: 'STUDENT', label: 'Create Student' },
          { key: 'TEACHER', label: 'Create Teacher' },
        ]}
        activeKey={role}
        onSelect={(k) => {
          setStatusMsg(null);
          setRole(k as 'STUDENT' | 'TEACHER');
        }}
        style={{ marginBottom: spacing.md }}
      />

      {role === 'STUDENT' ? (
        <>
          <AppInput label="Full Name *" value={fullName} onChangeText={setFullName} />
          <AppInput
            label="Username (optional — auto-generated if blank)"
            value={username}
            onChangeText={setUsername}
            autoCapitalize="none"
          />
          <AppInput label="Email (optional)" value={email} onChangeText={setEmail} autoCapitalize="none" />
          <AppInput label="Contact Number (optional)" value={phone} onChangeText={setPhone} keyboardType="phone-pad" />
          <AppInput
            label="Admission Number (optional — auto-generated)"
            value={admissionNumber}
            onChangeText={setAdmissionNumber}
          />
          <AppInput label="Guardian Name (optional)" value={guardianName} onChangeText={setGuardianName} />
          <AppInput
            label="Guardian Phone (optional)"
            value={guardianPhone}
            onChangeText={setGuardianPhone}
            keyboardType="phone-pad"
          />
          <AppInput
            label="Initial Password (8+ characters) *"
            value={password}
            onChangeText={setPassword}
            secureTextEntry
          />

          <Text style={[styles.label, { color: palette.textSecondary }]}>Grade *</Text>
          <View style={styles.chipRow}>
            {grades?.map((g) => (
              <Pressable
                key={g.id}
                onPress={() => {
                  setGradeId(g.id);
                  setStudentSubjectIds([]);
                }}
                style={[
                  styles.chip,
                  {
                    backgroundColor: selectedGrade === g.id ? palette.accent : palette.surfaceElevated,
                    borderColor: selectedGrade === g.id ? palette.accent : palette.border,
                  },
                ]}
              >
                <Text
                  style={[
                    typography.caption,
                    { color: selectedGrade === g.id ? palette.accentText : palette.textPrimary },
                  ]}
                >
                  {pickLocalized(lang, g.nameEn, g.nameTa)}
                </Text>
              </Pressable>
            ))}
          </View>

          {gradeSubjects && gradeSubjects.length > 0 ? (
            <>
              <Text style={[styles.label, { color: palette.textSecondary }]}>
                Enrolled Subjects (optional — leave empty to assign all grade subjects)
              </Text>
              <View style={styles.chipRow}>
                {gradeSubjects.map((s) => {
                  const active = studentSubjectIds.includes(s.id);
                  return (
                    <Pressable
                      key={s.id}
                      onPress={() => setStudentSubjectIds((prev) => toggleId(prev, s.id))}
                      style={[
                        styles.chip,
                        {
                          backgroundColor: active ? palette.accent : palette.surfaceElevated,
                          borderColor: active ? palette.accent : palette.border,
                        },
                      ]}
                    >
                      <Text style={[typography.caption, { color: active ? palette.accentText : palette.textPrimary }]}>
                        {pickLocalized(lang, s.nameEn, s.nameTa)}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </>
          ) : null}

          {statusMsg ? (
            <Text
              style={[
                typography.caption,
                { color: statusMsg.ok ? palette.success : palette.danger, marginVertical: spacing.sm, fontWeight: '700' },
              ]}
            >
              {statusMsg.text}
            </Text>
          ) : null}

          <AppButton
            title="Create Student Account"
            style={{ marginTop: spacing.sm }}
            onPress={() => {
              if (!fullName.trim() || !selectedGrade || password.length < 8) {
                setStatusMsg({ ok: false, text: 'Enter full name, select a grade, and set an 8+ character password.' });
                return;
              }
              createStudentMut.mutate();
            }}
            loading={createStudentMut.isPending}
          />
        </>
      ) : (
        <>
          <AppInput label="Full Name *" value={tFullName} onChangeText={setTFullName} />
          <AppInput label="Username *" value={tUsername} onChangeText={setTUsername} autoCapitalize="none" />
          <AppInput label="Email (optional)" value={tEmail} onChangeText={setTEmail} autoCapitalize="none" />
          <AppInput label="Contact Number (optional)" value={tPhone} onChangeText={setTPhone} keyboardType="phone-pad" />
          <AppInput
            label="Teacher ID / Employee No (optional — auto-generated)"
            value={tEmployeeNo}
            onChangeText={setTEmployeeNo}
          />
          <AppInput label="Qualification (optional)" value={tQualification} onChangeText={setTQualification} />
          <AppInput
            label="Initial Password (8+ characters) *"
            value={tPassword}
            onChangeText={setTPassword}
            secureTextEntry
          />

          <Text style={[styles.label, { color: palette.textSecondary }]}>Assigned Grades (optional)</Text>
          <View style={styles.chipRow}>
            {grades?.map((g) => {
              const active = tGradeIds.includes(g.id);
              return (
                <Pressable
                  key={g.id}
                  onPress={() => setTGradeIds((prev) => toggleId(prev, g.id))}
                  style={[
                    styles.chip,
                    {
                      backgroundColor: active ? palette.accent : palette.surfaceElevated,
                      borderColor: active ? palette.accent : palette.border,
                    },
                  ]}
                >
                  <Text style={[typography.caption, { color: active ? palette.accentText : palette.textPrimary }]}>
                    {pickLocalized(lang, g.nameEn, g.nameTa)}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {allSubjects && allSubjects.length > 0 ? (
            <>
              <Text style={[styles.label, { color: palette.textSecondary }]}>Teaching Subjects (optional)</Text>
              <View style={styles.chipRow}>
                {allSubjects.map((s) => {
                  const active = tSubjectIds.includes(s.id);
                  return (
                    <Pressable
                      key={s.id}
                      onPress={() => setTSubjectIds((prev) => toggleId(prev, s.id))}
                      style={[
                        styles.chip,
                        {
                          backgroundColor: active ? palette.accent : palette.surfaceElevated,
                          borderColor: active ? palette.accent : palette.border,
                        },
                      ]}
                    >
                      <Text style={[typography.caption, { color: active ? palette.accentText : palette.textPrimary }]}>
                        {pickLocalized(lang, s.nameEn, s.nameTa)}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </>
          ) : null}

          {statusMsg ? (
            <Text
              style={[
                typography.caption,
                { color: statusMsg.ok ? palette.success : palette.danger, marginVertical: spacing.sm, fontWeight: '700' },
              ]}
            >
              {statusMsg.text}
            </Text>
          ) : null}

          <AppButton
            title="Create Teacher Account"
            style={{ marginTop: spacing.sm }}
            onPress={() => {
              if (!tFullName.trim() || tUsername.trim().length < 3 || tPassword.length < 8) {
                setStatusMsg({
                  ok: false,
                  text: 'Enter full name, a 3+ character username, and an 8+ character password.',
                });
                return;
              }
              createTeacherMut.mutate();
            }}
            loading={createTeacherMut.isPending}
          />
        </>
      )}
    </AppCard>
  );
};

const styles = StyleSheet.create({
  label: { fontSize: 12, fontWeight: '600', marginTop: 8, marginBottom: 6 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 4 },
  chip: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: radii.pill, borderWidth: 1 },
});
