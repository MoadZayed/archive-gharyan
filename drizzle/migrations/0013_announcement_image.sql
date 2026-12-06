-- Add optional image objects to announcements; the image bytes remain in B2.
ALTER TABLE `announcements`
  ADD COLUMN `imageKey` VARCHAR(512) NULL;
