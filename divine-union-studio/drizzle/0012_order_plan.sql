CREATE TABLE `order_plans` (
	`order_id` varchar(26) NOT NULL,
	`version` int NOT NULL,
	`r2_key` varchar(512) NOT NULL,
	`made_by` enum('planner','rye') NOT NULL,
	`note` text,
	`est_usd` decimal(10,4) NOT NULL DEFAULT 0,
	`agent_run_id` int,
	`edit_prompt_message_id` int,
	`created_at` datetime(3) NOT NULL,
	CONSTRAINT `order_plans_order_id_version_pk` PRIMARY KEY(`order_id`,`version`)
);
--> statement-breakpoint
CREATE TABLE `pieces` (
	`id` varchar(40) NOT NULL,
	`order_id` varchar(26) NOT NULL,
	`n` int NOT NULL,
	`lane` varchar(32) NOT NULL DEFAULT 'divine-union',
	`series` varchar(64),
	`format` enum('short','longform','episode','explainer') NOT NULL,
	`status` enum('planned','dropped','queued','making','in_review','redo','approved','killed','failed') NOT NULL,
	`step` varchar(32),
	`spec` json NOT NULL,
	`plan_version` int NOT NULL,
	`priority` int NOT NULL DEFAULT 0,
	`edl_version` int NOT NULL DEFAULT 0,
	`redo_count` int NOT NULL DEFAULT 0,
	`redo_note` text,
	`est_usd` decimal(10,4) NOT NULL DEFAULT 0,
	`failed_stage` varchar(32),
	`last_error` text,
	`created_at` datetime(3) NOT NULL,
	`updated_at` datetime(3) NOT NULL,
	CONSTRAINT `pieces_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
ALTER TABLE `gates` MODIFY COLUMN `kind` enum('clip_review','longform_review','order_plan','bible','animatic','budget','shot_exceptions','fine_cut','publish','compare','piece_review') NOT NULL;--> statement-breakpoint
ALTER TABLE `lessons` MODIFY COLUMN `stage` enum('story','bible','board','shot','edit','package','order','enhance','critic') NOT NULL DEFAULT 'story';--> statement-breakpoint
ALTER TABLE `gates` ADD `choice` json;--> statement-breakpoint
CREATE INDEX `order_plans_edit_prompt` ON `order_plans` (`edit_prompt_message_id`);--> statement-breakpoint
CREATE INDEX `pieces_order` ON `pieces` (`order_id`,`n`);--> statement-breakpoint
CREATE INDEX `pieces_status` ON `pieces` (`status`);