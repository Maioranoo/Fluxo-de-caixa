import {AccessError} from "./http-security.ts";
import {budgetConsumptionSql,parseBudgetMonth,readBudgets,type BudgetDatabase} from "./budgets.ts";
import type {BudgetAlert,BudgetAlertResponse} from "../budget-alerts.ts";

type Claimed={id:number;budgetId:number;threshold:80|90|100;snapshot:string};
const safe=(value:bigint)=>{
  if(value>BigInt(Number.MAX_SAFE_INTEGER)||value< -BigInt(Number.MAX_SAFE_INTEGER))throw new AccessError("Total excede a precisão financeira segura.",422);
  return Number(value);
};

/** Explicit command only. Existing GET routes never invoke this operation. */
export async function registerBudgetAlerts(db:BudgetDatabase,householdId:number,input:unknown):Promise<BudgetAlertResponse> {
  const month=parseBudgetMonth(input);
  // Preserve the same precision validation as the existing budget consultation.
  await readBudgets(db,householdId,month);
  // The write re-evaluates consumption under SQLite's write lock; no client amount
  // or prior SELECT decides the thresholds. UNIQUE + DO NOTHING chooses one caller.
  const {results}=await db.prepare(`WITH usage AS MATERIALIZED (
    SELECT b.id,b.household_id,b.month,b.category_id,b.limit_cents,
      ${budgetConsumptionSql} AS used,
      c.name AS category_name,
      COALESCE((SELECT MAX(r.threshold) FROM budget_alert_receipts r WHERE r.budget_id=b.id),0) AS previous_max
    FROM monthly_budgets b LEFT JOIN categories c ON c.id=b.category_id AND c.household_id=b.household_id AND c.kind='expense'
    WHERE b.household_id=? AND b.month=?
  ), thresholds(threshold) AS (VALUES(80),(90),(100))
  INSERT INTO budget_alert_receipts(budget_id,threshold)
    SELECT u.id,t.threshold FROM usage u CROSS JOIN thresholds t
    WHERE u.used*100>=u.limit_cents*t.threshold
      AND NOT EXISTS(SELECT 1 FROM usage invalid WHERE invalid.used NOT BETWEEN -9007199254740991 AND 9007199254740991 OR invalid.limit_cents-invalid.used NOT BETWEEN -9007199254740991 AND 9007199254740991)
    ON CONFLICT(budget_id,threshold) DO NOTHING
    RETURNING id,budget_id AS budgetId,threshold,
      (SELECT json_object('householdId',u.household_id,'month',u.month,'categoryId',u.category_id,'categoryName',u.category_name,'limitCents',u.limit_cents,'consumed',CAST(u.used AS TEXT),'previousMax',u.previous_max) FROM usage u WHERE u.id=budget_id) AS snapshot`).bind(householdId,month).all<Claimed>();
  const alerts=new Map<number,BudgetAlert>();
  for(const row of results){
    const snapshot=JSON.parse(row.snapshot) as {householdId:number;month:string;categoryId:number|null;categoryName:string|null;limitCents:number;consumed:string;previousMax:number};
    if(row.threshold<=snapshot.previousMax)continue;
    const consumed=BigInt(snapshot.consumed);
    const alert:BudgetAlert={receiptId:row.id,budgetId:row.budgetId,householdId:snapshot.householdId,month:snapshot.month,categoryId:snapshot.categoryId,categoryName:snapshot.categoryName,threshold:row.threshold,consumedCents:safe(consumed),limitCents:snapshot.limitCents,remainingCents:safe(BigInt(snapshot.limitCents)-consumed)};
    if(!alerts.has(alert.budgetId)||alerts.get(alert.budgetId)!.threshold<alert.threshold)alerts.set(alert.budgetId,alert);
  }
  if(!results.length)await readBudgets(db,householdId,month);
  return {month,alerts:[...alerts.values()].sort((a,b)=>a.budgetId-b.budgetId),registeredThresholdCount:results.length};
}
