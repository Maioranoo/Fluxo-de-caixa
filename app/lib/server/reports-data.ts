import "server-only";
import { and, eq, gte, inArray, isNull, lt, or, sql } from "drizzle-orm";
import { getDb } from "../../../db";
import { AccessError, requireHousehold } from "../../../db/tenancy";
import { categories, expenses, households, incomes } from "../../../db/schema";
import { InvalidReportPeriodError, parseReportPeriod, previousReportPeriod } from "../report-period.ts";
import { aggregateReports } from "./reports-aggregation.ts";
import { buildReportComparison } from "./report-comparison.ts";

/** Only SELECTs; unlike existing entry points, never provisions a missing membership. */
export async function loadReportsData(request: Request) {
  const context = await requireHousehold(request, { allowBootstrap: false });
  const params = new URL(request.url).searchParams;
  const comparison = params.get("compare");
  if (comparison !== null) {
    if (comparison !== "previous" || params.getAll("compare").length !== 1) throw new InvalidReportPeriodError("Selecione uma comparação válida: compare=previous, sem repetições.");
    params.delete("compare");
  }
  const period = parseReportPeriod(params);
  const previous = comparison === "previous" ? previousReportPeriod(period) : null;
  const monthKeys = previous ? [...previous.monthKeys, ...period.monthKeys] : period.monthKeys;
  const startDate = previous?.startDate ?? period.startDate;
  const db = getDb();
  const expenseMonth = sql<string>`coalesce(${expenses.referenceMonth}, substr(${expenses.occurredAt}, 1, 7))`;
  const incomeMonth = sql<string>`substr(${incomes.occurredAt}, 1, 7)`;
  const metadata = { categoryId: categories.id, name: categories.name, iconKey: categories.iconKey, colorKey: categories.colorKey };
  const [familyRows, expenseRows, incomeRows] = await db.batch([
    db.select({ id: households.id, name: households.name, allowIncome: households.allowIncome }).from(households).where(eq(households.id, context.householdId)).limit(1),
    db.select({ ...metadata, categoryId: expenses.categoryId, month: expenseMonth, totalCents: sql<string>`cast(sum(${expenses.amountCents}) as text)`, transactionCount: sql<string>`cast(count(*) as text)` })
      .from(expenses).leftJoin(categories, and(eq(categories.id, expenses.categoryId), eq(categories.householdId, context.householdId), eq(categories.kind, "expense")))
      .where(and(eq(expenses.householdId, context.householdId), or(inArray(expenses.referenceMonth, monthKeys), and(isNull(expenses.referenceMonth), gte(expenses.occurredAt, startDate), lt(expenses.occurredAt, period.endDateExclusive))), /* effective only (reversed settlements excluded) */ sql`NOT EXISTS (SELECT 1 FROM commitment_settlements es JOIN settlement_reversals er ON er.settlement_id=es.id WHERE es.expense_id=${expenses.id})`))
      .groupBy(expenseMonth, expenses.categoryId, categories.name, categories.iconKey, categories.colorKey),
    db.select({ ...metadata, categoryId: incomes.categoryId, month: incomeMonth, totalCents: sql<string>`cast(sum(${incomes.amountCents}) as text)`, transactionCount: sql<string>`cast(count(*) as text)` })
      .from(incomes).innerJoin(households, and(eq(households.id, incomes.householdId), eq(households.allowIncome, true)))
      .leftJoin(categories, and(eq(categories.id, incomes.categoryId), eq(categories.householdId, context.householdId), eq(categories.kind, "income")))
      .where(and(eq(incomes.householdId, context.householdId), gte(incomes.occurredAt, startDate), lt(incomes.occurredAt, period.endDateExclusive), sql`NOT EXISTS (SELECT 1 FROM commitment_settlements es JOIN settlement_reversals er ON er.settlement_id=es.id WHERE es.income_id=${incomes.id})`))
      .groupBy(incomeMonth, incomes.categoryId, categories.name, categories.iconKey, categories.colorKey),
  ]);
  const household = familyRows[0];
  if (!household) throw new AccessError("Família não encontrada.", 404);
  const currentMonths = new Set(period.monthKeys);
  const report = aggregateReports(household, period, expenseRows.filter(row => currentMonths.has(row.month)), incomeRows.filter(row => currentMonths.has(row.month)));
  if (comparison === null) return report;
  if (!previous) return { ...report, comparison: { status: "unavailable" as const, reason: "period_before_supported_range" as const } };
  const previousMonths = new Set(previous.monthKeys);
  const previousReport = aggregateReports(household, previous, expenseRows.filter(row => previousMonths.has(row.month)), incomeRows.filter(row => previousMonths.has(row.month)));
  return { ...report, comparison: buildReportComparison(report, previousReport) };
}
