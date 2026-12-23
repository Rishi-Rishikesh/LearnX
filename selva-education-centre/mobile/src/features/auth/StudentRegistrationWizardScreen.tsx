import React, { useEffect, useMemo, useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import * as ImagePicker from 'expo-image-picker';
import { useTheme } from '../../theme/ThemeContext';
import { radii, spacing, typography } from '../../theme/tokens';
import { AppBadge, AppButton, AppCard, AppInput, ScreenContainer, StateNotice } from '../../components/ui/Primitives';
import { SelectDropdown } from '../../components/ui/Pickers';
import { registrationApi } from '../../api/endpoints';
import { usePreferencesStore } from '../../store/preferencesStore';
import { pickLocalized } from '../../i18n';
import { RegistrationApplicationStatusResponse, SiblingEntry } from '../../types/domain';
import {
  MultiSelectChips,
  PasswordStrengthChecklist,
  StepProgressHeader,
  UsernameAvailabilityInput,
} from './RegistrationComponents';
import { StudentFormDraft, validateStudentStep } from './registrationUtils';

const GENDER_OPTIONS = [
  { value: '', label: 'Prefer not to specify' },
  { value: 'MALE', label: 'Male' },
  { value: 'FEMALE', label: 'Female' },
  { value: 'OTHER', label: 'Other' },
];

const LANGUAGE_OPTIONS = [
  { value: 'TA', label: 'Tamil (தமிழ்)' },
  { value: 'EN', label: 'English' },
  { value: 'BOTH', label: 'Both (Tamil & English)' },
];

const RELATIONSHIP_OPTIONS = [
  { value: 'FATHER', label: 'Father' },
  { value: 'MOTHER', label: 'Mother' },
  { value: 'GUARDIAN', label: 'Guardian' },
  { value: 'OTHER', label: 'Other' },
];

function buildInitialDraft(existing?: RegistrationApplicationStatusResponse | null): StudentFormDraft {
  const a = existing?.applicant;
  const s = a?.student;
  const siblings: SiblingEntry[] = Array.isArray(s?.siblingsJson) ? s.siblingsJson : [];
  return {
    firstName: a?.firstName ?? '',
    lastName: a?.lastName ?? '',
    dateOfBirth: s?.dateOfBirth ? String(s.dateOfBirth).slice(0, 10) : '',
    address: s?.address ?? '',
    schoolName: s?.schoolName ?? '',
    gender: a?.gender ?? '',
    cityTown: a?.cityTown ?? '',
    phone: a?.phone ?? '',
    email: a?.email ?? '',
    gradeId: s?.gradeId ?? '',
    subjectIds: Array.isArray(s?.studentSubjects)
      ? s.studentSubjects.map((ss: any) => ss.subject?.id ?? ss.subjectId).filter(Boolean)
      : [],
    learningLanguage: s?.learningLanguage ?? 'BOTH',
    academicYearId: s?.academicYearId ?? '',
    batchName: s?.batchName ?? '',
    hasSiblings: siblings.length > 0,
    siblings,
    guardianName: s?.guardianName ?? '',
    guardianRelationship: s?.guardianRelationship ?? 'FATHER',
    guardianPhone: s?.guardianPhone ?? '',
    guardianAltPhone: s?.guardianAltPhone ?? '',
    guardianEmail: s?.guardianEmail ?? '',
    emergencyContactName: s?.emergencyContactName ?? '',
    emergencyContactPhone: s?.emergencyContactPhone ?? '',
    guardianConsentAccepted: Boolean(s?.guardianConsentAccepted),
    username: a?.username ?? '',
    password: '',
    confirmPassword: '',
  };
}

export const StudentRegistrationWizardScreen: React.FC<{
  resubmitToken?: string;
  existingApplication?: RegistrationApplicationStatusResponse | null;
  onSubmitted: (applicationToken: string) => void;
  onCancel: () => void;
}> = ({ resubmitToken, existingApplication, onSubmitted, onCancel }) => {
  const { palette } = useTheme();
  const lang = usePreferencesStore((s) => s.language);
  const isResubmitting = Boolean(resubmitToken && existingApplication);

  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [form, setForm] = useState<StudentFormDraft>(() => buildInitialDraft(existingApplication));
  const [photo, setPhoto] = useState<{ uri: string; name: string; mimeType: string } | null>(null);
  const [usernameOk, setUsernameOk] = useState(isResubmitting);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const { data: options, isLoading: optionsLoading } = useQuery({
    queryKey: ['registration-options'],
    queryFn: registrationApi.getOptions,
  });

  useEffect(() => {
    if (!form.academicYearId && options?.academicYears?.length) {
      const current = options.academicYears.find((y) => y.isCurrent) ?? options.academicYears[0];
      if (current) setForm((p) => ({ ...p, academicYearId: current.id }));
    }
  }, [options, form.academicYearId]);

  const gradeOptions = useMemo(
    () =>
      (options?.grades ?? []).map((g) => ({
        value: g.id,
        label: pickLocalized(lang, g.nameEn, g.nameTa),
      })),
    [options, lang],
  );

  const selectedGrade = useMemo(
    () => options?.grades?.find((g) => g.id === form.gradeId),
    [options, form.gradeId],
  );

  const subjectChipOptions = useMemo(
    () =>
      (selectedGrade?.subjects ?? []).map((s) => ({
        value: s.id,
        label: pickLocalized(lang, s.nameEn, s.nameTa),
      })),
    [selectedGrade, lang],
  );

  const yearOptions = useMemo(
    () =>
      (options?.academicYears ?? []).map((y) => ({
        value: y.id,
        label: y.isCurrent ? `${y.name} (Current)` : y.name,
      })),
    [options],
  );

  const updateField = <K extends keyof StudentFormDraft>(key: K, value: StudentFormDraft[K]) => {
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
      name: asset.fileName || `student_photo_${Date.now()}.jpg`,
      mimeType: asset.mimeType || 'image/jpeg',
    });
  };

  const addSibling = () => {
    setForm((p) => ({
      ...p,
      siblings: [
        ...p.siblings,
        { fullName: '', gradeName: '', subjects: [], relationship: 'Brother / Sister' },
      ],
    }));
  };

  const updateSibling = (index: number, patch: Partial<SiblingEntry>) => {
    setForm((p) => {
      const next = [...p.siblings];
      next[index] = { ...next[index], ...patch };
      return { ...p, siblings: next };
    });
  };

  const removeSibling = (index: number) => {
    setForm((p) => ({ ...p, siblings: p.siblings.filter((_, i) => i !== index) }));
  };

  const handleNext = () => {
    const err = validateStudentStep(step, form, isResubmitting);
    if (err) {
      setError(err);
      return;
    }
    setError(null);
    if (step < 4) setStep((s) => (s + 1) as 1 | 2 | 3 | 4);
  };

  const handleSubmit = async () => {
    const err = validateStudentStep(4, form, isResubmitting);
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
        dateOfBirth: form.dateOfBirth.trim(),
        address: form.address.trim(),
        schoolName: form.schoolName.trim(),
        gender: form.gender || null,
        cityTown: form.cityTown.trim() || null,
        phone: form.phone.trim() || null,
        email: form.email.trim() || null,
        gradeId: form.gradeId,
        subjectIds: form.subjectIds,
        learningLanguage: form.learningLanguage,
        academicYearId: form.academicYearId || null,
        batchName: form.batchName.trim() || null,
        hasSiblings: form.hasSiblings,
        siblings: form.hasSiblings ? form.siblings : [],
        guardianName: form.guardianName.trim(),
        guardianRelationship: form.guardianRelationship,
        guardianPhone: form.guardianPhone.trim(),
        guardianAltPhone: form.guardianAltPhone.trim() || null,
        guardianEmail: form.guardianEmail.trim() || null,
        emergencyContactName: form.emergencyContactName.trim(),
        emergencyContactPhone: form.emergencyContactPhone.trim(),
        guardianConsentAccepted: form.guardianConsentAccepted,
        username: form.username.trim(),
      };

      let appToken = resubmitToken ?? '';
      if (isResubmitting && resubmitToken) {
        await registrationApi.resubmitApplication(resubmitToken, basePayload);
      } else {
        const res = await registrationApi.registerStudent({
          ...basePayload,
          password: form.password,
          confirmPassword: form.confirmPassword,
        });
        appToken = res.applicationToken;
      }

      if (photo && appToken) {
        await registrationApi.uploadPhoto(appToken, photo).catch(() => {
          // Non-blocking optional profile photo upload; student can update later in Profile
        });
      }

      onSubmitted(appToken);
    } catch (e: any) {
      setError(
        e?.response?.data?.error?.message || e?.message || 'Unable to submit registration.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const stepMeta = [
    { title: 'Personal Information', sub: 'Basic personal details (no academic info yet)' },
    { title: 'Academic Information', sub: 'Grade, enrolled subjects, language & siblings' },
    { title: 'Parent / Guardian Information', sub: 'Guardian details & mandatory emergency contact' },
    {
      title: 'Account Information',
      sub: isResubmitting
        ? 'Confirm username and resubmit your corrected application'
        : 'Choose your username and strong password (no email verification needed)',
    },
  ][step - 1];

  return (
    <ScreenContainer>
      <View style={styles.topRow}>
        <AppBadge label={isResubmitting ? 'RESUBMIT STUDENT' : 'STUDENT REGISTRATION'} inverted />
        <Pressable onPress={onCancel} hitSlop={8}>
          <Text style={[typography.caption, { color: palette.textSecondary, fontWeight: '700' }]}>
            Cancel
          </Text>
        </Pressable>
      </View>

      <StepProgressHeader
        currentStep={step}
        totalSteps={4}
        title={stepMeta.title}
        subtitle={stepMeta.sub}
      />

      {optionsLoading && step === 2 ? <StateNotice title="Loading grades and subjects..." /> : null}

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
              label="Date of Birth * (YYYY-MM-DD)"
              placeholder="e.g. 2011-05-14"
              value={form.dateOfBirth}
              onChangeText={(v) => updateField('dateOfBirth', v)}
            />
            <AppInput
              label="Residential Address *"
              value={form.address}
              onChangeText={(v) => updateField('address', v)}
              multiline
            />
            <AppInput label="School Name *" value={form.schoolName} onChangeText={(v) => updateField('schoolName', v)} />
            <SelectDropdown
              label="Gender (Optional)"
              value={form.gender}
              options={GENDER_OPTIONS}
              onSelect={(v) => updateField('gender', v)}
            />
            <AppInput
              label="City / Town (Optional)"
              value={form.cityTown}
              onChangeText={(v) => updateField('cityTown', v)}
            />
            <AppInput
              label="Student Contact Number (Optional)"
              value={form.phone}
              onChangeText={(v) => updateField('phone', v)}
              keyboardType="phone-pad"
            />
          </>
        ) : null}

        {step === 2 ? (
          <>
            <SelectDropdown
              label="Grade *"
              placeholder="Select your grade"
              value={form.gradeId}
              options={gradeOptions}
              onSelect={(val) => {
                setForm((p) => ({ ...p, gradeId: val, subjectIds: [] }));
                setError(null);
              }}
            />

            <MultiSelectChips
              label="Enrolled Subjects * (filtered by grade)"
              options={subjectChipOptions}
              selectedValues={form.subjectIds}
              emptyHint={form.gradeId ? 'No subjects configured for this grade.' : 'Select a Grade first.'}
              onToggle={(sid) => {
                const exists = form.subjectIds.includes(sid);
                updateField(
                  'subjectIds',
                  exists ? form.subjectIds.filter((x) => x !== sid) : [...form.subjectIds, sid],
                );
              }}
            />

            <SelectDropdown
              label="Preferred Learning Language *"
              value={form.learningLanguage}
              options={LANGUAGE_OPTIONS}
              onSelect={(v) => updateField('learningLanguage', v as 'EN' | 'TA' | 'BOTH')}
            />

            {yearOptions.length > 0 ? (
              <SelectDropdown
                label="Academic Year"
                value={form.academicYearId}
                options={yearOptions}
                onSelect={(v) => updateField('academicYearId', v)}
              />
            ) : null}

            <AppInput
              label="Class / Batch (Optional)"
              placeholder="e.g. Morning Batch A"
              value={form.batchName}
              onChangeText={(v) => updateField('batchName', v)}
            />

            <Text style={[typography.bodyMedium, { color: palette.textPrimary, marginTop: spacing.xs, marginBottom: 6 }]}>
              Do you have any siblings currently studying at this tuition centre?
            </Text>
            <View style={styles.rowGap}>
              <AppButton
                title="No"
                variant={!form.hasSiblings ? 'primary' : 'outline'}
                onPress={() => updateField('hasSiblings', false)}
                style={{ flex: 1 }}
              />
              <AppButton
                title="Yes"
                variant={form.hasSiblings ? 'primary' : 'outline'}
                onPress={() => {
                  setForm((p) => ({
                    ...p,
                    hasSiblings: true,
                    siblings:
                      p.siblings.length > 0
                        ? p.siblings
                        : [{ fullName: '', gradeName: '', subjects: [], relationship: 'Brother / Sister' }],
                  }));
                }}
                style={{ flex: 1 }}
              />
            </View>

            {form.hasSiblings ? (
              <View style={{ marginTop: spacing.sm, gap: spacing.sm }}>
                {form.siblings.map((sib, idx) => (
                  <View
                    key={idx}
                    style={[styles.siblingBox, { backgroundColor: palette.surface, borderColor: palette.border }]}
                  >
                    <View style={styles.topRow}>
                      <Text style={[typography.caption, { color: palette.accent, fontWeight: '700' }]}>
                        Sibling #{idx + 1}
                      </Text>
                      <Pressable onPress={() => removeSibling(idx)}>
                        <Text style={[typography.caption, { color: palette.danger, fontWeight: '700' }]}>
                          Remove
                        </Text>
                      </Pressable>
                    </View>
                    <AppInput
                      label="Sibling Full Name *"
                      value={sib.fullName}
                      onChangeText={(v) => updateSibling(idx, { fullName: v })}
                    />
                    <AppInput
                      label="Sibling Grade"
                      placeholder="e.g. Grade 8"
                      value={sib.gradeName ?? ''}
                      onChangeText={(v) => updateSibling(idx, { gradeName: v })}
                    />
                    <AppInput
                      label="Subjects (comma-separated)"
                      placeholder="e.g. Mathematics, Science"
                      value={(sib.subjects ?? []).join(', ')}
                      onChangeText={(v) =>
                        updateSibling(idx, {
                          subjects: v
                            .split(',')
                            .map((x) => x.trim())
                            .filter(Boolean),
                        })
                      }
                    />
                    <AppInput
                      label="Relationship *"
                      placeholder="e.g. Sister, Brother"
                      value={sib.relationship}
                      onChangeText={(v) => updateSibling(idx, { relationship: v })}
                    />
                  </View>
                ))}
                <AppButton title="+ Add Another Sibling" variant="outline" onPress={addSibling} />
              </View>
            ) : null}
          </>
        ) : null}

        {step === 3 ? (
          <>
            <AppInput
              label="Parent / Guardian Full Name *"
              value={form.guardianName}
              onChangeText={(v) => updateField('guardianName', v)}
            />
            <SelectDropdown
              label="Relationship *"
              value={form.guardianRelationship}
              options={RELATIONSHIP_OPTIONS}
              onSelect={(v) =>
                updateField('guardianRelationship', v as StudentFormDraft['guardianRelationship'])
              }
            />
            <AppInput
              label="Primary Parent Contact Number *"
              value={form.guardianPhone}
              onChangeText={(v) => updateField('guardianPhone', v)}
              keyboardType="phone-pad"
            />
            <AppInput
              label="Alternative Parent Contact Number (Optional)"
              value={form.guardianAltPhone}
              onChangeText={(v) => updateField('guardianAltPhone', v)}
              keyboardType="phone-pad"
            />
            <AppInput
              label="Parent Email Address (Optional)"
              value={form.guardianEmail}
              onChangeText={(v) => updateField('guardianEmail', v)}
              autoCapitalize="none"
              keyboardType="email-address"
            />
            <AppInput
              label="Emergency Contact Person *"
              value={form.emergencyContactName}
              onChangeText={(v) => updateField('emergencyContactName', v)}
            />
            <AppInput
              label="Emergency Contact Number *"
              value={form.emergencyContactPhone}
              onChangeText={(v) => updateField('emergencyContactPhone', v)}
              keyboardType="phone-pad"
            />

            <Pressable
              onPress={() => updateField('guardianConsentAccepted', !form.guardianConsentAccepted)}
              style={[
                styles.consentRow,
                {
                  backgroundColor: form.guardianConsentAccepted ? palette.accentSoft : palette.surface,
                  borderColor: form.guardianConsentAccepted ? palette.accent : palette.border,
                },
              ]}
            >
              <Text style={[typography.bodyMedium, { color: palette.accent, fontWeight: '800', marginRight: 8 }]}>
                {form.guardianConsentAccepted ? '☑' : '☐'}
              </Text>
              <Text style={[typography.caption, { color: palette.textPrimary, flex: 1 }]}>
                I confirm that the parent/guardian consents to this student registration at Selva
                Education Centre and that all emergency contact information is accurate. *
              </Text>
            </Pressable>
          </>
        ) : null}

        {step === 4 ? (
          <>
            <UsernameAvailabilityInput
              value={form.username}
              originalUsername={existingApplication?.applicant?.username}
              onChangeText={(v) => updateField('username', v)}
              onAvailabilityChange={setUsernameOk}
            />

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
              Student email verification is not required. After submitting, your application will
              await Administrator approval before login is enabled.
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
                setStep((s) => (s - 1) as 1 | 2 | 3 | 4);
              }}
              style={{ flex: 1 }}
            />
          ) : null}
          {step < 4 ? (
            <AppButton title="Next →" onPress={handleNext} style={{ flex: 1 }} />
          ) : (
            <AppButton
              title={isResubmitting ? 'Resubmit Application' : 'Submit Registration'}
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
  siblingBox: { borderRadius: radii.md, borderWidth: 1, padding: spacing.sm },
  consentRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    padding: spacing.sm,
    borderRadius: radii.md,
    borderWidth: 1,
    marginTop: spacing.xs,
  },
});
