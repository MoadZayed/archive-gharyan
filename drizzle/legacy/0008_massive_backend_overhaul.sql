-- Migration: 0008_massive_backend_overhaul
-- Phase 1 and Phase 6 modifications

-- 1. Updates to students table
ALTER TABLE `students` MODIFY COLUMN `studentID` varchar(50) NOT NULL;
ALTER TABLE `students` MODIFY COLUMN `passwordHash` varchar(255) NOT NULL DEFAULT '';
-- (Email was made NOT NULL in 0007, now we add UNIQUE constraint if it doesn't exist, though we declared unique)
ALTER TABLE `students` ADD UNIQUE INDEX `email_unique` (`email`);
-- Note: If email unique index exists, this might fail, so we ignore if so, or drizzle will handle it if we use it, but since we are manual, I will drop the old nullable email if any, but 0007 handled NOT NULL. 

-- 2. Updates to academicFiles table
ALTER TABLE `academicFiles` ADD COLUMN `title` varchar(255);
ALTER TABLE `academicFiles` ADD COLUMN `abstract` text;
ALTER TABLE `academicFiles` ADD COLUMN `keywords` text;
ALTER TABLE `academicFiles` ADD COLUMN `language` varchar(50);
ALTER TABLE `academicFiles` ADD COLUMN `pages` int;
ALTER TABLE `academicFiles` ADD COLUMN `extractedText` text;
ALTER TABLE `academicFiles` ADD COLUMN `citationCount` int NOT NULL DEFAULT 0;
ALTER TABLE `academicFiles` ADD COLUMN `version` int NOT NULL DEFAULT 1;
ALTER TABLE `academicFiles` ADD COLUMN `parentFileId` int;
ALTER TABLE `academicFiles` ADD COLUMN `visibility` enum('public','unlisted','private') NOT NULL DEFAULT 'public';
ALTER TABLE `academicFiles` ADD COLUMN `aiProcessedAt` timestamp NULL DEFAULT NULL;

CREATE INDEX `status_idx` ON `academicFiles` (`status`);
CREATE INDEX `createdAt_idx` ON `academicFiles` (`createdAt`);

-- 3. Drop old notifications and recreate
DROP TABLE IF EXISTS `notifications`;
CREATE TABLE `notifications` (
  `id` int AUTO_INCREMENT NOT NULL,
  `studentId` int NOT NULL,
  `type` enum('system','file_approved','file_rejected','mention','new_follower','review_reply') NOT NULL DEFAULT 'system',
  `title` varchar(255) NOT NULL,
  `body` text NOT NULL,
  `data` text,
  `isRead` boolean NOT NULL DEFAULT false,
  `createdAt` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT `notifications_id` PRIMARY KEY(`id`)
);
ALTER TABLE `notifications` ADD CONSTRAINT `notifications_studentId_students_id_fk` FOREIGN KEY (`studentId`) REFERENCES `students`(`id`) ON DELETE cascade ON UPDATE no action;
CREATE INDEX `studentId_idx` ON `notifications` (`studentId`);
CREATE INDEX `isRead_idx` ON `notifications` (`isRead`);

-- 4. Create collections table
CREATE TABLE `collections` (
  `id` int AUTO_INCREMENT NOT NULL,
  `studentId` int NOT NULL,
  `name` varchar(255) NOT NULL,
  `description` text,
  `isPublic` boolean NOT NULL DEFAULT false,
  `createdAt` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT `collections_id` PRIMARY KEY(`id`)
);
ALTER TABLE `collections` ADD CONSTRAINT `collections_studentId_students_id_fk` FOREIGN KEY (`studentId`) REFERENCES `students`(`id`) ON DELETE cascade ON UPDATE no action;

-- 5. Create collectionItems table
CREATE TABLE `collectionItems` (
  `id` int AUTO_INCREMENT NOT NULL,
  `collectionId` int NOT NULL,
  `fileId` int NOT NULL,
  `addedAt` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT `collectionItems_id` PRIMARY KEY(`id`)
);
ALTER TABLE `collectionItems` ADD CONSTRAINT `collectionItems_collectionId_collections_id_fk` FOREIGN KEY (`collectionId`) REFERENCES `collections`(`id`) ON DELETE cascade ON UPDATE no action;
ALTER TABLE `collectionItems` ADD CONSTRAINT `collectionItems_fileId_academicFiles_id_fk` FOREIGN KEY (`fileId`) REFERENCES `academicFiles`(`id`) ON DELETE cascade ON UPDATE no action;

-- 6. Create reviews table
CREATE TABLE `reviews` (
  `id` int AUTO_INCREMENT NOT NULL,
  `fileId` int NOT NULL,
  `studentId` int NOT NULL,
  `rating` int NOT NULL,
  `comment` text,
  `createdAt` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT `reviews_id` PRIMARY KEY(`id`)
);
ALTER TABLE `reviews` ADD CONSTRAINT `reviews_fileId_academicFiles_id_fk` FOREIGN KEY (`fileId`) REFERENCES `academicFiles`(`id`) ON DELETE cascade ON UPDATE no action;
ALTER TABLE `reviews` ADD CONSTRAINT `reviews_studentId_students_id_fk` FOREIGN KEY (`studentId`) REFERENCES `students`(`id`) ON DELETE cascade ON UPDATE no action;

-- 7. Create citations table
CREATE TABLE `citations` (
  `id` int AUTO_INCREMENT NOT NULL,
  `citingFileId` int NOT NULL,
  `citedFileId` int NOT NULL,
  `createdAt` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT `citations_id` PRIMARY KEY(`id`)
);
ALTER TABLE `citations` ADD CONSTRAINT `citations_citingFileId_academicFiles_id_fk` FOREIGN KEY (`citingFileId`) REFERENCES `academicFiles`(`id`) ON DELETE cascade ON UPDATE no action;
ALTER TABLE `citations` ADD CONSTRAINT `citations_citedFileId_academicFiles_id_fk` FOREIGN KEY (`citedFileId`) REFERENCES `academicFiles`(`id`) ON DELETE cascade ON UPDATE no action;

-- 8. Create apiKeys table
CREATE TABLE `apiKeys` (
  `id` int AUTO_INCREMENT NOT NULL,
  `studentId` int NOT NULL,
  `keyHash` varchar(255) NOT NULL,
  `name` varchar(255) NOT NULL,
  `lastUsedAt` timestamp,
  `createdAt` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT `apiKeys_id` PRIMARY KEY(`id`),
  CONSTRAINT `apiKeys_keyHash_unique` UNIQUE(`keyHash`)
);
ALTER TABLE `apiKeys` ADD CONSTRAINT `apiKeys_studentId_students_id_fk` FOREIGN KEY (`studentId`) REFERENCES `students`(`id`) ON DELETE cascade ON UPDATE no action;
