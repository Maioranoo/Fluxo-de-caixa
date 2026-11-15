import { sql } from "drizzle-orm";
import { expenses } from "../../../db/schema.ts";

/** Evaluate after the expense mutation, inside the same D1 batch transaction. */
export function importBatchTotalsValues(batchId: number, householdId: number) {
  return {
    totalCents: sql<number>`(select coalesce(sum(${expenses.amountCents}), 0) from ${expenses} where ${expenses.importBatchId} = ${batchId} and ${expenses.householdId} = ${householdId})`,
    itemCount: sql<number>`(select count(*) from ${expenses} where ${expenses.importBatchId} = ${batchId} and ${expenses.householdId} = ${householdId})`,
  };
}
