-- Budgets are advisory. Consumption is always calculated from expenses.
CREATE TABLE `monthly_budgets` (
 `id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
 `household_id` integer NOT NULL REFERENCES `households`(`id`),
 `month` text NOT NULL CHECK (length(`month`)=7 AND `month` GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]' AND substr(`month`,1,4) BETWEEN '2000' AND '2200' AND substr(`month`,6,2) BETWEEN '01' AND '12'),
 `category_id` integer REFERENCES `categories`(`id`) ON DELETE RESTRICT,
 `limit_cents` integer NOT NULL CHECK (typeof(`limit_cents`)='integer' AND `limit_cents` BETWEEN 1 AND 99999999999),
 `created_at` text NOT NULL DEFAULT CURRENT_TIMESTAMP,
 `updated_at` text NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX `idx_budgets_general` ON `monthly_budgets` (`household_id`,`month`) WHERE `category_id` IS NULL;
CREATE UNIQUE INDEX `idx_budgets_category` ON `monthly_budgets` (`household_id`,`month`,`category_id`) WHERE `category_id` IS NOT NULL;
CREATE INDEX `idx_budgets_category_id` ON `monthly_budgets` (`category_id`);
-- Future delivery receipts: one per threshold per monthly budget identity.
-- Editing a limit does not clear receipts; deleting a budget removes its receipts.
CREATE TABLE `budget_alert_receipts` (
 `id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
 `budget_id` integer NOT NULL REFERENCES `monthly_budgets`(`id`) ON DELETE CASCADE,
 `threshold` integer NOT NULL CHECK (`threshold` IN (80,90,100)),
 `created_at` text NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX `idx_budget_alert_threshold` ON `budget_alert_receipts` (`budget_id`,`threshold`);
