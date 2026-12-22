-- Additive MySQL 8 migration: Cloudinary user profile avatar columns
-- Non-destructive: preserves all existing user rows and legacy avatarKey.

ALTER TABLE `users`
  ADD COLUMN `profileImageUrl` VARCHAR(512) NULL,
  ADD COLUMN `profileImagePublicId` VARCHAR(255) NULL;
