import {
  NotificationPriority,
  NotificationType,
  Prisma,
  ProfileChangeRequestStatus,
  ProfileChangeRequestType,
  RegistrationApplicationStatus,
  UserAccountStatus,
  UserRole,
} from '@prisma/client';
import { prisma } from '../../config/prisma';
import { AppError } from '../../utils/apiResponse';
import { buildPaginationMeta, parsePagination } from '../../utils/pagination';
import { recordAuditLog } from '../audit/audit.service';
import { normalizeEmail } from '../auth/emailVerification.service';
import {
  recordAdminUserChangesAndNotify,
  revokeAllUserSessions,
} from './userChangeAudit.service';

export type RegistrationCategoryTab =
  | 'ALL'
  | 'STUDENTS'
  | 'TEACHERS'
  | 'PENDING'
  | 'APPROVED'
  | 'REJECTED'
  | 'BLOCKED';

export async function listRegistrationApplications(rawQuery: Record<string, unknown>) {
  const { page, limit, skip } = parsePagination(rawQuery);
  const rawCategory =
    typeof rawQuery.category === 'string' && rawQuery.category.trim()
      ? rawQuery.category
      : typeof rawQuery.tab === 'string' && rawQuery.tab.trim()
        ? rawQuery.tab
        : 'ALL';
  const category = rawCategory.trim().toUpperCase() as RegistrationCategoryTab;
  const q = typeof rawQuery.q === 'string' ? rawQuery.q.trim() : undefined;
  const roleFilter =
    typeof rawQuery.role === 'string' &&
    (rawQuery.role.toUpperCase() === 'STUDENT' || rawQuery.role.toUpperCase() === 'TEACHER')
      ? (rawQuery.role.toUpperCase() as UserRole)
      : undefined;
  const statusFilter =
    typeof rawQuery.status === 'string' && rawQuery.status.trim()
      ? (rawQuery.status.trim() as RegistrationApplicationStatus)
      : undefined;
  const gradeId = typeof rawQuery.gradeId === 'string' && rawQuery.gradeId ? rawQuery.gradeId : undefined;
  const subjectId =
    typeof rawQuery.subjectId === 'string' && rawQuery.subjectId ? rawQuery.subjectId : undefined;
  const fromDate =
    typeof rawQuery.fromDate === 'string' && rawQuery.fromDate ? new Date(rawQuery.fromDate) : undefined;
  const toDate =
    typeof rawQuery.toDate === 'string' && rawQuery.toDate ? new Date(rawQuery.toDate) : undefined;

  const andClauses: Prisma.RegistrationApplicationWhereInput[] = [];

  if (category === 'STUDENTS') andClauses.push({ role: UserRole.STUDENT });
  else if (category === 'TEACHERS') andClauses.push({ role: UserRole.TEACHER });
  else if (category === 'PENDING') {
    andClauses.push({
      status: {
        in: [
          RegistrationApplicationStatus.PENDING_ADMIN_APPROVAL,
          RegistrationApplicationStatus.PENDING_EMAIL_VERIFICATION,
        ],
      },
    });
  } else if (category === 'APPROVED') {
    andClauses.push({ status: RegistrationApplicationStatus.APPROVED });
  } else if (category === 'REJECTED') {
    andClauses.push({
      status: {
        in: [
          RegistrationApplicationStatus.REJECTED,
          RegistrationApplicationStatus.LOCKED_MAX_RESUBMISSIONS,
        ],
      },
    });
  } else if (category === 'BLOCKED') {
    andClauses.push({ status: RegistrationApplicationStatus.BLOCKED });
  }

  if (roleFilter) andClauses.push({ role: roleFilter });
  if (statusFilter) andClauses.push({ status: statusFilter });

  if (fromDate && !Number.isNaN(fromDate.getTime())) {
    andClauses.push({ submittedAt: { gte: fromDate } });
  }
  if (toDate && !Number.isNaN(toDate.getTime())) {
    andClauses.push({ submittedAt: { lte: toDate } });
  }

  if (q) {
    const qOr: Prisma.RegistrationApplicationWhereInput[] = [
      { submittedEmail: { contains: q } },
      { user: { fullName: { contains: q } } },
      { user: { email: { contains: q } } },
      { user: { username: { contains: q } } },
    ];
    if (/^\d{4}-\d{2}-\d{2}$/.test(q)) {
      const dayStart = new Date(`${q}T00:00:00.000Z`);
      const dayEnd = new Date(`${q}T23:59:59.999Z`);
      if (!Number.isNaN(dayStart.getTime())) {
        qOr.push({ submittedAt: { gte: dayStart, lte: dayEnd } });
      }
    }
    andClauses.push({ OR: qOr });
  }

  if (gradeId) {
    andClauses.push({
      OR: [
        { user: { student: { gradeId } } },
        { user: { teacher: { teacherAssignments: { some: { gradeId } } } } },
      ],
    });
  }

  if (subjectId) {
    andClauses.push({
      OR: [
        { user: { student: { studentSubjects: { some: { subjectId, isActive: true } } } } },
        { user: { teacher: { teacherAssignments: { some: { subjectId } } } } },
      ],
    });
  }

  const where: Prisma.RegistrationApplicationWhereInput =
    andClauses.length > 0 ? { AND: andClauses } : {};

  const [items, total, allCount, pendingCount, approvedCount, rejectedCount, blockedAppCount, blockedCount] =
    await Promise.all([
      prisma.registrationApplication.findMany({
      where,
      skip,
      take: limit,
      orderBy: [{ updatedAt: 'desc' }, { submittedAt: 'desc' }],
      include: {
        user: {
          select: {
            id: true,
            username: true,
            email: true,
            firstName: true,
            lastName: true,
            fullName: true,
            phone: true,
            profileImageUrl: true,
            role: true,
            accountStatus: true,
            isActive: true,
            emailVerifiedAt: true,
            student: {
              select: {
                id: true,
                admissionNumber: true,
                schoolName: true,
                grade: { select: { id: true, code: true, nameEn: true, nameTa: true } },
                studentSubjects: {
                  where: { isActive: true },
                  select: { subject: { select: { id: true, code: true, nameEn: true, nameTa: true } } },
                },
              },
            },
            teacher: {
              select: {
                id: true,
                employeeNumber: true,
                teacherType: true,
                employmentStatus: true,
                teachingExperience: true,
                teacherAssignments: {
                  select: {
                    grade: { select: { id: true, code: true, nameEn: true, nameTa: true } },
                    subject: { select: { id: true, code: true, nameEn: true, nameTa: true } },
                  },
                },
              },
            },
          },
        },
      },
    }),
    prisma.registrationApplication.count({ where }),
    prisma.registrationApplication.count(),
    prisma.registrationApplication.count({
      where: {
        status: {
          in: [
            RegistrationApplicationStatus.PENDING_ADMIN_APPROVAL,
            RegistrationApplicationStatus.PENDING_EMAIL_VERIFICATION,
          ],
        },
      },
    }),
    prisma.registrationApplication.count({
      where: { status: RegistrationApplicationStatus.APPROVED },
    }),
    prisma.registrationApplication.count({
      where: {
        status: {
          in: [
            RegistrationApplicationStatus.REJECTED,
            RegistrationApplicationStatus.LOCKED_MAX_RESUBMISSIONS,
          ],
        },
      },
    }),
    prisma.registrationApplication.count({
      where: { status: RegistrationApplicationStatus.BLOCKED },
    }),
    prisma.blockedEmail.count({ where: { isBlocked: true } }),
  ]);

  return {
    items,
    counts: {
      all: allCount,
      pending: pendingCount,
      approved: approvedCount,
      rejected: rejectedCount,
      blocked: blockedAppCount,
      blockedEmails: blockedCount,
    },
    meta: buildPaginationMeta(page, limit, total),
  };
}

export async function getRegistrationApplicationDetail(applicationId: string) {
  const application = await prisma.registrationApplication.findUnique({
    where: { id: applicationId },
    include: {
      reviewedByAdmin: { select: { id: true, fullName: true, username: true } },
      events: {
        orderBy: { createdAt: 'desc' },
        include: {
          actor: { select: { id: true, fullName: true, role: true } },
        },
      },
      user: {
        select: {
          id: true,
          username: true,
          email: true,
          firstName: true,
          lastName: true,
          fullName: true,
          gender: true,
          cityTown: true,
          phone: true,
          profileImageUrl: true,
          role: true,
          preferredLanguage: true,
          accountStatus: true,
          isActive: true,
          emailVerifiedAt: true,
          createdAt: true,
          updatedAt: true,
          student: {
            include: {
              grade: true,
              studentSubjects: {
                where: { isActive: true },
                include: { subject: true },
              },
            },
          },
          teacher: {
            include: {
              teacherAssignments: {
                include: { grade: true, subject: true },
              },
            },
          },
        },
      },
    },
  });

  if (!application) {
    throw new AppError(404, 'NOT_FOUND', 'Registration application not found');
  }

  const candidateEmail = application.user.email ?? application.submittedEmail;
  const [blockedEmailRecord, changeLogs] = await Promise.all([
    candidateEmail
      ? prisma.blockedEmail.findUnique({
          where: { emailNormalized: normalizeEmail(candidateEmail) },
          include: {
            events: {
              orderBy: { createdAt: 'desc' },
              include: { admin: { select: { id: true, fullName: true } } },
            },
          },
        })
      : Promise.resolve(null),
    prisma.adminUserChangeLog.findMany({
      where: { targetUserId: application.userId },
      orderBy: { createdAt: 'desc' },
      take: 40,
      include: { adminUser: { select: { id: true, fullName: true } } },
    }),
  ]);

  return {
    ...application,
    blockedEmailRecord,
    changeLogs,
  };
}

export async function approveRegistrationApplication(
  applicationId: string,
  adminUser: { id: string; fullName: string },
  comment?: string,
  ipAddress?: string,
) {
  const application = await prisma.registrationApplication.findUnique({
    where: { id: applicationId },
    include: { user: true },
  });
  if (!application) {
    throw new AppError(404, 'NOT_FOUND', 'Registration application not found');
  }

  if (application.role === UserRole.TEACHER && !application.user.emailVerifiedAt) {
    throw new AppError(
      400,
      'TEACHER_EMAIL_UNVERIFIED',
      'Teacher applicant must verify their email address before the application can be approved.',
    );
  }

  const emailToCheck = application.user.email ?? application.submittedEmail;
  if (emailToCheck) {
    const blocked = await prisma.blockedEmail.findUnique({
      where: { emailNormalized: normalizeEmail(emailToCheck) },
    });
    if (blocked?.isBlocked) {
      throw new AppError(
        403,
        'EMAIL_BLOCKED',
        'This applicant email is currently blocked. Unblock the email before approving.',
      );
    }
  }

  const now = new Date();
  const prevStatus = application.user.accountStatus;

  const updatedApp = await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: application.userId },
      data: {
        accountStatus: UserAccountStatus.ACTIVE,
        isActive: true,
      },
    });

    const appUpdated = await tx.registrationApplication.update({
      where: { id: application.id },
      data: {
        status: RegistrationApplicationStatus.APPROVED,
        rejectionReason: null,
        fieldsToCorrectJson: Prisma.DbNull,
        reviewedByAdminId: adminUser.id,
        reviewedAt: now,
      },
    });

    await tx.registrationApplicationEvent.create({
      data: {
        applicationId: application.id,
        eventType: 'APPROVED',
        actorUserId: adminUser.id,
        resubmissionNumber: application.resubmissionCount,
        reason: comment?.trim() || null,
      },
    });

    return appUpdated;
  });

  const stamp = now.toISOString().replace('T', ' ').slice(0, 16);
  await recordAdminUserChangesAndNotify({
    targetUserId: application.userId,
    adminUserId: adminUser.id,
    adminName: adminUser.fullName,
    actionType: 'REGISTRATION_APPROVED',
    applicationId: application.id,
    reason: comment,
    changes: [
      {
        field: 'accountStatus',
        label: 'Account Status',
        previousValue: prevStatus,
        newValue: UserAccountStatus.ACTIVE,
      },
    ],
    priority: NotificationPriority.HIGHEST,
    sendEmailTo: application.user.email,
    customNotification: {
      titleEn: 'Registration Approved — Welcome to Selva Education Centre',
      titleTa: 'உங்கள் பதிவு அங்கீகரிக்கப்பட்டது — செல்வா கல்வி நிலையத்திற்கு வரவேற்கிறோம்',
      bodyEn: `Your ${application.role === UserRole.TEACHER ? 'Teacher' : 'Student'} registration was approved by ${adminUser.fullName} on ${stamp} UTC. Your account is now Active and you may sign in.${comment?.trim() ? `\nNote: ${comment.trim()}` : ''}`,
      bodyTa: `உங்கள் ${application.role === UserRole.TEACHER ? 'ஆசிரியர்' : 'மாணவர்'} பதிவு அங்கீகரிக்கப்பட்டது (${stamp} UTC). இப்போது உள்நுழையலாம்.`,
      referenceType: 'UserAccountChange',
      referenceId: application.userId,
    },
  });

  await recordAuditLog({
    actorUserId: adminUser.id,
    action: 'REGISTRATION_APPROVED',
    entityType: 'RegistrationApplication',
    entityId: application.id,
    details: { userId: application.userId, role: application.role },
    ipAddress,
  });

  return updatedApp;
}

export async function rejectRegistrationApplication(
  applicationId: string,
  adminUser: { id: string; fullName: string },
  input: { reason: string; fieldsToCorrect?: string[]; actionType?: 'REJECT' | 'REQUEST_CORRECTION' },
  ipAddress?: string,
) {
  const reason = input.reason.trim();
  if (reason.length < 3) {
    throw new AppError(400, 'VALIDATION_ERROR', 'A clear reason or correction note is required');
  }
  const isCorrectionRequest = input.actionType === 'REQUEST_CORRECTION';

  const application = await prisma.registrationApplication.findUnique({
    where: { id: applicationId },
    include: { user: true },
  });
  if (!application) {
    throw new AppError(404, 'NOT_FOUND', 'Registration application not found');
  }

  const now = new Date();
  const prevStatus = application.user.accountStatus;
  const reachedMax = application.resubmissionCount >= application.maxResubmissions;
  const nextAppStatus = reachedMax
    ? RegistrationApplicationStatus.LOCKED_MAX_RESUBMISSIONS
    : RegistrationApplicationStatus.REJECTED;

  const updatedApp = await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: application.userId },
      data: {
        accountStatus: UserAccountStatus.REJECTED,
        isActive: false,
      },
    });

    const appUpdated = await tx.registrationApplication.update({
      where: { id: application.id },
      data: {
        status: nextAppStatus,
        isLockedAfterMax: reachedMax,
        rejectionReason: reason,
        fieldsToCorrectJson: input.fieldsToCorrect ?? [],
        reviewedByAdminId: adminUser.id,
        reviewedAt: now,
      },
    });

    await tx.registrationApplicationEvent.create({
      data: {
        applicationId: application.id,
        eventType: reachedMax
          ? 'MAX_RESUBMISSIONS_REACHED'
          : isCorrectionRequest
            ? 'CORRECTION_REQUESTED'
            : 'REJECTED',
        actorUserId: adminUser.id,
        resubmissionNumber: application.resubmissionCount,
        reason,
        fieldsToCorrectJson: input.fieldsToCorrect ?? [],
      },
    });

    return appUpdated;
  });

  await revokeAllUserSessions(application.userId);

  const remaining = reachedMax
    ? 0
    : Math.max(0, application.maxResubmissions - application.resubmissionCount);
  const stamp = now.toISOString().replace('T', ' ').slice(0, 16);

  await recordAdminUserChangesAndNotify({
    targetUserId: application.userId,
    adminUserId: adminUser.id,
    adminName: adminUser.fullName,
    actionType: isCorrectionRequest ? 'REGISTRATION_CORRECTION_REQUESTED' : 'REGISTRATION_REJECTED',
    applicationId: application.id,
    reason,
    changes: [
      {
        field: 'accountStatus',
        label: 'Account Status',
        previousValue: prevStatus,
        newValue: UserAccountStatus.REJECTED,
      },
    ],
    priority: NotificationPriority.HIGHEST,
    sendEmailTo: application.user.email,
    customNotification: {
      titleEn: isCorrectionRequest
        ? 'Correction Requested on Your Registration'
        : 'Registration Application Rejected',
      titleTa: isCorrectionRequest
        ? 'உங்கள் பதிவு விண்ணப்பத்தில் திருத்தம் கோரப்பட்டுள்ளது'
        : 'உங்கள் பதிவு விண்ணப்பம் நிராகரிக்கப்பட்டது',
      bodyEn: reachedMax
        ? `Your registration was reviewed on ${stamp} UTC.\nReason: ${reason}\nYou have reached the maximum of 3 resubmissions; Admin intervention or a new registration is required.`
        : isCorrectionRequest
          ? `An administrator requested corrections to your registration on ${stamp} UTC.\nComments: ${reason}\nSign in to update the requested fields and resubmit (${remaining} resubmission(s) remaining).`
          : `Your registration was rejected on ${stamp} UTC.\nReason: ${reason}\nSign in to review, edit your details, and resubmit (${remaining} resubmission(s) remaining).`,
      bodyTa: `உங்கள் பதிவு விண்ணப்பம் பரிசீலிக்கப்பட்டது (${stamp} UTC).\nகாரணம்: ${reason}`,
      referenceType: 'RegistrationApplication',
      referenceId: application.id,
    },
  });

  await recordAuditLog({
    actorUserId: adminUser.id,
    action: isCorrectionRequest ? 'REGISTRATION_CORRECTION_REQUESTED' : 'REGISTRATION_REJECTED',
    entityType: 'RegistrationApplication',
    entityId: application.id,
    details: { userId: application.userId, reason, reachedMax, actionType: input.actionType ?? 'REJECT' },
    ipAddress,
  });

  return updatedApp;
}

export async function blockEmailAddress(
  adminUser: { id: string; fullName: string },
  input: { email: string; reason: string },
  ipAddress?: string,
) {
  const emailNormalized = normalizeEmail(input.email);
  const reason = input.reason.trim();
  if (!emailNormalized || !emailNormalized.includes('@')) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Enter a valid email address to block');
  }
  if (reason.length < 3) {
    throw new AppError(400, 'VALIDATION_ERROR', 'A block reason is required');
  }

  const matchingUsers = await prisma.user.findMany({
    where: { email: emailNormalized },
    include: { registrationApplication: true },
  });

  if (matchingUsers.some((u) => u.role === UserRole.ADMIN)) {
    throw new AppError(400, 'CANNOT_BLOCK_ADMIN_EMAIL', 'Administrator email addresses cannot be blocked');
  }

  const now = new Date();
  const blockedRecord = await prisma.$transaction(async (tx) => {
    const upserted = await tx.blockedEmail.upsert({
      where: { emailNormalized },
      create: {
        emailNormalized,
        isBlocked: true,
        reason,
        blockedByAdminId: adminUser.id,
        blockedAt: now,
      },
      update: {
        isBlocked: true,
        reason,
        blockedByAdminId: adminUser.id,
        blockedAt: now,
      },
    });

    await tx.blockedEmailEvent.create({
      data: {
        blockedEmailId: upserted.id,
        action: 'BLOCKED',
        reason,
        adminUserId: adminUser.id,
      },
    });

    for (const u of matchingUsers) {
      await tx.user.update({
        where: { id: u.id },
        data: { accountStatus: UserAccountStatus.BLOCKED, isActive: false },
      });
      if (
        u.registrationApplication &&
        u.registrationApplication.status !== RegistrationApplicationStatus.APPROVED
      ) {
        await tx.registrationApplication.update({
          where: { id: u.registrationApplication.id },
          data: { status: RegistrationApplicationStatus.BLOCKED },
        });
      }
    }

    return upserted;
  });

  for (const u of matchingUsers) {
    await revokeAllUserSessions(u.id);
    await recordAdminUserChangesAndNotify({
      targetUserId: u.id,
      adminUserId: adminUser.id,
      adminName: adminUser.fullName,
      actionType: 'EMAIL_BLOCKED',
      reason,
      changes: [
        {
          field: 'accountStatus',
          label: 'Account Status',
          previousValue: u.accountStatus,
          newValue: UserAccountStatus.BLOCKED,
        },
      ],
      notifyUser: true,
      customNotification: {
        titleEn: 'Account & Email Access Restricted',
        titleTa: 'கணக்கு மற்றும் மின்னஞ்சல் அணுகல் கட்டுப்படுத்தப்பட்டுள்ளது',
        bodyEn: `Access for ${emailNormalized} was restricted by Selva Education Centre Administration.\nReason: ${reason}`,
        bodyTa: `${emailNormalized} அணுகல் நிர்வாகத்தால் கட்டுப்படுத்தப்பட்டுள்ளது.\nகாரணம்: ${reason}`,
      },
    });
  }

  await recordAuditLog({
    actorUserId: adminUser.id,
    action: 'EMAIL_BLOCKED',
    entityType: 'BlockedEmail',
    entityId: blockedRecord.id,
    details: { emailNormalized, reason },
    ipAddress,
  });

  return blockedRecord;
}

export async function unblockEmailAddress(
  adminUser: { id: string; fullName: string },
  idOrEmail: string,
  reason?: string,
  ipAddress?: string,
) {
  const isEmail = idOrEmail.includes('@');
  const existing = await prisma.blockedEmail.findUnique({
    where: isEmail ? { emailNormalized: normalizeEmail(idOrEmail) } : { id: idOrEmail },
  });

  if (!existing) {
    throw new AppError(404, 'NOT_FOUND', 'Blocked email record not found');
  }

  const now = new Date();
  const updated = await prisma.$transaction(async (tx) => {
    const rec = await tx.blockedEmail.update({
      where: { id: existing.id },
      data: {
        isBlocked: false,
        unblockedByAdminId: adminUser.id,
        unblockedAt: now,
      },
    });

    await tx.blockedEmailEvent.create({
      data: {
        blockedEmailId: existing.id,
        action: 'UNBLOCKED',
        reason: reason?.trim() || 'Email unblocked by Administrator',
        adminUserId: adminUser.id,
      },
    });

    // If an unapproved application was marked BLOCKED due to this email, restore it to REJECTED so applicant can resubmit or re-register
    const matchingUsers = await tx.user.findMany({
      where: { email: existing.emailNormalized, accountStatus: UserAccountStatus.BLOCKED },
      include: { registrationApplication: true },
    });

    for (const u of matchingUsers) {
      const nextStatus =
        u.registrationApplication?.status === RegistrationApplicationStatus.APPROVED
          ? UserAccountStatus.DEACTIVATED
          : UserAccountStatus.REJECTED;
      await tx.user.update({
        where: { id: u.id },
        data: { accountStatus: nextStatus, isActive: false },
      });
      if (u.registrationApplication && u.registrationApplication.status === RegistrationApplicationStatus.BLOCKED) {
        await tx.registrationApplication.update({
          where: { id: u.registrationApplication.id },
          data: {
            status: u.registrationApplication.isLockedAfterMax
              ? RegistrationApplicationStatus.LOCKED_MAX_RESUBMISSIONS
              : RegistrationApplicationStatus.REJECTED,
          },
        });
      }
    }

    return rec;
  });

  await recordAuditLog({
    actorUserId: adminUser.id,
    action: 'EMAIL_UNBLOCKED',
    entityType: 'BlockedEmail',
    entityId: existing.id,
    details: { emailNormalized: existing.emailNormalized, reason },
    ipAddress,
  });

  return updated;
}

export async function listBlockedEmails(onlyActive = false) {
  return prisma.blockedEmail.findMany({
    where: onlyActive ? { isBlocked: true } : {},
    orderBy: { updatedAt: 'desc' },
    include: {
      blockedByAdmin: { select: { id: true, fullName: true } },
      unblockedByAdmin: { select: { id: true, fullName: true } },
      events: {
        orderBy: { createdAt: 'desc' },
        include: { admin: { select: { id: true, fullName: true } } },
      },
    },
  });
}

export async function changeUserAccountStatus(
  targetUserId: string,
  adminUser: { id: string; fullName: string },
  input: { status: 'ACTIVE' | 'DEACTIVATED' | 'SUSPENDED'; reason?: string },
  ipAddress?: string,
) {
  if (targetUserId === adminUser.id) {
    throw new AppError(400, 'VALIDATION_ERROR', 'You cannot change your own administrator status');
  }

  const user = await prisma.user.findUnique({ where: { id: targetUserId } });
  if (!user) {
    throw new AppError(404, 'NOT_FOUND', 'User not found');
  }

  const prevStatus = user.accountStatus;
  const nextStatus = input.status as UserAccountStatus;
  const nextIsActive = nextStatus === UserAccountStatus.ACTIVE;

  await prisma.user.update({
    where: { id: targetUserId },
    data: {
      accountStatus: nextStatus,
      isActive: nextIsActive,
    },
  });

  if (!nextIsActive) {
    await revokeAllUserSessions(targetUserId);
  }

  const wasInactiveOrSuspended =
    prevStatus === UserAccountStatus.DEACTIVATED ||
    prevStatus === UserAccountStatus.INACTIVE ||
    prevStatus === UserAccountStatus.SUSPENDED;

  const actionLabelEn =
    nextStatus === UserAccountStatus.ACTIVE
      ? wasInactiveOrSuspended
        ? 'Account Reactivated'
        : 'Account Activated'
      : nextStatus === UserAccountStatus.SUSPENDED
        ? 'Account Suspended'
        : 'Account Deactivated';

  const actionLabelTa =
    nextStatus === UserAccountStatus.ACTIVE
      ? 'கணக்கு செயல்படுத்தப்பட்டது'
      : nextStatus === UserAccountStatus.SUSPENDED
        ? 'கணக்கு தற்காலிகமாக நிறுத்தப்பட்டது'
        : 'கணக்கு செயலிழக்கச் செய்யப்பட்டது';

  const stamp = new Date().toISOString().replace('T', ' ').slice(0, 16);

  await recordAdminUserChangesAndNotify({
    targetUserId,
    adminUserId: adminUser.id,
    adminName: adminUser.fullName,
    actionType: `USER_STATUS_${nextStatus}`,
    reason: input.reason,
    changes: [
      {
        field: 'accountStatus',
        label: 'Account Status',
        previousValue: prevStatus,
        newValue: nextStatus,
      },
    ],
    sendEmailTo: user.email,
    customNotification: {
      titleEn: actionLabelEn,
      titleTa: actionLabelTa,
      bodyEn: `${actionLabelEn} by ${adminUser.fullName} (Selva Education Centre Administration) on ${stamp} UTC.${input.reason?.trim() ? `\nReason: ${input.reason.trim()}` : ''}`,
      bodyTa: `${actionLabelTa} — ${adminUser.fullName} (${stamp} UTC).${input.reason?.trim() ? `\nகாரணம்: ${input.reason.trim()}` : ''}`,
      referenceType: 'UserAccountChange',
      referenceId: targetUserId,
    },
  });

  await recordAuditLog({
    actorUserId: adminUser.id,
    action: `USER_STATUS_${nextStatus}`,
    entityType: 'User',
    entityId: targetUserId,
    details: { previousStatus: prevStatus, newStatus: nextStatus, reason: input.reason },
    ipAddress,
  });

  return { userId: targetUserId, isActive: nextIsActive, accountStatus: nextStatus };
}

export async function listProfileChangeRequests(rawQuery: Record<string, unknown>) {
  const status =
    typeof rawQuery.status === 'string' && rawQuery.status !== 'ALL'
      ? (rawQuery.status as ProfileChangeRequestStatus)
      : undefined;
  const role =
    typeof rawQuery.role === 'string' && (rawQuery.role === 'STUDENT' || rawQuery.role === 'TEACHER')
      ? (rawQuery.role as UserRole)
      : undefined;

  return prisma.profileChangeRequest.findMany({
    where: {
      ...(status ? { status } : {}),
      ...(role ? { role } : {}),
    },
    orderBy: { createdAt: 'desc' },
    include: {
      user: {
        select: {
          id: true,
          username: true,
          fullName: true,
          email: true,
          role: true,
          profileImageUrl: true,
        },
      },
      reviewedByAdmin: { select: { id: true, fullName: true } },
    },
  });
}

export async function decideProfileChangeRequest(
  requestId: string,
  adminUser: { id: string; fullName: string },
  input: { decision: 'APPROVE' | 'REJECT'; comment?: string },
  ipAddress?: string,
) {
  const reqRecord = await prisma.profileChangeRequest.findUnique({
    where: { id: requestId },
    include: {
      user: {
        include: {
          student: {
            include: {
              grade: true,
              studentSubjects: { where: { isActive: true }, include: { subject: true } },
            },
          },
          teacher: {
            include: {
              teacherAssignments: { include: { grade: true, subject: true } },
            },
          },
        },
      },
    },
  });

  if (!reqRecord) {
    throw new AppError(404, 'NOT_FOUND', 'Profile change request not found');
  }
  if (reqRecord.status !== ProfileChangeRequestStatus.PENDING) {
    throw new AppError(400, 'VALIDATION_ERROR', 'This change request has already been reviewed');
  }
  if (input.decision === 'REJECT' && (!input.comment || input.comment.trim().length < 2)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Enter a reason when rejecting a change request');
  }

  const now = new Date();
  const requested = (reqRecord.requestedValuesJson ?? {}) as {
    gradeId?: string;
    subjectIds?: string[];
    gradeIds?: string[];
  };

  if (input.decision === 'REJECT') {
    const updated = await prisma.profileChangeRequest.update({
      where: { id: requestId },
      data: {
        status: ProfileChangeRequestStatus.REJECTED,
        reviewedByAdminId: adminUser.id,
        reviewComment: input.comment!.trim(),
        reviewedAt: now,
      },
    });

    await recordAdminUserChangesAndNotify({
      targetUserId: reqRecord.userId,
      adminUserId: adminUser.id,
      adminName: adminUser.fullName,
      actionType: 'CHANGE_REQUEST_REJECTED',
      changeRequestId: requestId,
      reason: input.comment,
      changes: [],
      priority: NotificationPriority.IMPORTANT,
      customNotification: {
        titleEn: 'Academic Assignment Change Request Declined',
        titleTa: 'கல்வி மாற்றக் கோரிக்கை நிராகரிக்கப்பட்டது',
        bodyEn: `Your ${reqRecord.requestType.replace(/_/g, ' ').toLowerCase()} request was declined by ${adminUser.fullName}.\nReason: ${input.comment!.trim()}`,
        bodyTa: `உங்கள் மாற்றக் கோரிக்கை நிராகரிக்கப்பட்டது.\nகாரணம்: ${input.comment!.trim()}`,
        referenceType: 'UserAccountChange',
        referenceId: reqRecord.userId,
      },
    });

    await recordAuditLog({
      actorUserId: adminUser.id,
      action: 'PROFILE_CHANGE_REQUEST_REJECTED',
      entityType: 'ProfileChangeRequest',
      entityId: requestId,
      ipAddress,
    });

    return updated;
  }

  // APPROVE: apply requested academic changes atomically
  let prevDesc = '';
  let nextDesc = '';

  if (reqRecord.user.role === UserRole.STUDENT && reqRecord.user.student) {
    const stu = reqRecord.user.student;
    const nextGradeId = requested.gradeId || stu.gradeId;
    const nextSubjectIds =
      Array.isArray(requested.subjectIds) && requested.subjectIds.length > 0
        ? [...new Set(requested.subjectIds)]
        : stu.studentSubjects.map((ss) => ss.subjectId);

    const offered = await prisma.gradeSubject.findMany({
      where: { gradeId: nextGradeId, subjectId: { in: nextSubjectIds } },
      include: { grade: true, subject: true },
    });
    if (nextSubjectIds.length > 0 && offered.length !== nextSubjectIds.length) {
      throw new AppError(
        400,
        'VALIDATION_ERROR',
        'One or more requested subjects are not offered for the target grade',
      );
    }

    const targetGrade = await prisma.grade.findUnique({ where: { id: nextGradeId } });
    if (!targetGrade) throw new AppError(404, 'NOT_FOUND', 'Requested grade not found');

    prevDesc = `${stu.grade.nameEn} (${stu.studentSubjects.map((s) => s.subject.nameEn).join(', ') || 'None'})`;
    nextDesc = `${targetGrade.nameEn} (${offered.map((o) => o.subject.nameEn).join(', ') || 'None'})`;

    await prisma.$transaction(async (tx) => {
      if (nextGradeId !== stu.gradeId) {
        await tx.studentEnrollmentHistory.create({
          data: {
            studentId: stu.id,
            fromGradeId: stu.gradeId,
            toGradeId: nextGradeId,
            promotedByUserId: adminUser.id,
            notes: `Approved change request ${requestId}`,
          },
        });
        await tx.student.update({
          where: { id: stu.id },
          data: { gradeId: nextGradeId },
        });
      }

      await tx.studentSubject.updateMany({
        where: { studentId: stu.id, isActive: true },
        data: { isActive: false },
      });
      for (const sid of nextSubjectIds) {
        await tx.studentSubject.upsert({
          where: { studentId_gradeId_subjectId: { studentId: stu.id, gradeId: nextGradeId, subjectId: sid } },
          update: { isActive: true, registeredByUserId: adminUser.id },
          create: {
            studentId: stu.id,
            gradeId: nextGradeId,
            subjectId: sid,
            isActive: true,
            registeredByUserId: adminUser.id,
          },
        });
      }

      await tx.profileChangeRequest.update({
        where: { id: requestId },
        data: {
          status: ProfileChangeRequestStatus.APPROVED,
          reviewedByAdminId: adminUser.id,
          reviewComment: input.comment?.trim() || 'Approved',
          reviewedAt: now,
        },
      });
    });
  } else if (reqRecord.user.role === UserRole.TEACHER && reqRecord.user.teacher) {
    const tch = reqRecord.user.teacher;
    const currentGradeIds = [...new Set(tch.teacherAssignments.map((a) => a.gradeId))];
    const currentSubjectIds = [...new Set(tch.teacherAssignments.map((a) => a.subjectId))];

    const nextGradeIds =
      Array.isArray(requested.gradeIds) && requested.gradeIds.length > 0
        ? [...new Set(requested.gradeIds)]
        : currentGradeIds;
    const nextSubjectIds =
      Array.isArray(requested.subjectIds) && requested.subjectIds.length > 0
        ? [...new Set(requested.subjectIds)]
        : currentSubjectIds;

    const offeredPairs = await prisma.gradeSubject.findMany({
      where: { gradeId: { in: nextGradeIds }, subjectId: { in: nextSubjectIds } },
      include: { grade: true, subject: true },
    });
    const pairs =
      offeredPairs.length > 0
        ? offeredPairs.map((o) => ({ gradeId: o.gradeId, subjectId: o.subjectId }))
        : nextGradeIds.flatMap((g) => nextSubjectIds.map((s) => ({ gradeId: g, subjectId: s })));

    prevDesc = tch.teacherAssignments.map((a) => `${a.grade.nameEn}:${a.subject.code}`).join(', ') || 'None';
    nextDesc =
      offeredPairs.length > 0
        ? offeredPairs.map((o) => `${o.grade.nameEn}:${o.subject.code}`).join(', ')
        : `${pairs.length} assignment(s)`;

    await prisma.$transaction(async (tx) => {
      await tx.teacherAssignment.deleteMany({ where: { teacherId: tch.id } });
      for (const p of pairs) {
        await tx.teacherAssignment.create({
          data: { teacherId: tch.id, gradeId: p.gradeId, subjectId: p.subjectId },
        });
      }
      await tx.profileChangeRequest.update({
        where: { id: requestId },
        data: {
          status: ProfileChangeRequestStatus.APPROVED,
          reviewedByAdminId: adminUser.id,
          reviewComment: input.comment?.trim() || 'Approved',
          reviewedAt: now,
        },
      });
    });
  }

  await recordAdminUserChangesAndNotify({
    targetUserId: reqRecord.userId,
    adminUserId: adminUser.id,
    adminName: adminUser.fullName,
    actionType: 'CHANGE_REQUEST_APPROVED',
    changeRequestId: requestId,
    reason: input.comment,
    changes: [
      {
        field: reqRecord.requestType,
        label:
          reqRecord.requestType === ProfileChangeRequestType.STUDENT_GRADE_CHANGE ||
          reqRecord.requestType === ProfileChangeRequestType.STUDENT_SUBJECT_CHANGE
            ? 'Enrolled Grade & Subjects'
            : 'Teaching Assignments',
        previousValue: prevDesc,
        newValue: nextDesc,
      },
    ],
    priority: NotificationPriority.IMPORTANT,
    customNotification: {
      titleEn: 'Academic Assignment Change Request Approved',
      titleTa: 'கல்வி மாற்றக் கோரிக்கை அங்கீகரிக்கப்பட்டது',
      bodyEn: `Your assignment change request was approved by ${adminUser.fullName}.\nPrevious: ${prevDesc}\nUpdated: ${nextDesc}${input.comment?.trim() ? `\nNote: ${input.comment.trim()}` : ''}`,
      bodyTa: `உங்கள் மாற்றக் கோரிக்கை அங்கீகரிக்கப்பட்டது.\nபுதிய விவரம்: ${nextDesc}`,
      referenceType: 'UserAccountChange',
      referenceId: reqRecord.userId,
    },
  });

  await recordAuditLog({
    actorUserId: adminUser.id,
    action: 'PROFILE_CHANGE_REQUEST_APPROVED',
    entityType: 'ProfileChangeRequest',
    entityId: requestId,
    ipAddress,
  });

  return prisma.profileChangeRequest.findUnique({ where: { id: requestId } });
}
