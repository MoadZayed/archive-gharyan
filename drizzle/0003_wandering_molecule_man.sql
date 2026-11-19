CREATE TABLE `aiJobs` (
	`id` int AUTO_INCREMENT NOT NULL,
	`fileId` int NOT NULL,
	`status` enum('pending','processing','completed','failed') NOT NULL DEFAULT 'pending',
	`attempts` int NOT NULL DEFAULT 0,
	`errorReason` text,
	`lockedAt` timestamp,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `aiJobs_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `announcements` (
	`id` int AUTO_INCREMENT NOT NULL,
	`title` varchar(255),
	`content` text NOT NULL,
	`createdBy` int NOT NULL,
	`isActive` boolean NOT NULL DEFAULT true,
	`targetAudience` enum('all','students','moderators') NOT NULL DEFAULT 'all',
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `announcements_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `loginAttempts` (
	`id` int AUTO_INCREMENT NOT NULL,
	`email` varchar(320) NOT NULL,
	`ipAddress` varchar(45),
	`attemptedAt` timestamp NOT NULL DEFAULT (now()),
	`wasSuccessful` boolean NOT NULL,
	CONSTRAINT `loginAttempts_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `studentCourses` (
	`id` int AUTO_INCREMENT NOT NULL,
	`studentId` varchar(50) NOT NULL,
	`courseId` varchar(255) NOT NULL,
	`addedAt` timestamp NOT NULL DEFAULT (now()),
	`semester` varchar(20),
	`academicYear` varchar(20),
	CONSTRAINT `studentCourses_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
ALTER TABLE `academicFiles` MODIFY COLUMN `status` enum('uploading','processing','ready','failed','pending','approved','rejected','flagged') NOT NULL DEFAULT 'pending';--> statement-breakpoint
ALTER TABLE `students` MODIFY COLUMN `role` enum('student','professor','moderator','admin') NOT NULL DEFAULT 'student';--> statement-breakpoint
ALTER TABLE `academicFiles` ADD `approvedAt` timestamp;--> statement-breakpoint
ALTER TABLE `academicFiles` ADD `approvedBy` int;--> statement-breakpoint
ALTER TABLE `academicFiles` ADD `rejectedAt` timestamp;--> statement-breakpoint
ALTER TABLE `academicFiles` ADD `rejectedBy` int;--> statement-breakpoint
ALTER TABLE `academicFiles` ADD `rejectionReason` text;--> statement-breakpoint
ALTER TABLE `students` ADD `moderatorPermissions` text;--> statement-breakpoint
ALTER TABLE `students` ADD `registrationStatus` enum('pending','approved','rejected','suspended') DEFAULT 'pending' NOT NULL;--> statement-breakpoint
ALTER TABLE `students` ADD `isApproved` boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `students` ADD `approvedAt` timestamp;--> statement-breakpoint
ALTER TABLE `students` ADD `approvedBy` int;--> statement-breakpoint
ALTER TABLE `students` ADD `rejectionReason` text;--> statement-breakpoint
ALTER TABLE `students` ADD `lastLoginAt` timestamp;--> statement-breakpoint
ALTER TABLE `aiJobs` ADD CONSTRAINT `aiJobs_fileId_academicFiles_id_fk` FOREIGN KEY (`fileId`) REFERENCES `academicFiles`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `status_idx` ON `aiJobs` (`status`);--> statement-breakpoint
CREATE INDEX `student_course_idx` ON `studentCourses` (`studentId`,`courseId`);--> statement-breakpoint
ALTER TABLE `comments` ADD CONSTRAINT `comments_fileID_academicFiles_id_fk` FOREIGN KEY (`fileID`) REFERENCES `academicFiles`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `comments` ADD CONSTRAINT `comments_studentID_students_id_fk` FOREIGN KEY (`studentID`) REFERENCES `students`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `favorites` ADD CONSTRAINT `favorites_studentID_students_id_fk` FOREIGN KEY (`studentID`) REFERENCES `students`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `favorites` ADD CONSTRAINT `favorites_fileID_academicFiles_id_fk` FOREIGN KEY (`fileID`) REFERENCES `academicFiles`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `fileVotes` ADD CONSTRAINT `fileVotes_fileID_academicFiles_id_fk` FOREIGN KEY (`fileID`) REFERENCES `academicFiles`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `fileVotes` ADD CONSTRAINT `fileVotes_studentID_students_id_fk` FOREIGN KEY (`studentID`) REFERENCES `students`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `notifications` ADD CONSTRAINT `notifications_userId_students_id_fk` FOREIGN KEY (`userId`) REFERENCES `students`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `semesterVotes` ADD CONSTRAINT `semesterVotes_studentID_students_id_fk` FOREIGN KEY (`studentID`) REFERENCES `students`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `userCourses` ADD CONSTRAINT `userCourses_studentID_students_id_fk` FOREIGN KEY (`studentID`) REFERENCES `students`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `idx_academic_files_search` ON `academicFiles` (`subject`,`year`,`fileType`);