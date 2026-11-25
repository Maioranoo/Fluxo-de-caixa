-- Server-side idempotency for manual entries and import commits (docs/IDEMPOTENCIA_LANCAMENTOS.md).
-- Additive only: no existing table is altered and no row is created for historical operations.
-- A row is written in the SAME atomic batch as the entries it protects, so a retry with the same key can
-- never write a second expense, income, installment set or import batch. The UNIQUE index decides races.
CREATE TABLE `request_idempotency` (
 `id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
 `household_id` integer NOT NULL REFERENCES `households`(`id`),
 `idempotency_key` text NOT NULL CHECK (length(`idempotency_key`) BETWEEN 16 AND 64 AND `idempotency_key` NOT GLOB '*[^0-9A-Za-z_-]*'),
 `operation` text NOT NULL CHECK (`operation` IN ('import.commit','expense.create','income.create')),
 `request_hash` text NOT NULL CHECK (length(`request_hash`)=64 AND `request_hash` NOT GLOB '*[^0-9a-f]*'),
 `import_batch_id` integer REFERENCES `import_batches`(`id`) ON DELETE SET NULL,
 `expense_id` integer REFERENCES `expenses`(`id`) ON DELETE SET NULL,
 `income_id` integer REFERENCES `incomes`(`id`) ON DELETE SET NULL,
 `installment_group_id` text,
 `created_at` text NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CHECK ((`operation`='import.commit' AND `expense_id` IS NULL AND `income_id` IS NULL AND `installment_group_id` IS NULL)
   OR (`operation`='expense.create' AND `import_batch_id` IS NULL AND `income_id` IS NULL)
   OR (`operation`='income.create' AND `import_batch_id` IS NULL AND `expense_id` IS NULL AND `installment_group_id` IS NULL))
);
-- One result per key and family: concurrent requests with the same key commit at most once.
CREATE UNIQUE INDEX `idx_request_idempotency_key` ON `request_idempotency` (`household_id`,`idempotency_key`);
-- Deleting an entry or import later keeps the key (reference set to NULL): a late retry never recreates it.
CREATE INDEX `idx_request_idempotency_import_batch` ON `request_idempotency` (`import_batch_id`) WHERE `import_batch_id` IS NOT NULL;
CREATE INDEX `idx_request_idempotency_expense` ON `request_idempotency` (`expense_id`) WHERE `expense_id` IS NOT NULL;
CREATE INDEX `idx_request_idempotency_income` ON `request_idempotency` (`income_id`) WHERE `income_id` IS NOT NULL;
