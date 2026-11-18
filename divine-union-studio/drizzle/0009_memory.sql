CREATE TABLE `backlog` (
	`id` int AUTO_INCREMENT NOT NULL,
	`lane` varchar(32) NOT NULL DEFAULT 'divine-union',
	`kind` enum('process','bug') NOT NULL,
	`event_id` int NOT NULL,
	`summary` varchar(255) NOT NULL,
	`status` enum('open','planned','done','wontfix') NOT NULL DEFAULT 'open',
	`created_at` datetime(3) NOT NULL,
	`updated_at` datetime(3) NOT NULL,
	CONSTRAINT `backlog_id` PRIMARY KEY(`id`),
	CONSTRAINT `backlog_event_id_unique` UNIQUE(`event_id`)
);
--> statement-breakpoint
CREATE TABLE `lesson_ops` (
	`id` int AUTO_INCREMENT NOT NULL,
	`lesson_id` int NOT NULL,
	`lane` varchar(32) NOT NULL DEFAULT 'divine-union',
	`op` enum('add','edit','confirm','contradict','retire','forget') NOT NULL,
	`by` varchar(32) NOT NULL,
	`review_ids` json NOT NULL,
	`event_ids` json NOT NULL,
	`text` text,
	`created_at` datetime(3) NOT NULL,
	CONSTRAINT `lesson_ops_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
-- By hand: the enum widens first, then notes not sorted yet (null) become 'unsorted', then the column is required.
ALTER TABLE `feedback_events` MODIFY COLUMN `kind` enum('taste','process','bug','unsorted');--> statement-breakpoint
UPDATE `feedback_events` SET `kind` = 'unsorted' WHERE `kind` IS NULL;--> statement-breakpoint
ALTER TABLE `feedback_events` MODIFY COLUMN `kind` enum('taste','process','bug','unsorted') NOT NULL DEFAULT 'unsorted';--> statement-breakpoint
ALTER TABLE `feedback_events` ADD `platform` varchar(32);--> statement-breakpoint
ALTER TABLE `feedback_events` ADD `summary` varchar(255);--> statement-breakpoint
ALTER TABLE `feedback_events` ADD `review_id` int;--> statement-breakpoint
ALTER TABLE `feedback_events` ADD `confirm_pending` boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `feedback_events` ADD `folded_at` datetime(3);--> statement-breakpoint
ALTER TABLE `lessons` ADD `platform` varchar(32);--> statement-breakpoint
ALTER TABLE `lessons` ADD `evidence_events` json;--> statement-breakpoint
CREATE INDEX `backlog_status` ON `backlog` (`status`,`lane`);--> statement-breakpoint
CREATE INDEX `lesson_ops_lesson` ON `lesson_ops` (`lesson_id`);--> statement-breakpoint
CREATE INDEX `lesson_ops_lane` ON `lesson_ops` (`lane`,`created_at`);--> statement-breakpoint
CREATE INDEX `feedback_events_kind` ON `feedback_events` (`kind`,`lane`);--> statement-breakpoint
-- By hand: one row per decided gate, for shared/metrics.ts. first_pass marks the subject's first decided gate.
CREATE VIEW `stage_metrics` AS
SELECT `g`.`id` AS `gate_id`, `g`.`lane_id` AS `lane`, CAST(`g`.`kind` AS CHAR(32)) AS `stage`, `g`.`subject_ref` AS `subject`,
  CAST(`g`.`status` AS CHAR(16)) AS `status`,
  IF(ROW_NUMBER() OVER (PARTITION BY `g`.`subject_ref` ORDER BY `g`.`opened_at`, `g`.`id`) = 1, 1, 0) AS `first_pass`,
  `g`.`opened_at` AS `opened_at`, `g`.`decided_at` AS `decided_at`,
  TIMESTAMPDIFF(SECOND, `g`.`opened_at`, `g`.`decided_at`) AS `decision_sec`
FROM `gates` `g`
WHERE `g`.`status` IN ('approved', 'redo', 'killed') AND `g`.`decided_at` IS NOT NULL;