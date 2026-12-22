-- Safe additive migration: Syllabus -> Unit -> Chapter -> Lesson hierarchy,
-- structured lesson sections/resources/progress/bookmarks, and relational
-- assessment coverage & question-to-lesson mappings. Zero data deletion.

ALTER TABLE `approval_policy_rules`
  MODIFY `entityType` ENUM('EXAMINATION', 'ASSIGNMENT', 'LESSON') NOT NULL;

ALTER TABLE `assessment_approval_logs`
  MODIFY `entityType` ENUM('EXAMINATION', 'ASSIGNMENT', 'LESSON') NOT NULL;

ALTER TABLE `assignments`
  ADD COLUMN `coverageType` ENUM('SINGLE_LESSON', 'MULTI_LESSON', 'CHAPTER', 'UNIT', 'SUBJECT_WIDE') NOT NULL DEFAULT 'SUBJECT_WIDE',
  ADD COLUMN `visibilityScope` ENUM('LESSON_ONLY', 'GLOBAL_ONLY', 'BOTH') NOT NULL DEFAULT 'BOTH';

ALTER TABLE `examinations`
  ADD COLUMN `coverageType` ENUM('SINGLE_LESSON', 'MULTI_LESSON', 'CHAPTER', 'UNIT', 'SUBJECT_WIDE') NOT NULL DEFAULT 'SUBJECT_WIDE',
  ADD COLUMN `visibilityScope` ENUM('LESSON_ONLY', 'GLOBAL_ONLY', 'BOTH') NOT NULL DEFAULT 'BOTH';

CREATE TABLE IF NOT EXISTS `syllabi` (
  `id` VARCHAR(191) NOT NULL,
  `gradeId` VARCHAR(191) NOT NULL,
  `subjectId` VARCHAR(191) NOT NULL,
  `versionLabel` VARCHAR(40) NOT NULL DEFAULT 'v1',
  `titleEn` VARCHAR(200) NOT NULL,
  `titleTa` VARCHAR(260) NOT NULL,
  `description` TEXT NULL,
  `isActive` BOOLEAN NOT NULL DEFAULT true,
  `archivedAt` DATETIME(3) NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` DATETIME(3) NOT NULL,
  INDEX `syllabi_gradeId_subjectId_isActive_idx`(`gradeId`, `subjectId`, `isActive`),
  PRIMARY KEY (`id`),
  CONSTRAINT `syllabi_gradeId_fkey` FOREIGN KEY (`gradeId`) REFERENCES `grades`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `syllabi_subjectId_fkey` FOREIGN KEY (`subjectId`) REFERENCES `subjects`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `syllabus_units` (
  `id` VARCHAR(191) NOT NULL,
  `syllabusId` VARCHAR(191) NOT NULL,
  `titleEn` VARCHAR(200) NOT NULL,
  `titleTa` VARCHAR(260) NOT NULL,
  `sortOrder` INT NOT NULL DEFAULT 0,
  `isActive` BOOLEAN NOT NULL DEFAULT true,
  `archivedAt` DATETIME(3) NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` DATETIME(3) NOT NULL,
  INDEX `syllabus_units_syllabusId_sortOrder_idx`(`syllabusId`, `sortOrder`),
  PRIMARY KEY (`id`),
  CONSTRAINT `syllabus_units_syllabusId_fkey` FOREIGN KEY (`syllabusId`) REFERENCES `syllabi`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `syllabus_chapters` (
  `id` VARCHAR(191) NOT NULL,
  `unitId` VARCHAR(191) NOT NULL,
  `titleEn` VARCHAR(200) NOT NULL,
  `titleTa` VARCHAR(260) NOT NULL,
  `sortOrder` INT NOT NULL DEFAULT 0,
  `isActive` BOOLEAN NOT NULL DEFAULT true,
  `archivedAt` DATETIME(3) NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` DATETIME(3) NOT NULL,
  INDEX `syllabus_chapters_unitId_sortOrder_idx`(`unitId`, `sortOrder`),
  PRIMARY KEY (`id`),
  CONSTRAINT `syllabus_chapters_unitId_fkey` FOREIGN KEY (`unitId`) REFERENCES `syllabus_units`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `lessons` (
  `id` VARCHAR(191) NOT NULL,
  `gradeId` VARCHAR(191) NOT NULL,
  `subjectId` VARCHAR(191) NOT NULL,
  `syllabusId` VARCHAR(191) NOT NULL,
  `unitId` VARCHAR(191) NOT NULL,
  `chapterId` VARCHAR(191) NOT NULL,
  `topicId` VARCHAR(191) NULL,
  `createdByUserId` VARCHAR(191) NOT NULL,
  `titleEn` VARCHAR(220) NOT NULL,
  `titleTa` VARCHAR(280) NOT NULL,
  `descriptionEn` TEXT NULL,
  `descriptionTa` TEXT NULL,
  `objectivesJson` JSON NULL,
  `outcomesJson` JSON NULL,
  `prerequisitesText` TEXT NULL,
  `estimatedMinutes` INT NOT NULL DEFAULT 30,
  `sortOrder` INT NOT NULL DEFAULT 0,
  `difficulty` ENUM('BEGINNER', 'INTERMEDIATE', 'ADVANCED') NOT NULL DEFAULT 'BEGINNER',
  `status` ENUM('DRAFT', 'SUBMITTED_FOR_REVIEW', 'CHANGES_REQUESTED', 'APPROVED', 'PUBLISHED', 'ARCHIVED') NOT NULL DEFAULT 'DRAFT',
  `isPublished` BOOLEAN NOT NULL DEFAULT false,
  `version` INT NOT NULL DEFAULT 1,
  `reviewComment` TEXT NULL,
  `reviewedByUserId` VARCHAR(191) NULL,
  `reviewedAt` DATETIME(3) NULL,
  `archivedAt` DATETIME(3) NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` DATETIME(3) NOT NULL,
  INDEX `lessons_gradeId_subjectId_isPublished_sortOrder_idx`(`gradeId`, `subjectId`, `isPublished`, `sortOrder`),
  INDEX `lessons_chapterId_sortOrder_idx`(`chapterId`, `sortOrder`),
  INDEX `lessons_unitId_sortOrder_idx`(`unitId`, `sortOrder`),
  INDEX `lessons_syllabusId_idx`(`syllabusId`),
  PRIMARY KEY (`id`),
  CONSTRAINT `lessons_gradeId_fkey` FOREIGN KEY (`gradeId`) REFERENCES `grades`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `lessons_subjectId_fkey` FOREIGN KEY (`subjectId`) REFERENCES `subjects`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `lessons_syllabusId_fkey` FOREIGN KEY (`syllabusId`) REFERENCES `syllabi`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `lessons_unitId_fkey` FOREIGN KEY (`unitId`) REFERENCES `syllabus_units`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `lessons_chapterId_fkey` FOREIGN KEY (`chapterId`) REFERENCES `syllabus_chapters`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `lessons_topicId_fkey` FOREIGN KEY (`topicId`) REFERENCES `topics`(`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `lessons_createdByUserId_fkey` FOREIGN KEY (`createdByUserId`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `lesson_sections` (
  `id` VARCHAR(191) NOT NULL,
  `lessonId` VARCHAR(191) NOT NULL,
  `sectionType` ENUM('INTRODUCTION', 'OBJECTIVES', 'EXPLANATION', 'DEFINITION', 'FORMULA', 'WORKED_EXAMPLE', 'STEP_SOLUTION', 'DIAGRAM', 'EXPERIMENT', 'OBSERVATION', 'APPLICATION', 'SUMMARY', 'PRACTICE') NOT NULL DEFAULT 'EXPLANATION',
  `title` VARCHAR(220) NOT NULL,
  `content` LONGTEXT NOT NULL,
  `mathOrScienceMetaJson` JSON NULL,
  `diagramUrl` VARCHAR(512) NULL,
  `diagramPublicId` VARCHAR(255) NULL,
  `sortOrder` INT NOT NULL DEFAULT 0,
  `isPractice` BOOLEAN NOT NULL DEFAULT false,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` DATETIME(3) NOT NULL,
  INDEX `lesson_sections_lessonId_sortOrder_idx`(`lessonId`, `sortOrder`),
  PRIMARY KEY (`id`),
  CONSTRAINT `lesson_sections_lessonId_fkey` FOREIGN KEY (`lessonId`) REFERENCES `lessons`(`id`) ON DELETE CASCADE ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `lesson_resources` (
  `id` VARCHAR(191) NOT NULL,
  `lessonId` VARCHAR(191) NOT NULL,
  `storageProvider` VARCHAR(24) NOT NULL,
  `storedObjectId` VARCHAR(191) NULL,
  `cloudinaryUrl` VARCHAR(512) NULL,
  `cloudinaryPublicId` VARCHAR(255) NULL,
  `externalUrl` VARCHAR(512) NULL,
  `fileName` VARCHAR(255) NOT NULL,
  `mimeType` VARCHAR(140) NOT NULL,
  `sizeBytes` BIGINT NULL,
  `resourceType` VARCHAR(40) NOT NULL DEFAULT 'DOCUMENT',
  `sortOrder` INT NOT NULL DEFAULT 0,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  INDEX `lesson_resources_lessonId_sortOrder_idx`(`lessonId`, `sortOrder`),
  PRIMARY KEY (`id`),
  CONSTRAINT `lesson_resources_lessonId_fkey` FOREIGN KEY (`lessonId`) REFERENCES `lessons`(`id`) ON DELETE CASCADE ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `lesson_revision_logs` (
  `id` VARCHAR(191) NOT NULL,
  `lessonId` VARCHAR(191) NOT NULL,
  `version` INT NOT NULL DEFAULT 1,
  `fromStatus` ENUM('DRAFT', 'SUBMITTED_FOR_REVIEW', 'CHANGES_REQUESTED', 'APPROVED', 'PUBLISHED', 'ARCHIVED') NULL,
  `toStatus` ENUM('DRAFT', 'SUBMITTED_FOR_REVIEW', 'CHANGES_REQUESTED', 'APPROVED', 'PUBLISHED', 'ARCHIVED') NOT NULL,
  `actorUserId` VARCHAR(191) NOT NULL,
  `actorRole` ENUM('STUDENT', 'TEACHER', 'ADMIN') NOT NULL,
  `comment` TEXT NULL,
  `snapshotJson` JSON NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  INDEX `lesson_revision_logs_lessonId_createdAt_idx`(`lessonId`, `createdAt`),
  PRIMARY KEY (`id`),
  CONSTRAINT `lesson_revision_logs_lessonId_fkey` FOREIGN KEY (`lessonId`) REFERENCES `lessons`(`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `lesson_revision_logs_actorUserId_fkey` FOREIGN KEY (`actorUserId`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `student_lesson_progress` (
  `id` VARCHAR(191) NOT NULL,
  `studentId` VARCHAR(191) NOT NULL,
  `lessonId` VARCHAR(191) NOT NULL,
  `startedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `lastSectionId` VARCHAR(191) NULL,
  `completedSectionIdsJson` JSON NULL,
  `practiceCompleted` BOOLEAN NOT NULL DEFAULT false,
  `completedAt` DATETIME(3) NULL,
  `updatedAt` DATETIME(3) NOT NULL,
  UNIQUE INDEX `student_lesson_progress_studentId_lessonId_key`(`studentId`, `lessonId`),
  INDEX `student_lesson_progress_lessonId_idx`(`lessonId`),
  PRIMARY KEY (`id`),
  CONSTRAINT `student_lesson_progress_studentId_fkey` FOREIGN KEY (`studentId`) REFERENCES `students`(`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `student_lesson_progress_lessonId_fkey` FOREIGN KEY (`lessonId`) REFERENCES `lessons`(`id`) ON DELETE CASCADE ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `lesson_bookmarks` (
  `id` VARCHAR(191) NOT NULL,
  `studentId` VARCHAR(191) NOT NULL,
  `lessonId` VARCHAR(191) NOT NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE INDEX `lesson_bookmarks_studentId_lessonId_key`(`studentId`, `lessonId`),
  PRIMARY KEY (`id`),
  CONSTRAINT `lesson_bookmarks_studentId_fkey` FOREIGN KEY (`studentId`) REFERENCES `students`(`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `lesson_bookmarks_lessonId_fkey` FOREIGN KEY (`lessonId`) REFERENCES `lessons`(`id`) ON DELETE CASCADE ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `assignment_lesson_links` (
  `assignmentId` VARCHAR(191) NOT NULL,
  `lessonId` VARCHAR(191) NOT NULL,
  INDEX `assignment_lesson_links_lessonId_idx`(`lessonId`),
  PRIMARY KEY (`assignmentId`, `lessonId`),
  CONSTRAINT `assignment_lesson_links_assignmentId_fkey` FOREIGN KEY (`assignmentId`) REFERENCES `assignments`(`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `assignment_lesson_links_lessonId_fkey` FOREIGN KEY (`lessonId`) REFERENCES `lessons`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `assignment_chapter_links` (
  `assignmentId` VARCHAR(191) NOT NULL,
  `chapterId` VARCHAR(191) NOT NULL,
  INDEX `assignment_chapter_links_chapterId_idx`(`chapterId`),
  PRIMARY KEY (`assignmentId`, `chapterId`),
  CONSTRAINT `assignment_chapter_links_assignmentId_fkey` FOREIGN KEY (`assignmentId`) REFERENCES `assignments`(`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `assignment_chapter_links_chapterId_fkey` FOREIGN KEY (`chapterId`) REFERENCES `syllabus_chapters`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `assignment_unit_links` (
  `assignmentId` VARCHAR(191) NOT NULL,
  `unitId` VARCHAR(191) NOT NULL,
  INDEX `assignment_unit_links_unitId_idx`(`unitId`),
  PRIMARY KEY (`assignmentId`, `unitId`),
  CONSTRAINT `assignment_unit_links_assignmentId_fkey` FOREIGN KEY (`assignmentId`) REFERENCES `assignments`(`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `assignment_unit_links_unitId_fkey` FOREIGN KEY (`unitId`) REFERENCES `syllabus_units`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `exam_lesson_links` (
  `examinationId` VARCHAR(191) NOT NULL,
  `lessonId` VARCHAR(191) NOT NULL,
  INDEX `exam_lesson_links_lessonId_idx`(`lessonId`),
  PRIMARY KEY (`examinationId`, `lessonId`),
  CONSTRAINT `exam_lesson_links_examinationId_fkey` FOREIGN KEY (`examinationId`) REFERENCES `examinations`(`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `exam_lesson_links_lessonId_fkey` FOREIGN KEY (`lessonId`) REFERENCES `lessons`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `exam_chapter_links` (
  `examinationId` VARCHAR(191) NOT NULL,
  `chapterId` VARCHAR(191) NOT NULL,
  INDEX `exam_chapter_links_chapterId_idx`(`chapterId`),
  PRIMARY KEY (`examinationId`, `chapterId`),
  CONSTRAINT `exam_chapter_links_examinationId_fkey` FOREIGN KEY (`examinationId`) REFERENCES `examinations`(`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `exam_chapter_links_chapterId_fkey` FOREIGN KEY (`chapterId`) REFERENCES `syllabus_chapters`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `exam_unit_links` (
  `examinationId` VARCHAR(191) NOT NULL,
  `unitId` VARCHAR(191) NOT NULL,
  INDEX `exam_unit_links_unitId_idx`(`unitId`),
  PRIMARY KEY (`examinationId`, `unitId`),
  CONSTRAINT `exam_unit_links_examinationId_fkey` FOREIGN KEY (`examinationId`) REFERENCES `examinations`(`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `exam_unit_links_unitId_fkey` FOREIGN KEY (`unitId`) REFERENCES `syllabus_units`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `question_lesson_links` (
  `id` VARCHAR(191) NOT NULL,
  `questionId` VARCHAR(191) NOT NULL,
  `lessonId` VARCHAR(191) NOT NULL,
  `topicId` VARCHAR(191) NULL,
  UNIQUE INDEX `question_lesson_links_questionId_lessonId_key`(`questionId`, `lessonId`),
  INDEX `question_lesson_links_lessonId_idx`(`lessonId`),
  INDEX `question_lesson_links_topicId_idx`(`topicId`),
  PRIMARY KEY (`id`),
  CONSTRAINT `question_lesson_links_questionId_fkey` FOREIGN KEY (`questionId`) REFERENCES `questions`(`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `question_lesson_links_lessonId_fkey` FOREIGN KEY (`lessonId`) REFERENCES `lessons`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `question_lesson_links_topicId_fkey` FOREIGN KEY (`topicId`) REFERENCES `topics`(`id`) ON DELETE SET NULL ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

INSERT IGNORE INTO `approval_policy_rules` (`id`, `entityType`, `categoryKey`, `policyMode`, `createdAt`, `updatedAt`)
VALUES ('pol_lesson_default', 'LESSON', 'LESSON', 'OPTIONAL_APPROVAL', NOW(3), NOW(3));
