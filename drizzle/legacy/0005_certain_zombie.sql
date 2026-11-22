CREATE TABLE `adminNotifications` (
	`id` int AUTO_INCREMENT NOT NULL,
	`type` enum('NEW_STUDENT','NEW_FILE','SYSTEM_ERROR') NOT NULL,
	`title` varchar(255) NOT NULL,
	`message` text NOT NULL,
	`referenceId` varchar(50),
	`isRead` boolean NOT NULL DEFAULT false,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `adminNotifications_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
ALTER TABLE `academicFiles` MODIFY COLUMN `semester` varchar(50);--> statement-breakpoint
ALTER TABLE `students` MODIFY COLUMN `email` varchar(320) NOT NULL;--> statement-breakpoint
ALTER TABLE `students` ADD `isModerator` boolean DEFAULT false NOT NULL;--> statement-breakpoint
CREATE INDEX `isRead_idx` ON `adminNotifications` (`isRead`);