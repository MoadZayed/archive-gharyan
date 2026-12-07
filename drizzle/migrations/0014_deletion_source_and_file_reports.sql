-- ============================================================================
-- Migration 0014: Additive Soft-Delete Provenance & Deduplicated File Reports
-- Compatibility: MySQL 8.0+ / TiDB Cloud Starter (Non-destructive, Additive)
--
-- Purpose:
--   1. Record who soft-deleted an academic file (`deletedBy`, `deletedByRole`,
--      `deletionReason`) so professors/students cannot restore files hidden by
--      administrators or moderators, and non-admins cannot restore legacy rows
--      with unknown deletion provenance (`deletedByRole IS NULL`).
--   2. Create `fileReports` with a unique `(fileId, studentId)` constraint so
--      a single user cannot flood `academicFiles.reportsCount` to censor files.
--
-- Safe Rollback (only if no application instance is reading these columns/table):
--   DROP TABLE IF EXISTS `fileReports`;
--   ALTER TABLE `academicFiles`
--     DROP FOREIGN KEY `academicFiles_deletedBy_fk`,
--     DROP COLUMN `deletionReason`,
--     DROP COLUMN `deletedByRole`,
--     DROP COLUMN `deletedBy`;
-- ============================================================================

ALTER TABLE `academicFiles`
  ADD COLUMN `deletedBy` INT NULL,
  ADD COLUMN `deletedByRole` ENUM('student', 'professor', 'moderator', 'admin') NULL,
  ADD COLUMN `deletionReason` VARCHAR(500) NULL;

ALTER TABLE `academicFiles`
  ADD CONSTRAINT `academicFiles_deletedBy_fk`
    FOREIGN KEY (`deletedBy`) REFERENCES `students`(`id`) ON DELETE SET NULL;

CREATE TABLE IF NOT EXISTS `fileReports` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `fileId` INT NOT NULL,
  `studentId` INT NOT NULL,
  `reason` VARCHAR(500) NULL,
  `createdAt` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY `file_student_report_uq` (`fileId`, `studentId`),
  KEY `file_reports_file_idx` (`fileId`),
  CONSTRAINT `fileReports_fileId_fk`
    FOREIGN KEY (`fileId`) REFERENCES `academicFiles`(`id`) ON DELETE CASCADE,
  CONSTRAINT `fileReports_studentId_fk`
    FOREIGN KEY (`studentId`) REFERENCES `students`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
