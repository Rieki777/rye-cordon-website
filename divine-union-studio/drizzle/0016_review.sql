CREATE TABLE `review_notes` (
	`id` int AUTO_INCREMENT NOT NULL,
	`piece_id` varchar(40) NOT NULL,
	`render_id` varchar(64),
	`edl_version` int NOT NULL,
	`frame_in` int,
	`frame_out` int,
	`fps` double,
	`shape` json,
	`text` text,
	`voice_key` varchar(512),
	`parent_id` int,
	`fill_id` varchar(32),
	`fill_action` enum('keep','drop','note'),
	`feedback_event_id` int,
	`by` varchar(64) NOT NULL,
	`via` enum('telegram','web','mcp') NOT NULL,
	`created_at` datetime(3) NOT NULL,
	CONSTRAINT `review_notes_id` PRIMARY KEY(`id`),
	CONSTRAINT `review_notes_voice` UNIQUE(`voice_key`)
);
--> statement-breakpoint
ALTER TABLE `gates` ADD `subject_version` int;--> statement-breakpoint
CREATE INDEX `review_notes_piece` ON `review_notes` (`piece_id`,`created_at`);