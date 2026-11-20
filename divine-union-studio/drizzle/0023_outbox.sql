CREATE TABLE `outbox` (
	`id` bigint unsigned AUTO_INCREMENT NOT NULL,
	`text` text NOT NULL,
	`attempts` int NOT NULL DEFAULT 0,
	`last_error` text,
	`next_at` datetime(3) NOT NULL,
	`created_at` datetime(3) NOT NULL,
	CONSTRAINT `outbox_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE INDEX `outbox_next` ON `outbox` (`next_at`);