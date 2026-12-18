ALTER TABLE `order_files` MODIFY COLUMN `status` enum('uploading','complete','aborted','reused','refused') NOT NULL;--> statement-breakpoint
ALTER TABLE `order_files` ADD `refused_reason` text;