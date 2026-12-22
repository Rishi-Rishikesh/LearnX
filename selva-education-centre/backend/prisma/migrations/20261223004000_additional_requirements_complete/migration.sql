-- Additive MySQL 8 migration: Student Promotion History, Account Status, Subject Icon, Archive Timestamps, PAST_PAPER, File Versioning
-- Non-destructive: preserves all existing rows.

ALTER TABLE `users`
  ADD COLUMN `accountStatus` ENUM('ACTIVE', 'INACTIVE', 'SUSPENDED') NOT NULL DEFAULT 'ACTIVE';

UPDATE `users` SET `accountStatus` = 'INACTIVE' WHERE `isActive` = false;

ALTER TABLE `subjects`
  ADD COLUMN `icon` VARCHAR(60) NULL;

ALTER TABLE `learning_modules`
  ADD COLUMN `archivedAt` DATETIME(3) NULL;

ALTER TABLE `learning_materials`
  ADD COLUMN `archivedAt` DATETIME(3) NULL;

ALTER TABLE `stored_objects`
  ADD COLUMN `version` INT NOT NULL DEFAULT 1,
  ADD COLUMN `replacedByObjectId` VARCHAR(191) NULL;

ALTER TABLE `assignments`
  MODIFY COLUMN `category` ENUM('ASSIGNMENT', 'EXAMINATION', 'MCQ_TEST', 'SHORT_ANSWER', 'STRUCTURED', 'ESSAY', 'MODEL_PAPER', 'PAST_PAPER', 'PRACTICE_PAPER', 'WORD_PAPER', 'PDF_PAPER') NOT NULL DEFAULT 'ASSIGNMENT';

ALTER TABLE `examinations`
  MODIFY COLUMN `category` ENUM('ASSIGNMENT', 'EXAMINATION', 'MCQ_TEST', 'SHORT_ANSWER', 'STRUCTURED', 'ESSAY', 'MODEL_PAPER', 'PAST_PAPER', 'PRACTICE_PAPER', 'WORD_PAPER', 'PDF_PAPER') NOT NULL DEFAULT 'EXAMINATION';

CREATE TABLE IF NOT EXISTS `student_enrollment_history` (
  `id` VARCHAR(191) NOT NULL,
  `studentId` VARCHAR(191) NOT NULL,
  `fromGradeId` VARCHAR(191) NULL,
  `toGradeId` VARCHAR(191) NOT NULL,
  `academicYearId` VARCHAR(191) NULL,
  `promotedByUserId` VARCHAR(191) NULL,
  `notes` VARCHAR(255) NULL,
  `promotedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

  INDEX `student_enrollment_history_studentId_promotedAt_idx`(`studentId`, `promotedAt`),
  PRIMARY KEY (`id`),
  CONSTRAINT `student_enrollment_history_studentId_fkey`
    FOREIGN KEY (`studentId`) REFERENCES `students`(`id`) ON DELETE CASCADE ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
