import { sql } from "drizzle-orm";
import { check, index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import type { CategoryColorKey, CategoryIconKey } from "../app/lib/category-appearance";

export const requestRateLimits = sqliteTable("request_rate_limits", {
  bucketKey: text("bucket_key").primaryKey(),
  hits: integer("hits").notNull(),
  expiresAt: integer("expires_at").notNull(),
}, t => [index("idx_request_rate_limits_expires").on(t.expiresAt)]);

export const households = sqliteTable("households", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  slug: text("slug").notNull(),
  allowIncome: integer("allow_income", { mode: "boolean" }).notNull().default(false),
  createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
}, t => [uniqueIndex("idx_households_slug").on(t.slug)]);

export const householdMembers = sqliteTable("household_members", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  householdId: integer("household_id").notNull().references(() => households.id),
  userId: text("user_id"),
  email: text("email").notNull(),
  displayName: text("display_name").notNull(),
  role: text("role").notNull().default("member"),
  createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
}, t => [
  uniqueIndex("idx_household_members_email").on(t.email),
  uniqueIndex("idx_household_members_user_id").on(t.userId),
  index("idx_household_members_household").on(t.householdId),
]);

export const categories = sqliteTable("categories", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  householdId: integer("household_id").references(() => households.id),
  name: text("name").notNull(),
  kind: text("kind").$type<"expense" | "income">().notNull().default("expense"),
  iconKey: text("icon_key").$type<CategoryIconKey>(),
  colorKey: text("color_key").$type<CategoryColorKey>(),
}, t => [uniqueIndex("idx_categories_household_name").on(t.householdId, t.name)]);

export const paymentMethods = sqliteTable("payment_methods", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  householdId: integer("household_id").notNull().references(() => households.id),
  key: text("key").notNull(),
  name: text("name").notNull(),
  isCard: integer("is_card", { mode: "boolean" }).notNull().default(false),
  createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
}, t => [
  uniqueIndex("idx_payment_methods_household_name").on(t.householdId, t.name),
  uniqueIndex("idx_payment_methods_household_key").on(t.householdId, t.key),
]);

export const importBatches = sqliteTable("import_batches", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  householdId: integer("household_id").notNull().references(() => households.id),
  originalFilename: text("original_filename").notNull(),
  fileHash: text("file_hash").notNull(),
  sourceType: text("source_type").notNull(),
  mode: text("mode").notNull(),
  referenceMonth: text("reference_month").notNull(),
  importedByMemberId: integer("imported_by_member_id").references(() => householdMembers.id, { onDelete: "set null" }),
  importedByName: text("imported_by_name").notNull(),
  defaultPaymentMethod: text("default_payment_method"),
  defaultPerson: text("default_person"),
  itemCount: integer("item_count").notNull(),
  totalCents: integer("total_cents").notNull(),
  createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
}, t => [
  index("idx_import_batches_household_month").on(t.householdId, t.referenceMonth),
  index("idx_import_batches_household_hash").on(t.householdId, t.fileHash),
]);

export const categoryRules = sqliteTable("category_rules", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  householdId: integer("household_id").notNull().references(() => households.id),
  categoryId: integer("category_id").notNull().references(() => categories.id),
  pattern: text("pattern").notNull(),
  source: text("source").notNull().default("learned"),
  createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  updatedAt: text("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
}, t => [uniqueIndex("idx_category_rules_household_pattern").on(t.householdId, t.pattern)]);

export const importBatchCategories = sqliteTable("import_batch_categories", {
  importBatchId: integer("import_batch_id").notNull().references(() => importBatches.id, { onDelete: "cascade" }),
  categoryId: integer("category_id").notNull().references(() => categories.id),
}, t => [uniqueIndex("idx_import_batch_categories_pair").on(t.importBatchId, t.categoryId)]);

export const expenses = sqliteTable("expenses", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  installmentGroupId: text("installment_group_id"),
  householdId: integer("household_id").references(() => households.id),
  amountCents: integer("amount_cents").notNull(),
  description: text("description"),
  categoryId: integer("category_id").references(() => categories.id),
  paymentMethod: text("payment_method"),
  person: text("person"),
  occurredAt: text("occurred_at"),
  importBatchId: integer("import_batch_id").references(() => importBatches.id, { onDelete: "cascade" }),
  referenceMonth: text("reference_month"),
  importFingerprint: text("import_fingerprint"),
  createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
}, t => [
  index("idx_expenses_household_date").on(t.householdId, t.occurredAt),
  index("idx_expenses_household_category_date").on(t.householdId, t.categoryId, t.occurredAt),
  index("idx_expenses_household_payment_date").on(t.householdId, t.paymentMethod, t.occurredAt),
  index("idx_expenses_household_reference_month").on(t.householdId, t.referenceMonth),
  index("idx_expenses_household_fingerprint").on(t.householdId, t.importFingerprint),
  index("idx_expenses_import_batch").on(t.importBatchId),
  index("idx_expenses_household_installments").on(t.householdId, t.installmentGroupId),
]);

export const incomes = sqliteTable("incomes", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  householdId: integer("household_id").notNull().references(() => households.id),
  amountCents: integer("amount_cents").notNull(),
  description: text("description").notNull(),
  categoryId: integer("category_id").references(() => categories.id),
  person: text("person").notNull(),
  occurredAt: text("occurred_at").notNull(),
  createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
}, t => [
  index("idx_incomes_household_date").on(t.householdId, t.occurredAt),
  index("idx_incomes_household_category_date").on(t.householdId, t.categoryId, t.occurredAt),
]);

// No stored consumption: real expenses remain the only financial source.
export const monthlyBudgets = sqliteTable("monthly_budgets", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  householdId: integer("household_id").notNull().references(() => households.id),
  month: text("month").notNull(),
  categoryId: integer("category_id").references(() => categories.id, { onDelete: "restrict" }),
  limitCents: integer("limit_cents").notNull(),
  createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  updatedAt: text("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
}, t => [
  uniqueIndex("idx_budgets_general").on(t.householdId,t.month).where(sql`${t.categoryId} IS NULL`),
  uniqueIndex("idx_budgets_category").on(t.householdId,t.month,t.categoryId).where(sql`${t.categoryId} IS NOT NULL`),
  index("idx_budgets_category_id").on(t.categoryId),
  check("budget_month_valid",sql`length(${t.month})=7 AND ${t.month} GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]' AND substr(${t.month},1,4) BETWEEN '2000' AND '2200' AND substr(${t.month},6,2) BETWEEN '01' AND '12'`),
  check("budget_limit_valid",sql`typeof(${t.limitCents})='integer' AND ${t.limitCents} BETWEEN 1 AND 99999999999`),
]);

export const budgetAlertReceipts = sqliteTable("budget_alert_receipts", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  budgetId: integer("budget_id").notNull().references(() => monthlyBudgets.id, { onDelete: "cascade" }),
  threshold: integer("threshold").$type<80 | 90 | 100>().notNull(),
  createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
}, t => [uniqueIndex("idx_budget_alert_threshold").on(t.budgetId,t.threshold),check("budget_threshold_valid",sql`${t.threshold} IN (80,90,100)`)]);

// Planned obligations only (drizzle/0010_commitments.sql). Settled/remaining amounts are derived
// from settlements; a pending commitment never touches balances, reports, budgets or alerts.
export const commitments = sqliteTable("commitments", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  householdId: integer("household_id").notNull().references(() => households.id),
  kind: text("kind").$type<"payable" | "receivable">().notNull(),
  description: text("description").notNull(),
  amountCents: integer("amount_cents").notNull(),
  dueDate: text("due_date").notNull(),
  categoryId: integer("category_id").references(() => categories.id, { onDelete: "restrict" }),
  canceledAt: text("canceled_at"),
  createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  updatedAt: text("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
}, t => [
  index("idx_commitments_household_due").on(t.householdId,t.dueDate,t.id),
  index("idx_commitments_household_kind_due").on(t.householdId,t.kind,t.dueDate,t.id),
  index("idx_commitments_category_id").on(t.categoryId),
  uniqueIndex("idx_commitments_identity").on(t.id,t.householdId,t.kind),
]);

// Future settlements (Phase 4.2): append-only, idempotent, each tied to exactly one accounting entry.
export const commitmentSettlements = sqliteTable("commitment_settlements", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  commitmentId: integer("commitment_id").notNull(),
  householdId: integer("household_id").notNull().references(() => households.id),
  kind: text("kind").$type<"payable" | "receivable">().notNull(),
  idempotencyKey: text("idempotency_key").notNull(),
  amountCents: integer("amount_cents").notNull(),
  settledOn: text("settled_on").notNull(),
  expenseId: integer("expense_id").references(() => expenses.id, { onDelete: "restrict" }),
  incomeId: integer("income_id").references(() => incomes.id, { onDelete: "restrict" }),
  createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
}, t => [
  uniqueIndex("idx_settlements_idempotency").on(t.householdId,t.idempotencyKey),
  uniqueIndex("idx_settlements_expense").on(t.expenseId).where(sql`${t.expenseId} IS NOT NULL`),
  uniqueIndex("idx_settlements_income").on(t.incomeId).where(sql`${t.incomeId} IS NOT NULL`),
  index("idx_settlements_commitment").on(t.commitmentId),
]);

// Auditable reversal (drizzle/0011_settlement_reversals.sql): marks a settlement and its entry as no longer effective.
export const settlementReversals = sqliteTable("settlement_reversals", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  settlementId: integer("settlement_id").notNull().references(() => commitmentSettlements.id, { onDelete: "restrict" }),
  householdId: integer("household_id").notNull().references(() => households.id),
  idempotencyKey: text("idempotency_key").notNull(),
  reason: text("reason").notNull(),
  reversedBy: text("reversed_by").notNull(),
  reversedOn: text("reversed_on").notNull(),
  createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
}, t => [
  uniqueIndex("idx_reversals_settlement").on(t.settlementId),
  uniqueIndex("idx_reversals_idempotency").on(t.householdId,t.idempotencyKey),
]);

// Server-side idempotency of manual entries and import commits (drizzle/0012_request_idempotency.sql).
// Written in the same atomic batch as the entries; only queried when a request carries an idempotency key.
export const requestIdempotency = sqliteTable("request_idempotency", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  householdId: integer("household_id").notNull().references(() => households.id),
  idempotencyKey: text("idempotency_key").notNull(),
  operation: text("operation").$type<"import.commit" | "expense.create" | "income.create">().notNull(),
  requestHash: text("request_hash").notNull(),
  importBatchId: integer("import_batch_id").references(() => importBatches.id, { onDelete: "set null" }),
  expenseId: integer("expense_id").references(() => expenses.id, { onDelete: "set null" }),
  incomeId: integer("income_id").references(() => incomes.id, { onDelete: "set null" }),
  installmentGroupId: text("installment_group_id"),
  createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
}, t => [
  uniqueIndex("idx_request_idempotency_key").on(t.householdId,t.idempotencyKey),
  index("idx_request_idempotency_import_batch").on(t.importBatchId).where(sql`${t.importBatchId} IS NOT NULL`),
  index("idx_request_idempotency_expense").on(t.expenseId).where(sql`${t.expenseId} IS NOT NULL`),
  index("idx_request_idempotency_income").on(t.incomeId).where(sql`${t.incomeId} IS NOT NULL`),
]);
