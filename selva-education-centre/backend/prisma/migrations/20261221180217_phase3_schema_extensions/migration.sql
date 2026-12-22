-- AlterTable
ALTER TABLE `assignment_submissions` MODIFY `status` ENUM('PENDING', 'SUBMITTED', 'GRADED', 'LATE', 'REVIEWED') NOT NULL DEFAULT 'SUBMITTED';

-- AlterTable
ALTER TABLE `device_tokens` ADD COLUMN `deviceName` VARCHAR(120) NULL,
    ADD COLUMN `lastSeenAt` DATETIME(3) NULL;

-- AlterTable
ALTER TABLE `exam_attempts` ADD COLUMN `optionOrderJson` JSON NULL,
    ADD COLUMN `questionOrderJson` JSON NULL;

-- AlterTable
ALTER TABLE `examinations` ADD COLUMN `academicTermId` VARCHAR(191) NULL,
    ADD COLUMN `answerReviewPolicy` ENUM('NEVER', 'AFTER_SUBMIT', 'AFTER_EXAM_CLOSES', 'AFTER_TEACHER_RELEASE') NOT NULL DEFAULT 'AFTER_SUBMIT',
    ADD COLUMN `randomizeOptions` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `randomizeQuestions` BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE `fee_records` ADD COLUMN `academicTermId` VARCHAR(191) NULL,
    ADD COLUMN `feeCategoryId` VARCHAR(191) NULL;

-- AlterTable
ALTER TABLE `questions` ADD COLUMN `answerVerified` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `correctAnswerState` ENUM('VERIFIED', 'SUGGESTED', 'MISSING', 'UNVERIFIED') NOT NULL DEFAULT 'MISSING',
    ADD COLUMN `extractionConfidence` DECIMAL(5, 2) NULL,
    ADD COLUMN `extractionMethod` ENUM('PDF_TEXT', 'DOCX', 'DOC_CONVERT', 'OCR', 'MANUAL', 'AI_SUGGESTED') NULL,
    ADD COLUMN `fingerprint` VARCHAR(64) NULL,
    ADD COLUMN `qualityFlagsJson` JSON NULL,
    ADD COLUMN `reviewStatus` ENUM('DRAFT', 'NEEDS_REVIEW', 'APPROVED', 'REJECTED') NOT NULL DEFAULT 'DRAFT',
    ADD COLUMN `sourceDocumentId` VARCHAR(191) NULL,
    ADD COLUMN `sourcePage` INTEGER NULL,
    MODIFY `questionType` ENUM('MCQ', 'MULTI_SELECT', 'SHORT_ANSWER') NOT NULL;

-- CreateTable
CREATE TABLE `academic_years` (
    `id` VARCHAR(191) NOT NULL,
    `name` VARCHAR(20) NOT NULL,
    `startDate` DATE NOT NULL,
    `endDate` DATE NOT NULL,
    `isCurrent` BOOLEAN NOT NULL DEFAULT false,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `academic_years_name_key`(`name`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `academic_terms` (
    `id` VARCHAR(191) NOT NULL,
    `academicYearId` VARCHAR(191) NOT NULL,
    `name` VARCHAR(40) NOT NULL,
    `startDate` DATE NOT NULL,
    `endDate` DATE NOT NULL,

    UNIQUE INDEX `academic_terms_academicYearId_name_key`(`academicYearId`, `name`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `fee_categories` (
    `id` VARCHAR(191) NOT NULL,
    `code` VARCHAR(40) NOT NULL,
    `nameEn` VARCHAR(120) NOT NULL,
    `nameTa` VARCHAR(160) NOT NULL,
    `defaultAmount` DECIMAL(10, 2) NOT NULL,
    `isActive` BOOLEAN NOT NULL DEFAULT true,

    UNIQUE INDEX `fee_categories_code_key`(`code`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `fee_payments` (
    `id` VARCHAR(191) NOT NULL,
    `feeRecordId` VARCHAR(191) NOT NULL,
    `amount` DECIMAL(10, 2) NOT NULL,
    `paidOn` DATE NOT NULL,
    `method` ENUM('CASH', 'BANK_TRANSFER', 'CHEQUE') NOT NULL DEFAULT 'CASH',
    `referenceNo` VARCHAR(80) NULL,
    `receiptNumber` VARCHAR(40) NOT NULL,
    `recordedByAdminId` VARCHAR(191) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `fee_payments_receiptNumber_key`(`receiptNumber`),
    INDEX `fee_payments_feeRecordId_paidOn_idx`(`feeRecordId`, `paidOn`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `notification_preferences` (
    `userId` VARCHAR(191) NOT NULL,
    `announcements` BOOLEAN NOT NULL DEFAULT true,
    `materials` BOOLEAN NOT NULL DEFAULT true,
    `exams` BOOLEAN NOT NULL DEFAULT true,
    `assignments` BOOLEAN NOT NULL DEFAULT true,
    `results` BOOLEAN NOT NULL DEFAULT true,
    `timetable` BOOLEAN NOT NULL DEFAULT true,
    `attendance` BOOLEAN NOT NULL DEFAULT true,
    `pushEnabled` BOOLEAN NOT NULL DEFAULT true,

    PRIMARY KEY (`userId`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `assignment_recipients` (
    `assignmentId` VARCHAR(191) NOT NULL,
    `studentId` VARCHAR(191) NOT NULL,

    PRIMARY KEY (`assignmentId`, `studentId`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `attendance_corrections` (
    `id` VARCHAR(191) NOT NULL,
    `attendanceRecordId` VARCHAR(191) NOT NULL,
    `oldStatus` ENUM('PRESENT', 'ABSENT', 'LATE', 'EXCUSED') NOT NULL,
    `newStatus` ENUM('PRESENT', 'ABSENT', 'LATE', 'EXCUSED') NOT NULL,
    `reason` VARCHAR(255) NOT NULL,
    `correctedByUserId` VARCHAR(191) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `attendance_corrections_attendanceRecordId_createdAt_idx`(`attendanceRecordId`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `imported_documents` (
    `id` VARCHAR(191) NOT NULL,
    `uploadedByUserId` VARCHAR(191) NOT NULL,
    `gradeId` VARCHAR(191) NOT NULL,
    `subjectId` VARCHAR(191) NOT NULL,
    `topicId` VARCHAR(191) NULL,
    `documentType` VARCHAR(60) NOT NULL,
    `originalName` VARCHAR(255) NOT NULL,
    `storageKey` VARCHAR(255) NOT NULL,
    `mimeType` VARCHAR(120) NOT NULL,
    `sizeBytes` INTEGER NOT NULL,
    `pageCount` INTEGER NULL,
    `sha256` VARCHAR(64) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `imported_documents_gradeId_subjectId_createdAt_idx`(`gradeId`, `subjectId`, `createdAt`),
    INDEX `imported_documents_sha256_idx`(`sha256`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `document_processing_jobs` (
    `id` VARCHAR(191) NOT NULL,
    `documentId` VARCHAR(191) NOT NULL,
    `mode` ENUM('EXTRACT_EXISTING', 'TEACHER_ASSISTED', 'AI_SUGGESTED') NOT NULL DEFAULT 'EXTRACT_EXISTING',
    `status` ENUM('QUEUED', 'PROCESSING', 'COMPLETED', 'FAILED', 'PARTIAL') NOT NULL DEFAULT 'QUEUED',
    `progress` INTEGER NOT NULL DEFAULT 0,
    `extractionMethod` ENUM('PDF_TEXT', 'DOCX', 'DOC_CONVERT', 'OCR', 'MANUAL', 'AI_SUGGESTED') NULL,
    `attemptCount` INTEGER NOT NULL DEFAULT 0,
    `errorMessage` TEXT NULL,
    `startedAt` DATETIME(3) NULL,
    `finishedAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `document_processing_jobs_status_createdAt_idx`(`status`, `createdAt`),
    INDEX `document_processing_jobs_documentId_idx`(`documentId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `question_options` (
    `id` VARCHAR(191) NOT NULL,
    `questionId` VARCHAR(191) NOT NULL,
    `key` VARCHAR(8) NOT NULL,
    `textEn` TEXT NOT NULL,
    `textTa` TEXT NULL,
    `isCorrect` BOOLEAN NOT NULL DEFAULT false,
    `sortOrder` INTEGER NOT NULL DEFAULT 0,

    INDEX `question_options_questionId_sortOrder_idx`(`questionId`, `sortOrder`),
    UNIQUE INDEX `question_options_questionId_key_key`(`questionId`, `key`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `question_review_logs` (
    `id` VARCHAR(191) NOT NULL,
    `questionId` VARCHAR(191) NOT NULL,
    `actorUserId` VARCHAR(191) NOT NULL,
    `action` ENUM('EDIT', 'APPROVE', 'REJECT', 'ANSWER_CHANGED', 'MARK_UNVERIFIED', 'MERGE_DUPLICATE') NOT NULL,
    `changesJson` JSON NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `question_review_logs_questionId_createdAt_idx`(`questionId`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateIndex
CREATE INDEX `questions_reviewStatus_answerVerified_idx` ON `questions`(`reviewStatus`, `answerVerified`);

-- CreateIndex
CREATE INDEX `questions_fingerprint_idx` ON `questions`(`fingerprint`);

-- AddForeignKey
ALTER TABLE `questions` ADD CONSTRAINT `questions_sourceDocumentId_fkey` FOREIGN KEY (`sourceDocumentId`) REFERENCES `imported_documents`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `examinations` ADD CONSTRAINT `examinations_academicTermId_fkey` FOREIGN KEY (`academicTermId`) REFERENCES `academic_terms`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `fee_records` ADD CONSTRAINT `fee_records_feeCategoryId_fkey` FOREIGN KEY (`feeCategoryId`) REFERENCES `fee_categories`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `fee_records` ADD CONSTRAINT `fee_records_academicTermId_fkey` FOREIGN KEY (`academicTermId`) REFERENCES `academic_terms`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `academic_terms` ADD CONSTRAINT `academic_terms_academicYearId_fkey` FOREIGN KEY (`academicYearId`) REFERENCES `academic_years`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `fee_payments` ADD CONSTRAINT `fee_payments_feeRecordId_fkey` FOREIGN KEY (`feeRecordId`) REFERENCES `fee_records`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `fee_payments` ADD CONSTRAINT `fee_payments_recordedByAdminId_fkey` FOREIGN KEY (`recordedByAdminId`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `notification_preferences` ADD CONSTRAINT `notification_preferences_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `assignment_recipients` ADD CONSTRAINT `assignment_recipients_assignmentId_fkey` FOREIGN KEY (`assignmentId`) REFERENCES `assignments`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `assignment_recipients` ADD CONSTRAINT `assignment_recipients_studentId_fkey` FOREIGN KEY (`studentId`) REFERENCES `students`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `attendance_corrections` ADD CONSTRAINT `attendance_corrections_attendanceRecordId_fkey` FOREIGN KEY (`attendanceRecordId`) REFERENCES `attendance_records`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `attendance_corrections` ADD CONSTRAINT `attendance_corrections_correctedByUserId_fkey` FOREIGN KEY (`correctedByUserId`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `imported_documents` ADD CONSTRAINT `imported_documents_uploadedByUserId_fkey` FOREIGN KEY (`uploadedByUserId`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `imported_documents` ADD CONSTRAINT `imported_documents_gradeId_fkey` FOREIGN KEY (`gradeId`) REFERENCES `grades`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `imported_documents` ADD CONSTRAINT `imported_documents_subjectId_fkey` FOREIGN KEY (`subjectId`) REFERENCES `subjects`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `imported_documents` ADD CONSTRAINT `imported_documents_topicId_fkey` FOREIGN KEY (`topicId`) REFERENCES `topics`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `document_processing_jobs` ADD CONSTRAINT `document_processing_jobs_documentId_fkey` FOREIGN KEY (`documentId`) REFERENCES `imported_documents`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `question_options` ADD CONSTRAINT `question_options_questionId_fkey` FOREIGN KEY (`questionId`) REFERENCES `questions`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `question_review_logs` ADD CONSTRAINT `question_review_logs_questionId_fkey` FOREIGN KEY (`questionId`) REFERENCES `questions`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `question_review_logs` ADD CONSTRAINT `question_review_logs_actorUserId_fkey` FOREIGN KEY (`actorUserId`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
