import { sql } from "drizzle-orm";

/**
 * Single definition of a financially EFFECTIVE entry. An expense or income linked to a reversed commitment
 * settlement stays stored (audit) but no longer counts anywhere: balances, Extrato, reports, comparisons,
 * budget consumption and alerts. Ordinary entries are never linked to settlements and are always effective.
 * The reversal applies to the entry's original competence (correction of an error), not to the reversal date.
 */
export const reversedSettlementSql = (settlement: string) =>
  `EXISTS (SELECT 1 FROM settlement_reversals rv WHERE rv.settlement_id=${settlement}.id)`;
export const validSettlementSql = (settlement: string) => `NOT ${reversedSettlementSql(settlement)}`;
export const effectiveExpenseSql = (expense: string) =>
  `NOT EXISTS (SELECT 1 FROM commitment_settlements es JOIN settlement_reversals er ON er.settlement_id=es.id WHERE es.expense_id=${expense}.id)`;
export const effectiveIncomeSql = (income: string) =>
  `NOT EXISTS (SELECT 1 FROM commitment_settlements es JOIN settlement_reversals er ON er.settlement_id=es.id WHERE es.income_id=${income}.id)`;
/** Drizzle filters for the unaliased `expenses` / `incomes` tables, built from the same definitions above. */
export const effectiveExpenseFilter = () => sql.raw(effectiveExpenseSql(`"expenses"`));
export const effectiveIncomeFilter = () => sql.raw(effectiveIncomeSql(`"incomes"`));
