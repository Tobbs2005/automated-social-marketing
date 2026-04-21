CREATE TABLE `schedule_rules` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`active` integer DEFAULT true NOT NULL,
	`account_id` integer NOT NULL,
	`content_type` text NOT NULL,
	`spec_json` text DEFAULT '{}' NOT NULL,
	`every_days` integer DEFAULT 1 NOT NULL,
	`run_at_local_hhmm` text DEFAULT '09:00' NOT NULL,
	`last_run_at` integer,
	`next_run_at` integer NOT NULL,
	`created_at` integer DEFAULT (unixepoch('now','subsec') * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch('now','subsec') * 1000) NOT NULL,
	FOREIGN KEY (`account_id`) REFERENCES `accounts`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `schools` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`slug` text NOT NULL,
	`name` text NOT NULL,
	`domain` text,
	`city` text,
	`state` text,
	`hero_image_url` text,
	`logo_url` text,
	`wikipedia_url` text,
	`acceptance_rate` integer,
	`sat_mid50_low` integer,
	`sat_mid50_high` integer,
	`act_mid50_low` integer,
	`act_mid50_high` integer,
	`enrollment` integer,
	`avg_net_price` integer,
	`scorecard_json` text,
	`cache_expires_at` integer NOT NULL,
	`created_at` integer DEFAULT (unixepoch('now','subsec') * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch('now','subsec') * 1000) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `schools_slug_unique` ON `schools` (`slug`);