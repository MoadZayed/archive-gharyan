-- Migration: 0007_enforce_email_not_null
-- Purpose: Enforce NOT NULL constraint on students.email
-- Run this migration BEFORE deploying schema changes that apply notNull() to email.

-- Step 1: Backfill existing NULL emails with empty string
-- This prevents the ALTER TABLE from failing on existing rows with NULL emails.
UPDATE `students` SET `email` = '' WHERE `email` IS NULL;

-- Step 2: Alter the column to NOT NULL with default ''
ALTER TABLE `students` MODIFY COLUMN `email` varchar(320) NOT NULL DEFAULT '';
