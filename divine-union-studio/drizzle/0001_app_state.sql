CREATE TABLE `app_state` (
	`key` varchar(64) NOT NULL,
	`value` text NOT NULL,
	`updated_at` datetime(3) NOT NULL,
	CONSTRAINT `app_state_key` PRIMARY KEY(`key`)
);
