ALTER TABLE `enhance_windows` ADD `made_at` datetime(3);--> statement-breakpoint
-- H6: a window already done was made about when it was last updated.
UPDATE `enhance_windows` SET `made_at` = `updated_at` WHERE `status` = 'done';
