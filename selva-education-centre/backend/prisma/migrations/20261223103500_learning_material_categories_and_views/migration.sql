-- Phase 3: Learning Material Categories, Resource Format, Hierarchy Links & View Tracking (Additive)

ALTER TABLE `learning_materials`
  MODIFY `category` ENUM(
    'TOPIC_LESSON',
    'NOTES',
    'FORMULA',
    'QUICK_MATH',
    'MENTAL_MATH',
    'IQ',
    'MATH_TRICK',
    'STEP_SOLUTION',
    'PRACTICE',
    'DIAGRAM',
    'PRACTICAL',
    'MODEL_PAPER',
    'VIDEO_LESSON',
    'LESSON',
    'IMPORTANT_NOTES',
    'OTHER'
  ) NOT NULL;

ALTER TABLE `learning_materials`
  ADD COLUMN `unitId` VARCHAR(191) NULL,
  ADD COLUMN `chapterId` VARCHAR(191) NULL,
  ADD COLUMN `lessonId` VARCHAR(191) NULL,
  ADD COLUMN `customCategoryName` VARCHAR(100) NULL,
  ADD COLUMN `resourceFormat` ENUM('VIDEO', 'FILE', 'WRITTEN') NULL,
  ADD COLUMN `marks` DECIMAL(6, 2) NULL,
  ADD COLUMN `publishedByUserId` VARCHAR(191) NULL;

CREATE INDEX `learning_materials_unitId_idx` ON `learning_materials`(`unitId`);
CREATE INDEX `learning_materials_chapterId_idx` ON `learning_materials`(`chapterId`);
CREATE INDEX `learning_materials_lessonId_idx` ON `learning_materials`(`lessonId`);
CREATE INDEX `learning_materials_publishedByUserId_idx` ON `learning_materials`(`publishedByUserId`);

ALTER TABLE `learning_materials`
  ADD CONSTRAINT `learning_materials_unitId_fkey`
    FOREIGN KEY (`unitId`) REFERENCES `syllabus_units`(`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT `learning_materials_chapterId_fkey`
    FOREIGN KEY (`chapterId`) REFERENCES `syllabus_chapters`(`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT `learning_materials_lessonId_fkey`
    FOREIGN KEY (`lessonId`) REFERENCES `lessons`(`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT `learning_materials_publishedByUserId_fkey`
    FOREIGN KEY (`publishedByUserId`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE IF NOT EXISTS `learning_material_views` (
  `id` VARCHAR(191) NOT NULL,
  `studentId` VARCHAR(191) NOT NULL,
  `materialId` VARCHAR(191) NOT NULL,
  `firstViewedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `lastViewedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `viewCount` INTEGER NOT NULL DEFAULT 1,
  `completedAt` DATETIME(3) NULL,

  PRIMARY KEY (`id`),
  UNIQUE INDEX `learning_material_views_studentId_materialId_key`(`studentId`, `materialId`),
  INDEX `learning_material_views_materialId_idx`(`materialId`),
  CONSTRAINT `learning_material_views_studentId_fkey`
    FOREIGN KEY (`studentId`) REFERENCES `students`(`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `learning_material_views_materialId_fkey`
    FOREIGN KEY (`materialId`) REFERENCES `learning_materials`(`id`) ON DELETE CASCADE ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
