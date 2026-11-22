CREATE TABLE `posts` (
	`id` int AUTO_INCREMENT NOT NULL,
	`piece_id` varchar(40) NOT NULL,
	`package_id` varchar(26) NOT NULL,
	`order_id` varchar(26) NOT NULL,
	`lane` varchar(32) NOT NULL DEFAULT 'divine-union',
	`platform` varchar(32) NOT NULL,
	`account` varchar(32) NOT NULL,
	`url` varchar(512),
	`posted_at` datetime(3) NOT NULL,
	`marked_by` varchar(64) NOT NULL,
	`marked_via` enum('telegram','web','mcp') NOT NULL,
	`created_at` datetime(3) NOT NULL,
	`updated_at` datetime(3) NOT NULL,
	CONSTRAINT `posts_id` PRIMARY KEY(`id`),
	CONSTRAINT `posts_package` UNIQUE(`package_id`)
);
--> statement-breakpoint
CREATE INDEX `posts_lane_account` ON `posts` (`lane`,`account`,`posted_at`);--> statement-breakpoint
CREATE INDEX `posts_piece` ON `posts` (`piece_id`);--> statement-breakpoint
CREATE INDEX `posts_posted` ON `posts` (`posted_at`);