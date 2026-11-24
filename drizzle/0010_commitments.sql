-- Commitments are planned obligations. They never alter balances, reports, budgets or alerts.
-- Paid/received/remaining amounts are always derived from settlements, never stored.
CREATE TABLE `commitments` (
 `id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
 `household_id` integer NOT NULL REFERENCES `households`(`id`),
 `kind` text NOT NULL CHECK (`kind` IN ('payable','receivable')),
 `description` text NOT NULL CHECK (length(trim(`description`)) BETWEEN 1 AND 160),
 `amount_cents` integer NOT NULL CHECK (typeof(`amount_cents`)='integer' AND `amount_cents` BETWEEN 1 AND 99999999999),
 `due_date` text NOT NULL CHECK (length(`due_date`)=10 AND `due_date` GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]' AND date(`due_date`) IS `due_date` AND `due_date` BETWEEN '2000-01-01' AND '2200-12-31'),
 `category_id` integer REFERENCES `categories`(`id`) ON DELETE RESTRICT,
 `canceled_at` text,
 `created_at` text NOT NULL DEFAULT CURRENT_TIMESTAMP,
 `updated_at` text NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX `idx_commitments_household_due` ON `commitments` (`household_id`,`due_date`,`id`);
CREATE INDEX `idx_commitments_household_kind_due` ON `commitments` (`household_id`,`kind`,`due_date`,`id`);
CREATE INDEX `idx_commitments_category_id` ON `commitments` (`category_id`);
-- Composite parent key: a settlement can only reference a commitment of the same family and kind.
-- While settlements exist, the commitment family and kind cannot change and it cannot be deleted.
CREATE UNIQUE INDEX `idx_commitments_identity` ON `commitments` (`id`,`household_id`,`kind`);
-- Future settlements (Phase 4.2). Each one must be written in the same atomic batch as exactly one
-- accounting entry: an expense for payables or an income for receivables.
CREATE TABLE `commitment_settlements` (
 `id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
 `commitment_id` integer NOT NULL,
 `household_id` integer NOT NULL REFERENCES `households`(`id`),
 `kind` text NOT NULL CHECK (`kind` IN ('payable','receivable')),
 `idempotency_key` text NOT NULL CHECK (length(`idempotency_key`) BETWEEN 16 AND 64 AND `idempotency_key` NOT GLOB '*[^0-9A-Za-z_-]*'),
 `amount_cents` integer NOT NULL CHECK (typeof(`amount_cents`)='integer' AND `amount_cents` BETWEEN 1 AND 99999999999),
 `settled_on` text NOT NULL CHECK (length(`settled_on`)=10 AND `settled_on` GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]' AND date(`settled_on`) IS `settled_on` AND `settled_on` BETWEEN '2000-01-01' AND '2200-12-31'),
 `expense_id` integer REFERENCES `expenses`(`id`) ON DELETE RESTRICT,
 `income_id` integer REFERENCES `incomes`(`id`) ON DELETE RESTRICT,
 `created_at` text NOT NULL DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY (`commitment_id`,`household_id`,`kind`) REFERENCES `commitments`(`id`,`household_id`,`kind`) ON DELETE RESTRICT,
 CHECK ((`kind`='payable' AND `expense_id` IS NOT NULL AND `income_id` IS NULL) OR (`kind`='receivable' AND `income_id` IS NOT NULL AND `expense_id` IS NULL))
);
-- Retrying the same request can never create a second settlement.
CREATE UNIQUE INDEX `idx_settlements_idempotency` ON `commitment_settlements` (`household_id`,`idempotency_key`);
-- One accounting entry can settle at most one installment of one commitment.
CREATE UNIQUE INDEX `idx_settlements_expense` ON `commitment_settlements` (`expense_id`) WHERE `expense_id` IS NOT NULL;
CREATE UNIQUE INDEX `idx_settlements_income` ON `commitment_settlements` (`income_id`) WHERE `income_id` IS NOT NULL;
CREATE INDEX `idx_settlements_commitment` ON `commitment_settlements` (`commitment_id`);
