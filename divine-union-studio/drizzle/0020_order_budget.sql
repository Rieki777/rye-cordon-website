ALTER TABLE `gates` MODIFY COLUMN `kind` enum('clip_review','longform_review','order_plan','bible','animatic','budget','shot_exceptions','fine_cut','publish','compare','piece_review','order_budget') NOT NULL;--> statement-breakpoint
ALTER TABLE `orders` ADD `budget_usd` decimal(12,6);--> statement-breakpoint
ALTER TABLE `orders` ADD `budget_hold` enum('held','stopped');--> statement-breakpoint
ALTER TABLE `spend_ledger` ADD `order_id` varchar(26);--> statement-breakpoint
CREATE INDEX `spend_ledger_order` ON `spend_ledger` (`order_id`,`kind`);