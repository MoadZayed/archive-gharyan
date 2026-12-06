-- ============================================================================
-- Migration 0010 (Phase 1 & 2 — EXPAND & BACKFILL): Multi-College Foundation
-- Strategy: Expand -> Migrate -> Contract (Non-destructive, Zero data loss)
--
-- Prerequisites before running on production (TiDB Cloud Starter):
--   1. Take a full encrypted backup: `node --env-file=.env scripts/backup-db.mjs`
--   2. Test restore on a staging/test database first.
--   3. Do NOT drop the legacy `students.studentID` UNIQUE index in this step.
-- ============================================================================

-- 1. Create `colleges` master table
CREATE TABLE IF NOT EXISTS `colleges` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `slug` VARCHAR(64) NOT NULL UNIQUE,
  `code` VARCHAR(32) NOT NULL UNIQUE,
  `nameAr` VARCHAR(255) NOT NULL,
  `nameEn` VARCHAR(255) NULL,
  `isActive` BOOLEAN NOT NULL DEFAULT TRUE,
  `createdAt` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updatedAt` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 2. Seed foundational college (Faculty of Information Technology - Gharyan)
INSERT IGNORE INTO `colleges` (`id`, `slug`, `code`, `nameAr`, `nameEn`, `isActive`)
VALUES (
  1,
  'it-gharyan',
  'IT-GHARYAN',
  'كلية تقنية المعلومات - غريان',
  'Faculty of Information Technology - Gharyan',
  TRUE
);

-- 3. Expand existing tables with `collegeId` defaulting to 1 (IT Gharyan)
ALTER TABLE `students`
  ADD COLUMN IF NOT EXISTS `collegeId` INT NOT NULL DEFAULT 1;

ALTER TABLE `academicFiles`
  ADD COLUMN IF NOT EXISTS `collegeId` INT NOT NULL DEFAULT 1;

ALTER TABLE `userCourses`
  ADD COLUMN IF NOT EXISTS `collegeId` INT NOT NULL DEFAULT 1;

ALTER TABLE `studentCourses`
  ADD COLUMN IF NOT EXISTS `collegeId` INT NOT NULL DEFAULT 1;

ALTER TABLE `semesters`
  ADD COLUMN IF NOT EXISTS `collegeId` INT NOT NULL DEFAULT 1;

ALTER TABLE `announcements`
  ADD COLUMN IF NOT EXISTS `collegeId` INT NOT NULL DEFAULT 1;

ALTER TABLE `professorInviteCodes`
  ADD COLUMN IF NOT EXISTS `collegeId` INT NOT NULL DEFAULT 1;

-- 4. Backfill verification (defensive — ensure no NULL or 0 values exist)
UPDATE `students` SET `collegeId` = 1 WHERE `collegeId` IS NULL OR `collegeId` = 0;
UPDATE `academicFiles` SET `collegeId` = 1 WHERE `collegeId` IS NULL OR `collegeId` = 0;
UPDATE `userCourses` SET `collegeId` = 1 WHERE `collegeId` IS NULL OR `collegeId` = 0;
UPDATE `studentCourses` SET `collegeId` = 1 WHERE `collegeId` IS NULL OR `collegeId` = 0;
UPDATE `semesters` SET `collegeId` = 1 WHERE `collegeId` IS NULL OR `collegeId` = 0;
UPDATE `announcements` SET `collegeId` = 1 WHERE `collegeId` IS NULL OR `collegeId` = 0;
UPDATE `professorInviteCodes` SET `collegeId` = 1 WHERE `collegeId` IS NULL OR `collegeId` = 0;

-- 5. Add composite unique index `(collegeId, studentID)` alongside existing constraint
--    (keeps legacy queries safe while preparing for multi-college student IDs)
CREATE UNIQUE INDEX `college_student_id_uq` ON `students` (`collegeId`, `studentID`);

-- 6. Add performance indexes scoped by `collegeId`
CREATE INDEX `college_reg_status_idx` ON `students` (`collegeId`, `registrationStatus`, `deletedAt`);
CREATE INDEX `college_status_visibility_idx` ON `academicFiles` (`collegeId`, `status`, `visibility`, `deletedAt`);
CREATE INDEX `college_search_idx` ON `academicFiles` (`collegeId`, `subject`, `year`, `fileType`);
CREATE INDEX `user_courses_college_student_idx` ON `userCourses` (`collegeId`, `studentID`);
CREATE INDEX `semesters_college_active_idx` ON `semesters` (`collegeId`, `isActive`);
CREATE INDEX `announcements_college_active_idx` ON `announcements` (`collegeId`, `isActive`);
CREATE INDEX `invite_codes_college_status_idx` ON `professorInviteCodes` (`collegeId`, `status`);

-- 7. Add Foreign Keys referencing `colleges(id)` (ON DELETE RESTRICT protects college data)
ALTER TABLE `students`
  ADD CONSTRAINT `fk_students_college` FOREIGN KEY (`collegeId`) REFERENCES `colleges`(`id`) ON DELETE RESTRICT;

ALTER TABLE `academicFiles`
  ADD CONSTRAINT `fk_academic_files_college` FOREIGN KEY (`collegeId`) REFERENCES `colleges`(`id`) ON DELETE RESTRICT;

ALTER TABLE `userCourses`
  ADD CONSTRAINT `fk_user_courses_college` FOREIGN KEY (`collegeId`) REFERENCES `colleges`(`id`) ON DELETE RESTRICT;

ALTER TABLE `studentCourses`
  ADD CONSTRAINT `fk_student_courses_college` FOREIGN KEY (`collegeId`) REFERENCES `colleges`(`id`) ON DELETE RESTRICT;

ALTER TABLE `semesters`
  ADD CONSTRAINT `fk_semesters_college` FOREIGN KEY (`collegeId`) REFERENCES `colleges`(`id`) ON DELETE RESTRICT;

ALTER TABLE `announcements`
  ADD CONSTRAINT `fk_announcements_college` FOREIGN KEY (`collegeId`) REFERENCES `colleges`(`id`) ON DELETE RESTRICT;

ALTER TABLE `professorInviteCodes`
  ADD CONSTRAINT `fk_invite_codes_college` FOREIGN KEY (`collegeId`) REFERENCES `colleges`(`id`) ON DELETE RESTRICT;
