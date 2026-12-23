import React, { useMemo, useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import * as ImagePicker from 'expo-image-picker';
import { useTheme } from '../../theme/ThemeContext';
import { spacing, typography } from '../../theme/tokens';
import { AppBadge, AppButton, AppCard, AppInput, ScreenContainer, StateNotice } from '../../components/ui/Primitives';
import { SelectDropdown } from '../../components/ui/Pickers';
import { registrationApi } from '../../api/endpoints';
import { usePreferencesStore } from '../../store/preferencesStore';
import { pickLocalized } from '../../i18n';
import { EducationLevelGroup, RegistrationApplicationStatusResponse } from '../../types/domain';
import {
  MultiSelectChips,
  PasswordStrengthChecklist,
  StepProgressHeader,
  UsernameAvailabilityInput,
} from './RegistrationComponents';
import { TeacherFormDraft, validateTeacherStep } from './registrationUtils';

const GENDER_OPTIONS = [
  { value: '', label: 'Prefer not to specify' },
  { value: 'MALE', label: 'Male' },
  { value: 'FEMALE', label: 'Female' },
  { value: 'OTHER', label: 'Other' },
];

const TEACHER_TYPE_OPTIONS = [
  { value: 'SCHOOL_TEACHER', label: 'School Teacher' },
  { value: 'PRIVATE_TUTOR', label: 'Private Tutor' },
  { value: 'TUITION_CENTRE_TEACHER', label: 'Tuition Centre Teacher' },
  { value: 'OTHER', label: 'Other' },
];

const EMPLOYMENT_OPTIONS = [
  { value: 'FULL_TIME', label: 'Full-time' },
  { value: 'PART_TIME', label: 'Part-time' },
  { value: 'SELF_EMPLOYED', label: 'Self-employed' },
  { value: 'VISITING_TEACHER', label: 'Visiting Teacher' },
  { value: 'OTHER', label: 'Other' },
];

const EXPERIENCE_OPTIONS = [
  { value: 'NO_EXPERIENCE', label: 'No Experience' },
  { value: 'LESS_THAN_1_YEAR', label: 'Less than 1 Year' },
  { value: 'YEARS_1_TO_3', label: '1–3 Years' },
  { value: 'YEARS_4_TO_6', label: '4–6 Years' },
  { value: 'YEARS_7_TO_10', label: '7–10 Years' },
  { value: 'MORE_THAN_10_YEARS', label: 'More than 10 Years' },
];

const EDUCATION_LEVEL_OPTIONS: Array<{ value: EducationLevelGroup; label: string }> = [
  { value: 'PRIMARY', label: 'Primary (Grades 1–5)' },
  { value: 'SECONDARY_OL', label: 'Secondary / O/L (Grades 6–11)' },
  { value: 'ADVANCED_AL', label: 'Advanced Level / A/L' },
];

function buildInitialTeacherDraft(
  existing?: RegistrationApplicationStatusResponse | null,
): TeacherFormDraft {
  const a = existing?.applicant;
  const t = a?.teacher;
  const assignments = Array.isArray(t?.teacherAssignments) ? t.teacherAssignments : [];
  const gradeIds = [...new Set<string>(assignments.map((x: any) => x.grade?.id ?? x.gradeId).filter(Boolean))];
  const subjectIds = [...new Set<string>(assignments.map((x: any) => x.subject?.id ?? x.subjectId).filter(Boolean))];
  const levels: EducationLevelGroup[] = Array.isArray(t?.educationLevelsJson)
    ? t.educationLevelsJson
    : ['SECONDARY_OL'];

  return {
    firstName: a?.firstName ?? '',
    lastName: a?.lastName ?? '',
    email: a?.email ?? '',
    address: t?.address ?? '',
    phone: a?.phone ?? '',
    cityTown: a?.cityTown ?? '',
    dateOfBirth: t?.dateOfBirth ? String(t.dateOfBirth).slice(0, 10) : '',
    gender: a?.gender ?? '',
    teacherType: t?.teacherType ?? 'SCHOOL_TEACHER',
    schoolName: t?.schoolName ?? '',
    schoolAddress: t?.schoolAddress ?? '',
    employmentStatus: t?.employmentStatus ?? 'FULL_TIME',
    subjectIds,
    educationLevels: levels,
    gradeIds,
    teachingExperience: t?.teachingExperience ?? 'YEARS_1_TO_3',
    educationalQualifications: t?.educationalQualifications ?? '',
    professionalQualifications: t?.professionalQualifications ?? '',
    monthlySalaryScale: '',
    additionalInfo: t?.additionalInfo ?? '',
    username: a?.username ?? '',
    password: '',
    confirmPassword: '',
  };
}

export const TeacherRegistrationWizardScreen: React.FC<{
  resubmitToken?: string;
  existingApplication?: RegistrationApplicationStatusResponse | null;
  onSubmitted: (result: {
    applicationToken: string;
    requiresEmailVerification: boolean;
    email: string;
  }) => void;
  onCancel: () => void;
}> = ({ resubmitToken, existingApplication, onSubmitted, onCancel }) => {
  const { palette } = useTheme();
  const lang = usePreferencesStore((s) => s.language);
  const isResubmitting = Boolean(resubmitToken && existingApplication);

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [form, setForm] = useState<TeacherFormDraft>(() => buildInitialTeacherDraft(existingApplication));
  const [photo, setPhoto] = useState<{ uri: string; name: string; mimeType: string } | null>(null);
  const [usernameOk, setUsernameOk] = useState(isResubmitting);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const { data: options, isLoading: optionsLoading } = useQuery({
    queryKey: ['registration-options'],
    queryFn: registrationApi.getOptions,
  });

  const subjectChipOptions = useMemo(
    () =>
      (options?.subjects ?? []).map((s) => ({
        value: s.id,
        label: pickLocalized(lang, s.nameEn, s.nameTa),
      })),
    [options, lang],
  );

  // Grades strictly depend on selected education levels (Primary / Secondary O/L / Advanced A/L)
  const gradeChipOptions = useMemo(() => {
    const levelSet = new Set(form.educationLevels);
    return (options?.grades ?? [])
      .filter((g) => levelSet.has(g.educationLevel))
      .map((g) => ({
        value: g.id,
        label: pickLocalized(lang, g.nameEn, g.nameTa),
      }));
  }, [options, form.educationLevels, lang]);

  const updateField = <K extends keyof TeacherFormDraft>(key: K, value: TeacherFormDraft[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    setError(null);
  };

  const handlePickPhoto = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      setError('Gallery permission is required to choose a profile photo.');
      return;
    }
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.82,
    });
    if (res.canceled || !res.assets?.[0]) return;
    const asset = res.assets[0];
    setPhoto({
      uri: asset.uri,
      name: asset.fileName || `teacher_photo_${Date.now()}.jpg`,
      mimeType: asset.mimeType || 'image/jpeg',
    });
  };

  const handleToggleEducationLevel = (level: EducationLevelGroup) => {
    const exists = form.educationLevels.includes(level);
    const nextLevels = exists
      ? form.educationLevels.filter((x) => x !== level)
      : [...form.educationLevels, level];
    const allowedGradeIds = new Set(
      (options?.grades ?? [])
        .filter((g) => nextLevels.includes(g.educationLevel))
        .map((g) => g.id),
    );
    setForm((p) => ({
      ...p,
      educationLevels: nextLevels,
      gradeIds: p.gradeIds.filter((gid) => allowedGradeIds.has(gid)),
    }));
    setError(null);
  };

  const handleNext = () => {
    const err = validateTeacherStep(step, form, isResubmitting);
    if (err) {
      setError(err);
      return;
    }
    setError(null);
    if (step < 3) setStep((s) => (s + 1) as 1 | 2 | 3);
  };

  const handleSubmit = async () => {
    const err = validateTeacherStep(3, form, isResubmitting);
    if (err) {
      setError(err);
      return;
    }
    if (!usernameOk && !isResubmitting) {
      setError('Please choose an available username.');
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const basePayload = {
        firstName: form.firstName.trim(),
        lastName: form.lastName.trim(),
        email: form.email.trim(),
        address: form.address.trim(),
        phone: form.phone.trim(),
        cityTown: form.cityTown.trim() || null,
        dateOfBirth: form.dateOfBirth.trim() || null,
        gender: form.gender || null,
        teacherType: form.teacherType,
        schoolName: form.teacherType === 'SCHOOL_TEACHER' ? form.schoolName.trim() : null,
        schoolAddress: form.teacherType === 'SCHOOL_TEACHER' ? form.schoolAddress.trim() || null : null,
        employmentStatus: form.employmentStatus,
        subjectIds: form.subjectIds,
        educationLevels: form.educationLevels,
        gradeIds: form.gradeIds,
        teachingExperience: form.teachingExperience,
        educationalQualifications: form.educationalQualifications.trim() || null,
        professionalQualifications: form.professionalQualifications.trim() || null,
        ...(form.monthlySalaryScale.trim() ? { monthlySalaryScale: form.monthlySalaryScale.trim() } : {}),
        additionalInfo: form.additionalInfo.trim() || null,
        username: form.username.trim(),
      };

      let appToken = resubmitToken ?? '';
      let requiresVerification = true;

      if (isResubmitting && resubmitToken) {
        const res = await registrationApi.resubmitApplication(resubmitToken, basePayload);
        requiresVerification = Boolean(res?.requiresEmailVerification);
      } else {
        const res = await registrationApi.registerTeacher({
          ...basePayload,
          password: form.password,
          confirmPassword: form.confirmPassword,
        });
        appToken = res.applicationToken;
        requiresVerification = Boolean(res.requiresEmailVerification);
      }

      if (photo && appToken) {
        await registrationApi.uploadPhoto(appToken, photo).catch(() => {});
      }

      onSubmitted({
        applicationToken: appToken,
        requiresEmailVerification: requiresVerification,
        email: form.email.trim(),
      });
    } catch (e: any) {
      setError(
        e?.response?.data?.error?.message || e?.message || 'Unable to submit registration.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const stepMeta = [
    { title: 'Personal Information', sub: 'Contact & personal details (no professional info yet)' },
    { title: 'Professional Information', sub: 'Teacher type, subjects, O/L & A/L grades & experience' },
    {
      title: 'Account Information',
      sub: isResubmitting
        ? 'Confirm username and resubmit your corrected application'
        : 'Choose username & password, then verify your email via OTP',
    },
  ][step - 1];

  return (
    <ScreenContainer>
      <View style={styles.topRow}>
        <AppBadge label={isResubmitting ? 'RESUBMIT TEACHER' : 'TEACHER REGISTRATION'} inverted />
        <Pressable onPress={onCancel} hitSlop={8}>
          <Text style={[typography.caption, { color: palette.textSecondary, fontWeight: '700' }]}>
            Cancel
          </Text>
        </Pressable>
      </View>

      <StepProgressHeader
        currentStep={step}
        totalSteps={3}
        title={stepMeta.title}
        subtitle={stepMeta.sub}
      />

      {optionsLoading && step === 2 ? <StateNotice title="Loading subjects and grades..." /> : null}

      <AppCard glass>
        {step === 1 ? (
          <>
            <View style={styles.photoRow}>
              {photo ? (
                <Image source={{ uri: photo.uri }} style={[styles.avatarPreview, { borderColor: palette.accent }]} />
              ) : null}
              <AppButton
                title={photo ? 'Change Profile Photo' : 'Add Profile Photo (Optional)'}
                variant="outline"
                onPress={handlePickPhoto}
                style={{ flex: 1 }}
              />
            </View>
            <AppInput label="First Name *" value={form.firstName} onChangeText={(v) => updateField('firstName', v)} />
            <AppInput label="Last Name *" value={form.lastName} onChangeText={(v) => updateField('lastName', v)} />
            <AppInput
              label="Email Address *"
              value={form.email}
              onChangeText={(v) => updateField('email', v)}
              autoCapitalize="none"
              keyboardType="email-address"
            />
            <AppInput
              label="Contact Number *"
              value={form.phone}
              onChangeText={(v) => updateField('phone', v)}
              keyboardType="phone-pad"
            />
            <AppInput
              label="Residential Address *"
              value={form.address}
              onChangeText={(v) => updateField('address', v)}
              multiline
            />
            <AppInput
              label="City / Town (Optional)"
              value={form.cityTown}
              onChangeText={(v) => updateField('cityTown', v)}
            />
            <AppInput
              label="Date of Birth (Optional, YYYY-MM-DD)"
              placeholder="e.g. 1990-08-20"
              value={form.dateOfBirth}
              onChangeText={(v) => updateField('dateOfBirth', v)}
            />
            <SelectDropdown
              label="Gender (Optional)"
              value={form.gender}
              options={GENDER_OPTIONS}
              onSelect={(v) => updateField('gender', v)}
            />
          </>
        ) : null}

        {step === 2 ? (
          <>
            <SelectDropdown
              label="Teacher Type *"
              value={form.teacherType}
              options={TEACHER_TYPE_OPTIONS}
              onSelect={(v) => updateField('teacherType', v as TeacherFormDraft['teacherType'])}
            />

            {form.teacherType === 'SCHOOL_TEACHER' ? (
              <>
                <AppInput
                  label="School Name *"
                  value={form.schoolName}
                  onChangeText={(v) => updateField('schoolName', v)}
                />
                <AppInput
                  label="School Address (Optional)"
                  value={form.schoolAddress}
                  onChangeText={(v) => updateField('schoolAddress', v)}
                />
              </>
            ) : null}

            <SelectDropdown
              label="Employment Status *"
              value={form.employmentStatus}
              options={EMPLOYMENT_OPTIONS}
              onSelect={(v) =>
                updateField('employmentStatus', v as TeacherFormDraft['employmentStatus'])
              }
            />

            <MultiSelectChips
              label="Subjects Teaching *"
              options={subjectChipOptions}
              selectedValues={form.subjectIds}
              onToggle={(sid) => {
                const exists = form.subjectIds.includes(sid);
                updateField(
                  'subjectIds',
                  exists ? form.subjectIds.filter((x) => x !== sid) : [...form.subjectIds, sid],
                );
              }}
            />

            <MultiSelectChips
              label="Education Level *"
              options={EDUCATION_LEVEL_OPTIONS}
              selectedValues={form.educationLevels}
              onToggle={(lvl) => handleToggleEducationLevel(lvl as EducationLevelGroup)}
            />

            <MultiSelectChips
              label="Grades Teaching * (dependent on education level)"
              options={gradeChipOptions}
              selectedValues={form.gradeIds}
              emptyHint="Select at least one Education Level above."
              onToggle={(gid) => {
                const exists = form.gradeIds.includes(gid);
                updateField(
                  'gradeIds',
                  exists ? form.gradeIds.filter((x) => x !== gid) : [...form.gradeIds, gid],
                );
              }}
            />

            <SelectDropdown
              label="Teaching Experience *"
              value={form.teachingExperience}
              options={EXPERIENCE_OPTIONS}
              onSelect={(v) =>
                updateField('teachingExperience', v as TeacherFormDraft['teachingExperience'])
              }
            />

            <AppInput
              label="Educational Qualifications (Optional)"
              placeholder="e.g. B.Sc. in Mathematics"
              value={form.educationalQualifications}
              onChangeText={(v) => updateField('educationalQualifications', v)}
            />
            <AppInput
              label="Professional Qualifications (Optional)"
              placeholder="e.g. PGDE, National Diploma in Teaching"
              value={form.professionalQualifications}
              onChangeText={(v) => updateField('professionalQualifications', v)}
            />
            <AppInput
              label="Monthly Salary / Salary Scale (Optional — Admin-only visibility)"
              placeholder="Visible only to Academy Administrators"
              value={form.monthlySalaryScale}
              onChangeText={(v) => updateField('monthlySalaryScale', v)}
            />
            <AppInput
              label="Additional Information (Optional)"
              value={form.additionalInfo}
              onChangeText={(v) => updateField('additionalInfo', v)}
              multiline
            />
          </>
        ) : null}

        {step === 3 ? (
          <>
            <UsernameAvailabilityInput
              value={form.username}
              originalUsername={existingApplication?.applicant?.username}
              onChangeText={(v) => updateField('username', v)}
              onAvailabilityChange={setUsernameOk}
            />

            <Text style={[typography.caption, { color: palette.textSecondary, marginBottom: spacing.sm }]}>
              Verification Email: <Text style={{ color: palette.textPrimary, fontWeight: '700' }}>{form.email}</Text>
            </Text>

            {!isResubmitting ? (
              <>
                <AppInput
                  label="Password *"
                  value={form.password}
                  onChangeText={(v) => updateField('password', v)}
                  secureTextEntry
                  placeholder="Strong password"
                />
                <AppInput
                  label="Confirm Password *"
                  value={form.confirmPassword}
                  onChangeText={(v) => updateField('confirmPassword', v)}
                  secureTextEntry
                  placeholder="Re-enter password"
                />
                <PasswordStrengthChecklist
                  password={form.password}
                  confirmPassword={form.confirmPassword}
                />
              </>
            ) : null}

            <Text style={[typography.caption, { color: palette.textSecondary, marginTop: 4 }]}>
              Mandatory email verification is required next. After verifying your email, your
              application will still wait for Administrator approval before login is enabled.
            </Text>
          </>
        ) : null}

        {error ? (
          <Text style={[typography.caption, { color: palette.danger, marginVertical: spacing.xs }]}>
            {error}
          </Text>
        ) : null}

        <View style={[styles.rowGap, { marginTop: spacing.md }]}>
          {step > 1 ? (
            <AppButton
              title="← Back"
              variant="outline"
              onPress={() => {
                setError(null);
                setStep((s) => (s - 1) as 1 | 2 | 3);
              }}
              style={{ flex: 1 }}
            />
          ) : null}
          {step < 3 ? (
            <AppButton title="Next →" onPress={handleNext} style={{ flex: 1 }} />
          ) : (
            <AppButton
              title={isResubmitting ? 'Resubmit Application' : 'Register & Verify Email'}
              onPress={handleSubmit}
              loading={submitting}
              style={{ flex: 1 }}
            />
          )}
        </View>
      </AppCard>
    </ScreenContainer>
  );
};

const styles = StyleSheet.create({
  topRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: spacing.xs },
  rowGap: { flexDirection: 'row', gap: spacing.sm },
  photoRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginBottom: spacing.sm },
  avatarPreview: { width: 56, height: 56, borderRadius: 28, borderWidth: 2 },
});
