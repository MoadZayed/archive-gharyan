-- Migration: 0009_auth_policy_update.sql
-- Non-destructive schema update for Student 8-digit ID + Google OIDC (students only)
-- and Professor invite-only registration (hashed codes, expiry, teacherUsername, optional email, forced password change).
--
-- IMPORTANT:
-- 1. Does NOT drop any columns or existing data.
-- 2. Does NOT mutate existing studentID rows (run `node --env-file=.env scripts/audit-student-ids.mjs` to review any non-8-digit rows).
-- 3. MySQL / TiDB allows multiple NULL values in UNIQUE columns (`studentID`, `teacherUsername`, `email`, `code`, `codeHash`).

-- 1. Students & Professors table updates
ALTER TABLE `students`
  MODIFY COLUMN `studentID` varchar(50) NULL,
  MODIFY COLUMN `email` varchar(320) NULL,
  ADD COLUMN `teacherUsername` varchar(64) NULL AFTER `studentID`,
  ADD COLUMN `mustChangePassword` boolean NOT NULL DEFAULT false AFTER `passwordHash`;

ALTER TABLE `students`
  ADD CONSTRAINT `students_teacherUsername_unique` UNIQUE (`teacherUsername`);

-- 2. Professor Invite Codes table hardening (SHA-256 hash storage, expiry, audit fields)
ALTER TABLE `professorInviteCodes`
  MODIFY COLUMN `code` varchar(20) NULL,
  ADD COLUMN `codeHash` varchar(64) NULL AFTER `code`,
  ADD COLUMN `codePrefix` varchar(24) NULL AFTER `codeHash`,
  ADD COLUMN `expiresAt` timestamp NULL AFTER `status`,
  ADD COLUMN `createdByAdmin` varchar(64) NULL AFTER `expiresAt`,
  ADD COLUMN `revokedAt` timestamp NULL AFTER `usedAt`;

ALTER TABLE `professorInviteCodes`
  ADD CONSTRAINT `professorInviteCodes_codeHash_unique` UNIQUE (`codeHash`);

-- 3. Ensure persistent Admin 2FA state table exists
CREATE TABLE IF NOT EXISTS `adminAuthState` (
  `id` int AUTO_INCREMENT NOT NULL,
  `stateKey` varchar(128) NOT NULL,
  `stateValue` text NOT NULL,
  `updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT `adminAuthState_id` PRIMARY KEY (`id`),
  CONSTRAINT `adminAuthState_stateKey_unique` UNIQUE (`stateKey`)
);
