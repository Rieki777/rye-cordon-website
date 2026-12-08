CREATE TABLE `jobs` (
	`id` varchar(26) NOT NULL,
	`kind` varchar(32) NOT NULL,
	`subject` varchar(64) NOT NULL,
	`lane_id` varchar(64),
	`payload` json NOT NULL,
	`status` enum('queued','running','done','failed','dead') NOT NULL,
	`priority` int NOT NULL DEFAULT 0,
	`attempts` int NOT NULL DEFAULT 0,
	`max_attempts` int NOT NULL,
	`run_after` datetime(3) NOT NULL,
	`lease_until` datetime(3),
	`lease_token` varchar(26),
	`heartbeat_at` datetime(3),
	`idempotency_key` varchar(191) NOT NULL,
	`parent_id` varchar(26),
	`pending_children` int NOT NULL DEFAULT 0,
	`last_error` text,
	`dead_note` text,
	`alerted_at` datetime(3),
	`finished_at` datetime(3),
	`created_at` datetime(3) NOT NULL,
	`updated_at` datetime(3) NOT NULL,
	CONSTRAINT `jobs_id` PRIMARY KEY(`id`),
	CONSTRAINT `jobs_idempotency_key` UNIQUE(`idempotency_key`)
);
--> statement-breakpoint
CREATE INDEX `jobs_claim` ON `jobs` (`status`,`kind`,`run_after`);--> statement-breakpoint
CREATE INDEX `jobs_subject` ON `jobs` (`kind`,`subject`);--> statement-breakpoint
CREATE INDEX `jobs_parent` ON `jobs` (`parent_id`);