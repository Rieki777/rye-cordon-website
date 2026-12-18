CREATE TABLE `post_metrics` (
	`id` int AUTO_INCREMENT NOT NULL,
	`post_id` int NOT NULL,
	`lane` varchar(32) NOT NULL DEFAULT 'divine-union',
	`platform` varchar(32) NOT NULL,
	`as_of` varchar(10) NOT NULL,
	`age_days` int NOT NULL,
	`metrics` json NOT NULL,
	`source` varchar(32) NOT NULL,
	`created_at` datetime(3) NOT NULL,
	`updated_at` datetime(3) NOT NULL,
	CONSTRAINT `post_metrics_id` PRIMARY KEY(`id`),
	CONSTRAINT `post_metrics_day` UNIQUE(`post_id`,`as_of`)
);
--> statement-breakpoint
ALTER TABLE `feedback_events` MODIFY COLUMN `via` enum('telegram','web','mcp','metrics') NOT NULL;--> statement-breakpoint
CREATE INDEX `post_metrics_lane` ON `post_metrics` (`lane`,`platform`,`as_of`);