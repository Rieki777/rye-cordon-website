ALTER TABLE `jobs` ADD `lease_losses` int DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `jobs` ADD `interrupted_at` datetime(3);