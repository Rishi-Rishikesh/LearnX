-- Additive MySQL 8 migration: Backblaze B2 metadata fields + Assessment Management & Admin Approval
-- Non-destructive: preserves all existing rows and backfills already-published assessments.

ALTER TABLE `questions`
  MODIFY COLUMN `questionType` ENUM('MCQ', 'MULTI_SELECT', 'SHORT_ANSWER', 'STRUCTURED', 'ESSAY') NOT NULL,
  ADD COLUMN `subQuestionsJson` JSON NULL;

ALTER TABLE `stored_objects`
  MODIFY COLUMN `scope` ENUM('MATERIAL', 'ASSIGNMENT_ATTACHMENT', 'ASSIGNMENT_SUBMISSION', 'EXAM_DOCUMENT', 'QUESTION_DIAGRAM', 'AVATAR') NOT NULL,
  ADD COLUMN `moduleId` VARCHAR(191) NULL,
  ADD COLUMN `topicId` VARCHAR(191) NULL,
  ADD COLUMN `visibility` VARCHAR(24) NOT NULL DEFAULT 'PRIVATE';

ALTER TABLE `multipart_upload_sessions`
  MODIFY COLUMN `scope` ENUM('MATERIAL', 'ASSIGNMENT_ATTACHMENT', 'ASSIGNMENT_SUBMISSION', 'EXAM_DOCUMENT', 'QUESTION_DIAGRAM', 'AVATAR') NOT NULL;

ALTER TABLE `assignments`
  MODIFY COLUMN `isPublished` BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN `category` ENUM('ASSIGNMENT', 'EXAMINATION', 'MCQ_TEST', 'SHORT_ANSWER', 'STRUCTURED', 'ESSAY', 'MODEL_PAPER', 'PRACTICE_PAPER', 'WORD_PAPER', 'PDF_PAPER') NOT NULL DEFAULT 'ASSIGNMENT',
  ADD COLUMN `approvalStatus` ENUM('DRAFT', 'PENDING_APPROVAL', 'APPROVED', 'REJECTED', 'REVISION_REQUIRED', 'PUBLISHED', 'CLOSED', 'ARCHIVED') NOT NULL DEFAULT 'DRAFT',
  ADD COLUMN `version` INT NOT NULL DEFAULT 1,
  ADD COLUMN `submittedByUserId` VARCHAR(191) NULL,
  ADD COLUMN `submittedAt` DATETIME(3) NULL,
  ADD COLUMN `reviewedByAdminId` VARCHAR(191) NULL,
  ADD COLUMN `reviewedAt` DATETIME(3) NULL,
  ADD COLUMN `reviewComment` TEXT NULL,
  ADD COLUMN `importedDocumentId` VARCHAR(191) NULL,
  ADD COLUMN `archivedAt` DATETIME(3) NULL;

ALTER TABLE `examinations`
  ADD COLUMN `category` ENUM('ASSIGNMENT', 'EXAMINATION', 'MCQ_TEST', 'SHORT_ANSWER', 'STRUCTURED', 'ESSAY', 'MODEL_PAPER', 'PRACTICE_PAPER', 'WORD_PAPER', 'PDF_PAPER') NOT NULL DEFAULT 'EXAMINATION',
  ADD COLUMN `approvalStatus` ENUM('DRAFT', 'PENDING_APPROVAL', 'APPROVED', 'REJECTED', 'REVISION_REQUIRED', 'PUBLISHED', 'CLOSED', 'ARCHIVED') NOT NULL DEFAULT 'DRAFT',
  ADD COLUMN `version` INT NOT NULL DEFAULT 1,
  ADD COLUMN `submittedByUserId` VARCHAR(191) NULL,
  ADD COLUMN `submittedAt` DATETIME(3) NULL,
  ADD COLUMN `reviewedByAdminId` VARCHAR(191) NULL,
  ADD COLUMN `reviewedAt` DATETIME(3) NULL,
  ADD COLUMN `reviewComment` TEXT NULL,
  ADD COLUMN `attachmentObjectId` VARCHAR(191) NULL,
  ADD COLUMN `attachmentKey` VARCHAR(512) NULL,
  ADD COLUMN `attachmentName` VARCHAR(255) NULL,
  ADD COLUMN `attachmentMimeType` VARCHAR(140) NULL,
  ADD COLUMN `attachmentSizeBytes` BIGINT NULL,
  ADD COLUMN `importedDocumentId` VARCHAR(191) NULL,
  ADD COLUMN `archivedAt` DATETIME(3) NULL,
  ADD CONSTRAINT `examinations_attachmentObjectId_fkey`
    FOREIGN KEY (`attachmentObjectId`) REFERENCES `stored_objects`(`id`)
    ON DELETE SET NULL ON UPDATE CASCADE;

-- Preserve visibility of already-published records
UPDATE `assignments` SET `approvalStatus` = 'PUBLISHED' WHERE `isPublished` = true AND `approvalStatus` = 'DRAFT';
UPDATE `examinations` SET `approvalStatus` = 'PUBLISHED' WHERE `isPublished` = true AND `approvalStatus` = 'DRAFT';

CREATE TABLE IF NOT EXISTS `assessment_approval_logs` (
  `id` VARCHAR(191) NOT NULL,
  `entityType` ENUM('EXAMINATION', 'ASSIGNMENT') NOT NULL,
  `entityId` VARCHAR(191) NOT NULL,
  `examinationId` VARCHAR(191) NULL,
  `assignmentId` VARCHAR(191) NULL,
  `version` INT NOT NULL DEFAULT 1,
  `fromStatus` ENUM('DRAFT', 'PENDING_APPROVAL', 'APPROVED', 'REJECTED', 'REVISION_REQUIRED', 'PUBLISHED', 'CLOSED', 'ARCHIVED') NULL,
  `toStatus` ENUM('DRAFT', 'PENDING_APPROVAL', 'APPROVED', 'REJECTED', 'REVISION_REQUIRED', 'PUBLISHED', 'CLOSED', 'ARCHIVED') NOT NULL,
  `actorUserId` VARCHAR(191) NOT NULL,
  `actorRole` ENUM('STUDENT', 'TEACHER', 'ADMIN') NOT NULL,
  `comment` TEXT NULL,
  `snapshotJson` JSON NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

  INDEX `assessment_approval_logs_entityType_entityId_createdAt_idx`(`entityType`, `entityId`, `createdAt`),
  INDEX `assessment_approval_logs_actorUserId_createdAt_idx`(`actorUserId`, `createdAt`),
  PRIMARY KEY (`id`),
  CONSTRAINT `assessment_approval_logs_examinationId_fkey`
    FOREIGN KEY (`examinationId`) REFERENCES `examinations`(`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `assessment_approval_logs_assignmentId_fkey`
    FOREIGN KEY (`assignmentId`) REFERENCES `assignments`(`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `assessment_approval_logs_actorUserId_fkey`
    FOREIGN KEY (`actorUserId`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
