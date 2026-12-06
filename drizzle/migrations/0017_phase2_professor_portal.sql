-- Phase 2 Migration (0017): One-Way Professor Portal (`بوابة الأستاذ`)
-- Strictly additive: adds columns to `academicFiles` with safe defaults, and creates
-- `professor_subjects` and `file_downloads` tables. Zero destructive changes.

ALTER TABLE `academicFiles`
  ADD COLUMN IF NOT EXISTS `kind` ENUM('file', 'video') NOT NULL DEFAULT 'file',
  ADD COLUMN IF NOT EXISTS `youtubeId` VARCHAR(16) NULL,
  ADD COLUMN IF NOT EXISTS `professorNote` VARCHAR(500) NULL,
  ADD COLUMN IF NOT EXISTS `professorNoteVersion` INT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS `uploaderRole` ENUM('student', 'professor', 'moderator', 'admin') NOT NULL DEFAULT 'student';

CREATE TABLE IF NOT EXISTS `professor_subjects` (
  `id` INT AUTO_INCREMENT NOT NULL,
  `collegeId` INT NOT NULL DEFAULT 1,
  `professorId` INT NOT NULL,
  `subjectId` VARCHAR(255) NOT NULL,
  `createdAt` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT `professor_subjects_id` PRIMARY KEY (`id`),
  CONSTRAINT `professor_subjects_uq` UNIQUE (`collegeId`, `professorId`, `subjectId`),
  CONSTRAINT `professor_subjects_collegeId_colleges_id_fk` FOREIGN KEY (`collegeId`) REFERENCES `colleges`(`id`) ON DELETE RESTRICT,
  CONSTRAINT `professor_subjects_professorId_students_id_fk` FOREIGN KEY (`professorId`) REFERENCES `students`(`id`) ON DELETE CASCADE,
  INDEX `professor_subjects_prof_idx` (`professorId`)
);

CREATE TABLE IF NOT EXISTS `file_downloads` (
  `id` INT AUTO_INCREMENT NOT NULL,
  `userId` INT NOT NULL,
  `fileId` INT NOT NULL,
  `firstAt` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `lastAt` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `seenNoteVersion` INT NOT NULL DEFAULT 0,
  CONSTRAINT `file_downloads_id` PRIMARY KEY (`id`),
  CONSTRAINT `file_downloads_user_file_uq` UNIQUE (`userId`, `fileId`),
  CONSTRAINT `file_downloads_userId_students_id_fk` FOREIGN KEY (`userId`) REFERENCES `students`(`id`) ON DELETE CASCADE,
  CONSTRAINT `file_downloads_fileId_academicFiles_id_fk` FOREIGN KEY (`fileId`) REFERENCES `academicFiles`(`id`) ON DELETE CASCADE,
  INDEX `file_downloads_file_idx` (`fileId`)
);
