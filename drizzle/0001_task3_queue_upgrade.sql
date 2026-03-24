PRAGMA foreign_keys=OFF;
--> statement-breakpoint
CREATE TABLE `__new_publish_tasks` (
  `id` text PRIMARY KEY NOT NULL,
  `task_type` text DEFAULT 'publish' NOT NULL,
  `entity_id` text NOT NULL,
  `status` text DEFAULT 'queued' NOT NULL,
  `retry_count` integer DEFAULT 0 NOT NULL,
  `last_error` text,
  `started_at` text,
  `completed_at` text,
  `created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
  `updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL
);
--> statement-breakpoint
INSERT INTO `__new_publish_tasks` (
  `id`,
  `task_type`,
  `entity_id`,
  `status`,
  `retry_count`,
  `last_error`,
  `started_at`,
  `completed_at`,
  `created_at`,
  `updated_at`
)
SELECT
  CAST(`id` AS text) AS `id`,
  `task_type`,
  CAST(`publish_product_id` AS text) AS `entity_id`,
  CASE
    WHEN `status` = 'pending' THEN 'queued'
    ELSE `status`
  END AS `status`,
  `retry_count`,
  `last_error`,
  `executed_at` AS `started_at`,
  CASE
    WHEN `status` IN ('succeeded', 'failed', 'paused') THEN `executed_at`
    ELSE NULL
  END AS `completed_at`,
  `created_at`,
  `created_at` AS `updated_at`
FROM `publish_tasks`;
--> statement-breakpoint
DROP TABLE `publish_tasks`;
--> statement-breakpoint
ALTER TABLE `__new_publish_tasks` RENAME TO `publish_tasks`;
--> statement-breakpoint
CREATE INDEX `publish_tasks_status_created_at_idx` ON `publish_tasks` (`status`, `created_at`);
--> statement-breakpoint
CREATE INDEX `publish_tasks_type_entity_idx` ON `publish_tasks` (`task_type`, `entity_id`);
--> statement-breakpoint
PRAGMA foreign_keys=ON;
