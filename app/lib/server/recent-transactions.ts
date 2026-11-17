import { and, desc, eq, lte, sql } from "drizzle-orm";
import type { getDb } from "../../../db";
import { categories, expenses, incomes } from "../../../db/schema";

/** Actual occurrence date, across all months; future and undated rows are not recent actual spending. */
export function recentTransactionQueries(db: ReturnType<typeof getDb>, householdId: number, through: string, allowIncome: boolean) {
  return [
    db.select({id:expenses.id,description:expenses.description,amountCents:expenses.amountCents,occurredAt:expenses.occurredAt,category:categories.name,paymentMethod:expenses.paymentMethod})
      .from(expenses).leftJoin(categories,and(eq(expenses.categoryId,categories.id),eq(categories.householdId,householdId)))
      .where(and(eq(expenses.householdId,householdId),lte(expenses.occurredAt,through)))
      .orderBy(desc(expenses.occurredAt),desc(expenses.id)).limit(3),
    db.select({id:incomes.id,description:incomes.description,amountCents:incomes.amountCents,occurredAt:incomes.occurredAt,category:categories.name})
      .from(incomes).leftJoin(categories,and(eq(incomes.categoryId,categories.id),eq(categories.householdId,householdId)))
      .where(and(eq(incomes.householdId,householdId),lte(incomes.occurredAt,through),allowIncome?undefined:sql`0`))
      .orderBy(desc(incomes.occurredAt),desc(incomes.id)).limit(3),
  ] as const;
}
