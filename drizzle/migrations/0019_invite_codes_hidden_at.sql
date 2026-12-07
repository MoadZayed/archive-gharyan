-- ============================================================================
-- Migration 0019: Additive `hiddenAt` Column on `professorInviteCodes`
-- Compatibility: MySQL 8.0+ / TiDB Cloud Starter (Non-destructive, Additive)
--
-- Purpose:
--   Allows administrators to hide used professor invite codes from the default
--   list without ever hard-deleting codes linked to registered professor accounts.
-- ============================================================================

ALTER TABLE `professorInviteCodes`
  ADD COLUMN `hiddenAt` TIMESTAMP NULL DEFAULT NULL;
