CREATE TABLE `order_files` (
	`id` varchar(26) NOT NULL,
	`order_id` varchar(26) NOT NULL,
	`role` enum('source','brief') NOT NULL,
	`n` int NOT NULL,
	`fingerprint` char(64) NOT NULL,
	`filename` varchar(255) NOT NULL,
	`mime` varchar(128) NOT NULL,
	`bytes` bigint NOT NULL,
	`last_modified` bigint NOT NULL,
	`r2_key` varchar(512) NOT NULL,
	`upload_id` varchar(255),
	`part_size` int NOT NULL,
	`status` enum('uploading','complete','aborted','reused') NOT NULL,
	`source_id` varchar(26),
	`created_at` datetime(3) NOT NULL,
	`updated_at` datetime(3) NOT NULL,
	CONSTRAINT `order_files_id` PRIMARY KEY(`id`),
	CONSTRAINT `order_files_order_print` UNIQUE(`order_id`,`fingerprint`)
);
--> statement-breakpoint
CREATE TABLE `orders` (
	`id` varchar(26) NOT NULL,
	`seq` int AUTO_INCREMENT NOT NULL,
	`lane` varchar(32) NOT NULL DEFAULT 'divine-union',
	`status` enum('draft','submitted','understanding','planning','plan_review','producing','in_review','done','killed','failed') NOT NULL,
	`brief_text` text,
	`brief_source_id` varchar(26),
	`toggles` json NOT NULL,
	`rush` boolean NOT NULL DEFAULT false,
	`send_requested_at` datetime(3),
	`submitted_at` datetime(3),
	`plan_version` int NOT NULL DEFAULT 0,
	`failed_stage` varchar(32),
	`last_error` text,
	`tg_ack_message_id` int,
	`created_by` varchar(64) NOT NULL,
	`created_at` datetime(3) NOT NULL,
	`updated_at` datetime(3) NOT NULL,
	CONSTRAINT `orders_id` PRIMARY KEY(`id`),
	CONSTRAINT `orders_seq_unique` UNIQUE(`seq`)
);
--> statement-breakpoint
CREATE TABLE `web_logins` (
	`jti` varchar(26) NOT NULL,
	`next` varchar(128) NOT NULL,
	`expires_at` datetime(3) NOT NULL,
	`used_at` datetime(3),
	`created_at` datetime(3) NOT NULL,
	CONSTRAINT `web_logins_jti` PRIMARY KEY(`jti`)
);
--> statement-breakpoint
ALTER TABLE `uploads` MODIFY COLUMN `origin` enum('telegram','drive','web') NOT NULL;--> statement-breakpoint
ALTER TABLE `uploads` ADD `order_id` varchar(26);--> statement-breakpoint
CREATE INDEX `order_files_print` ON `order_files` (`fingerprint`);--> statement-breakpoint
CREATE INDEX `order_files_status` ON `order_files` (`status`,`updated_at`);--> statement-breakpoint
CREATE INDEX `orders_status` ON `orders` (`status`);--> statement-breakpoint
CREATE INDEX `uploads_order` ON `uploads` (`order_id`);