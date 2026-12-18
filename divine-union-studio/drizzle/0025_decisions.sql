CREATE TABLE `decisions` (
	`key` varchar(48) NOT NULL,
	`lane` varchar(32) NOT NULL DEFAULT 'divine-union',
	`question` text NOT NULL,
	`context` text,
	`kind` enum('normal','destructive','billing') NOT NULL DEFAULT 'normal',
	`options` json NOT NULL,
	`recommended` varchar(20),
	`position` int NOT NULL,
	`gate_id` varchar(26) NOT NULL,
	`answer` varchar(20),
	`note` text,
	`answered_at` datetime(3),
	`withdrawn_at` datetime(3),
	`card_message_id` int,
	`note_prompt_message_id` int,
	`created_at` datetime(3) NOT NULL,
	`updated_at` datetime(3) NOT NULL,
	CONSTRAINT `decisions_key` PRIMARY KEY(`key`)
);
--> statement-breakpoint
ALTER TABLE `gates` MODIFY COLUMN `kind` enum('clip_review','longform_review','order_plan','bible','animatic','budget','shot_exceptions','fine_cut','publish','compare','piece_review','order_budget','decision') NOT NULL;--> statement-breakpoint
CREATE INDEX `decisions_gate` ON `decisions` (`gate_id`);--> statement-breakpoint
CREATE INDEX `decisions_note_prompt` ON `decisions` (`note_prompt_message_id`);