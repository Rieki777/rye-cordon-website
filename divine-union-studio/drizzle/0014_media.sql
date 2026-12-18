CREATE TABLE `color_fits` (
	`id` varchar(26) NOT NULL,
	`order_id` varchar(26) NOT NULL,
	`scene_key` varchar(64) NOT NULL,
	`camera` varchar(64) NOT NULL,
	`reference_camera` varchar(64) NOT NULL,
	`matrix` json NOT NULL,
	`strength` double NOT NULL,
	`delta` double NOT NULL,
	`flagged` boolean NOT NULL DEFAULT false,
	`created_at` datetime(3) NOT NULL,
	CONSTRAINT `color_fits_id` PRIMARY KEY(`id`),
	CONSTRAINT `color_fits_scene` UNIQUE(`order_id`,`scene_key`,`camera`)
);
--> statement-breakpoint
CREATE TABLE `enhance_windows` (
	`id` varchar(26) NOT NULL,
	`order_id` varchar(26) NOT NULL,
	`source_id` varchar(26) NOT NULL,
	`kind` enum('voice','picture') NOT NULL,
	`in_sec` double NOT NULL,
	`out_sec` double NOT NULL,
	`recipe_key` varchar(96) NOT NULL,
	`voice_tier` enum('A','B','C','D'),
	`picture_key` varchar(512),
	`voice_key` varchar(512),
	`original_voice_key` varchar(512),
	`original_picture_key` varchar(512),
	`score_before` json,
	`score_after` json,
	`status` enum('queued','done','failed','skipped') NOT NULL,
	`taste` boolean NOT NULL DEFAULT false,
	`choice` enum('enhanced','original'),
	`flags` json,
	`detail` json,
	`provider_call_id` varchar(26),
	`last_error` text,
	`created_at` datetime(3) NOT NULL,
	`updated_at` datetime(3) NOT NULL,
	CONSTRAINT `enhance_windows_id` PRIMARY KEY(`id`),
	CONSTRAINT `enhance_windows_key` UNIQUE(`source_id`,`kind`,`in_sec`,`out_sec`,`recipe_key`)
);
--> statement-breakpoint
CREATE TABLE `source_media` (
	`source_id` varchar(26) NOT NULL,
	`order_id` varchar(26),
	`probe` json NOT NULL,
	`camera` varchar(64) NOT NULL,
	`audio_key` varchar(512),
	`stills_key` varchar(512),
	`proxy_key` varchar(512),
	`mezz_key` varchar(512),
	`signals_key` varchar(512),
	`voice_scores` json,
	`voice_tier` enum('A','B','C','D'),
	`recipe` varchar(96),
	`normalized_at` datetime(3),
	`analyzed_at` datetime(3),
	`created_at` datetime(3) NOT NULL,
	`updated_at` datetime(3) NOT NULL,
	CONSTRAINT `source_media_source_id` PRIMARY KEY(`source_id`)
);
--> statement-breakpoint
CREATE TABLE `sync_groups` (
	`id` varchar(26) NOT NULL,
	`order_id` varchar(26) NOT NULL,
	`name` varchar(16) NOT NULL,
	`reference_source_id` varchar(26) NOT NULL,
	`created_at` datetime(3) NOT NULL,
	CONSTRAINT `sync_groups_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `sync_members` (
	`group_id` varchar(26) NOT NULL,
	`source_id` varchar(26) NOT NULL,
	`offset_sec` double NOT NULL,
	`drift_ppm` double NOT NULL DEFAULT 0,
	`confidence` double NOT NULL,
	`flagged` boolean NOT NULL DEFAULT false,
	`method` varchar(16) NOT NULL,
	CONSTRAINT `sync_members_group_id_source_id_pk` PRIMARY KEY(`group_id`,`source_id`)
);
--> statement-breakpoint
CREATE INDEX `enhance_windows_order` ON `enhance_windows` (`order_id`,`status`);--> statement-breakpoint
CREATE INDEX `sync_groups_order` ON `sync_groups` (`order_id`);