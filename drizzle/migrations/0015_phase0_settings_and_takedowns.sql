-- Phase 0 Migration (0015): Past-Exams-Only Settings & Takedown Requests
-- Strictly additive: creates `app_settings` and `takedown_requests` with safe defaults.
-- Zero destructive operations; safe to run on TiDB Cloud Starter & MySQL 8.

CREATE TABLE IF NOT EXISTS `app_settings` (
  `id` INT AUTO_INCREMENT NOT NULL,
  `collegeId` INT NOT NULL DEFAULT 1,
  `currentAcademicYear` VARCHAR(20) NOT NULL DEFAULT '2025-2026',
  `currentTerm` VARCHAR(50) NOT NULL DEFAULT 'Spring',
  `allowCurrentTermExams` BOOLEAN NOT NULL DEFAULT FALSE,
  `updatedBy` VARCHAR(64) NULL,
  `createdAt` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updatedAt` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT `app_settings_id` PRIMARY KEY (`id`),
  CONSTRAINT `app_settings_college_uq` UNIQUE (`collegeId`),
  CONSTRAINT `app_settings_collegeId_colleges_id_fk` FOREIGN KEY (`collegeId`) REFERENCES `colleges`(`id`) ON DELETE RESTRICT
);

INSERT IGNORE INTO `app_settings` (`collegeId`, `currentAcademicYear`, `currentTerm`, `allowCurrentTermExams`)
VALUES (1, '2025-2026', 'Spring', FALSE);

CREATE TABLE IF NOT EXISTS `takedown_requests` (
  `id` INT AUTO_INCREMENT NOT NULL,
  `collegeId` INT NOT NULL DEFAULT 1,
  `requesterName` VARCHAR(150) NOT NULL,
  `requesterRole` ENUM('professor', 'administration', 'rights_holder', 'student', 'other') NOT NULL,
  `targetReference` VARCHAR(500) NOT NULL,
  `fileId` INT NULL,
  `reason` TEXT NOT NULL,
  `contactInfo` VARCHAR(255) NOT NULL,
  `status` ENUM('new', 'in_progress', 'resolved') NOT NULL DEFAULT 'new',
  `adminNotes` VARCHAR(1000) NULL,
  `resolvedBy` VARCHAR(64) NULL,
  `resolvedAt` TIMESTAMP NULL,
  `createdAt` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updatedAt` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT `takedown_requests_id` PRIMARY KEY (`id`),
  CONSTRAINT `takedown_requests_collegeId_colleges_id_fk` FOREIGN KEY (`collegeId`) REFERENCES `colleges`(`id`) ON DELETE RESTRICT,
  CONSTRAINT `takedown_requests_fileId_academicFiles_id_fk` FOREIGN KEY (`fileId`) REFERENCES `academicFiles`(`id`) ON DELETE SET NULL,
  INDEX `takedown_college_status_created_idx` (`collegeId`, `status`, `createdAt`),
  INDEX `takedown_file_id_idx` (`fileId`)
);
