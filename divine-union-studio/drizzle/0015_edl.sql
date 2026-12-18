CREATE TABLE `edls` (
	`piece_id` varchar(40) NOT NULL,
	`version` int NOT NULL,
	`r2_key` varchar(512) NOT NULL,
	`made_by` enum('director','revise','critic_fix','fallback') NOT NULL,
	`check_ok` boolean NOT NULL,
	`errors` json NOT NULL,
	`warnings` json NOT NULL,
	`approve_odds` double,
	`agent_run_id` int,
	`note` text,
	`created_at` datetime(3) NOT NULL,
	CONSTRAINT `edls_piece_id_version_pk` PRIMARY KEY(`piece_id`,`version`)
);
--> statement-breakpoint
CREATE TABLE `moments` (
	`id` varchar(26) NOT NULL,
	`order_id` varchar(26) NOT NULL,
	`lane` varchar(32) NOT NULL DEFAULT 'divine-union',
	`source_id` varchar(26) NOT NULL,
	`line_from` varchar(16) NOT NULL,
	`line_to` varchar(16) NOT NULL,
	`word_from` varchar(16) NOT NULL,
	`word_to` varchar(16) NOT NULL,
	`start_sec` double NOT NULL,
	`end_sec` double NOT NULL,
	`end_hold_ms` int NOT NULL DEFAULT 0,
	`premise` varchar(64) NOT NULL,
	`moment_type` varchar(32) NOT NULL,
	`stands_alone` boolean NOT NULL,
	`fits` json NOT NULL,
	`scores` json NOT NULL,
	`judge_total` double NOT NULL DEFAULT 0,
	`piece_id` varchar(40),
	`ord` int,
	`picked` boolean NOT NULL DEFAULT false,
	`stranger_ok` boolean,
	`angles` json,
	`created_at` datetime(3) NOT NULL,
	CONSTRAINT `moments_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE INDEX `moments_order_lane` ON `moments` (`order_id`,`lane`);--> statement-breakpoint
CREATE INDEX `moments_piece` ON `moments` (`piece_id`);