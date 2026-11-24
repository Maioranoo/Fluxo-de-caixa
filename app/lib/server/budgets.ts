import { AccessError } from "./http-security.ts";
import { effectiveExpenseSql } from "./effective-entries.ts";

export type BudgetDatabase = { prepare(sql: string): {
  bind(...values: (string | number | null)[]): ReturnType<BudgetDatabase["prepare"]>;
  first<T>(): Promise<T | null>;
  all<T>(): Promise<{ results: T[] }>;
} };
type BudgetRow = { id: number; householdId: number; month: string; categoryId: number | null; limitCents: number; createdAt: string; updatedAt: string };
const columns = 'id,household_id AS householdId,month,category_id AS categoryId,limit_cents AS limitCents,created_at AS createdAt,updated_at AS updatedAt';
// Shared exact competence rule. The alias b always denotes an owned monthly budget.
// Effective expenses only: entries of reversed settlements no longer consume budgets (nor trigger alerts).
export const budgetConsumptionSql = `COALESCE((SELECT SUM(e.amount_cents) FROM expenses e WHERE e.household_id=b.household_id AND COALESCE(e.reference_month,substr(e.occurred_at,1,7))=b.month AND (b.category_id IS NULL OR e.category_id=b.category_id) AND ${effectiveExpenseSql("e")}),0)`;
const fail = (message: string, status=400): never => { throw new AccessError(message,status); };
export function parseBudgetMonth(value: unknown): string {
  if (typeof value !== "string" || !/^(20\d{2}|21\d{2}|2200)-(0[1-9]|1[0-2])$/.test(value)) return fail("Informe uma competência válida (AAAA-MM), entre 2000 e 2200.");
  return value;
}
function positiveId(value: unknown): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 1) return fail("Identificador inválido.");
  return value;
}
function amount(value: unknown): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 1 || value > 99999999999) return fail("O limite deve ser informado em centavos inteiros positivos (máximo R$ 999.999.999,99).");
  return value;
}
function exact(value: bigint): number {
  if (value > BigInt(Number.MAX_SAFE_INTEGER) || value < -BigInt(Number.MAX_SAFE_INTEGER)) return fail("Total excede a precisão financeira segura.",422);
  return Number(value);
}
export async function readBudgets(db: BudgetDatabase, householdId: number, input: unknown) {
  const month = parseBudgetMonth(input);
  // One statement: budget and consumption share the same SQLite snapshot.
  const {results} = await db.prepare(`SELECT b.id,b.household_id AS householdId,b.month,b.category_id AS categoryId,b.limit_cents AS limitCents,b.created_at AS createdAt,b.updated_at AS updatedAt,c.name AS categoryName,c.icon_key AS iconKey,c.color_key AS colorKey,
    CAST(${budgetConsumptionSql} AS TEXT) AS consumed
    FROM monthly_budgets b LEFT JOIN categories c ON c.id=b.category_id AND c.household_id=b.household_id AND c.kind='expense'
    WHERE b.household_id=? AND b.month=? ORDER BY b.category_id IS NOT NULL,b.category_id,b.id`).bind(householdId,month).all<BudgetRow & {categoryName: string | null; iconKey: string | null; colorKey: string | null; consumed: string}>();
  return { month, budgets: results.map(({consumed,...budget}) => {
    const used=BigInt(consumed), limit=BigInt(budget.limitCents);
    return {...budget,consumedCents:exact(used),remainingCents:exact(limit-used),reachedThresholds:([80,90,100] as const).filter(t=>used*100n>=limit*BigInt(t))};
  }) };
}
async function write<T>(operation: () => Promise<T>): Promise<T> {
  try { return await operation(); }
  catch (error) {
    if (error instanceof AccessError) throw error;
    if (/UNIQUE constraint failed|SQLITE_CONSTRAINT_UNIQUE/i.test(String(error))) return fail("Já existe um orçamento para esta família, competência e categoria.",409);
    throw error;
  }
}
export async function createBudget(db: BudgetDatabase, householdId: number, body: Record<string,unknown>) {
  const month=parseBudgetMonth(body.month), limitCents=amount(body.limitCents), categoryId=body.categoryId == null ? null : positiveId(body.categoryId);
  if (Object.keys(body).some(k=>!["month","limitCents","categoryId"].includes(k))) return fail("Propriedade de orçamento inválida.");
  // Atomic owned-category validation also prevents a category becoming invalid between SELECT and INSERT.
  const row=await write(()=>db.prepare(`INSERT INTO monthly_budgets(household_id,month,category_id,limit_cents)
    SELECT ?,?,?,? WHERE EXISTS(SELECT 1 FROM households WHERE id=?) AND (? IS NULL OR EXISTS(SELECT 1 FROM categories WHERE id=? AND household_id=? AND kind='expense')) RETURNING ${columns}`)
    .bind(householdId,month,categoryId,limitCents,householdId,categoryId,categoryId,householdId).first<BudgetRow>());
  if (!row) return fail("Selecione uma categoria de despesa da família ativa.");
  return row;
}
export async function updateBudget(db: BudgetDatabase, householdId: number, body: Record<string,unknown>) {
  const id=positiveId(body.id), limitCents=amount(body.limitCents);
  if (Object.keys(body).some(k=>!["id","limitCents"].includes(k))) return fail("Somente o limite pode ser editado; competência e categoria identificam o orçamento.");
  const row=await db.prepare(`UPDATE monthly_budgets SET limit_cents=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND household_id=? RETURNING ${columns}`).bind(limitCents,id,householdId).first<BudgetRow>();
  return row ?? fail("Orçamento não encontrado.",404);
}
export async function deleteBudget(db: BudgetDatabase, householdId: number, input: unknown) {
  const id=positiveId(input);
  const row=await db.prepare('DELETE FROM monthly_budgets WHERE id=? AND household_id=? RETURNING id').bind(id,householdId).first<{id:number}>();
  if (!row) return fail("Orçamento não encontrado.",404);
  return {ok:true};
}
