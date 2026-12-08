CREATE TABLE `feedback` (
	`id` int AUTO_INCREMENT NOT NULL,
	`clip_id` varchar(40) NOT NULL,
	`source_id` varchar(26) NOT NULL,
	`verdict` enum('approve','redo','kill','note') NOT NULL,
	`text` text,
	`prompt_message_id` int,
	`clip` json NOT NULL,
	`approve_odds` double,
	`first_pass` boolean NOT NULL,
	`folded_at` datetime(3),
	`created_at` datetime(3) NOT NULL,
	CONSTRAINT `feedback_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `lessons` (
	`id` int AUTO_INCREMENT NOT NULL,
	`text` text NOT NULL,
	`scope` enum('clips','edit','captions','longform','general') NOT NULL,
	`source` enum('learned','rye') NOT NULL,
	`helpful` int NOT NULL DEFAULT 0,
	`harmful` int NOT NULL DEFAULT 0,
	`evidence` json NOT NULL,
	`status` enum('active','retired') NOT NULL DEFAULT 'active',
	`created_at` datetime(3) NOT NULL,
	`updated_at` datetime(3) NOT NULL,
	CONSTRAINT `lessons_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE INDEX `feedback_folded` ON `feedback` (`folded_at`);--> statement-breakpoint
CREATE INDEX `feedback_created` ON `feedback` (`created_at`);