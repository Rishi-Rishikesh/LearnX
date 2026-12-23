import { EducationLevelGroup, SiblingEntry, UserRole } from '../../types/domain';

export interface PasswordChecks {
  minLength: boolean;
  hasUppercase: boolean;
  hasLowercase: boolean;
  hasNumber: boolean;
  hasSpecial: boolean;
}

export function evaluatePasswordStrength(password: string): {
  valid: boolean;
  checks: PasswordChecks;
} {
  const checks: PasswordChecks = {
    minLength: password.length >= 8 && password.length <= 128,
    hasUppercase: /[A-Z]/.test(password),
    hasLowercase: /[a-z]/.test(password),
    hasNumber: /[0-9]/.test(password),
    hasSpecial: /[^A-Za-z0-9\s]/.test(password),
  };
  return {
    valid:
      checks.minLength &&
      checks.hasUppercase &&
      checks.hasLowercase &&
      checks.hasNumber &&
      checks.hasSpecial,
    checks,
  };
}

export interface StudentFormDraft {
  firstName: string;
  lastName: string;
  dateOfBirth: string;
  address: string;
  schoolName: string;
  gender: string;
  cityTown: string;
  phone: string;
  email: string;
  gradeId: string;
  subjectIds: string[];
  learningLanguage: 'EN' | 'TA' | 'BOTH';
  academicYearId: string;
  batchName: string;
  hasSiblings: boolean;
  siblings: SiblingEntry[];
  guardianName: string;
  guardianRelationship: 'FATHER' | 'MOTHER' | 'GUARDIAN' | 'OTHER';
  guardianPhone: string;
  guardianAltPhone: string;
  guardianEmail: string;
  emergencyContactName: string;
  emergencyContactPhone: string;
  guardianConsentAccepted: boolean;
  username: string;
  password: string;
  confirmPassword: string;
}

export function validateStudentStep(
  step: 1 | 2 | 3 | 4,
  form: StudentFormDraft,
  isResubmitting = false,
): string | null {
  if (step === 1) {
    if (!form.firstName.trim()) return 'First Name is required.';
    if (!form.lastName.trim()) return 'Last Name is required.';
    const dob = new Date(form.dateOfBirth.trim());
    if (!form.dateOfBirth.trim() || Number.isNaN(dob.getTime()) || dob >= new Date()) {
      return 'Enter a valid past Date of Birth (YYYY-MM-DD).';
    }
    if (form.address.trim().length < 4) return 'Residential Address is required.';
    if (form.schoolName.trim().length < 2) return 'School Name is required.';
    if (form.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) {
      return 'Enter a valid optional email address.';
    }
    return null;
  }

  if (step === 2) {
    if (!form.gradeId) return 'Please select your Grade.';
    if (form.subjectIds.length === 0) return 'Please select at least one enrolled subject.';
    if (form.hasSiblings) {
      if (form.siblings.length === 0) {
        return 'Add at least one sibling or choose No.';
      }
      for (let i = 0; i < form.siblings.length; i++) {
        const s = form.siblings[i];
        if (!s.fullName?.trim() || !s.relationship?.trim()) {
          return `Please complete full name and relationship for Sibling #${i + 1}.`;
        }
      }
    }
    return null;
  }

  if (step === 3) {
    if (form.guardianName.trim().length < 2) return 'Parent/Guardian Full Name is required.';
    if (form.guardianPhone.trim().length < 7) return 'Primary Parent Contact Number is required.';
    if (form.emergencyContactName.trim().length < 2) return 'Emergency Contact Person is required.';
    if (form.emergencyContactPhone.trim().length < 7) return 'Emergency Contact Number is required.';
    if (form.guardianEmail.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.guardianEmail.trim())) {
      return 'Enter a valid parent email address.';
    }
    if (!form.guardianConsentAccepted) {
      return 'Parent/Guardian acknowledgement and consent is required.';
    }
    return null;
  }

  // Step 4 — Account
  if (!/^[a-zA-Z0-9._-]{3,40}$/.test(form.username.trim())) {
    return 'Username must be 3–40 characters (letters, numbers, ., _, -).';
  }
  if (!isResubmitting) {
    const pwd = evaluatePasswordStrength(form.password);
    if (!pwd.valid) {
      return 'Password must be 8+ characters with uppercase, lowercase, number, and special character.';
    }
    if (form.password !== form.confirmPassword) {
      return 'Passwords do not match.';
    }
  }
  return null;
}

export interface TeacherFormDraft {
  firstName: string;
  lastName: string;
  email: string;
  address: string;
  phone: string;
  cityTown: string;
  dateOfBirth: string;
  gender: string;
  teacherType: 'SCHOOL_TEACHER' | 'PRIVATE_TUTOR' | 'TUITION_CENTRE_TEACHER' | 'OTHER';
  schoolName: string;
  schoolAddress: string;
  employmentStatus: 'FULL_TIME' | 'PART_TIME' | 'SELF_EMPLOYED' | 'VISITING_TEACHER' | 'OTHER';
  subjectIds: string[];
  educationLevels: EducationLevelGroup[];
  gradeIds: string[];
  teachingExperience:
    | 'NO_EXPERIENCE'
    | 'LESS_THAN_1_YEAR'
    | 'YEARS_1_TO_3'
    | 'YEARS_4_TO_6'
    | 'YEARS_7_TO_10'
    | 'MORE_THAN_10_YEARS';
  educationalQualifications: string;
  professionalQualifications: string;
  monthlySalaryScale: string;
  additionalInfo: string;
  username: string;
  password: string;
  confirmPassword: string;
}

export function validateTeacherStep(
  step: 1 | 2 | 3,
  form: TeacherFormDraft,
  isResubmitting = false,
): string | null {
  if (step === 1) {
    if (!form.firstName.trim()) return 'First Name is required.';
    if (!form.lastName.trim()) return 'Last Name is required.';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) {
      return 'A valid Email Address is required.';
    }
    if (form.address.trim().length < 4) return 'Residential Address is required.';
    if (form.phone.trim().length < 7) return 'Contact Number is required.';
    if (form.dateOfBirth.trim()) {
      const dob = new Date(form.dateOfBirth.trim());
      if (Number.isNaN(dob.getTime()) || dob >= new Date()) {
        return 'Enter a valid past Date of Birth (YYYY-MM-DD).';
      }
    }
    return null;
  }

  if (step === 2) {
    if (form.teacherType === 'SCHOOL_TEACHER' && form.schoolName.trim().length < 2) {
      return 'School Name is required when Teacher Type is School Teacher.';
    }
    if (form.subjectIds.length === 0) return 'Select at least one teaching subject.';
    if (form.educationLevels.length === 0) return 'Select at least one education level.';
    if (form.gradeIds.length === 0) return 'Select at least one teaching grade.';
    return null;
  }

  // Step 3 — Account
  if (!/^[a-zA-Z0-9._-]{3,40}$/.test(form.username.trim())) {
    return 'Username must be 3–40 characters (letters, numbers, ., _, -).';
  }
  if (!isResubmitting) {
    const pwd = evaluatePasswordStrength(form.password);
    if (!pwd.valid) {
      return 'Password must be 8+ characters with uppercase, lowercase, number, and special character.';
    }
    if (form.password !== form.confirmPassword) {
      return 'Passwords do not match.';
    }
  }
  return null;
}

export type PreAuthLoginRedirect =
  | {
      route: 'verify_email';
      applicationToken: string;
      email?: string | null;
      role: UserRole;
    }
  | {
      route: 'pending_approval';
      applicationToken: string;
      role: UserRole;
    }
  | {
      route: 'rejected';
      applicationToken: string;
      role: UserRole;
      rejectionReason?: string | null;
      fieldsToCorrect?: string[];
      resubmissionCount?: number;
      maxResubmissions?: number;
      isLockedAfterMax?: boolean;
    }
  | {
      route: 'banner';
      code: string;
      message: string;
    };

export function parsePreAuthLoginError(err: unknown): PreAuthLoginRedirect | null {
  const apiErr = (err as any)?.response?.data?.error;
  if (!apiErr?.code) return null;
  const code = String(apiErr.code);
  const details = (apiErr.details ?? {}) as Record<string, any>;

  if (code === 'ACCOUNT_PENDING_EMAIL_VERIFICATION' && details.applicationToken) {
    return {
      route: 'verify_email',
      applicationToken: details.applicationToken,
      email: details.email ?? null,
      role: details.role ?? 'TEACHER',
    };
  }
  if (code === 'ACCOUNT_PENDING_APPROVAL' && details.applicationToken) {
    return {
      route: 'pending_approval',
      applicationToken: details.applicationToken,
      role: details.role ?? 'STUDENT',
    };
  }
  if (code === 'ACCOUNT_REJECTED' && details.applicationToken) {
    return {
      route: 'rejected',
      applicationToken: details.applicationToken,
      role: details.role ?? 'STUDENT',
      rejectionReason: details.rejectionReason ?? null,
      fieldsToCorrect: Array.isArray(details.fieldsToCorrect) ? details.fieldsToCorrect : [],
      resubmissionCount: details.resubmissionCount ?? 0,
      maxResubmissions: details.maxResubmissions ?? 3,
      isLockedAfterMax: Boolean(details.isLockedAfterMax),
    };
  }
  if (
    code === 'ACCOUNT_DEACTIVATED' ||
    code === 'ACCOUNT_SUSPENDED' ||
    code === 'ACCOUNT_BLOCKED'
  ) {
    return {
      route: 'banner',
      code,
      message: apiErr.message || 'Account access is restricted. Contact administration.',
    };
  }
  return null;
}
