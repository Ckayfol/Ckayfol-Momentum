CREATE TABLE `attachment_processing_jobs` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`attachment_id` integer NOT NULL,
	`provider_id` integer,
	`storage_object_id` integer,
	`job_type` text NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`progress_x100` integer DEFAULT 0 NOT NULL,
	`input_json` text DEFAULT '{}' NOT NULL,
	`result_json` text,
	`error_message` text,
	`attempts` integer DEFAULT 0 NOT NULL,
	`max_attempts` integer DEFAULT 3 NOT NULL,
	`started_at` text,
	`finished_at` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`attachment_id`) REFERENCES `attachments`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`provider_id`) REFERENCES `storage_providers`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`storage_object_id`) REFERENCES `attachment_storage_objects`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `attachment_processing_jobs_attachment_id_idx` ON `attachment_processing_jobs` (`attachment_id`);--> statement-breakpoint
CREATE INDEX `attachment_processing_jobs_status_idx` ON `attachment_processing_jobs` (`status`);--> statement-breakpoint
CREATE TABLE `attachment_storage_objects` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`attachment_id` integer NOT NULL,
	`provider_id` integer NOT NULL,
	`object_role` text NOT NULL,
	`status` text DEFAULT 'available' NOT NULL,
	`active` integer DEFAULT false NOT NULL,
	`object_path` text,
	`remote_object_id` text,
	`remote_url` text,
	`file_name` text NOT NULL,
	`mime_type` text NOT NULL,
	`size_bytes` integer NOT NULL,
	`checksum_sha256` text,
	`error_message` text,
	`last_verified_at` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`attachment_id`) REFERENCES `attachments`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`provider_id`) REFERENCES `storage_providers`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE INDEX `attachment_storage_objects_attachment_id_idx` ON `attachment_storage_objects` (`attachment_id`);--> statement-breakpoint
CREATE INDEX `attachment_storage_objects_provider_id_idx` ON `attachment_storage_objects` (`provider_id`);--> statement-breakpoint
CREATE INDEX `attachment_storage_objects_status_idx` ON `attachment_storage_objects` (`status`);--> statement-breakpoint
CREATE UNIQUE INDEX `attachment_storage_objects_remote_object_uidx` ON `attachment_storage_objects` (`provider_id`,`remote_object_id`);--> statement-breakpoint
CREATE TABLE `attachments` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`task_id` integer NOT NULL,
	`file_name` text NOT NULL,
	`file_path` text,
	`mime_type` text NOT NULL,
	`source` text DEFAULT 'manual' NOT NULL,
	`size_bytes` integer NOT NULL,
	`type` text NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`storage_policy` text DEFAULT 'local_original' NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`task_id`) REFERENCES `tasks`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `clients` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `comments` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`task_id` integer NOT NULL,
	`body_markdown` text NOT NULL,
	`body_content_json` text DEFAULT '{"type":"doc","content":[]}' NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`task_id`) REFERENCES `tasks`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `projects` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `requirements` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`title` text NOT NULL,
	`description_markdown` text DEFAULT '' NOT NULL,
	`status` text DEFAULT 'active' NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `settings` (
	`key` text PRIMARY KEY NOT NULL,
	`value_json` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `storage_providers` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`provider_key` text NOT NULL,
	`name` text NOT NULL,
	`provider_type` text NOT NULL,
	`role` text DEFAULT 'backup' NOT NULL,
	`enabled` integer DEFAULT true NOT NULL,
	`priority` integer DEFAULT 100 NOT NULL,
	`config_json` text DEFAULT '{}' NOT NULL,
	`credentials_ref` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `storage_providers_provider_key_uidx` ON `storage_providers` (`provider_key`);--> statement-breakpoint
CREATE INDEX `storage_providers_provider_type_idx` ON `storage_providers` (`provider_type`);--> statement-breakpoint
CREATE TABLE `subprojects` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`project_id` integer,
	`name` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE TABLE `tags` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `task_tags` (
	`task_id` integer NOT NULL,
	`tag_id` integer NOT NULL,
	PRIMARY KEY(`task_id`, `tag_id`),
	FOREIGN KEY (`task_id`) REFERENCES `tasks`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`tag_id`) REFERENCES `tags`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `tasks` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`parent_task_id` integer,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`requirement_id` integer,
	`title` text NOT NULL,
	`description_markdown` text DEFAULT '' NOT NULL,
	`description_content_json` text DEFAULT '{"type":"doc","content":[]}' NOT NULL,
	`status` text DEFAULT 'todo' NOT NULL,
	`priority` text DEFAULT 'normal' NOT NULL,
	`client_id` integer,
	`project_id` integer,
	`subproject_id` integer,
	`assigned_to` text DEFAULT 'Unassigned' NOT NULL,
	`deadline` text,
	`eta_hours_x100` integer DEFAULT 0 NOT NULL,
	`project` text DEFAULT '' NOT NULL,
	`external_url` text,
	`external_id` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`parent_task_id`) REFERENCES `tasks`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`requirement_id`) REFERENCES `requirements`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`client_id`) REFERENCES `clients`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`subproject_id`) REFERENCES `subprojects`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE TABLE `time_entries` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`task_id` integer NOT NULL,
	`date` text NOT NULL,
	`duration_hours_x100` integer NOT NULL,
	`billable` integer DEFAULT true NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`task_id`) REFERENCES `tasks`(`id`) ON UPDATE no action ON DELETE cascade
);
