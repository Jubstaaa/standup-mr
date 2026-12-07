CREATE TABLE IF NOT EXISTS `accounts` (
	`access_token` text NOT NULL,
	`connection_id` text NOT NULL,
	`expires_at` integer,
	`host` text NOT NULL,
	`id` text PRIMARY KEY NOT NULL,
	`provider` text NOT NULL,
	`refresh_claimed_until` integer,
	`refresh_token` text,
	`source` text NOT NULL,
	`username` text NOT NULL,
	FOREIGN KEY (`connection_id`) REFERENCES `connections`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `accounts_connectionId_provider_host_unique` ON `accounts` (`connection_id`,`provider`,`host`);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `connection_instances` (
	`client_id` text NOT NULL,
	`client_secret` text NOT NULL,
	`connection_id` text NOT NULL,
	`created_at` integer NOT NULL,
	`host` text NOT NULL,
	`kind` text NOT NULL,
	`verified_at` integer,
	PRIMARY KEY(`connection_id`, `kind`, `host`),
	FOREIGN KEY (`connection_id`) REFERENCES `connections`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `connections` (
	`activated_at` integer,
	`created_at` integer NOT NULL,
	`id` text PRIMARY KEY NOT NULL,
	`last_used_at` integer NOT NULL,
	`webhook` text
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `pending` (
	`browser_hash` text NOT NULL,
	`connection_id` text NOT NULL,
	`created_at` integer NOT NULL,
	`finished_redirect` text,
	`id` text PRIMARY KEY NOT NULL,
	`oauth_query` text NOT NULL,
	`upstream_return` text,
	`upstream_state` text,
	FOREIGN KEY (`connection_id`) REFERENCES `connections`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `pending_upstream_state` ON `pending` (`upstream_state`);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `schedules` (
	`connection_id` text PRIMARY KEY NOT NULL,
	`days` text NOT NULL,
	`last_error` text,
	`last_sent_at` integer,
	`last_warning` text,
	`next_run_at` integer NOT NULL,
	`time` text NOT NULL,
	`timezone` text NOT NULL,
	FOREIGN KEY (`connection_id`) REFERENCES `connections`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `schedules_next_run` ON `schedules` (`next_run_at`);