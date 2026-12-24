-- Phase A1: Authentication, Student/Teacher Registration, Email Verification, Email Blocking & User Management (Additive)

ALTER TABLE `users`
  MODIFY `accountStatus` ENUM(
    'PENDING_EMAIL_VERIFICATION',
    'PENDING_ADMIN_APPROVAL',
    'ACTIVE',
    'REJECTED',
    'INACTIVE',
    'DEACTIVATED',
    'SUSPENDED',
    'BLOCKED'
  ) NOT NULL DEFAULT 'ACTIVE',
  ADD COLUMN `firstName` VARCHAR(80) NULL,
  ADD COLUMN `lastName` VARCHAR(80) NULL,
  ADD COLUMN `gender` VARCHAR(24) NULL,
  ADD COLUMN `cityTown` VARCHAR(100) NULL,
  ADD COLUMN `emailVerifiedAt` DATETIME(3) NULL;

CREATE INDEX `users_accountStatus_idx` ON `users`(`accountStatus`);

ALTER TABLE `notifications`
  MODIFY `type` ENUM(
    'ANNOUNCEMENT',
    'MATERIAL',
    'EXAM',
    'ASSIGNMENT',
    'TIMETABLE',
    'APPROVAL',
    'REGISTRATION',
    'ACCOUNT_UPDATE',
    'GENERAL'
  ) NOT NULL;

ALTER TABLE `students`
  ADD COLUMN `schoolName` VARCHAR(180) NULL,
  ADD COLUMN `learningLanguage` ENUM('EN', 'TA', 'BOTH') NOT NULL DEFAULT 'BOTH',
  ADD COLUMN `academicYearId` VARCHAR(191) NULL,
  ADD COLUMN `batchName` VARCHAR(80) NULL,
  ADD COLUMN `guardianRelationship` VARCHAR(40) NULL,
  ADD COLUMN `guardianAltPhone` VARCHAR(30) NULL,
  ADD COLUMN `guardianEmail` VARCHAR(160) NULL,
  ADD COLUMN `emergencyContactName` VARCHAR(120) NULL,
  ADD COLUMN `emergencyContactPhone` VARCHAR(30) NULL,
  ADD COLUMN `guardianConsentAccepted` BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN `guardianConsentAt` DATETIME(3) NULL,
  ADD COLUMN `siblingsJson` JSON NULL;

ALTER TABLE `teachers`
  ADD COLUMN `dateOfBirth` DATETIME(3) NULL,
  ADD COLUMN `address` VARCHAR(255) NULL,
  ADD COLUMN `teacherType` VARCHAR(40) NULL,
  ADD COLUMN `schoolName` VARCHAR(180) NULL,
  ADD COLUMN `schoolAddress` VARCHAR(255) NULL,
  ADD COLUMN `employmentStatus` VARCHAR(40) NULL,
  ADD COLUMN `educationLevelsJson` JSON NULL,
  ADD COLUMN `teachingExperience` VARCHAR(40) NULL,
  ADD COLUMN `educationalQualifications` TEXT NULL,
  ADD COLUMN `professionalQualifications` TEXT NULL,
  ADD COLUMN `monthlySalaryScale` VARCHAR(120) NULL,
  ADD COLUMN `additionalInfo` TEXT NULL;

CREATE TABLE IF NOT EXISTS `registration_applications` (
  `id` VARCHAR(191) NOT NULL,
  `userId` VARCHAR(191) NOT NULL,
  `role` ENUM('STUDENT', 'TEACHER', 'ADMIN') NOT NULL,
  `status` ENUM(
    'PENDING_EMAIL_VERIFICATION',
    'PENDING_ADMIN_APPROVAL',
    'APPROVED',
    'REJECTED',
    'LOCKED_MAX_RESUBMISSIONS',
    'BLOCKED'
  ) NOT NULL DEFAULT 'PENDING_ADMIN_APPROVAL',
  `submittedEmail` VARCHAR(160) NULL,
  `resubmissionCount` INTEGER NOT NULL DEFAULT 0,
  `maxResubmissions` INTEGER NOT NULL DEFAULT 3,
  `isLockedAfterMax` BOOLEAN NOT NULL DEFAULT false,
  `rejectionReason` TEXT NULL,
  `fieldsToCorrectJson` JSON NULL,
  `submittedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `lastResubmittedAt` DATETIME(3) NULL,
  `reviewedByAdminId` VARCHAR(191) NULL,
  `reviewedAt` DATETIME(3) NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` DATETIME(3) NOT NULL,

  PRIMARY KEY (`id`),
  UNIQUE INDEX `registration_applications_userId_key`(`userId`),
  INDEX `registration_applications_status_role_submittedAt_idx`(`status`, `role`, `submittedAt`),
  INDEX `registration_applications_submittedEmail_idx`(`submittedEmail`),
  CONSTRAINT `registration_applications_userId_fkey`
    FOREIGN KEY (`userId`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `registration_applications_reviewedByAdminId_fkey`
    FOREIGN KEY (`reviewedByAdminId`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `registration_application_events` (
  `id` VARCHAR(191) NOT NULL,
  `applicationId` VARCHAR(191) NOT NULL,
  `eventType` VARCHAR(48) NOT NULL,
  `actorUserId` VARCHAR(191) NULL,
  `resubmissionNumber` INTEGER NOT NULL DEFAULT 0,
  `reason` TEXT NULL,
  `fieldsToCorrectJson` JSON NULL,
  `snapshotJson` JSON NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

  PRIMARY KEY (`id`),
  INDEX `registration_application_events_applicationId_createdAt_idx`(`applicationId`, `createdAt`),
  CONSTRAINT `registration_application_events_applicationId_fkey`
    FOREIGN KEY (`applicationId`) REFERENCES `registration_applications`(`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `registration_application_events_actorUserId_fkey`
    FOREIGN KEY (`actorUserId`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `email_verification_tokens` (
  `id` VARCHAR(191) NOT NULL,
  `userId` VARCHAR(191) NOT NULL,
  `email` VARCHAR(160) NOT NULL,
  `otpHash` VARCHAR(64) NOT NULL,
  `expiresAt` DATETIME(3) NOT NULL,
  `attemptCount` INTEGER NOT NULL DEFAULT 0,
  `consumedAt` DATETIME(3) NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

  PRIMARY KEY (`id`),
  INDEX `email_verification_tokens_userId_consumedAt_expiresAt_idx`(`userId`, `consumedAt`, `expiresAt`),
  INDEX `email_verification_tokens_email_idx`(`email`),
  CONSTRAINT `email_verification_tokens_userId_fkey`
    FOREIGN KEY (`userId`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `blocked_emails` (
  `id` VARCHAR(191) NOT NULL,
  `emailNormalized` VARCHAR(160) NOT NULL,
  `isBlocked` BOOLEAN NOT NULL DEFAULT true,
  `reason` TEXT NULL,
  `blockedByAdminId` VARCHAR(191) NULL,
  `blockedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `unblockedByAdminId` VARCHAR(191) NULL,
  `unblockedAt` DATETIME(3) NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` DATETIME(3) NOT NULL,

  PRIMARY KEY (`id`),
  UNIQUE INDEX `blocked_emails_emailNormalized_key`(`emailNormalized`),
  INDEX `blocked_emails_isBlocked_updatedAt_idx`(`isBlocked`, `updatedAt`),
  CONSTRAINT `blocked_emails_blockedByAdminId_fkey`
    FOREIGN KEY (`blockedByAdminId`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `blocked_emails_unblockedByAdminId_fkey`
    FOREIGN KEY (`unblockedByAdminId`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `blocked_email_events` (
  `id` VARCHAR(191) NOT NULL,
  `blockedEmailId` VARCHAR(191) NOT NULL,
  `action` VARCHAR(24) NOT NULL,
  `reason` TEXT NULL,
  `adminUserId` VARCHAR(191) NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

  PRIMARY KEY (`id`),
  INDEX `blocked_email_events_blockedEmailId_createdAt_idx`(`blockedEmailId`, `createdAt`),
  CONSTRAINT `blocked_email_events_blockedEmailId_fkey`
    FOREIGN KEY (`blockedEmailId`) REFERENCES `blocked_emails`(`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `blocked_email_events_adminUserId_fkey`
    FOREIGN KEY (`adminUserId`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `profile_change_requests` (
  `id` VARCHAR(191) NOT NULL,
  `userId` VARCHAR(191) NOT NULL,
  `role` ENUM('STUDENT', 'TEACHER', 'ADMIN') NOT NULL,
  `requestType` ENUM(
    'STUDENT_GRADE_CHANGE',
    'STUDENT_SUBJECT_CHANGE',
    'TEACHER_SUBJECT_CHANGE',
    'TEACHER_GRADE_CHANGE'
  ) NOT NULL,
  `currentValuesJson` JSON NULL,
  `requestedValuesJson` JSON NOT NULL,
  `reason` TEXT NULL,
  `status` ENUM('PENDING', 'APPROVED', 'REJECTED') NOT NULL DEFAULT 'PENDING',
  `reviewedByAdminId` VARCHAR(191) NULL,
  `reviewComment` TEXT NULL,
  `reviewedAt` DATETIME(3) NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` DATETIME(3) NOT NULL,

  PRIMARY KEY (`id`),
  INDEX `profile_change_requests_status_createdAt_idx`(`status`, `createdAt`),
  INDEX `profile_change_requests_userId_createdAt_idx`(`userId`, `createdAt`),
  CONSTRAINT `profile_change_requests_userId_fkey`
    FOREIGN KEY (`userId`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `profile_change_requests_reviewedByAdminId_fkey`
    FOREIGN KEY (`reviewedByAdminId`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `admin_user_change_logs` (
  `id` VARCHAR(191) NOT NULL,
  `targetUserId` VARCHAR(191) NOT NULL,
  `adminUserId` VARCHAR(191) NULL,
  `actionType` VARCHAR(64) NOT NULL,
  `changedField` VARCHAR(80) NOT NULL,
  `previousValue` TEXT NULL,
  `newValue` TEXT NULL,
  `reason` TEXT NULL,
  `applicationId` VARCHAR(64) NULL,
  `changeRequestId` VARCHAR(64) NULL,
  `notificationDelivered` BOOLEAN NOT NULL DEFAULT false,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

  PRIMARY KEY (`id`),
  INDEX `admin_user_change_logs_targetUserId_createdAt_idx`(`targetUserId`, `createdAt`),
  INDEX `admin_user_change_logs_adminUserId_createdAt_idx`(`adminUserId`, `createdAt`),
  CONSTRAINT `admin_user_change_logs_targetUserId_fkey`
    FOREIGN KEY (`targetUserId`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `admin_user_change_logs_adminUserId_fkey`
    FOREIGN KEY (`adminUserId`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
