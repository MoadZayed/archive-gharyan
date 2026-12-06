-- Phase 3: Student Library (`مكتبتي`) — Additive Only Migration
-- Reuses existing `userCourses` and `studentCourses` tables without creating duplicate course tables.
-- Adds `students.dataSaverEnabled`, `file_views` ("تابع من حيث توقفت" & "جديد"), and `file_reviews` ("راجعتها" progress).

ALTER TABLE `students`
  ADD COLUMN `dataSaverEnabled` BOOLEAN NOT NULL DEFAULT FALSE;

CREATE TABLE IF NOT EXISTS `file_views` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `collegeId` INT NOT NULL DEFAULT 1,
  `userId` INT NOT NULL,
  `fileId` INT NOT NULL,
  `firstOpenedAt` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `lastOpenedAt` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `openCount` INT NOT NULL DEFAULT 1,
  UNIQUE INDEX `file_views_user_file_uq` (`userId`, `fileId`),
  INDEX `file_views_user_last_idx` (`userId`, `lastOpenedAt`),
  CONSTRAINT `fk_file_views_college` FOREIGN KEY (`collegeId`) REFERENCES `colleges`(`id`) ON DELETE RESTRICT,
  CONSTRAINT `fk_file_views_user` FOREIGN KEY (`userId`) REFERENCES `students`(`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_file_views_file` FOREIGN KEY (`fileId`) REFERENCES `academicFiles`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `file_reviews` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `collegeId` INT NOT NULL DEFAULT 1,
  `userId` INT NOT NULL,
  `fileId` INT NOT NULL,
  `reviewedAt` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE INDEX `file_reviews_user_file_uq` (`userId`, `fileId`),
  INDEX `file_reviews_user_idx` (`userId`),
  CONSTRAINT `fk_file_reviews_college` FOREIGN KEY (`collegeId`) REFERENCES `colleges`(`id`) ON DELETE RESTRICT,
  CONSTRAINT `fk_file_reviews_user` FOREIGN KEY (`userId`) REFERENCES `students`(`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_file_reviews_file` FOREIGN KEY (`fileId`) REFERENCES `academicFiles`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
