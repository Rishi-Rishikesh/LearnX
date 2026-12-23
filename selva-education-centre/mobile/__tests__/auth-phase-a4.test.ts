import {
  evaluatePasswordStrength,
  parsePreAuthLoginError,
  StudentFormDraft,
  TeacherFormDraft,
  validateStudentStep,
  validateTeacherStep,
} from '../src/features/auth/registrationUtils';
import { registrationApi } from '../src/api/endpoints';
import { apiClient } from '../src/api/client';

jest.mock('../src/api/client', () => ({
  apiClient: {
    get: jest.fn(),
    post: jest.fn(),
    put: jest.fn(),
    patch: jest.fn(),
    delete: jest.fn(),
  },
}));

const mockedClient = apiClient as jest.Mocked<typeof apiClient>;

function makeValidStudentDraft(): StudentFormDraft {
  return {
    firstName: 'Kaviya',
    lastName: 'Selvam',
    dateOfBirth: '2010-05-14',
    address: '45 Station Road, Jaffna',
    schoolName: 'Jaffna Hindu Ladies College',
    gender: 'FEMALE',
    cityTown: 'Jaffna',
    phone: '+94771234567',
    email: '',
    gradeId: 'grade-10',
    subjectIds: ['subj-math', 'subj-sci'],
    learningLanguage: 'BOTH',
    academicYearId: 'ay-2026',
    batchName: 'Morning A',
    hasSiblings: true,
    siblings: [{ fullName: 'Arjun Selvam', gradeName: 'Grade 8', subjects: ['Maths'], relationship: 'Brother' }],
    guardianName: 'Selvam Rajan',
    guardianRelationship: 'FATHER',
    guardianPhone: '+94771112233',
    guardianAltPhone: '',
    guardianEmail: 'selvam@example.com',
    emergencyContactName: 'Meena Selvam',
    emergencyContactPhone: '+94772223344',
    guardianConsentAccepted: true,
    username: 'kaviya.selvam',
    password: 'StrongPassword1!',
    confirmPassword: 'StrongPassword1!',
  };
}

function makeValidTeacherDraft(): TeacherFormDraft {
  return {
    firstName: 'Nimal',
    lastName: 'Perera',
    email: 'nimal.teacher@example.com',
    address: '12 Temple Road, Colombo',
    phone: '+94778889900',
    cityTown: 'Colombo',
    dateOfBirth: '1988-09-20',
    gender: 'MALE',
    teacherType: 'SCHOOL_TEACHER',
    schoolName: 'Royal College',
    schoolAddress: 'Reid Avenue',
    employmentStatus: 'FULL_TIME',
    subjectIds: ['subj-math'],
    educationLevels: ['SECONDARY_OL', 'ADVANCED_AL'],
    gradeIds: ['grade-10', 'grade-12'],
    teachingExperience: 'YEARS_4_TO_6',
    educationalQualifications: 'BSc Mathematics',
    professionalQualifications: 'PGDE',
    monthlySalaryScale: 'LKR 120,000',
    additionalInfo: '',
    username: 'nimal.perera',
    password: 'StrongPassword1!',
    confirmPassword: 'StrongPassword1!',
  };
}

describe('Phase A4 — Mobile Registration Wizards, Validation & Pre-Auth Flows', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('evaluatePasswordStrength', () => {
    it('flags weak passwords missing required character classes', () => {
      const res = evaluatePasswordStrength('weak123');
      expect(res.valid).toBe(false);
      expect(res.checks.minLength).toBe(false);
      expect(res.checks.hasUppercase).toBe(false);
      expect(res.checks.hasSpecial).toBe(false);
    });

    it('accepts strong 8+ character passwords with upper, lower, number, and special char', () => {
      const res = evaluatePasswordStrength('Selva@2026');
      expect(res.valid).toBe(true);
      expect(res.checks).toEqual({
        minLength: true,
        hasUppercase: true,
        hasLowercase: true,
        hasNumber: true,
        hasSpecial: true,
      });
    });
  });

  describe('validateStudentStep (4-step wizard)', () => {
    it('passes all 4 steps for a valid student draft', () => {
      const draft = makeValidStudentDraft();
      expect(validateStudentStep(1, draft)).toBeNull();
      expect(validateStudentStep(2, draft)).toBeNull();
      expect(validateStudentStep(3, draft)).toBeNull();
      expect(validateStudentStep(4, draft)).toBeNull();
    });

    it('rejects missing mandatory fields per step (DOB, subjects, siblings, emergency contact, consent, password)', () => {
      const base = makeValidStudentDraft();
      expect(validateStudentStep(1, { ...base, dateOfBirth: '2099-01-01' })).toContain('Date of Birth');
      expect(validateStudentStep(2, { ...base, subjectIds: [] })).toContain('subject');
      expect(validateStudentStep(2, { ...base, hasSiblings: true, siblings: [] })).toContain('sibling');
      expect(validateStudentStep(3, { ...base, emergencyContactPhone: '' })).toContain('Emergency Contact Number');
      expect(validateStudentStep(3, { ...base, guardianConsentAccepted: false })).toContain('consent');
      expect(validateStudentStep(4, { ...base, confirmPassword: 'Different1!' })).toContain('match');
    });

    it('skips password requirement when in resubmission mode', () => {
      const draft = { ...makeValidStudentDraft(), password: '', confirmPassword: '' };
      expect(validateStudentStep(4, draft, true)).toBeNull();
    });
  });

  describe('validateTeacherStep (3-step wizard)', () => {
    it('passes all 3 steps for a valid teacher draft', () => {
      const draft = makeValidTeacherDraft();
      expect(validateTeacherStep(1, draft)).toBeNull();
      expect(validateTeacherStep(2, draft)).toBeNull();
      expect(validateTeacherStep(3, draft)).toBeNull();
    });

    it('requires schoolName ONLY when teacherType is SCHOOL_TEACHER', () => {
      const schoolDraft = { ...makeValidTeacherDraft(), teacherType: 'SCHOOL_TEACHER' as const, schoolName: '' };
      expect(validateTeacherStep(2, schoolDraft)).toContain('School Name');

      const tutorDraft = { ...makeValidTeacherDraft(), teacherType: 'PRIVATE_TUTOR' as const, schoolName: '' };
      expect(validateTeacherStep(2, tutorDraft)).toBeNull();
    });

    it('requires valid email in Step 1 and education levels + grades in Step 2', () => {
      const base = makeValidTeacherDraft();
      expect(validateTeacherStep(1, { ...base, email: 'invalid-email' })).toContain('Email');
      expect(validateTeacherStep(2, { ...base, educationLevels: [] })).toContain('education level');
      expect(validateTeacherStep(2, { ...base, gradeIds: [] })).toContain('grade');
    });
  });

  describe('parsePreAuthLoginError', () => {
    it('routes teacher pending email verification to verify_email', () => {
      const parsed = parsePreAuthLoginError({
        response: {
          data: {
            error: {
              code: 'ACCOUNT_PENDING_EMAIL_VERIFICATION',
              details: { applicationToken: 'tok-1', email: 't@example.com', role: 'TEACHER' },
            },
          },
        },
      });
      expect(parsed).toEqual({
        route: 'verify_email',
        applicationToken: 'tok-1',
        email: 't@example.com',
        role: 'TEACHER',
      });
    });

    it('routes pending admin approval to pending_approval', () => {
      const parsed = parsePreAuthLoginError({
        response: {
          data: {
            error: {
              code: 'ACCOUNT_PENDING_APPROVAL',
              details: { applicationToken: 'tok-2', role: 'STUDENT' },
            },
          },
        },
      });
      expect(parsed).toEqual({
        route: 'pending_approval',
        applicationToken: 'tok-2',
        role: 'STUDENT',
      });
    });

    it('routes rejected accounts with metadata to rejected screen', () => {
      const parsed = parsePreAuthLoginError({
        response: {
          data: {
            error: {
              code: 'ACCOUNT_REJECTED',
              details: {
                applicationToken: 'tok-3',
                role: 'STUDENT',
                rejectionReason: 'Fix school name',
                fieldsToCorrect: ['schoolName'],
                resubmissionCount: 1,
                maxResubmissions: 3,
                isLockedAfterMax: false,
              },
            },
          },
        },
      });
      expect(parsed).toMatchObject({
        route: 'rejected',
        applicationToken: 'tok-3',
        rejectionReason: 'Fix school name',
        fieldsToCorrect: ['schoolName'],
        resubmissionCount: 1,
        isLockedAfterMax: false,
      });
    });

    it('returns banner for deactivated, suspended, and blocked accounts', () => {
      for (const code of ['ACCOUNT_DEACTIVATED', 'ACCOUNT_SUSPENDED', 'ACCOUNT_BLOCKED']) {
        const parsed = parsePreAuthLoginError({
          response: { data: { error: { code, message: `Blocked: ${code}` } } },
        });
        expect(parsed).toEqual({ route: 'banner', code, message: `Blocked: ${code}` });
      }
    });
  });

  describe('registrationApi contracts', () => {
    it('passes scoped Authorization Bearer header for OTP verify, status check, and resubmission', async () => {
      mockedClient.post.mockResolvedValue({ data: { data: { verified: true } } } as any);
      mockedClient.get.mockResolvedValue({ data: { data: { applicationId: 'app-1' } } } as any);
      mockedClient.put.mockResolvedValue({ data: { data: { applicationToken: 'tok-new' } } } as any);

      await registrationApi.verifyEmail('app-token', '123456');
      expect(mockedClient.post).toHaveBeenCalledWith(
        '/auth/verify-email',
        { otp: '123456' },
        { headers: { Authorization: 'Bearer app-token' } },
      );

      await registrationApi.getApplicationStatus('app-token');
      expect(mockedClient.get).toHaveBeenCalledWith('/auth/application/status', {
        headers: { Authorization: 'Bearer app-token' },
      });

      await registrationApi.resubmitApplication('app-token', { schoolName: 'Updated College' });
      expect(mockedClient.put).toHaveBeenCalledWith(
        '/auth/application/resubmit',
        { schoolName: 'Updated College' },
        { headers: { Authorization: 'Bearer app-token' } },
      );
    });
  });
});
