import { AccessError } from "./http-security.ts";
import { MAX_MONEY_CENTS, isValidDateInput, normalizeDescription } from "../validation.ts";
import { reversedSettlementSql, validSettlementSql } from "./effective-entries.ts";

export type CommitmentDatabase = { prepare(sql: string): {
  bind(...values: (string | number | null)[]): ReturnType<CommitmentDatabase["prepare"]>;
  first<T>(): Promise<T | null>;
  all<T>(): Promise<{ results: T[] }>;
} };
export type CommitmentKind = "payable" | "receivable";
export type CommitmentStatus = "pending" | "partial" | "settled" | "canceled";
export const COMMITMENT_STATUS_FILTERS = ["pending","partial","settled","canceled","open","overdue"] as const;
export type CommitmentStatusFilter = typeof COMMITMENT_STATUS_FILTERS[number];
export type Commitment = {
  id: number; householdId: number; kind: CommitmentKind; description: string; amountCents: number; dueDate: string;
  categoryId: number | null; categoryName: string | null; iconKey: string | null; colorKey: string | null;
  canceledAt: string | null; createdAt: string; updatedAt: string;
  /** Valid (non-reversed) settlements only; reversalCount counts the reversed ones kept for audit. */
  settledCents: number; remainingCents: number; settlementCount: number; reversalCount: number; status: CommitmentStatus; overdue: boolean;
};
type Row = Omit<Commitment, "settledCents" | "remainingCents" | "status" | "overdue"> & { settled: string; status: CommitmentStatus };

export type CommitmentSummary = { total: number; openCount: number; openRemainingCents: number; overdueCount: number; overdueRemainingCents: number; partialCount: number; pendingCount: number; settledCount: number; canceledCount: number };
export const COMMITMENT_PAGE_DEFAULT = 50;
export const COMMITMENT_PAGE_MAX = 100;
const RECEIVABLES_DISABLED = "Contas a receber não estão habilitadas para esta família.";
const fail = (message: string, status = 400): never => { throw new AccessError(message, status); };

/** Calendar day used for "overdue". The family app operates in Brazil (America/Sao_Paulo). */
export function commitmentToday(now = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(now);
  const part = (type: string) => parts.find(p => p.type === type)!.value;
  return `${part("year")}-${part("month")}-${part("day")}`;
}

function positiveId(value: unknown): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 1) return fail("Identificador inválido.");
  return value;
}
function kindOf(value: unknown): CommitmentKind {
  if (value !== "payable" && value !== "receivable") return fail("Informe o tipo: payable (a pagar) ou receivable (a receber).");
  return value;
}
function amountOf(value: unknown): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 1 || value > MAX_MONEY_CENTS) return fail("O valor deve ser informado em centavos inteiros positivos (máximo R$ 999.999.999,99).");
  return value;
}
function dateOf(value: unknown, label = "o vencimento"): string {
  if (!isValidDateInput(value)) return fail(`Informe ${label} como data válida (AAAA-MM-DD), entre 2000 e 2200.`);
  return value as string;
}
function descriptionOf(value: unknown): string {
  return normalizeDescription(value) ?? fail("A descrição deve ter entre 1 e 160 caracteres, sem caracteres de controle.");
}
function categoryOf(value: unknown): number | null {
  return value == null ? null : positiveId(value);
}
function exact(value: bigint): number {
  if (value > BigInt(Number.MAX_SAFE_INTEGER) || value < -BigInt(Number.MAX_SAFE_INTEGER)) return fail("Total excede a precisão financeira segura.", 422);
  return Number(value);
}
const categoryKindSql = (kind: string) => `CASE ${kind} WHEN 'payable' THEN 'expense' ELSE 'income' END`;

// Settled amounts come only from settlements; no stored balance can drift from the real entries.
// Only financially valid settlements count; reversed ones stay in the history but no longer pay anything.
const settledSql = `COALESCE((SELECT SUM(s.amount_cents) FROM commitment_settlements s WHERE s.commitment_id=c.id AND ${validSettlementSql("s")}),0)`;
const selectSql = `SELECT c.id,c.household_id AS householdId,c.kind,c.description,c.amount_cents AS amountCents,c.due_date AS dueDate,c.category_id AS categoryId,
    cat.name AS categoryName,cat.icon_key AS iconKey,cat.color_key AS colorKey,c.canceled_at AS canceledAt,c.created_at AS createdAt,c.updated_at AS updatedAt,
    CAST(${settledSql} AS TEXT) AS settled,
    (SELECT count(*) FROM commitment_settlements s WHERE s.commitment_id=c.id AND ${validSettlementSql("s")}) AS settlementCount,
    (SELECT count(*) FROM commitment_settlements s WHERE s.commitment_id=c.id AND ${reversedSettlementSql("s")}) AS reversalCount
  FROM commitments c LEFT JOIN categories cat ON cat.id=c.category_id AND cat.household_id=c.household_id AND cat.kind=${categoryKindSql("c.kind")}`;
const statusSql = `CASE WHEN canceledAt IS NOT NULL THEN 'canceled' WHEN CAST(settled AS INTEGER)>=amountCents THEN 'settled' WHEN CAST(settled AS INTEGER)>0 THEN 'partial' ELSE 'pending' END`;

function present(row: Row, today: string): Commitment {
  const { settled, ...rest } = row, paid = BigInt(settled);
  return { ...rest, settledCents: exact(paid), remainingCents: exact(BigInt(row.amountCents) - paid), overdue: (row.status === "pending" || row.status === "partial") && row.dueDate < today };
}

async function allowsIncome(db: CommitmentDatabase, householdId: number) {
  const row = await db.prepare("SELECT allow_income AS allowIncome FROM households WHERE id=?").bind(householdId).first<{ allowIncome: number }>();
  if (!row) return fail("Família não encontrada.", 404);
  return row.allowIncome === 1;
}

const listKeys = ["kind","status","dueFrom","dueTo","limit","cursor"];
export type CommitmentQuery = { id: number } | {
  id?: undefined; kind: CommitmentKind | null; status: CommitmentStatusFilter | null; dueFrom: string | null; dueTo: string | null;
  limit: number; cursor: { dueDate: string; id: number } | null;
};
export function parseCommitmentQuery(params: URLSearchParams): CommitmentQuery {
  const keys = Array.from(params.keys());
  if (keys.some(k => params.getAll(k).length !== 1)) return fail("Parâmetros inválidos.");
  if (params.has("id")) {
    if (keys.length !== 1 || !/^[1-9]\d{0,15}$/.test(params.get("id")!)) return fail("Parâmetros inválidos.");
    return { id: positiveId(Number(params.get("id"))) };
  }
  if (keys.some(k => !listKeys.includes(k))) return fail("Parâmetros inválidos.");
  const kind = params.has("kind") ? kindOf(params.get("kind")) : null;
  const status = params.get("status");
  if (status !== null && !(COMMITMENT_STATUS_FILTERS as readonly string[]).includes(status)) return fail("Situação inválida. Use pending, partial, settled, canceled, open ou overdue.");
  const dueFrom = params.has("dueFrom") ? dateOf(params.get("dueFrom"), "o vencimento inicial") : null;
  const dueTo = params.has("dueTo") ? dateOf(params.get("dueTo"), "o vencimento final") : null;
  if (dueFrom && dueTo && dueFrom > dueTo) return fail("O vencimento inicial deve ser anterior ou igual ao final.");
  const limitText = params.get("limit");
  if (limitText !== null && !/^[1-9]\d{0,2}$/.test(limitText)) return fail(`Informe um limite entre 1 e ${COMMITMENT_PAGE_MAX}.`);
  const limit = limitText === null ? COMMITMENT_PAGE_DEFAULT : Number(limitText);
  if (limit > COMMITMENT_PAGE_MAX) return fail(`Informe um limite entre 1 e ${COMMITMENT_PAGE_MAX}.`);
  const cursorText = params.get("cursor");
  let cursor: { dueDate: string; id: number } | null = null;
  if (cursorText !== null) {
    const match = /^(\d{4}-\d{2}-\d{2})\.([1-9]\d{0,15})$/.exec(cursorText);
    if (!match || !isValidDateInput(match[1]) || !Number.isSafeInteger(Number(match[2]))) return fail("Cursor de paginação inválido.");
    cursor = { dueDate: match[1], id: Number(match[2]) };
  }
  return { kind, status: status as CommitmentStatusFilter | null, dueFrom, dueTo, limit, cursor };
}

/** Read-only. Receivables of families without incomes are hidden, like their incomes. */
export async function readCommitments(db: CommitmentDatabase, householdId: number, params: URLSearchParams, today = commitmentToday()) {
  const query = parseCommitmentQuery(params), allowIncome = await allowsIncome(db, householdId);
  if (query.id !== undefined) {
    const row = await db.prepare(`SELECT *,${statusSql} AS status FROM (${selectSql} WHERE c.id=? AND c.household_id=? AND (c.kind='payable' OR ?=1))`).bind(query.id, householdId, allowIncome ? 1 : 0).first<Row>();
    return { today, allowIncome, commitment: row ? present(row, today) : fail("Compromisso não encontrado.", 404) };
  }
  if (query.kind === "receivable" && !allowIncome) return fail(RECEIVABLES_DISABLED, 403);
  const status = query.status === "open" ? "status IN ('pending','partial')" : query.status === "overdue" ? "status IN ('pending','partial') AND dueDate<?" : query.status ? "status=?" : "1";
  const statusValues = query.status === "overdue" ? [today] : query.status && query.status !== "open" ? [query.status] : [];
  const { results } = await db.prepare(`SELECT * FROM (SELECT *,${statusSql} AS status FROM (${selectSql}
      WHERE c.household_id=? AND (c.kind='payable' OR ?=1) AND (? IS NULL OR c.kind=?) AND (? IS NULL OR c.due_date>=?) AND (? IS NULL OR c.due_date<=?)
        AND (? IS NULL OR c.due_date>? OR (c.due_date=? AND c.id>?))))
    WHERE ${status} ORDER BY dueDate,id LIMIT ?`)
    .bind(householdId, allowIncome ? 1 : 0, query.kind, query.kind, query.dueFrom, query.dueFrom, query.dueTo, query.dueTo,
      query.cursor?.dueDate ?? null, query.cursor?.dueDate ?? null, query.cursor?.dueDate ?? null, query.cursor?.id ?? null, ...statusValues, query.limit + 1)
    .all<Row>();
  const page = results.slice(0, query.limit).map(row => present(row, today)), last = page.at(-1);
  // Totals cover the WHOLE filtered set (never just the loaded page) and use remaining balances, not original amounts.
  const { results: groups } = await db.prepare(`SELECT kind,count(*) AS total,
      sum(status IN ('pending','partial')) AS openCount,
      CAST(COALESCE(sum(CASE WHEN status IN ('pending','partial') THEN amountCents-CAST(settled AS INTEGER) END),0) AS TEXT) AS openRemaining,
      sum(status IN ('pending','partial') AND dueDate<?) AS overdueCount,
      CAST(COALESCE(sum(CASE WHEN status IN ('pending','partial') AND dueDate<? THEN amountCents-CAST(settled AS INTEGER) END),0) AS TEXT) AS overdueRemaining,
      sum(status='partial') AS partialCount,sum(status='pending') AS pendingCount,sum(status='settled') AS settledCount,sum(status='canceled') AS canceledCount
    FROM (SELECT *,${statusSql} AS status FROM (${selectSql}
      WHERE c.household_id=? AND (c.kind='payable' OR ?=1) AND (? IS NULL OR c.kind=?) AND (? IS NULL OR c.due_date>=?) AND (? IS NULL OR c.due_date<=?)))
    WHERE ${status} GROUP BY kind`)
    .bind(today, today, householdId, allowIncome ? 1 : 0, query.kind, query.kind, query.dueFrom, query.dueFrom, query.dueTo, query.dueTo, ...statusValues)
    .all<{ kind: CommitmentKind; total: number; openCount: number; openRemaining: string; overdueCount: number; overdueRemaining: string; partialCount: number; pendingCount: number; settledCount: number; canceledCount: number }>();
  const summary = Object.fromEntries((["payable","receivable"] as const).filter(kind => kind === "payable" || allowIncome).map(kind => {
    const g = groups.find(row => row.kind === kind);
    return [kind, { total: g?.total ?? 0, openCount: g?.openCount ?? 0, openRemainingCents: exact(BigInt(g?.openRemaining ?? "0")), overdueCount: g?.overdueCount ?? 0,
      overdueRemainingCents: exact(BigInt(g?.overdueRemaining ?? "0")), partialCount: g?.partialCount ?? 0, pendingCount: g?.pendingCount ?? 0, settledCount: g?.settledCount ?? 0, canceledCount: g?.canceledCount ?? 0 }];
  })) as Partial<Record<CommitmentKind, CommitmentSummary>>;
  return { today, allowIncome, commitments: page, nextCursor: results.length > query.limit && last ? `${last.dueDate}.${last.id}` : null, summary };
}

export async function readOne(db: CommitmentDatabase, householdId: number, id: number, today: string) {
  const row = await db.prepare(`SELECT *,${statusSql} AS status FROM (${selectSql} WHERE c.id=? AND c.household_id=?)`).bind(id, householdId).first<Row>();
  return row ? present(row, today) : fail("Compromisso não encontrado.", 404);
}

/** Registers a planned obligation only. It never creates an expense or an income. */
export async function createCommitment(db: CommitmentDatabase, householdId: number, body: Record<string, unknown>, today = commitmentToday()) {
  if (Object.keys(body).some(k => !["kind","description","amountCents","dueDate","categoryId"].includes(k))) return fail("Propriedade de compromisso inválida.");
  const kind = kindOf(body.kind), description = descriptionOf(body.description), amountCents = amountOf(body.amountCents), dueDate = dateOf(body.dueDate), categoryId = categoryOf(body.categoryId);
  // One statement: family permission and category ownership/kind cannot change between check and insert.
  const row = await db.prepare(`INSERT INTO commitments(household_id,kind,description,amount_cents,due_date,category_id)
    SELECT ?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM households WHERE id=? AND (?='payable' OR allow_income=1))
      AND (? IS NULL OR EXISTS(SELECT 1 FROM categories WHERE id=? AND household_id=? AND kind=${categoryKindSql("?")}))
    RETURNING id`).bind(householdId, kind, description, amountCents, dueDate, categoryId, householdId, kind, categoryId, categoryId, householdId, kind).first<{ id: number }>();
  if (!row) {
    if (kind === "receivable" && !await allowsIncome(db, householdId)) return fail(RECEIVABLES_DISABLED, 403);
    return fail(kind === "payable" ? "Selecione uma categoria de despesa da família ativa." : "Selecione uma categoria de entrada da família ativa.");
  }
  return readOne(db, householdId, row.id, today);
}

const editable = ["description","amountCents","dueDate","categoryId","canceled"];
/** Kind and family are immutable. The amount can never drop below what has already been settled. */
export async function updateCommitment(db: CommitmentDatabase, householdId: number, body: Record<string, unknown>, today = commitmentToday()) {
  if ("kind" in body) return fail("O tipo do compromisso não pode ser alterado. Exclua-o e crie outro, se ainda não houver baixas.");
  if (Object.keys(body).some(k => k !== "id" && !editable.includes(k))) return fail("Propriedade de compromisso inválida.");
  const id = positiveId(body.id);
  if (!editable.some(k => k in body)) return fail("Informe ao menos um campo para alterar.");
  const description = "description" in body ? descriptionOf(body.description) : null;
  const amountCents = "amountCents" in body ? amountOf(body.amountCents) : null;
  const dueDate = "dueDate" in body ? dateOf(body.dueDate) : null;
  const hasCategory = "categoryId" in body ? 1 : 0, categoryId = hasCategory ? categoryOf(body.categoryId) : null;
  if ("canceled" in body && typeof body.canceled !== "boolean") return fail("Informe canceled como verdadeiro ou falso.");
  const canceled = "canceled" in body ? (body.canceled ? 1 : 0) : null;
  const row = await db.prepare(`UPDATE commitments AS c SET description=COALESCE(?,description),amount_cents=COALESCE(?,amount_cents),due_date=COALESCE(?,due_date),
      category_id=CASE WHEN ?=1 THEN ? ELSE category_id END,
      canceled_at=CASE WHEN ? IS NULL THEN canceled_at WHEN ?=1 THEN COALESCE(canceled_at,CURRENT_TIMESTAMP) ELSE NULL END,
      updated_at=CURRENT_TIMESTAMP
    WHERE id=? AND household_id=? AND (kind='payable' OR EXISTS(SELECT 1 FROM households h WHERE h.id=c.household_id AND h.allow_income=1))
      AND (?=0 OR ? IS NULL OR EXISTS(SELECT 1 FROM categories cat WHERE cat.id=? AND cat.household_id=c.household_id AND cat.kind=${categoryKindSql("c.kind")}))
      AND (? IS NULL OR ?>=${settledSql})
    RETURNING id`).bind(description, amountCents, dueDate, hasCategory, categoryId, canceled, canceled, id, householdId, hasCategory, categoryId, categoryId, amountCents, amountCents).first<{ id: number }>();
  if (row) return readOne(db, householdId, row.id, today);
  // Diagnosis only; the guarded UPDATE above already decided atomically.
  const current = await db.prepare(`SELECT c.kind,CAST(${settledSql} AS TEXT) AS settled FROM commitments c WHERE c.id=? AND c.household_id=?`).bind(id, householdId).first<{ kind: CommitmentKind; settled: string }>();
  if (!current) return fail("Compromisso não encontrado.", 404);
  if (current.kind === "receivable" && !await allowsIncome(db, householdId)) return fail(RECEIVABLES_DISABLED, 403);
  if (amountCents !== null && BigInt(amountCents) < BigInt(current.settled)) return fail("O valor não pode ser menor que o total já baixado deste compromisso.", 409);
  return fail(current.kind === "payable" ? "Selecione uma categoria de despesa da família ativa." : "Selecione uma categoria de entrada da família ativa.");
}

/** Only commitments without settlements can be deleted; settled history is preserved by cancellation. */
export async function deleteCommitment(db: CommitmentDatabase, householdId: number, input: unknown) {
  const id = positiveId(input);
  let row: { id: number } | null;
  try {
    row = await db.prepare(`DELETE FROM commitments AS c WHERE id=? AND household_id=? AND (kind='payable' OR EXISTS(SELECT 1 FROM households h WHERE h.id=c.household_id AND h.allow_income=1))
      AND NOT EXISTS(SELECT 1 FROM commitment_settlements s WHERE s.commitment_id=c.id) RETURNING id`).bind(id, householdId).first<{ id: number }>();
  } catch (error) {
    if (/FOREIGN KEY constraint failed|SQLITE_CONSTRAINT_FOREIGNKEY/i.test(String(error))) row = null; else throw error;
  }
  if (row) return { ok: true as const };
  const current = await db.prepare("SELECT kind,(SELECT count(*) FROM commitment_settlements s WHERE s.commitment_id=c.id) AS settlements FROM commitments c WHERE id=? AND household_id=?").bind(id, householdId).first<{ kind: CommitmentKind; settlements: number }>();
  if (!current) return fail("Compromisso não encontrado.", 404);
  if (current.kind === "receivable" && !await allowsIncome(db, householdId)) return fail(RECEIVABLES_DISABLED, 403);
  return fail("Este compromisso possui baixas registradas e não pode ser excluído. Cancele-o para encerrar o saldo restante.", 409);
}
