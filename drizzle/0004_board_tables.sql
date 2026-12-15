CREATE TABLE `images` (
	`id` text PRIMARY KEY NOT NULL,
	`source_url` text,
	`created_at` text NOT NULL,
	`last_referenced_at` text
);
--> statement-breakpoint
CREATE TABLE `pandle_transactions` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`project_id` integer NOT NULL,
	`kind` text NOT NULL,
	`transaction_id` text NOT NULL,
	`date` text,
	`type` text NOT NULL,
	`amount` text NOT NULL,
	`raw` text NOT NULL,
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `pandle_transactions_unique` ON `pandle_transactions` (`project_id`,`kind`,`transaction_id`);--> statement-breakpoint
CREATE INDEX `pandle_transactions_project` ON `pandle_transactions` (`project_id`);--> statement-breakpoint
ALTER TABLE `clients` ADD `version` integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE `contacts` ADD `version` integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE `projects` ADD `version` integer DEFAULT 1 NOT NULL;
--> statement-breakpoint
PRAGMA defer_foreign_keys=ON;--> statement-breakpoint
CREATE TABLE `__new_lists` (
	`id` text PRIMARY KEY NOT NULL,
	`project_id` integer NOT NULL,
	`title` text NOT NULL,
	`archived` integer DEFAULT 0 NOT NULL,
	`position` text NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
INSERT INTO `__new_lists`("id", "project_id", "title", "archived", "position", "version", "created_at", "updated_at") SELECT "id", "project_id", "title", "archived", 'a0', 1, strftime('%Y-%m-%d %H:%M:%f', 'now'), strftime('%Y-%m-%d %H:%M:%f', 'now') FROM `lists`;--> statement-breakpoint
DROP TABLE `lists`;--> statement-breakpoint
ALTER TABLE `__new_lists` RENAME TO `lists`;--> statement-breakpoint
CREATE INDEX `lists_project` ON `lists` (`project_id`);--> statement-breakpoint
CREATE TABLE `__new_cards` (
	`id` text PRIMARY KEY NOT NULL,
	`list_id` text NOT NULL,
	`title` text NOT NULL,
	`description` text,
	`due_date` text,
	`archived` integer DEFAULT 0 NOT NULL,
	`position` text NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`list_id`) REFERENCES `lists`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
INSERT INTO `__new_cards`("id", "list_id", "title", "description", "due_date", "archived", "position", "version", "created_at", "updated_at") SELECT "id", "list_id", "title", "description", "due_date", 0, 'a0', 1, "created_at", "updated_at" FROM `cards`;--> statement-breakpoint
DROP TABLE `cards`;--> statement-breakpoint
ALTER TABLE `__new_cards` RENAME TO `cards`;--> statement-breakpoint
CREATE INDEX `cards_list` ON `cards` (`list_id`);--> statement-breakpoint
CREATE INDEX `cards_due` ON `cards` (`due_date`);
