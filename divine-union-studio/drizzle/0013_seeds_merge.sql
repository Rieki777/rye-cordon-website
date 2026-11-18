-- WP L (docs/plans/wp-l-seeds-merge.md): SEEDS merged into Regen Civics (Rye, 2026-11-17).
-- Every stored lane named seeds becomes regen-civics. Nothing is deleted but the old budget keys.
UPDATE `uploads` SET `lane` = 'regen-civics' WHERE `lane` = 'seeds';--> statement-breakpoint
UPDATE `briefs` SET `lane` = 'regen-civics' WHERE `lane` = 'seeds';--> statement-breakpoint
UPDATE `briefs` SET `brief` = JSON_SET(`brief`, '$.lane', 'regen-civics') WHERE JSON_UNQUOTE(JSON_EXTRACT(`brief`, '$.lane')) = 'seeds';--> statement-breakpoint
UPDATE `agent_runs` SET `lane` = 'regen-civics' WHERE `lane` = 'seeds';--> statement-breakpoint
UPDATE `canon_inbox` SET `lane` = 'regen-civics' WHERE `lane` = 'seeds';--> statement-breakpoint
UPDATE `feedback` SET `lane` = 'regen-civics' WHERE `lane` = 'seeds';--> statement-breakpoint
UPDATE `lessons` SET `lane` = 'regen-civics' WHERE `lane` = 'seeds';--> statement-breakpoint
UPDATE `jobs` SET `lane_id` = 'regen-civics' WHERE `lane_id` = 'seeds';--> statement-breakpoint
UPDATE `jobs` SET `payload` = JSON_SET(`payload`, '$.lane', 'regen-civics') WHERE JSON_UNQUOTE(JSON_EXTRACT(`payload`, '$.lane')) = 'seeds';--> statement-breakpoint
UPDATE `spend_ledger` SET `lane_id` = 'regen-civics' WHERE `lane_id` = 'seeds';--> statement-breakpoint
UPDATE `gates` SET `lane_id` = 'regen-civics' WHERE `lane_id` = 'seeds';--> statement-breakpoint
UPDATE `feedback_events` SET `lane` = 'regen-civics' WHERE `lane` = 'seeds';--> statement-breakpoint
UPDATE `lesson_ops` SET `lane` = 'regen-civics' WHERE `lane` = 'seeds';--> statement-breakpoint
UPDATE `backlog` SET `lane` = 'regen-civics' WHERE `lane` = 'seeds';--> statement-breakpoint
UPDATE `provider_calls` SET `lane_id` = 'regen-civics' WHERE `lane_id` = 'seeds';--> statement-breakpoint
UPDATE `trials` SET `lane` = 'regen-civics' WHERE `lane` = 'seeds';--> statement-breakpoint
UPDATE `trial_samples` SET `lane` = 'regen-civics' WHERE `lane` = 'seeds';--> statement-breakpoint
UPDATE `orders` SET `lane` = 'regen-civics' WHERE `lane` = 'seeds';--> statement-breakpoint
-- WP 1.2's pieces (0012_order_plan): the column and the plan piece in spec. Order plans live in R2, written only since 1.2.
UPDATE `pieces` SET `lane` = 'regen-civics' WHERE `lane` = 'seeds';--> statement-breakpoint
UPDATE `pieces` SET `spec` = JSON_SET(`spec`, '$.lane', 'regen-civics') WHERE JSON_UNQUOTE(JSON_EXTRACT(`spec`, '$.lane')) = 'seeds';--> statement-breakpoint
-- A /budget override on either lane folds into one: the two added, a missing one at its old default (SEEDS 150, Regen Civics 30).
INSERT INTO `app_state` (`key`, `value`, `updated_at`)
SELECT 'monthly-budget:regen-civics', CAST(
  COALESCE((SELECT CAST(`value` AS DECIMAL(12,2)) FROM `app_state` WHERE `key` = 'monthly-budget:regen-civics'), 30)
  + COALESCE((SELECT CAST(`value` AS DECIMAL(12,2)) FROM `app_state` WHERE `key` = 'monthly-budget:seeds'), 150) AS CHAR), NOW(3)
FROM DUAL
WHERE EXISTS (SELECT 1 FROM `app_state` WHERE `key` IN ('monthly-budget:seeds', 'monthly-budget:regen-civics'))
ON DUPLICATE KEY UPDATE `value` = VALUES(`value`), `updated_at` = NOW(3);--> statement-breakpoint
DELETE FROM `app_state` WHERE `key` = 'monthly-budget:seeds' OR `key` LIKE 'budget-warned:seeds:%' OR `key` LIKE 'budget-over:seeds:%';
