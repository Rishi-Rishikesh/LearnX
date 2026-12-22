-- Additive MySQL 8 migration: Exam & Assignment Hybrid Foundation (Phase 1)
-- Non-destructive: preserves all existing rows and uses safe defaults.

ALTER TABLE `questions`
  ADD COLUMN `diagramUrl` VARCHAR(512) NULL,
  ADD COLUMN `diagramPublicId` VARCHAR(255) NULL;

ALTER TABLE `examinations`
  ADD COLUMN `customCategory` VARCHAR(60) NULL,
  ADD COLUMN `instructions` TEXT NULL,
  ADD COLUMN `defaultMarkPerQuestion` DECIMAL(5, 2) NULL,
  ADD COLUMN `resultReleaseMode` ENUM('IMMEDIATE', 'DELAYED', 'SCHEDULED_AT', 'AFTER_ADMIN_APPROVAL') NOT NULL DEFAULT 'IMMEDIATE',
  ADD COLUMN `resultReleaseDelayMinutes` INT NULL,
  ADD COLUMN `resultReleaseAt` DATETIME(3) NULL;

ALTER TABLE `assignments`
  ADD COLUMN `workCategory` ENUM('HOMEWORK', 'WRITTEN_WORK', 'WORKSHEET', 'PRACTICAL', 'PROJECT', 'RESEARCH', 'CUSTOM') NOT NULL DEFAULT 'HOMEWORK',
  ADD COLUMN `customCategory` VARCHAR(60) NULL,
  ADD COLUMN `isGraded` BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN `allowLateSubmission` BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN `latePolicy` VARCHAR(255) NULL,
  ADD COLUMN `allowResubmission` BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN `maxResubmissions` INT NOT NULL DEFAULT 3,
  ADD COLUMN `progressiveSubmission` BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN `rubricJson` JSON NULL,
  ADD COLUMN `allowedSubmissionTypesJson` JSON NULL;

CREATE TABLE IF NOT EXISTS `approval_policy_rules` (
  `id` VARCHAR(191) NOT NULL,
  `entityType` ENUM('EXAMINATION', 'ASSIGNMENT') NOT NULL,
  `categoryKey` VARCHAR(60) NOT NULL,
  `policyMode` ENUM('DIRECT_PUBLISH', 'OPTIONAL_APPROVAL', 'MANDATORY_ADMIN_APPROVAL') NOT NULL,
  `updatedByUserId` VARCHAR(191) NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),

  UNIQUE INDEX `approval_policy_rules_entityType_categoryKey_key`(`entityType`, `categoryKey`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- Seed default approval policies idempotently
INSERT IGNORE INTO `approval_policy_rules` (`id`, `entityType`, `categoryKey`, `policyMode`) VALUES
  ('pol_exam_weekly', 'EXAMINATION', 'WEEKLY', 'DIRECT_PUBLISH'),
  ('pol_exam_mock', 'EXAMINATION', 'MOCK', 'DIRECT_PUBLISH'),
  ('pol_exam_practice', 'EXAMINATION', 'PRACTICE', 'DIRECT_PUBLISH'),
  ('pol_exam_monthly', 'EXAMINATION', 'MONTHLY', 'OPTIONAL_APPROVAL'),
  ('pol_exam_term', 'EXAMINATION', 'TERM', 'MANDATORY_ADMIN_APPROVAL'),
  ('pol_exam_final', 'EXAMINATION', 'FINAL', 'MANDATORY_ADMIN_APPROVAL'),
  ('pol_asg_homework', 'ASSIGNMENT', 'HOMEWORK', 'DIRECT_PUBLISH'),
  ('pol_asg_worksheet', 'ASSIGNMENT', 'WORKSHEET', 'DIRECT_PUBLISH'),
  ('pol_asg_written', 'ASSIGNMENT', 'WRITTEN_WORK', 'OPTIONAL_APPROVAL'),
  ('pol_asg_practical', 'ASSIGNMENT', 'PRACTICAL', 'OPTIONAL_APPROVAL'),
  ('pol_asg_project', 'ASSIGNMENT', 'PROJECT', 'MANDATORY_ADMIN_APPROVAL'),
  ('pol_asg_research', 'ASSIGNMENT', 'RESEARCH', 'MANDATORY_ADMIN_APPROVAL');

CREATE TABLE IF NOT EXISTS `exam_extension_requests` (
  `id` VARCHAR(191) NOT NULL,
  `examinationId` VARCHAR(191) NOT NULL,
  `studentId` VARCHAR(191) NOT NULL,
  `reason` TEXT NOT NULL,
  `requestedMinutes` INT NOT NULL DEFAULT 20,
  `status` ENUM('PENDING', 'APPROVED', 'REJECTED') NOT NULL DEFAULT 'PENDING',
  `approvedMinutes` INT NULL,
  `originalEndTime` DATETIME(3) NOT NULL,
  `revisedEndTime` DATETIME(3) NULL,
  `reviewedByUserId` VARCHAR(191) NULL,
  `reviewComment` TEXT NULL,
  `reviewedAt` DATETIME(3) NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),

  INDEX `exam_extension_requests_examinationId_studentId_idx`(`examinationId`, `studentId`),
  INDEX `exam_extension_requests_status_createdAt_idx`(`status`, `createdAt`),
  PRIMARY KEY (`id`),
  CONSTRAINT `exam_extension_requests_examinationId_fkey`
    FOREIGN KEY (`examinationId`) REFERENCES `examinations`(`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `exam_extension_requests_studentId_fkey`
    FOREIGN KEY (`studentId`) REFERENCES `students`(`id`) ON DELETE CASCADE ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `assignment_attachments` (
  `id` VARCHAR(191) NOT NULL,
  `assignmentId` VARCHAR(191) NOT NULL,
  `storageProvider` VARCHAR(24) NOT NULL,
  `storedObjectId` VARCHAR(191) NULL,
  `cloudinaryUrl` VARCHAR(512) NULL,
  `cloudinaryPublicId` VARCHAR(255) NULL,
  `fileName` VARCHAR(255) NOT NULL,
  `mimeType` VARCHAR(140) NOT NULL,
  `sizeBytes` BIGINT NULL,
  `sortOrder` INT NOT NULL DEFAULT 0,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

  INDEX `assignment_attachments_assignmentId_sortOrder_idx`(`assignmentId`, `sortOrder`),
  PRIMARY KEY (`id`),
  CONSTRAINT `assignment_attachments_assignmentId_fkey`
    FOREIGN KEY (`assignmentId`) REFERENCES `assignments`(`id`) ON DELETE CASCADE ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `assignment_parts` (
  `id` VARCHAR(191) NOT NULL,
  `assignmentId` VARCHAR(191) NOT NULL,
  `title` VARCHAR(200) NOT NULL,
  `instructions` TEXT NULL,
  `sortOrder` INT NOT NULL DEFAULT 0,
  `isRequired` BOOLEAN NOT NULL DEFAULT true,
  `maxMarks` DECIMAL(6, 2) NULL,
  `acceptedTypesJson` JSON NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),

  INDEX `assignment_parts_assignmentId_sortOrder_idx`(`assignmentId`, `sortOrder`),
  PRIMARY KEY (`id`),
  CONSTRAINT `assignment_parts_assignmentId_fkey`
    FOREIGN KEY (`assignmentId`) REFERENCES `assignments`(`id`) ON DELETE CASCADE ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `assignment_part_submissions` (
  `id` VARCHAR(191) NOT NULL,
  `submissionId` VARCHAR(191) NOT NULL,
  `partId` VARCHAR(191) NOT NULL,
  `version` INT NOT NULL DEFAULT 1,
  `status` ENUM('NOT_STARTED', 'IN_PROGRESS', 'SUBMITTED', 'NEEDS_CORRECTION', 'ACCEPTED', 'GRADED') NOT NULL DEFAULT 'NOT_STARTED',
  `answerText` TEXT NULL,
  `photoUrlsJson` JSON NULL,
  `fileObjectIdsJson` JSON NULL,
  `marks` DECIMAL(6, 2) NULL,
  `feedback` TEXT NULL,
  `isLate` BOOLEAN NOT NULL DEFAULT false,
  `submittedAt` DATETIME(3) NULL,
  `gradedAt` DATETIME(3) NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),

  UNIQUE INDEX `assignment_part_submissions_submissionId_partId_version_key`(`submissionId`, `partId`, `version`),
  INDEX `assignment_part_submissions_submissionId_partId_idx`(`submissionId`, `partId`),
  PRIMARY KEY (`id`),
  CONSTRAINT `assignment_part_submissions_submissionId_fkey`
    FOREIGN KEY (`submissionId`) REFERENCES `assignment_submissions`(`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `assignment_part_submissions_partId_fkey`
    FOREIGN KEY (`partId`) REFERENCES `assignment_parts`(`id`) ON DELETE CASCADE ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `assignment_extensions` (
  `id` VARCHAR(191) NOT NULL,
  `assignmentId` VARCHAR(191) NOT NULL,
  `studentId` VARCHAR(191) NOT NULL,
  `originalDueDate` DATETIME(3) NOT NULL,
  `revisedDueDate` DATETIME(3) NOT NULL,
  `reason` VARCHAR(255) NOT NULL,
  `grantedByUserId` VARCHAR(191) NOT NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

  INDEX `assignment_extensions_assignmentId_studentId_idx`(`assignmentId`, `studentId`),
  PRIMARY KEY (`id`),
  CONSTRAINT `assignment_extensions_assignmentId_fkey`
    FOREIGN KEY (`assignmentId`) REFERENCES `assignments`(`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `assignment_extensions_studentId_fkey`
    FOREIGN KEY (`studentId`) REFERENCES `students`(`id`) ON DELETE CASCADE ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
