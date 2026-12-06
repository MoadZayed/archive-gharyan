-- Phase 1 Migration (0016): Audit Log, Trusted Uploader & Structured Report Reasons
-- Strictly additive: creates `audit_log` and adds columns with safe defaults.
-- Zero destructive operations; safe for TiDB Cloud Starter & MySQL 8.

CREATE TABLE IF NOT EXISTS `audit_log` (
  `id` INT AUTO_INCREMENT NOT NULL,
  `collegeId` INT NOT NULL DEFAULT 1,
  `actorId` INT NULL,
  `action` VARCHAR(80) NOT NULL,
  `entityType` VARCHAR(50) NOT NULL,
  `entityId` VARCHAR(64) NOT NULL,
  `meta` TEXT NULL,
  `createdAt` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT `audit_log_id` PRIMARY KEY (`id`),
  CONSTRAINT `audit_log_collegeId_colleges_id_fk` FOREIGN KEY (`collegeId`) REFERENCES `colleges`(`id`) ON DELETE RESTRICT,
  CONSTRAINT `audit_log_actorId_students_id_fk` FOREIGN KEY (`actorId`) REFERENCES `students`(`id`) ON DELETE SET NULL,
  INDEX `audit_college_created_idx` (`collegeId`, `createdAt`),
  INDEX `audit_action_entity_idx` (`action`, `entityType`)
);

ALTER TABLE `students`
  ADD COLUMN IF NOT EXISTS `consecutiveApprovedUploads` INT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS `isTrustedUploader` BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE `app_settings`
  ADD COLUMN IF NOT EXISTS `trustedUploaderThreshold` INT NOT NULL DEFAULT 5;

ALTER TABLE `fileReports`
  ADD COLUMN IF NOT EXISTS `reasonCategory` ENUM('wrong_subject', 'wrong_year', 'unreadable', 'duplicate', 'inappropriate', 'other') NOT NULL DEFAULT 'other',
  ADD COLUMN IF NOT EXISTS `details` VARCHAR(500) NULL;
