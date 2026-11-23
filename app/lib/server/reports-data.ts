import "server-only";
import { and, eq, gte, inArray, isNull, lt, or, sql } from "drizzle-orm";
import { getDb } from "../../../db";
import { AccessError, requireHousehold } from "../../../db/tenancy";
import { categories, expenses, households, incomes } from "../../../db/schema";
import { parseReportPeriod } from "../report-period.ts";
import { aggregateReports } from "./reports-aggregation.ts";

/** Only SELECTs; unlike existing entry points, never provisions a missing membership. */
export async function loadReportsData(request: Request) {
  const context = await requireHousehold(request, { allowBootstrap: false });
  const period = parseReportPeriod(new URL(request.url).searchParams);
  const db = getDb();
  const expenseMonth = sql<string>`coalesce(${expenses.referenceMonth}, substr(${expenses.occurredAt}, 1, 7))`;
  const incomeMonth = sql<string>`substr(${incomes.occurredAt}, 1, 7)`;
  const metadata = { categoryId: categories.id, name: categories.name, iconKey: categories.iconKey, colorKey: categories.colorKey };
  const [familyRows, expenseRows, incomeRows] = await db.batch([
    db.select({ id: households.id, name: households.name, allowIncome: households.allowIncome }).from(households).where(eq(households.id, context.householdId)).limit(1),
    db.select({ ...metadata, categoryId: expenses.categoryId, month: expenseMonth, totalCents: sql<string>`cast(sum(${expenses.amountCents}) as text)`, transactionCount: sql<string>`cast(count(*) as text)` })
      .from(expenses).leftJoin(categories, and(eq(categories.id, expenses.categoryId), eq(categories.householdId, context.householdId), eq(categories.kind, "expense")))
      .where(and(eq(expenses.householdId, context.householdId), or(inArray(expenses.referenceMonth, period.monthKeys), and(isNull(expenses.referenceMonth), gte(expenses.occurredAt, period.startDate), lt(expenses.occurredAt, period.endDateExclusive)))))
      .groupBy(expenseMonth, expenses.categoryId, categories.name, categories.iconKey, categories.colorKey),
    db.select({ ...metadata, categoryId: incomes.categoryId, month: incomeMonth, totalCents: sql<string>`cast(sum(${incomes.amountCents}) as text)`, transactionCount: sql<string>`cast(count(*) as text)` })
      .from(incomes).innerJoin(households, and(eq(households.id, incomes.householdId), eq(households.allowIncome, true)))
      .leftJoin(categories, and(eq(categories.id, incomes.categoryId), eq(categories.householdId, context.householdId), eq(categories.kind, "income")))
      .where(and(eq(incomes.householdId, context.householdId), gte(incomes.occurredAt, period.startDate), lt(incomes.occurredAt, period.endDateExclusive)))
      .groupBy(incomeMonth, incomes.categoryId, categories.name, categories.iconKey, categories.colorKey),
  ]);
  const household = familyRows[0];
  if (!household) throw new AccessError("Família não encontrada.", 404);
  return aggregateReports(household, period, expenseRows, incomeRows);
}
