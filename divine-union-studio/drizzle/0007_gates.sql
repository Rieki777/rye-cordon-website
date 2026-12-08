CREATE TABLE `feedback_events` (
	`id` int AUTO_INCREMENT NOT NULL,
	`lane` varchar(32) NOT NULL DEFAULT 'divine-union',
	`stage` varchar(32),
	`target` varchar(128),
	`kind` enum('process','taste','bug'),
	`text` text NOT NULL,
	`by` varchar(64) NOT NULL,
	`via` enum('telegram','web','mcp') NOT NULL,
	`created_at` datetime(3) NOT NULL,
	CONSTRAINT `feedback_events_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `gates` (
	`id` varchar(26) NOT NULL,
	`lane_id` varchar(32) NOT NULL DEFAULT 'divine-union',
	`kind` enum('clip_review','longform_review','order_plan','bible','animatic','budget','shot_exceptions','fine_cut','publish') NOT NULL,
	`subject_ref` varchar(64) NOT NULL,
	`status` enum('open','approved','redo','killed','expired') NOT NULL DEFAULT 'open',
	`decision_note` text,
	`decided_by` varchar(64),
	`decided_via` enum('telegram','web','mcp'),
	`version` int NOT NULL DEFAULT 0,
	`tg_message_id` int,
	`opened_at` datetime(3) NOT NULL,
	`decided_at` datetime(3),
	`open_subject` varchar(64) GENERATED ALWAYS AS ((case when `status` = 'open' then `subject_ref` end)) STORED,
	CONSTRAINT `gates_id` PRIMARY KEY(`id`),
	CONSTRAINT `gates_one_open` UNIQUE(`open_subject`)
);
--> statement-breakpoint
ALTER TABLE `feedback` ADD `gate_id` varchar(26);--> statement-breakpoint
CREATE INDEX `feedback_events_lane` ON `feedback_events` (`lane`,`created_at`);--> statement-breakpoint
CREATE INDEX `gates_subject` ON `gates` (`subject_ref`,`opened_at`);--> statement-breakpoint
CREATE INDEX `gates_status` ON `gates` (`status`,`kind`);--> statement-breakpoint
CREATE INDEX `feedback_gate` ON `feedback` (`gate_id`);--> statement-breakpoint
-- Backfill: every card out for review gets an open gate, and every clip waiting on a Redo gets a redo gate with its note. A clip that has a gate already is left alone. Ids are 26 hex characters, unique per row.
INSERT INTO `gates` (`id`, `lane_id`, `kind`, `subject_ref`, `status`, `decision_note`, `decided_by`, `decided_via`, `version`, `tg_message_id`, `opened_at`, `decided_at`)
SELECT UPPER(LEFT(REPLACE(UUID(), '-', ''), 26)), `u`.`lane`, IF(`c`.`n` = 0, 'longform_review', 'clip_review'), `c`.`clip_id`,
  IF(`c`.`state` = 'in_review', 'open', 'redo'), IF(`c`.`state` = 'redo', `c`.`redo_note`, NULL), IF(`c`.`state` = 'redo', 'rye', NULL),
  IF(`c`.`state` = 'redo', 'telegram', NULL), 0, `c`.`card_message_id`, `c`.`created_at`, IF(`c`.`state` = 'redo', `c`.`updated_at`, NULL)
FROM `clips` `c` JOIN `uploads` `u` ON `u`.`source_id` = `c`.`source_id`
WHERE `c`.`state` IN ('in_review', 'redo')
  AND NOT EXISTS (SELECT 1 FROM `gates` `g` WHERE `g`.`subject_ref` = `c`.`clip_id`);
