-- Additive, backward-compatible announcement presentation fields.
-- Apply this migration before deploying code that reads/writes tone and sticker.
ALTER TABLE `announcements`
  ADD COLUMN `tone` ENUM('neutral', 'sage', 'sky', 'amber', 'rose') NOT NULL DEFAULT 'neutral',
  ADD COLUMN `sticker` VARCHAR(16) NULL;
