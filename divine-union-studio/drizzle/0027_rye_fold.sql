-- WP L, the Rye fold (docs/plans/wp-l-rye-fold.md): the Rye lane folded into Regen Civics (Rye, 2026-11-22).
-- Every stored lane named rye becomes regen-civics, as 0013_seeds_merge did for seeds. Nothing is deleted but the old budget keys.
UPDATE `uploads` SET `lane` = 'regen-civics' WHERE `lane` = 'rye';--> statement-breakpoint
UPDATE `briefs` SET `lane` = 'regen-civics' WHERE `lane` = 'rye';--> statement-breakpoint
UPDATE `briefs` SET `brief` = JSON_SET(`brief`, '$.lane', 'regen-civics') WHERE JSON_UNQUOTE(JSON_EXTRACT(`brief`, '$.lane')) = 'rye';--> statement-breakpoint
UPDATE `agent_runs` SET `lane` = 'regen-civics' WHERE `lane` = 'rye';--> statement-breakpoint
UPDATE `canon_inbox` SET `lane` = 'regen-civics' WHERE `lane` = 'rye';--> statement-breakpoint
UPDATE `feedback` SET `lane` = 'regen-civics' WHERE `lane` = 'rye';--> statement-breakpoint
UPDATE `lessons` SET `lane` = 'regen-civics' WHERE `lane` = 'rye';--> statement-breakpoint
UPDATE `jobs` SET `lane_id` = 'regen-civics' WHERE `lane_id` = 'rye';--> statement-breakpoint
UPDATE `jobs` SET `payload` = JSON_SET(`payload`, '$.lane', 'regen-civics') WHERE JSON_UNQUOTE(JSON_EXTRACT(`payload`, '$.lane')) = 'rye';--> statement-breakpoint
UPDATE `spend_ledger` SET `lane_id` = 'regen-civics' WHERE `lane_id` = 'rye';--> statement-breakpoint
UPDATE `gates` SET `lane_id` = 'regen-civics' WHERE `lane_id` = 'rye';--> statement-breakpoint
UPDATE `feedback_events` SET `lane` = 'regen-civics' WHERE `lane` = 'rye';--> statement-breakpoint
UPDATE `lesson_ops` SET `lane` = 'regen-civics' WHERE `lane` = 'rye';--> statement-breakpoint
UPDATE `backlog` SET `lane` = 'regen-civics' WHERE `lane` = 'rye';--> statement-breakpoint
UPDATE `provider_calls` SET `lane_id` = 'regen-civics' WHERE `lane_id` = 'rye';--> statement-breakpoint
UPDATE `trials` SET `lane` = 'regen-civics' WHERE `lane` = 'rye';--> statement-breakpoint
UPDATE `trial_samples` SET `lane` = 'regen-civics' WHERE `lane` = 'rye';--> statement-breakpoint
UPDATE `orders` SET `lane` = 'regen-civics' WHERE `lane` = 'rye';--> statement-breakpoint
UPDATE `pieces` SET `lane` = 'regen-civics' WHERE `lane` = 'rye';--> statement-breakpoint
UPDATE `pieces` SET `spec` = JSON_SET(`spec`, '$.lane', 'regen-civics') WHERE JSON_UNQUOTE(JSON_EXTRACT(`spec`, '$.lane')) = 'rye';--> statement-breakpoint
-- The tables since 0013 that carry a lane: 1.4's moments and 1.7's packages. Order plans and EDLs live in R2;
-- shared/lanes.ts StoredLaneId reads a stored rye there as Regen Civics.
UPDATE `moments` SET `lane` = 'regen-civics' WHERE `lane` = 'rye';--> statement-breakpoint
UPDATE `packages` SET `lane` = 'regen-civics' WHERE `lane` = 'rye';--> statement-breakpoint
-- A /budget override on either lane folds into one: the two added, a missing one at its default (Regen Civics 180, Rye 0).
INSERT INTO `app_state` (`key`, `value`, `updated_at`)
SELECT 'monthly-budget:regen-civics', CAST(
  COALESCE((SELECT CAST(`value` AS DECIMAL(12,2)) FROM `app_state` WHERE `key` = 'monthly-budget:regen-civics'), 180)
  + COALESCE((SELECT CAST(`value` AS DECIMAL(12,2)) FROM `app_state` WHERE `key` = 'monthly-budget:rye'), 0) AS CHAR), NOW(3)
FROM DUAL
WHERE EXISTS (SELECT 1 FROM `app_state` WHERE `key` = 'monthly-budget:rye')
ON DUPLICATE KEY UPDATE `value` = VALUES(`value`), `updated_at` = NOW(3);--> statement-breakpoint
DELETE FROM `app_state` WHERE `key` = 'monthly-budget:rye' OR `key` LIKE 'budget-warned:rye:%' OR `key` LIKE 'budget-over:rye:%';
