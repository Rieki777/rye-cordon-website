CREATE TABLE `contact_submissions` (
	`id` int AUTO_INCREMENT NOT NULL,
	`name` varchar(255) NOT NULL,
	`email` varchar(320) NOT NULL,
	`inquiryType` enum('village-consulting','one-on-one-coaching','speaking','other') NOT NULL,
	`website` varchar(500),
	`budget` varchar(100),
	`message` text NOT NULL,
	`goals` text,
	`status` enum('new','reviewed','responded','archived') NOT NULL DEFAULT 'new',
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `contact_submissions_id` PRIMARY KEY(`id`)
);
