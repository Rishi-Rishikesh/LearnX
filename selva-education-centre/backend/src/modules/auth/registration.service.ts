import {
  AppLanguage,
  ContentLanguage,
  NotificationPriority,
  NotificationType,
  Prisma,
  RegistrationApplicationStatus,
  UserAccountStatus,
  UserRole,
} from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../../config/prisma';
import { AppError } from '../../utils/apiResponse';
import { signApplicationToken } from '../../utils/jwt';
import { hashPassword, strongPasswordSchema } from '../../utils/password';
import { recordAuditLog } from '../audit/audit.service';
import { notifyAdmins } from '../notifications/notifications.service';
import {
  destroyCloudinaryAvatar,
  uploadProfileAvatarToCloudinary,
  validateAvatarBuffer,
} from '../profile/cloudinary.service';
import {
  issueAndSendEmailVerificationOtp,
  normalizeEmail,
} from './emailVerification.service';

export type EducationLevelGroup = 'PRIMARY' | 'SECONDARY_OL' | 'ADVANCED_AL';

export function classifyGradeEducationLevel(grade: {
  code: string;
  levelOrder: number;
  nameEn: string;
}): EducationLevelGroup {
  const upper = `${grade.code} ${grade.nameEn}`.toUpperCase();
  if (upper.includes('AL') || upper.includes('A/L') || grade.levelOrder >= 12) {
    return 'ADVANCED_AL';
  }
  if (grade.levelOrder >= 6) {
    return 'SECONDARY_OL';
  }
  return 'PRIMARY';
}

export const usernameFieldSchema = z
  .string()
  .trim()
  .min(3, 'Username must be at least 3 characters')
  .max(40, 'Username must not exceed 40 characters')
  .regex(
    /^[a-zA-Z0-9._-]+$/,
    'Username may only contain letters, numbers, dots (.), underscores (_), and hyphens (-)',
  );

const siblingEntrySchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  gradeId: z.string().trim().optional().nullable(),
  gradeName: z.string().trim().max(80).optional().nullable(),
  subjects: z.array(z.string().trim().min(1)).max(15).optional().default([]),
  relationship: z.string().trim().min(2).max(40),
});

const studentRegistrationBaseSchema = z.object({
    // Step 1 — Personal Information
    firstName: z.string().trim().min(1, 'First name is required').max(80),
    lastName: z.string().trim().min(1, 'Last name is required').max(80),
    dateOfBirth: z.string().trim().min(4, 'Date of birth is required'),
    address: z.string().trim().min(4, 'Residential address is required').max(255),
    schoolName: z.string().trim().min(2, 'School name is required').max(180),
    gender: z.enum(['MALE', 'FEMALE', 'OTHER', 'PREFER_NOT_TO_SAY']).optional().nullable(),
    cityTown: z.string().trim().max(100).optional().nullable(),
    phone: z.string().trim().max(30).optional().nullable(),
    email: z.string().trim().email('Invalid email address').max(160).optional().nullable().or(z.literal('')),

    // Step 2 — Academic Information
    gradeId: z.string().trim().min(1, 'Grade is required'),
    subjectIds: z.array(z.string().trim().min(1)).min(1, 'Select at least one subject'),
    learningLanguage: z.nativeEnum(ContentLanguage).default(ContentLanguage.BOTH),
    academicYearId: z.string().trim().optional().nullable(),
    batchName: z.string().trim().max(80).optional().nullable(),
    hasSiblings: z.boolean().default(false),
    siblings: z.array(siblingEntrySchema).max(10).optional().default([]),

    // Step 3 — Parent / Guardian Information
    guardianName: z.string().trim().min(2, 'Parent/Guardian full name is required').max(120),
    guardianRelationship: z.enum(['FATHER', 'MOTHER', 'GUARDIAN', 'OTHER']),
    guardianPhone: z.string().trim().min(7, 'Primary parent contact number is required').max(30),
    guardianAltPhone: z.string().trim().max(30).optional().nullable(),
    guardianEmail: z
      .string()
      .trim()
      .email('Invalid parent email address')
      .max(160)
      .optional()
      .nullable()
      .or(z.literal('')),
    emergencyContactName: z.string().trim().min(2, 'Emergency contact person is required').max(120),
    emergencyContactPhone: z.string().trim().min(7, 'Emergency contact number is required').max(30),
    guardianConsentAccepted: z.boolean().refine((v) => v === true, {
      message: 'Parent/guardian acknowledgement is required',
    }),

    // Step 4 — Account Information
    username: usernameFieldSchema,
    password: strongPasswordSchema,
    confirmPassword: z.string().min(1, 'Confirm password is required'),
  });

export const studentRegistrationSchema = studentRegistrationBaseSchema.superRefine((data, ctx) => {
    if (data.password !== data.confirmPassword) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['confirmPassword'],
        message: 'Passwords do not match',
      });
    }
    const dob = new Date(data.dateOfBirth);
    if (Number.isNaN(dob.getTime()) || dob >= new Date()) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['dateOfBirth'],
        message: 'Enter a valid past date of birth',
      });
    }
    if (data.hasSiblings && (!data.siblings || data.siblings.length === 0)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['siblings'],
        message: 'Add at least one sibling entry or select No for siblings',
      });
    }
  });

export const TEACHER_TYPES = [
  'SCHOOL_TEACHER',
  'PRIVATE_TUTOR',
  'TUITION_CENTRE_TEACHER',
  'OTHER',
] as const;

export const EMPLOYMENT_STATUSES = [
  'FULL_TIME',
  'PART_TIME',
  'SELF_EMPLOYED',
  'VISITING_TEACHER',
  'OTHER',
] as const;

export const TEACHING_EXPERIENCE_LEVELS = [
  'NO_EXPERIENCE',
  'LESS_THAN_1_YEAR',
  'YEARS_1_TO_3',
  'YEARS_4_TO_6',
  'YEARS_7_TO_10',
  'MORE_THAN_10_YEARS',
] as const;

export const EDUCATION_LEVEL_GROUPS = ['PRIMARY', 'SECONDARY_OL', 'ADVANCED_AL'] as const;

const teacherRegistrationBaseSchema = z.object({
    // Step 1 — Personal Information
    firstName: z.string().trim().min(1, 'First name is required').max(80),
    lastName: z.string().trim().min(1, 'Last name is required').max(80),
    email: z.string().trim().email('A valid email address is required').max(160),
    address: z.string().trim().min(4, 'Residential address is required').max(255),
    phone: z.string().trim().min(7, 'Contact number is required').max(30),
    cityTown: z.string().trim().max(100).optional().nullable(),
    dateOfBirth: z.string().trim().optional().nullable(),
    gender: z.enum(['MALE', 'FEMALE', 'OTHER', 'PREFER_NOT_TO_SAY']).optional().nullable(),

    // Step 2 — Professional Information (NO previousTeachingExperience field)
    teacherType: z.enum(TEACHER_TYPES),
    schoolName: z.string().trim().max(180).optional().nullable(),
    schoolAddress: z.string().trim().max(255).optional().nullable(),
    employmentStatus: z.enum(EMPLOYMENT_STATUSES),
    subjectIds: z.array(z.string().trim().min(1)).min(1, 'Select at least one teaching subject'),
    educationLevels: z.array(z.enum(EDUCATION_LEVEL_GROUPS)).min(1, 'Select at least one education level'),
    gradeIds: z.array(z.string().trim().min(1)).min(1, 'Select at least one teaching grade'),
    teachingExperience: z.enum(TEACHING_EXPERIENCE_LEVELS),
    educationalQualifications: z.string().trim().max(1000).optional().nullable(),
    professionalQualifications: z.string().trim().max(1000).optional().nullable(),
    monthlySalaryScale: z.string().trim().max(120).optional().nullable(),
    additionalInfo: z.string().trim().max(2000).optional().nullable(),
    preferredLanguage: z.nativeEnum(AppLanguage).default(AppLanguage.EN),

    // Step 3 — Account Information
    username: usernameFieldSchema,
    password: strongPasswordSchema,
    confirmPassword: z.string().min(1, 'Confirm password is required'),
  });

export const teacherRegistrationSchema = teacherRegistrationBaseSchema.superRefine((data, ctx) => {
    if (data.password !== data.confirmPassword) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['confirmPassword'],
        message: 'Passwords do not match',
      });
    }
    if (data.teacherType === 'SCHOOL_TEACHER' && (!data.schoolName || data.schoolName.trim().length < 2)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['schoolName'],
        message: 'School Name is required when Teacher Type is School Teacher',
      });
    }
    if (data.dateOfBirth) {
      const dob = new Date(data.dateOfBirth);
      if (Number.isNaN(dob.getTime()) || dob >= new Date()) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['dateOfBirth'],
          message: 'Enter a valid past date of birth',
        });
      }
    }
  });

export const studentResubmitSchema = studentRegistrationBaseSchema
  .omit({ password: true, confirmPassword: true })
  .partial();

export const teacherResubmitSchema = teacherRegistrationBaseSchema
  .omit({ password: true, confirmPassword: true })
  .partial();

export async function assertEmailNotBlocked(
  rawEmail?: string | null,
  context?: { ipAddress?: string; notifyOnAttempt?: boolean },
): Promise<void> {
  if (!rawEmail || !rawEmail.trim()) return;
  const emailNormalized = normalizeEmail(rawEmail);

  if (typeof prisma.blockedEmail?.findUnique !== 'function') return;
  const blocked = await prisma.blockedEmail.findUnique({
    where: { emailNormalized },
  });

  if (blocked && blocked.isBlocked) {
    await recordAuditLog({
      action: 'BLOCKED_EMAIL_REGISTRATION_ATTEMPT',
      entityType: 'BlockedEmail',
      entityId: blocked.id,
      details: { emailNormalized },
      ipAddress: context?.ipAddress,
    });
    if (context?.notifyOnAttempt) {
      await notifyAdmins({
        type: NotificationType.REGISTRATION,
        priority: NotificationPriority.HIGHEST,
        titleEn: 'Restricted Registration Attempt Blocked',
        titleTa: 'தடுக்கப்பட்ட மின்னஞ்சல் பதிவு முயற்சி',
        bodyEn: `An attempt to register or resubmit using blocked email ${emailNormalized} was denied.`,
        bodyTa: `தடுக்கப்பட்ட மின்னஞ்சல் (${emailNormalized}) மூலம் பதிவு செய்ய நடந்த முயற்சி தடுக்கப்பட்டது.`,
        referenceType: 'BlockedEmail',
        referenceId: blocked.id,
      });
    }
    throw new AppError(
      403,
      'EMAIL_BLOCKED',
      'Registration with this email address is restricted by Selva Education Centre administration.',
    );
  }
}

async function releaseLockedUnapprovedConflictIfEligible(
  tx: Prisma.TransactionClient,
  username: string,
  emailNormalized?: string | null,
): Promise<void> {
  const candidates = await tx.user.findMany({
    where: {
      OR: [
        { username },
        ...(emailNormalized ? [{ email: emailNormalized }] : []),
      ],
    },
    include: { registrationApplication: true },
  });

  for (const existing of candidates) {
    const canArchiveLocked =
      existing.registrationApplication?.isLockedAfterMax === true &&
      existing.accountStatus !== UserAccountStatus.ACTIVE &&
      existing.accountStatus !== UserAccountStatus.BLOCKED;

    if (!canArchiveLocked) {
      if (existing.username.toLowerCase() === username.toLowerCase()) {
        throw new AppError(409, 'USERNAME_TAKEN', 'This username is already taken. Please choose another.');
      }
      throw new AppError(409, 'EMAIL_TAKEN', 'An account or application with this email address already exists.');
    }

    const suffix = existing.id.slice(-8);
    const archivedUsername = `archived.${suffix}.${existing.username}`.slice(0, 60);
    const archivedEmail = existing.email ? `archived+${suffix}+${existing.email}`.slice(0, 160) : null;
    await tx.user.update({
      where: { id: existing.id },
      data: {
        username: archivedUsername,
        email: archivedEmail,
        isActive: false,
      },
    });
  }
}

export async function getPublicRegistrationOptions() {
  const [grades, subjects, academicYears, settings] = await Promise.all([
    prisma.grade.findMany({
      where: { isActive: true },
      orderBy: { levelOrder: 'asc' },
      include: {
        gradeSubjects: {
          where: { subject: { isActive: true } },
          include: {
            subject: {
              select: { id: true, code: true, nameEn: true, nameTa: true },
            },
          },
        },
      },
    }),
    prisma.subject.findMany({
      where: { isActive: true },
      orderBy: { code: 'asc' },
      select: { id: true, code: true, nameEn: true, nameTa: true },
    }),
    prisma.academicYear.findMany({
      orderBy: [{ isCurrent: 'desc' }, { startDate: 'desc' }],
      select: { id: true, name: true, isCurrent: true, startDate: true, endDate: true },
    }),
    prisma.institutionSetting.findUnique({ where: { id: 'singleton' } }),
  ]);

  const formattedGrades = grades.map((g) => ({
    id: g.id,
    code: g.code,
    nameEn: g.nameEn,
    nameTa: g.nameTa,
    levelOrder: g.levelOrder,
    educationLevel: classifyGradeEducationLevel(g),
    subjects: g.gradeSubjects.map((gs) => gs.subject),
  }));

  return {
    grades: formattedGrades,
    subjects,
    academicYears,
    institutionContact: {
      institutionNameEn: settings?.institutionNameEn ?? 'Selva Education Centre',
      institutionNameTa: settings?.institutionNameTa ?? 'செல்வா கல்வி நிலையம்',
      contactEmail: settings?.contactEmail ?? null,
      contactPhone: settings?.contactPhone ?? null,
      addressEn: settings?.addressEn ?? null,
      addressTa: settings?.addressTa ?? null,
    },
  };
}

export async function checkUsernameAvailability(rawUsername: string): Promise<{
  username: string;
  available: boolean;
  reason?: string;
}> {
  const parsed = usernameFieldSchema.safeParse(rawUsername);
  if (!parsed.success) {
    return {
      username: rawUsername.trim(),
      available: false,
      reason: parsed.error.issues[0]?.message || 'Invalid username format',
    };
  }
  const username = parsed.data;
  const existing = await prisma.user.findUnique({
    where: { username },
    include: { registrationApplication: true },
  });

  if (!existing) {
    return { username, available: true };
  }

  const releasable =
    existing.registrationApplication?.isLockedAfterMax === true &&
    existing.accountStatus !== UserAccountStatus.ACTIVE &&
    existing.accountStatus !== UserAccountStatus.BLOCKED;

  return releasable
    ? { username, available: true }
    : { username, available: false, reason: 'Username is already taken' };
}

function buildStudentSnapshot(input: Omit<z.infer<typeof studentRegistrationSchema>, 'password' | 'confirmPassword'>) {
  return {
    firstName: input.firstName,
    lastName: input.lastName,
    dateOfBirth: input.dateOfBirth,
    address: input.address,
    schoolName: input.schoolName,
    gender: input.gender ?? null,
    cityTown: input.cityTown ?? null,
    phone: input.phone ?? null,
    email: input.email || null,
    gradeId: input.gradeId,
    subjectIds: input.subjectIds,
    learningLanguage: input.learningLanguage,
    academicYearId: input.academicYearId ?? null,
    batchName: input.batchName ?? null,
    hasSiblings: input.hasSiblings,
    siblings: input.hasSiblings ? input.siblings : [],
    guardianName: input.guardianName,
    guardianRelationship: input.guardianRelationship,
    guardianPhone: input.guardianPhone,
    guardianAltPhone: input.guardianAltPhone ?? null,
    guardianEmail: input.guardianEmail || null,
    emergencyContactName: input.emergencyContactName,
    emergencyContactPhone: input.emergencyContactPhone,
    guardianConsentAccepted: input.guardianConsentAccepted,
    username: input.username,
  };
}

function buildTeacherSnapshot(
  input: Omit<z.infer<typeof teacherRegistrationSchema>, 'password' | 'confirmPassword'>,
  includeAdminOnlySalary = false,
) {
  return {
    firstName: input.firstName,
    lastName: input.lastName,
    email: input.email,
    address: input.address,
    phone: input.phone,
    cityTown: input.cityTown ?? null,
    dateOfBirth: input.dateOfBirth ?? null,
    gender: input.gender ?? null,
    teacherType: input.teacherType,
    schoolName: input.teacherType === 'SCHOOL_TEACHER' ? input.schoolName ?? null : null,
    schoolAddress: input.teacherType === 'SCHOOL_TEACHER' ? input.schoolAddress ?? null : null,
    employmentStatus: input.employmentStatus,
    subjectIds: input.subjectIds,
    educationLevels: input.educationLevels,
    gradeIds: input.gradeIds,
    teachingExperience: input.teachingExperience,
    educationalQualifications: input.educationalQualifications ?? null,
    professionalQualifications: input.professionalQualifications ?? null,
    ...(includeAdminOnlySalary ? { monthlySalaryScale: input.monthlySalaryScale ?? null } : {}),
    additionalInfo: input.additionalInfo ?? null,
    username: input.username,
  };
}

export async function registerStudentApplication(
  rawInput: z.infer<typeof studentRegistrationSchema>,
  ipAddress?: string,
) {
  const emailNormalized = rawInput.email ? normalizeEmail(rawInput.email) : null;
  const guardianEmailNormalized = rawInput.guardianEmail ? normalizeEmail(rawInput.guardianEmail) : null;

  await assertEmailNotBlocked(emailNormalized, { ipAddress, notifyOnAttempt: true });
  await assertEmailNotBlocked(guardianEmailNormalized, { ipAddress, notifyOnAttempt: true });

  // Validate grade and offered subjects
  const grade = await prisma.grade.findUnique({ where: { id: rawInput.gradeId } });
  if (!grade || !grade.isActive) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Selected grade is not active');
  }
  const uniqueSubjectIds = [...new Set(rawInput.subjectIds)];
  const offered = await prisma.gradeSubject.findMany({
    where: { gradeId: rawInput.gradeId, subjectId: { in: uniqueSubjectIds } },
    select: { subjectId: true },
  });
  if (offered.length !== uniqueSubjectIds.length) {
    throw new AppError(
      400,
      'VALIDATION_ERROR',
      'One or more selected subjects are not offered for the selected grade',
    );
  }

  const passwordHash = await hashPassword(rawInput.password);
  const fullName = `${rawInput.firstName.trim()} ${rawInput.lastName.trim()}`.trim();
  const preferredLanguage: AppLanguage =
    rawInput.learningLanguage === ContentLanguage.TA ? AppLanguage.TA : AppLanguage.EN;
  const now = new Date();
  const { password: _p, confirmPassword: _cp, ...redactedInput } = rawInput;
  const snapshot = buildStudentSnapshot(redactedInput);

  const result = await prisma.$transaction(async (tx) => {
    await releaseLockedUnapprovedConflictIfEligible(tx, rawInput.username, emailNormalized);

    const year = now.getFullYear();
    const count = await tx.student.count();
    const admissionNumber = `SEC-STU-${year}-${String(count + 1).padStart(4, '0')}-${Math.floor(10 + Math.random() * 89)}`;

    const user = await tx.user.create({
      data: {
        username: rawInput.username,
        email: emailNormalized,
        passwordHash,
        firstName: rawInput.firstName.trim(),
        lastName: rawInput.lastName.trim(),
        fullName,
        gender: rawInput.gender ?? null,
        cityTown: rawInput.cityTown?.trim() || null,
        phone: rawInput.phone?.trim() || null,
        role: UserRole.STUDENT,
        preferredLanguage,
        accountStatus: UserAccountStatus.PENDING_ADMIN_APPROVAL,
        isActive: false,
        student: {
          create: {
            admissionNumber,
            gradeId: rawInput.gradeId,
            dateOfBirth: new Date(rawInput.dateOfBirth),
            schoolName: rawInput.schoolName.trim(),
            learningLanguage: rawInput.learningLanguage,
            academicYearId: rawInput.academicYearId || null,
            batchName: rawInput.batchName?.trim() || null,
            address: rawInput.address.trim(),
            guardianName: rawInput.guardianName.trim(),
            guardianRelationship: rawInput.guardianRelationship,
            guardianPhone: rawInput.guardianPhone.trim(),
            guardianAltPhone: rawInput.guardianAltPhone?.trim() || null,
            guardianEmail: guardianEmailNormalized,
            emergencyContactName: rawInput.emergencyContactName.trim(),
            emergencyContactPhone: rawInput.emergencyContactPhone.trim(),
            guardianConsentAccepted: true,
            guardianConsentAt: now,
            siblingsJson: rawInput.hasSiblings ? rawInput.siblings : [],
          },
        },
      },
      include: { student: true },
    });

    for (const subjectId of uniqueSubjectIds) {
      await tx.studentSubject.create({
        data: {
          studentId: user.student!.id,
          gradeId: rawInput.gradeId,
          subjectId,
          isActive: true,
        },
      });
    }

    const application = await tx.registrationApplication.create({
      data: {
        userId: user.id,
        role: UserRole.STUDENT,
        status: RegistrationApplicationStatus.PENDING_ADMIN_APPROVAL,
        submittedEmail: emailNormalized ?? guardianEmailNormalized,
        resubmissionCount: 0,
        maxResubmissions: 3,
        submittedAt: now,
      },
    });

    await tx.registrationApplicationEvent.create({
      data: {
        applicationId: application.id,
        eventType: 'INITIAL_SUBMITTED',
        actorUserId: user.id,
        resubmissionNumber: 0,
        snapshotJson: snapshot as unknown as Prisma.InputJsonValue,
      },
    });

    return { user, application };
  });

  await recordAuditLog({
    actorUserId: result.user.id,
    action: 'STUDENT_REGISTRATION_SUBMITTED',
    entityType: 'RegistrationApplication',
    entityId: result.application.id,
    details: { gradeId: rawInput.gradeId, subjectCount: uniqueSubjectIds.length },
    ipAddress,
  });

  const stamp = now.toISOString().replace('T', ' ').slice(0, 16);
  await notifyAdmins({
    type: NotificationType.REGISTRATION,
    priority: NotificationPriority.IMPORTANT,
    titleEn: 'New Student Registration Received',
    titleTa: 'புதிய மாணவர் பதிவு பெறப்பட்டது',
    bodyEn: `${fullName} (Student · ${grade.nameEn}) submitted a registration on ${stamp} UTC.`,
    bodyTa: `${fullName} (மாணவர் · ${grade.nameTa}) புதிய பதிவை சமர்ப்பித்துள்ளார் (${stamp} UTC).`,
    referenceType: 'RegistrationApplication',
    referenceId: result.application.id,
  });

  const applicationToken = signApplicationToken({
    sub: result.user.id,
    applicationId: result.application.id,
    role: UserRole.STUDENT,
  });

  return {
    applicationId: result.application.id,
    role: UserRole.STUDENT,
    accountStatus: UserAccountStatus.PENDING_ADMIN_APPROVAL,
    applicationStatus: result.application.status,
    requiresEmailVerification: false,
    applicationToken,
  };
}

export async function registerTeacherApplication(
  rawInput: z.infer<typeof teacherRegistrationSchema>,
  ipAddress?: string,
) {
  const emailNormalized = normalizeEmail(rawInput.email);
  await assertEmailNotBlocked(emailNormalized, { ipAddress, notifyOnAttempt: true });

  const uniqueSubjectIds = [...new Set(rawInput.subjectIds)];
  const uniqueGradeIds = [...new Set(rawInput.gradeIds)];

  const [grades, subjects, offeredPairs] = await Promise.all([
    prisma.grade.findMany({ where: { id: { in: uniqueGradeIds }, isActive: true } }),
    prisma.subject.findMany({ where: { id: { in: uniqueSubjectIds }, isActive: true } }),
    prisma.gradeSubject.findMany({
      where: { gradeId: { in: uniqueGradeIds }, subjectId: { in: uniqueSubjectIds } },
      select: { gradeId: true, subjectId: true },
    }),
  ]);

  if (grades.length !== uniqueGradeIds.length) {
    throw new AppError(400, 'VALIDATION_ERROR', 'One or more selected grades are invalid or inactive');
  }
  if (subjects.length !== uniqueSubjectIds.length) {
    throw new AppError(400, 'VALIDATION_ERROR', 'One or more selected subjects are invalid or inactive');
  }

  // Verify selected grades match the selected education levels
  const allowedLevels = new Set<EducationLevelGroup>(rawInput.educationLevels);
  for (const g of grades) {
    if (!allowedLevels.has(classifyGradeEducationLevel(g))) {
      throw new AppError(
        400,
        'VALIDATION_ERROR',
        `Grade "${g.nameEn}" does not belong to the selected education level(s)`,
      );
    }
  }

  // Build valid (gradeId, subjectId) assignment pairs
  const assignmentPairs =
    offeredPairs.length > 0
      ? offeredPairs
      : uniqueGradeIds.flatMap((gradeId) => uniqueSubjectIds.map((subjectId) => ({ gradeId, subjectId })));

  const passwordHash = await hashPassword(rawInput.password);
  const fullName = `${rawInput.firstName.trim()} ${rawInput.lastName.trim()}`.trim();
  const now = new Date();
  const { password: _p, confirmPassword: _cp, ...redactedInput } = rawInput;
  const snapshot = buildTeacherSnapshot(redactedInput, true);

  const result = await prisma.$transaction(async (tx) => {
    await releaseLockedUnapprovedConflictIfEligible(tx, rawInput.username, emailNormalized);

    const year = now.getFullYear();
    const count = await tx.teacher.count();
    const employeeNumber = `SEC-TCH-${year}-${String(count + 1).padStart(4, '0')}-${Math.floor(10 + Math.random() * 89)}`;

    const user = await tx.user.create({
      data: {
        username: rawInput.username,
        email: emailNormalized,
        passwordHash,
        firstName: rawInput.firstName.trim(),
        lastName: rawInput.lastName.trim(),
        fullName,
        gender: rawInput.gender ?? null,
        cityTown: rawInput.cityTown?.trim() || null,
        phone: rawInput.phone.trim(),
        role: UserRole.TEACHER,
        preferredLanguage: rawInput.preferredLanguage,
        accountStatus: UserAccountStatus.PENDING_EMAIL_VERIFICATION,
        isActive: false,
        teacher: {
          create: {
            employeeNumber,
            dateOfBirth: rawInput.dateOfBirth ? new Date(rawInput.dateOfBirth) : null,
            address: rawInput.address.trim(),
            teacherType: rawInput.teacherType,
            schoolName:
              rawInput.teacherType === 'SCHOOL_TEACHER' ? rawInput.schoolName?.trim() || null : null,
            schoolAddress:
              rawInput.teacherType === 'SCHOOL_TEACHER' ? rawInput.schoolAddress?.trim() || null : null,
            employmentStatus: rawInput.employmentStatus,
            educationLevelsJson: rawInput.educationLevels,
            teachingExperience: rawInput.teachingExperience,
            qualification: rawInput.educationalQualifications?.trim().slice(0, 160) || null,
            educationalQualifications: rawInput.educationalQualifications?.trim() || null,
            professionalQualifications: rawInput.professionalQualifications?.trim() || null,
            monthlySalaryScale: rawInput.monthlySalaryScale?.trim() || null,
            additionalInfo: rawInput.additionalInfo?.trim() || null,
          },
        },
      },
      include: { teacher: true },
    });

    for (const pair of assignmentPairs) {
      await tx.teacherAssignment.create({
        data: {
          teacherId: user.teacher!.id,
          gradeId: pair.gradeId,
          subjectId: pair.subjectId,
        },
      });
    }

    const application = await tx.registrationApplication.create({
      data: {
        userId: user.id,
        role: UserRole.TEACHER,
        status: RegistrationApplicationStatus.PENDING_EMAIL_VERIFICATION,
        submittedEmail: emailNormalized,
        resubmissionCount: 0,
        maxResubmissions: 3,
        submittedAt: now,
      },
    });

    await tx.registrationApplicationEvent.create({
      data: {
        applicationId: application.id,
        eventType: 'INITIAL_SUBMITTED',
        actorUserId: user.id,
        resubmissionNumber: 0,
        snapshotJson: snapshot as unknown as Prisma.InputJsonValue,
      },
    });

    return { user, application };
  });

  const otpMeta = await issueAndSendEmailVerificationOtp(result.user.id, emailNormalized, fullName);

  await recordAuditLog({
    actorUserId: result.user.id,
    action: 'TEACHER_REGISTRATION_SUBMITTED',
    entityType: 'RegistrationApplication',
    entityId: result.application.id,
    details: { email: emailNormalized, gradeCount: uniqueGradeIds.length, subjectCount: uniqueSubjectIds.length },
    ipAddress,
  });

  const applicationToken = signApplicationToken({
    sub: result.user.id,
    applicationId: result.application.id,
    role: UserRole.TEACHER,
  });

  return {
    applicationId: result.application.id,
    role: UserRole.TEACHER,
    email: emailNormalized,
    accountStatus: UserAccountStatus.PENDING_EMAIL_VERIFICATION,
    applicationStatus: result.application.status,
    requiresEmailVerification: true,
    otpExpiresAt: otpMeta.expiresAt,
    applicationToken,
  };
}

export async function getApplicationStatusForApplicant(userId: string) {
  const [user, settings] = await Promise.all([
    prisma.user.findUnique({
      where: { id: userId },
      include: {
        registrationApplication: {
          include: {
            events: {
              orderBy: { createdAt: 'desc' },
              select: {
                id: true,
                eventType: true,
                resubmissionNumber: true,
                reason: true,
                fieldsToCorrectJson: true,
                createdAt: true,
              },
            },
          },
        },
        student: {
          include: {
            grade: { select: { id: true, code: true, nameEn: true, nameTa: true } },
            studentSubjects: {
              where: { isActive: true },
              include: { subject: { select: { id: true, code: true, nameEn: true, nameTa: true } } },
            },
          },
        },
        teacher: {
          include: {
            teacherAssignments: {
              include: {
                grade: { select: { id: true, code: true, nameEn: true, nameTa: true } },
                subject: { select: { id: true, code: true, nameEn: true, nameTa: true } },
              },
            },
          },
        },
      },
    }),
    prisma.institutionSetting.findUnique({ where: { id: 'singleton' } }),
  ]);

  if (!user || !user.registrationApplication) {
    throw new AppError(404, 'NOT_FOUND', 'Registration application not found');
  }

  const app = user.registrationApplication;
  const remainingResubmissions = app.isLockedAfterMax
    ? 0
    : Math.max(0, app.maxResubmissions - app.resubmissionCount);

  // Strip monthlySalaryScale from non-Admin applicant status response (Admin-only visibility)
  const safeTeacher = user.teacher
    ? (() => {
        const { monthlySalaryScale: _adminOnly, ...rest } = user.teacher;
        return rest;
      })()
    : null;

  return {
    applicationId: app.id,
    role: user.role,
    accountStatus: user.accountStatus,
    applicationStatus: app.status,
    emailVerified: Boolean(user.emailVerifiedAt),
    submittedAt: app.submittedAt,
    lastResubmittedAt: app.lastResubmittedAt,
    reviewedAt: app.reviewedAt,
    resubmissionCount: app.resubmissionCount,
    maxResubmissions: app.maxResubmissions,
    remainingResubmissions,
    isLockedAfterMax: app.isLockedAfterMax,
    rejectionReason: app.rejectionReason,
    fieldsToCorrect: Array.isArray(app.fieldsToCorrectJson) ? app.fieldsToCorrectJson : [],
    applicant: {
      id: user.id,
      username: user.username,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      fullName: user.fullName,
      gender: user.gender,
      cityTown: user.cityTown,
      phone: user.phone,
      profileImageUrl: user.profileImageUrl,
      student: user.student,
      teacher: safeTeacher,
    },
    history: app.events,
    supportContact: {
      institutionNameEn: settings?.institutionNameEn ?? 'Selva Education Centre',
      institutionNameTa: settings?.institutionNameTa ?? 'செல்வா கல்வி நிலையம்',
      contactEmail: settings?.contactEmail ?? null,
      contactPhone: settings?.contactPhone ?? null,
    },
  };
}

export async function resubmitRejectedApplication(
  userId: string,
  rawBody: Record<string, unknown>,
  ipAddress?: string,
) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: {
      registrationApplication: true,
      student: true,
      teacher: true,
    },
  });

  if (!user || !user.registrationApplication) {
    throw new AppError(404, 'NOT_FOUND', 'Registration application not found');
  }

  const app = user.registrationApplication;

  await assertEmailNotBlocked(user.email, { ipAddress, notifyOnAttempt: true });
  if (typeof rawBody.email === 'string' && rawBody.email.trim()) {
    await assertEmailNotBlocked(rawBody.email, { ipAddress, notifyOnAttempt: true });
  }

  if (
    app.isLockedAfterMax ||
    app.status === RegistrationApplicationStatus.LOCKED_MAX_RESUBMISSIONS ||
    app.resubmissionCount >= app.maxResubmissions
  ) {
    if (!app.isLockedAfterMax) {
      await prisma.registrationApplication.update({
        where: { id: app.id },
        data: {
          isLockedAfterMax: true,
          status: RegistrationApplicationStatus.LOCKED_MAX_RESUBMISSIONS,
        },
      });
      await notifyAdmins({
        type: NotificationType.REGISTRATION,
        priority: NotificationPriority.HIGHEST,
        titleEn: 'Application Reached Maximum Resubmissions',
        titleTa: 'விண்ணப்பம் அதிகபட்ச மறுசமர்ப்பிப்பு வரம்பை எட்டியது',
        bodyEn: `${user.fullName} (${user.role}) reached the 3-resubmission limit and is now locked.`,
        bodyTa: `${user.fullName} (${user.role}) 3 மறுசமர்ப்பிப்பு வரம்பை எட்டியுள்ளார்.`,
        referenceType: 'RegistrationApplication',
        referenceId: app.id,
      });
    }
    throw new AppError(
      403,
      'MAX_RESUBMISSIONS_EXCEEDED',
      'You have used all 3 permitted resubmissions for this application. Please start a new registration.',
    );
  }

  if (
    app.status !== RegistrationApplicationStatus.REJECTED &&
    user.accountStatus !== UserAccountStatus.REJECTED
  ) {
    throw new AppError(
      400,
      'APPLICATION_NOT_REJECTED',
      'Only rejected applications can be edited and resubmitted.',
    );
  }

  const nextResubmissionNumber = app.resubmissionCount + 1;
  const now = new Date();

  if (user.role === UserRole.STUDENT && user.student) {
    const parsed = studentResubmitSchema.parse(rawBody);
    const nextFirst = parsed.firstName?.trim() ?? user.firstName ?? '';
    const nextLast = parsed.lastName?.trim() ?? user.lastName ?? '';
    const nextFullName = `${nextFirst} ${nextLast}`.trim() || user.fullName;
    const nextEmail =
      parsed.email !== undefined
        ? parsed.email
          ? normalizeEmail(parsed.email)
          : null
        : user.email;
    const nextGradeId = parsed.gradeId ?? user.student.gradeId;

    if (parsed.username && parsed.username !== user.username) {
      const check = await checkUsernameAvailability(parsed.username);
      if (!check.available) {
        throw new AppError(409, 'USERNAME_TAKEN', check.reason || 'Username is already taken');
      }
    }

    if (parsed.subjectIds) {
      const uniqueSubIds = [...new Set(parsed.subjectIds)];
      const offered = await prisma.gradeSubject.findMany({
        where: { gradeId: nextGradeId, subjectId: { in: uniqueSubIds } },
        select: { subjectId: true },
      });
      if (offered.length !== uniqueSubIds.length) {
        throw new AppError(
          400,
          'VALIDATION_ERROR',
          'One or more selected subjects are not offered for the selected grade',
        );
      }
    }

    await prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: user.id },
        data: {
          ...(parsed.username ? { username: parsed.username } : {}),
          email: nextEmail,
          firstName: nextFirst || null,
          lastName: nextLast || null,
          fullName: nextFullName,
          ...(parsed.gender !== undefined ? { gender: parsed.gender } : {}),
          ...(parsed.cityTown !== undefined ? { cityTown: parsed.cityTown } : {}),
          ...(parsed.phone !== undefined ? { phone: parsed.phone } : {}),
          accountStatus: UserAccountStatus.PENDING_ADMIN_APPROVAL,
          isActive: false,
        },
      });

      await tx.student.update({
        where: { id: user.student!.id },
        data: {
          gradeId: nextGradeId,
          ...(parsed.dateOfBirth ? { dateOfBirth: new Date(parsed.dateOfBirth) } : {}),
          ...(parsed.address !== undefined ? { address: parsed.address } : {}),
          ...(parsed.schoolName !== undefined ? { schoolName: parsed.schoolName } : {}),
          ...(parsed.learningLanguage !== undefined ? { learningLanguage: parsed.learningLanguage } : {}),
          ...(parsed.academicYearId !== undefined ? { academicYearId: parsed.academicYearId } : {}),
          ...(parsed.batchName !== undefined ? { batchName: parsed.batchName } : {}),
          ...(parsed.guardianName !== undefined ? { guardianName: parsed.guardianName } : {}),
          ...(parsed.guardianRelationship !== undefined
            ? { guardianRelationship: parsed.guardianRelationship }
            : {}),
          ...(parsed.guardianPhone !== undefined ? { guardianPhone: parsed.guardianPhone } : {}),
          ...(parsed.guardianAltPhone !== undefined ? { guardianAltPhone: parsed.guardianAltPhone } : {}),
          ...(parsed.guardianEmail !== undefined
            ? { guardianEmail: parsed.guardianEmail ? normalizeEmail(parsed.guardianEmail) : null }
            : {}),
          ...(parsed.emergencyContactName !== undefined
            ? { emergencyContactName: parsed.emergencyContactName }
            : {}),
          ...(parsed.emergencyContactPhone !== undefined
            ? { emergencyContactPhone: parsed.emergencyContactPhone }
            : {}),
          ...(parsed.siblings !== undefined
            ? { siblingsJson: parsed.hasSiblings === false ? [] : parsed.siblings }
            : {}),
        },
      });

      if (parsed.subjectIds) {
        const uniqueSubIds = [...new Set(parsed.subjectIds)];
        await tx.studentSubject.updateMany({
          where: { studentId: user.student!.id },
          data: { isActive: false },
        });
        for (const subjectId of uniqueSubIds) {
          await tx.studentSubject.upsert({
            where: {
              studentId_gradeId_subjectId: {
                studentId: user.student!.id,
                gradeId: nextGradeId,
                subjectId,
              },
            },
            update: { isActive: true },
            create: { studentId: user.student!.id, gradeId: nextGradeId, subjectId, isActive: true },
          });
        }
      }

      await tx.registrationApplication.update({
        where: { id: app.id },
        data: {
          status: RegistrationApplicationStatus.PENDING_ADMIN_APPROVAL,
          submittedEmail: nextEmail ?? app.submittedEmail,
          resubmissionCount: nextResubmissionNumber,
          lastResubmittedAt: now,
        },
      });

      await tx.registrationApplicationEvent.create({
        data: {
          applicationId: app.id,
          eventType: 'RESUBMITTED',
          actorUserId: user.id,
          resubmissionNumber: nextResubmissionNumber,
          reason: app.rejectionReason,
          snapshotJson: parsed as unknown as Prisma.InputJsonValue,
        },
      });
    });

    await notifyAdmins({
      type: NotificationType.REGISTRATION,
      priority: NotificationPriority.IMPORTANT,
      titleEn: `Student Application Resubmitted (${nextResubmissionNumber}/3)`,
      titleTa: `மாணவர் விண்ணப்பம் மீண்டும் சமர்ப்பிக்கப்பட்டது (${nextResubmissionNumber}/3)`,
      bodyEn: `${nextFullName} corrected and resubmitted their Student registration (#${nextResubmissionNumber} of 3).`,
      bodyTa: `${nextFullName} தனது மாணவர் விண்ணப்பத்தை திருத்தி மீண்டும் சமர்ப்பித்துள்ளார் (#${nextResubmissionNumber}/3).`,
      referenceType: 'RegistrationApplication',
      referenceId: app.id,
    });

    await recordAuditLog({
      actorUserId: user.id,
      action: 'STUDENT_REGISTRATION_RESUBMITTED',
      entityType: 'RegistrationApplication',
      entityId: app.id,
      details: { resubmissionCount: nextResubmissionNumber },
      ipAddress,
    });

    return {
      applicationId: app.id,
      resubmissionCount: nextResubmissionNumber,
      remainingResubmissions: Math.max(0, app.maxResubmissions - nextResubmissionNumber),
      accountStatus: UserAccountStatus.PENDING_ADMIN_APPROVAL,
      requiresEmailVerification: false,
    };
  }

  // Teacher resubmission
  const parsed = teacherResubmitSchema.parse(rawBody);
  const nextFirst = parsed.firstName?.trim() ?? user.firstName ?? '';
  const nextLast = parsed.lastName?.trim() ?? user.lastName ?? '';
  const nextFullName = `${nextFirst} ${nextLast}`.trim() || user.fullName;
  const nextEmail = parsed.email ? normalizeEmail(parsed.email) : user.email!;
  const emailChanged = nextEmail !== user.email;
  const nextUserStatus = emailChanged
    ? UserAccountStatus.PENDING_EMAIL_VERIFICATION
    : UserAccountStatus.PENDING_ADMIN_APPROVAL;
  const nextAppStatus = emailChanged
    ? RegistrationApplicationStatus.PENDING_EMAIL_VERIFICATION
    : RegistrationApplicationStatus.PENDING_ADMIN_APPROVAL;

  if (parsed.username && parsed.username !== user.username) {
    const check = await checkUsernameAvailability(parsed.username);
    if (!check.available) {
      throw new AppError(409, 'USERNAME_TAKEN', check.reason || 'Username is already taken');
    }
  }

  const nextTeacherType = parsed.teacherType ?? user.teacher?.teacherType ?? 'OTHER';
  if (
    nextTeacherType === 'SCHOOL_TEACHER' &&
    !(parsed.schoolName?.trim() || user.teacher?.schoolName?.trim())
  ) {
    throw new AppError(
      400,
      'VALIDATION_ERROR',
      'School Name is required when Teacher Type is School Teacher',
    );
  }

  await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: user.id },
      data: {
        ...(parsed.username ? { username: parsed.username } : {}),
        email: nextEmail,
        ...(emailChanged ? { emailVerifiedAt: null } : {}),
        firstName: nextFirst || null,
        lastName: nextLast || null,
        fullName: nextFullName,
        ...(parsed.gender !== undefined ? { gender: parsed.gender } : {}),
        ...(parsed.cityTown !== undefined ? { cityTown: parsed.cityTown } : {}),
        ...(parsed.phone !== undefined ? { phone: parsed.phone } : {}),
        accountStatus: nextUserStatus,
        isActive: false,
      },
    });

    if (user.teacher) {
      await tx.teacher.update({
        where: { id: user.teacher.id },
        data: {
          ...(parsed.dateOfBirth !== undefined
            ? { dateOfBirth: parsed.dateOfBirth ? new Date(parsed.dateOfBirth) : null }
            : {}),
          ...(parsed.address !== undefined ? { address: parsed.address } : {}),
          ...(parsed.teacherType !== undefined ? { teacherType: parsed.teacherType } : {}),
          ...(parsed.schoolName !== undefined ? { schoolName: parsed.schoolName } : {}),
          ...(parsed.schoolAddress !== undefined ? { schoolAddress: parsed.schoolAddress } : {}),
          ...(parsed.employmentStatus !== undefined ? { employmentStatus: parsed.employmentStatus } : {}),
          ...(parsed.educationLevels !== undefined ? { educationLevelsJson: parsed.educationLevels } : {}),
          ...(parsed.teachingExperience !== undefined
            ? { teachingExperience: parsed.teachingExperience }
            : {}),
          ...(parsed.educationalQualifications !== undefined
            ? {
                educationalQualifications: parsed.educationalQualifications,
                qualification: parsed.educationalQualifications?.slice(0, 160) || null,
              }
            : {}),
          ...(parsed.professionalQualifications !== undefined
            ? { professionalQualifications: parsed.professionalQualifications }
            : {}),
          ...(parsed.monthlySalaryScale !== undefined
            ? { monthlySalaryScale: parsed.monthlySalaryScale }
            : {}),
          ...(parsed.additionalInfo !== undefined ? { additionalInfo: parsed.additionalInfo } : {}),
        },
      });

      if (parsed.gradeIds || parsed.subjectIds) {
        const currentAssignments = await tx.teacherAssignment.findMany({
          where: { teacherId: user.teacher.id },
        });
        const gIds = parsed.gradeIds
          ? [...new Set(parsed.gradeIds)]
          : [...new Set(currentAssignments.map((a) => a.gradeId))];
        const sIds = parsed.subjectIds
          ? [...new Set(parsed.subjectIds)]
          : [...new Set(currentAssignments.map((a) => a.subjectId))];

        const offeredPairs = await tx.gradeSubject.findMany({
          where: { gradeId: { in: gIds }, subjectId: { in: sIds } },
          select: { gradeId: true, subjectId: true },
        });
        const pairs =
          offeredPairs.length > 0
            ? offeredPairs
            : gIds.flatMap((gradeId) => sIds.map((subjectId) => ({ gradeId, subjectId })));

        await tx.teacherAssignment.deleteMany({ where: { teacherId: user.teacher.id } });
        for (const pair of pairs) {
          await tx.teacherAssignment.create({
            data: { teacherId: user.teacher.id, gradeId: pair.gradeId, subjectId: pair.subjectId },
          });
        }
      }
    }

    await tx.registrationApplication.update({
      where: { id: app.id },
      data: {
        status: nextAppStatus,
        submittedEmail: nextEmail,
        resubmissionCount: nextResubmissionNumber,
        lastResubmittedAt: now,
      },
    });

    await tx.registrationApplicationEvent.create({
      data: {
        applicationId: app.id,
        eventType: 'RESUBMITTED',
        actorUserId: user.id,
        resubmissionNumber: nextResubmissionNumber,
        reason: app.rejectionReason,
        snapshotJson: parsed as unknown as Prisma.InputJsonValue,
      },
    });
  });

  if (emailChanged) {
    await issueAndSendEmailVerificationOtp(user.id, nextEmail, nextFullName);
  } else {
    await notifyAdmins({
      type: NotificationType.REGISTRATION,
      priority: NotificationPriority.IMPORTANT,
      titleEn: `Teacher Application Resubmitted (${nextResubmissionNumber}/3)`,
      titleTa: `ஆசிரியர் விண்ணப்பம் மீண்டும் சமர்ப்பிக்கப்பட்டது (${nextResubmissionNumber}/3)`,
      bodyEn: `${nextFullName} corrected and resubmitted their Teacher registration (#${nextResubmissionNumber} of 3).`,
      bodyTa: `${nextFullName} தனது ஆசிரியர் விண்ணப்பத்தை திருத்தி மீண்டும் சமர்ப்பித்துள்ளார் (#${nextResubmissionNumber}/3).`,
      referenceType: 'RegistrationApplication',
      referenceId: app.id,
    });
  }

  await recordAuditLog({
    actorUserId: user.id,
    action: 'TEACHER_REGISTRATION_RESUBMITTED',
    entityType: 'RegistrationApplication',
    entityId: app.id,
    details: { resubmissionCount: nextResubmissionNumber, emailChanged },
    ipAddress,
  });

  return {
    applicationId: app.id,
    resubmissionCount: nextResubmissionNumber,
    remainingResubmissions: Math.max(0, app.maxResubmissions - nextResubmissionNumber),
    accountStatus: nextUserStatus,
    requiresEmailVerification: emailChanged,
  };
}

export async function uploadApplicantPhoto(
  userId: string,
  buffer: Buffer,
  mimeType?: string,
) {
  validateAvatarBuffer(buffer, mimeType);
  const currentUser = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, role: true, profileImagePublicId: true },
  });
  if (!currentUser) {
    throw new AppError(404, 'NOT_FOUND', 'Applicant not found');
  }

  const uploaded = await uploadProfileAvatarToCloudinary(buffer, currentUser.role, currentUser.id);
  try {
    await prisma.user.update({
      where: { id: currentUser.id },
      data: {
        profileImageUrl: uploaded.secureUrl,
        profileImagePublicId: uploaded.publicId,
      },
    });
  } catch (err) {
    await destroyCloudinaryAvatar(uploaded.publicId);
    throw err;
  }

  if (currentUser.profileImagePublicId && currentUser.profileImagePublicId !== uploaded.publicId) {
    await destroyCloudinaryAvatar(currentUser.profileImagePublicId);
  }

  return {
    profileImageUrl: uploaded.secureUrl,
    folder: uploaded.folder,
  };
}
