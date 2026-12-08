ALTER TABLE `agent_runs` ADD `lane` varchar(32) DEFAULT 'divine-union';--> statement-breakpoint
ALTER TABLE `briefs` ADD `lane` varchar(32) DEFAULT 'divine-union' NOT NULL;--> statement-breakpoint
ALTER TABLE `briefs` ADD `series` varchar(64);--> statement-breakpoint
ALTER TABLE `canon_inbox` ADD `lane` varchar(32) DEFAULT 'divine-union' NOT NULL;--> statement-breakpoint
ALTER TABLE `feedback` ADD `lane` varchar(32) DEFAULT 'divine-union' NOT NULL;--> statement-breakpoint
ALTER TABLE `lessons` ADD `lane` varchar(32) DEFAULT 'divine-union' NOT NULL;--> statement-breakpoint
ALTER TABLE `lessons` ADD `stage` enum('story','bible','board','shot','edit','package') DEFAULT 'story' NOT NULL;--> statement-breakpoint
ALTER TABLE `uploads` ADD `lane` varchar(32) DEFAULT 'divine-union' NOT NULL;--> statement-breakpoint
ALTER TABLE `uploads` ADD `series` varchar(64);--> statement-breakpoint
-- Lessons from before stages: picking clips and general rules are story, the edit and the long-form cut are edit, captions and titles are package.
UPDATE `lessons` SET `stage` = 'edit' WHERE `scope` IN ('edit', 'longform');--> statement-breakpoint
UPDATE `lessons` SET `stage` = 'package' WHERE `scope` = 'captions';