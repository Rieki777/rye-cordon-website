CREATE TABLE `spend_ledger` (
	`id` int AUTO_INCREMENT NOT NULL,
	`lane_id` varchar(32) NOT NULL,
	`subject` varchar(64),
	`job_id` varchar(26),
	`agent_run_id` int,
	`provider` varchar(32) NOT NULL,
	`kind` enum('estimate','reserve','actual','release') NOT NULL,
	`amount_usd` decimal(12,6) NOT NULL,
	`provisional` boolean NOT NULL DEFAULT false,
	`idempotency_key` varchar(255) NOT NULL,
	`note` varchar(255),
	`created_at` datetime(3) NOT NULL,
	CONSTRAINT `spend_ledger_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE INDEX `spend_ledger_key` ON `spend_ledger` (`idempotency_key`,`kind`);--> statement-breakpoint
CREATE INDEX `spend_ledger_kind_created` ON `spend_ledger` (`kind`,`created_at`);