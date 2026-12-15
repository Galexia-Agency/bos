ALTER TABLE `products` ADD `version` integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE `cards` DROP COLUMN `updated_by`;--> statement-breakpoint
ALTER TABLE `cards` DROP COLUMN `assignee`;