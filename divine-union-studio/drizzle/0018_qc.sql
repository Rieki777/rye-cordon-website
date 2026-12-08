CREATE TABLE `qc_results` (
	`id` varchar(26) NOT NULL,
	`render_id` varchar(26) NOT NULL,
	`piece_id` varchar(40) NOT NULL,
	`edl_version` int NOT NULL,
	`role` enum('master','variant') NOT NULL,
	`layer` enum('technical','critic') NOT NULL,
	`round` int NOT NULL,
	`pass` boolean NOT NULL,
	`metrics` json NOT NULL,
	`issues` json NOT NULL,
	`scores` json,
	`fixes` json,
	`agent_run_id` int,
	`created_at` datetime(3) NOT NULL,
	CONSTRAINT `qc_results_id` PRIMARY KEY(`id`),
	CONSTRAINT `qc_results_one` UNIQUE(`render_id`,`layer`)
);
--> statement-breakpoint
CREATE INDEX `qc_results_render` ON `qc_results` (`render_id`);--> statement-breakpoint
CREATE INDEX `qc_results_piece` ON `qc_results` (`piece_id`,`edl_version`);