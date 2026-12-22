-- Phase 1 Additive Migration: StudentSubject, LearningModule, StoredObject, MultipartUploadSession,
-- NotificationPriority, TimetableStatus, DeviceTokenType, and non-destructive backfill.

-- AlterTable: announcements
ALTER TABLE `announcements`
    ADD COLUMN `subjectId` VARCHAR(191) NULL,
    MODIFY `scope` ENUM('INSTITUTION', 'GRADE', 'SUBJECT') NOT NULL DEFAULT 'INSTITUTION';

-- AlterTable: assignments
ALTER TABLE `assignments`
    ADD COLUMN `attachmentMimeType` VARCHAR(140) NULL,
    ADD COLUMN `attachmentObjectId` VARCHAR(191) NULL,
    ADD COLUMN `attachmentSizeBytes` BIGINT NULL,
    ADD COLUMN `moduleId` VARCHAR(191) NULL,
    MODIFY `attachmentKey` VARCHAR(512) NULL;

-- AlterTable: assignment_submissions
ALTER TABLE `assignment_submissions`
    ADD COLUMN `fileObjectId` VARCHAR(191) NULL,
    ADD COLUMN `sizeBytesBig` BIGINT NULL,
    MODIFY `fileKey` VARCHAR(512) NULL,
    MODIFY `mimeType` VARCHAR(140) NULL;

-- AlterTable: device_tokens
ALTER TABLE `device_tokens`
    ADD COLUMN `tokenType` ENUM('FCM', 'EXPO') NOT NULL DEFAULT 'FCM';

-- AlterTable: examinations
ALTER TABLE `examinations`
    ADD COLUMN `moduleId` VARCHAR(191) NULL,
    ADD COLUMN `resultsPublished` BOOLEAN NOT NULL DEFAULT true,
    ADD COLUMN `resultsPublishedAt` DATETIME(3) NULL;

-- AlterTable: learning_materials
ALTER TABLE `learning_materials`
    ADD COLUMN `isPublished` BOOLEAN NOT NULL DEFAULT true,
    ADD COLUMN `moduleId` VARCHAR(191) NULL;

-- AlterTable: material_files
ALTER TABLE `material_files`
    ADD COLUMN `sizeBytesBig` BIGINT NULL,
    ADD COLUMN `storedObjectId` VARCHAR(191) NULL,
    MODIFY `fileType` ENUM('PDF', 'IMAGE', 'VIDEO_FILE', 'VIDEO_LINK', 'DOCUMENT', 'PRESENTATION') NOT NULL,
    MODIFY `storageKey` VARCHAR(512) NULL,
    MODIFY `mimeType` VARCHAR(140) NULL;

-- AlterTable: notifications
ALTER TABLE `notifications`
    ADD COLUMN `gradeId` VARCHAR(191) NULL,
    ADD COLUMN `priority` ENUM('MEDIUM', 'IMPORTANT', 'HIGHEST') NOT NULL DEFAULT 'MEDIUM',
    ADD COLUMN `subjectId` VARCHAR(191) NULL;

-- AlterTable: questions
ALTER TABLE `questions`
    ADD COLUMN `moduleId` VARCHAR(191) NULL;

-- AlterTable: timetable_entries
ALTER TABLE `timetable_entries`
    ADD COLUMN `cancelReason` VARCHAR(255) NULL,
    ADD COLUMN `cancelledDate` DATE NULL,
    ADD COLUMN `rescheduledNote` VARCHAR(255) NULL,
    ADD COLUMN `status` ENUM('SCHEDULED', 'CANCELLED', 'RESCHEDULED') NOT NULL DEFAULT 'SCHEDULED';

-- AlterTable: topics
ALTER TABLE `topics`
    ADD COLUMN `moduleId` VARCHAR(191) NULL;

-- CreateTable: student_subjects
CREATE TABLE `student_subjects` (
    `id` VARCHAR(191) NOT NULL,
    `studentId` VARCHAR(191) NOT NULL,
    `gradeId` VARCHAR(191) NOT NULL,
    `subjectId` VARCHAR(191) NOT NULL,
    `isActive` BOOLEAN NOT NULL DEFAULT true,
    `registeredByUserId` VARCHAR(191) NULL,
    `registeredAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `student_subjects_studentId_isActive_idx`(`studentId`, `isActive`),
    INDEX `student_subjects_gradeId_subjectId_isActive_idx`(`gradeId`, `subjectId`, `isActive`),
    UNIQUE INDEX `student_subjects_studentId_gradeId_subjectId_key`(`studentId`, `gradeId`, `subjectId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable: learning_modules
CREATE TABLE `learning_modules` (
    `id` VARCHAR(191) NOT NULL,
    `gradeId` VARCHAR(191) NOT NULL,
    `subjectId` VARCHAR(191) NOT NULL,
    `titleEn` VARCHAR(180) NOT NULL,
    `titleTa` VARCHAR(240) NOT NULL,
    `descriptionEn` TEXT NULL,
    `descriptionTa` TEXT NULL,
    `sortOrder` INTEGER NOT NULL DEFAULT 0,
    `isActive` BOOLEAN NOT NULL DEFAULT true,
    `createdByUserId` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `learning_modules_gradeId_subjectId_sortOrder_idx`(`gradeId`, `subjectId`, `sortOrder`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable: stored_objects
CREATE TABLE `stored_objects` (
    `id` VARCHAR(191) NOT NULL,
    `driver` VARCHAR(16) NOT NULL DEFAULT 'r2',
    `bucket` VARCHAR(120) NULL,
    `storageKey` VARCHAR(512) NOT NULL,
    `originalName` VARCHAR(255) NOT NULL,
    `mimeType` VARCHAR(140) NOT NULL,
    `extension` VARCHAR(20) NOT NULL,
    `sizeBytes` BIGINT NOT NULL,
    `etag` VARCHAR(128) NULL,
    `sha256` VARCHAR(64) NULL,
    `scope` ENUM('MATERIAL', 'ASSIGNMENT_ATTACHMENT', 'ASSIGNMENT_SUBMISSION', 'QUESTION_DIAGRAM', 'AVATAR') NOT NULL,
    `uploadedByUserId` VARCHAR(191) NOT NULL,
    `gradeId` VARCHAR(191) NULL,
    `subjectId` VARCHAR(191) NULL,
    `isDeleted` BOOLEAN NOT NULL DEFAULT false,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `stored_objects_storageKey_key`(`storageKey`),
    INDEX `stored_objects_scope_gradeId_subjectId_idx`(`scope`, `gradeId`, `subjectId`),
    INDEX `stored_objects_uploadedByUserId_createdAt_idx`(`uploadedByUserId`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable: multipart_upload_sessions
CREATE TABLE `multipart_upload_sessions` (
    `id` VARCHAR(191) NOT NULL,
    `uploadId` VARCHAR(255) NOT NULL,
    `bucket` VARCHAR(120) NOT NULL,
    `storageKey` VARCHAR(512) NOT NULL,
    `originalName` VARCHAR(255) NOT NULL,
    `mimeType` VARCHAR(140) NOT NULL,
    `extension` VARCHAR(20) NOT NULL,
    `totalSizeBytes` BIGINT NOT NULL,
    `partSizeBytes` INTEGER NOT NULL,
    `totalParts` INTEGER NOT NULL,
    `completedPartsJson` JSON NULL,
    `scope` ENUM('MATERIAL', 'ASSIGNMENT_ATTACHMENT', 'ASSIGNMENT_SUBMISSION', 'QUESTION_DIAGRAM', 'AVATAR') NOT NULL,
    `status` ENUM('INITIATED', 'COMPLETED', 'ABORTED', 'FAILED') NOT NULL DEFAULT 'INITIATED',
    `initiatedByUserId` VARCHAR(191) NOT NULL,
    `gradeId` VARCHAR(191) NULL,
    `subjectId` VARCHAR(191) NULL,
    `expiresAt` DATETIME(3) NOT NULL,
    `completedAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `multipart_upload_sessions_initiatedByUserId_status_idx`(`initiatedByUserId`, `status`),
    INDEX `multipart_upload_sessions_status_expiresAt_idx`(`status`, `expiresAt`),
    UNIQUE INDEX `multipart_upload_sessions_uploadId_storageKey_key`(`uploadId`, `storageKey`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateIndex
CREATE INDEX `topics_moduleId_sortOrder_idx` ON `topics`(`moduleId`, `sortOrder`);

-- AddForeignKey
ALTER TABLE `topics` ADD CONSTRAINT `topics_moduleId_fkey` FOREIGN KEY (`moduleId`) REFERENCES `learning_modules`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `learning_materials` ADD CONSTRAINT `learning_materials_moduleId_fkey` FOREIGN KEY (`moduleId`) REFERENCES `learning_modules`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `material_files` ADD CONSTRAINT `material_files_storedObjectId_fkey` FOREIGN KEY (`storedObjectId`) REFERENCES `stored_objects`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `assignments` ADD CONSTRAINT `assignments_moduleId_fkey` FOREIGN KEY (`moduleId`) REFERENCES `learning_modules`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `assignments` ADD CONSTRAINT `assignments_attachmentObjectId_fkey` FOREIGN KEY (`attachmentObjectId`) REFERENCES `stored_objects`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `assignment_submissions` ADD CONSTRAINT `assignment_submissions_fileObjectId_fkey` FOREIGN KEY (`fileObjectId`) REFERENCES `stored_objects`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `questions` ADD CONSTRAINT `questions_moduleId_fkey` FOREIGN KEY (`moduleId`) REFERENCES `learning_modules`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `examinations` ADD CONSTRAINT `examinations_moduleId_fkey` FOREIGN KEY (`moduleId`) REFERENCES `learning_modules`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `announcements` ADD CONSTRAINT `announcements_subjectId_fkey` FOREIGN KEY (`subjectId`) REFERENCES `subjects`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `student_subjects` ADD CONSTRAINT `student_subjects_studentId_fkey` FOREIGN KEY (`studentId`) REFERENCES `students`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `student_subjects` ADD CONSTRAINT `student_subjects_gradeId_fkey` FOREIGN KEY (`gradeId`) REFERENCES `grades`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `student_subjects` ADD CONSTRAINT `student_subjects_subjectId_fkey` FOREIGN KEY (`subjectId`) REFERENCES `subjects`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `student_subjects` ADD CONSTRAINT `student_subjects_registeredByUserId_fkey` FOREIGN KEY (`registeredByUserId`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `learning_modules` ADD CONSTRAINT `learning_modules_gradeId_fkey` FOREIGN KEY (`gradeId`) REFERENCES `grades`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `learning_modules` ADD CONSTRAINT `learning_modules_subjectId_fkey` FOREIGN KEY (`subjectId`) REFERENCES `subjects`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `learning_modules` ADD CONSTRAINT `learning_modules_createdByUserId_fkey` FOREIGN KEY (`createdByUserId`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `stored_objects` ADD CONSTRAINT `stored_objects_uploadedByUserId_fkey` FOREIGN KEY (`uploadedByUserId`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `multipart_upload_sessions` ADD CONSTRAINT `multipart_upload_sessions_initiatedByUserId_fkey` FOREIGN KEY (`initiatedByUserId`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- Non-destructive backfill: enroll existing students into their current grade's grade_subjects
INSERT IGNORE INTO `student_subjects` (`id`, `studentId`, `gradeId`, `subjectId`, `isActive`, `registeredAt`, `updatedAt`)
SELECT
  CONCAT('ss_', SUBSTRING(MD5(CONCAT(s.`id`, '_', gs.`gradeId`, '_', gs.`subjectId`)), 1, 24)),
  s.`id`,
  s.`gradeId`,
  gs.`subjectId`,
  true,
  CURRENT_TIMESTAMP(3),
  CURRENT_TIMESTAMP(3)
FROM `students` s
INNER JOIN `grade_subjects` gs ON gs.`gradeId` = s.`gradeId`;
