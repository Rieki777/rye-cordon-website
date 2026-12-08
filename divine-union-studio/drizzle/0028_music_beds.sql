CREATE TABLE `beds` (
	`id` int AUTO_INCREMENT NOT NULL,
	`lane` varchar(32) NOT NULL DEFAULT 'divine-union',
	`r2_key` varchar(512) NOT NULL,
	`title` varchar(120) NOT NULL,
	`source` enum('suno','eleven_music','upload') NOT NULL,
	`origin_ref` varchar(255),
	`content_hash` varchar(128),
	`status` enum('receiving','received','ready','failed') NOT NULL DEFAULT 'receiving',
	`duration_sec` double,
	`loudness_lufs` double,
	`bpm` int,
	`moods` json NOT NULL,
	`licence_tier` enum('free','pro','premier','platinum','paid','unknown') NOT NULL DEFAULT 'unknown',
	`licence_date` datetime(3) NOT NULL,
	`licence_note` varchar(255),
	`favorite` boolean NOT NULL DEFAULT false,
	`active` boolean NOT NULL DEFAULT true,
	`use_count` int NOT NULL DEFAULT 0,
	`last_error` text,
	`created_at` datetime(3) NOT NULL,
	`updated_at` datetime(3) NOT NULL,
	CONSTRAINT `beds_id` PRIMARY KEY(`id`),
	CONSTRAINT `beds_content_hash` UNIQUE(`content_hash`)
);
--> statement-breakpoint
CREATE INDEX `beds_lane` ON `beds` (`lane`,`status`,`active`);