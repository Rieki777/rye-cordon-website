CREATE TABLE `agent_runs` (
	`id` int AUTO_INCREMENT NOT NULL,
	`source_id` varchar(26),
	`purpose` varchar(32) NOT NULL,
	`model` varchar(64) NOT NULL,
	`turns` int NOT NULL,
	`cost_usd` double NOT NULL,
	`outcome` varchar(48) NOT NULL,
	`created_at` datetime(3) NOT NULL,
	CONSTRAINT `agent_runs_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `briefs` (
	`source_id` varchar(26) NOT NULL,
	`r2_key` varchar(512) NOT NULL,
	`brief` json NOT NULL,
	`created_at` datetime(3) NOT NULL,
	`updated_at` datetime(3) NOT NULL,
	CONSTRAINT `briefs_source_id` PRIMARY KEY(`source_id`)
);
--> statement-breakpoint
CREATE TABLE `canon_inbox` (
	`id` int AUTO_INCREMENT NOT NULL,
	`source_id` varchar(26),
	`type` enum('lore','catchphrase','bit','character','callback') NOT NULL,
	`text` text NOT NULL,
	`status` enum('pending','approved','rejected','merged') NOT NULL DEFAULT 'pending',
	`created_at` datetime(3) NOT NULL,
	`updated_at` datetime(3) NOT NULL,
	CONSTRAINT `canon_inbox_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `clips` (
	`clip_id` varchar(40) NOT NULL,
	`source_id` varchar(26) NOT NULL,
	`n` int NOT NULL,
	`state` enum('drafted','in_review','redo','approved','killed') NOT NULL,
	`card_message_id` int,
	`redo_count` int NOT NULL DEFAULT 0,
	`redo_prompt_message_id` int,
	`redo_note` text,
	`lease_until` datetime(3),
	`lease_token` varchar(26),
	`created_at` datetime(3) NOT NULL,
	`updated_at` datetime(3) NOT NULL,
	CONSTRAINT `clips_clip_id` PRIMARY KEY(`clip_id`)
);
--> statement-breakpoint
CREATE TABLE `drive_seen` (
	`file_id` varchar(128) NOT NULL,
	`created_at` datetime(3) NOT NULL,
	CONSTRAINT `drive_seen_file_id` PRIMARY KEY(`file_id`)
);
--> statement-breakpoint
CREATE TABLE `transcripts` (
	`source_id` varchar(26) NOT NULL,
	`r2_key` varchar(512) NOT NULL,
	`engine` enum('deepgram','whisper','synthetic') NOT NULL,
	`duration_sec` double NOT NULL,
	`word_count` int NOT NULL,
	`speakers` int NOT NULL,
	`created_at` datetime(3) NOT NULL,
	CONSTRAINT `transcripts_source_id` PRIMARY KEY(`source_id`)
);
--> statement-breakpoint
CREATE TABLE `uploads` (
	`source_id` varchar(26) NOT NULL,
	`seq` int AUTO_INCREMENT NOT NULL,
	`origin` enum('telegram','drive') NOT NULL,
	`origin_ref` varchar(255) NOT NULL,
	`content_hash` varchar(128),
	`kind` enum('media','idea') NOT NULL,
	`r2_key` varchar(512) NOT NULL,
	`filename` varchar(255),
	`mime` varchar(128) NOT NULL,
	`bytes` bigint NOT NULL DEFAULT 0,
	`note` text,
	`status` enum('receiving','received','transcribed','briefed','failed','killed') NOT NULL,
	`failed_stage` varchar(32),
	`last_error` text,
	`rush` boolean NOT NULL DEFAULT false,
	`ack_message_id` int,
	`lease_until` datetime(3),
	`lease_token` varchar(26),
	`created_at` datetime(3) NOT NULL,
	`updated_at` datetime(3) NOT NULL,
	CONSTRAINT `uploads_source_id` PRIMARY KEY(`source_id`),
	CONSTRAINT `uploads_seq_unique` UNIQUE(`seq`),
	CONSTRAINT `uploads_origin_ref` UNIQUE(`origin`,`origin_ref`),
	CONSTRAINT `uploads_content_hash` UNIQUE(`content_hash`)
);
--> statement-breakpoint
CREATE INDEX `agent_runs_created` ON `agent_runs` (`created_at`);--> statement-breakpoint
CREATE INDEX `clips_source` ON `clips` (`source_id`);--> statement-breakpoint
CREATE INDEX `clips_state` ON `clips` (`state`);--> statement-breakpoint
CREATE INDEX `uploads_status` ON `uploads` (`status`);