-- Auditable reversal of a commitment settlement. Nothing is deleted or rewritten: the settlement and its
-- expense/income stay as recorded; this row marks them as no longer financially effective.
-- An entry linked to a reversed settlement is excluded from balances, Extrato, reports, budgets and alerts,
-- in its ORIGINAL competence (error correction). Reversal rows are append-only.
CREATE TABLE `settlement_reversals` (
 `id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
 `settlement_id` integer NOT NULL REFERENCES `commitment_settlements`(`id`) ON DELETE RESTRICT,
 `household_id` integer NOT NULL REFERENCES `households`(`id`),
 `idempotency_key` text NOT NULL CHECK (length(`idempotency_key`) BETWEEN 16 AND 64 AND `idempotency_key` NOT GLOB '*[^0-9A-Za-z_-]*'),
 `reason` text NOT NULL CHECK (length(trim(`reason`)) BETWEEN 3 AND 300),
 `reversed_by` text NOT NULL CHECK (length(trim(`reversed_by`)) BETWEEN 1 AND 80),
 `reversed_on` text NOT NULL CHECK (length(`reversed_on`)=10 AND `reversed_on` GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]' AND date(`reversed_on`) IS `reversed_on` AND `reversed_on` BETWEEN '2000-01-01' AND '2200-12-31'),
 `created_at` text NOT NULL DEFAULT CURRENT_TIMESTAMP
);
-- A settlement can be reversed at most once, no matter how many concurrent requests arrive.
CREATE UNIQUE INDEX `idx_reversals_settlement` ON `settlement_reversals` (`settlement_id`);
-- Retrying the same reversal request can never create a second reversal.
CREATE UNIQUE INDEX `idx_reversals_idempotency` ON `settlement_reversals` (`household_id`,`idempotency_key`);
