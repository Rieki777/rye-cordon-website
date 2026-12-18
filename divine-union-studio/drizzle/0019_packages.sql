CREATE TABLE `packages` (
	`id` varchar(26) NOT NULL,
	`piece_id` varchar(40) NOT NULL,
	`order_id` varchar(26) NOT NULL,
	`lane` varchar(32) NOT NULL DEFAULT 'divine-union',
	`platform` varchar(32) NOT NULL,
	`version` int NOT NULL,
	`render_id` varchar(26),
	`fields` json NOT NULL,
	`lint` json NOT NULL,
	`status` enum('draft','ready','approved','excluded') NOT NULL,
	`edited` json,
	`recipe` varchar(64) NOT NULL,
	`zip_key` varchar(512),
	`created_at` datetime(3) NOT NULL,
	`updated_at` datetime(3) NOT NULL,
	CONSTRAINT `packages_id` PRIMARY KEY(`id`),
	CONSTRAINT `packages_piece_platform_version` UNIQUE(`piece_id`,`platform`,`version`)
);
--> statement-breakpoint
CREATE INDEX `packages_lane` ON `packages` (`lane`,`platform`);