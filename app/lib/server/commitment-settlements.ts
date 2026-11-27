import { AccessError } from "./http-security.ts";
import { MAX_MONEY_CENTS, isValidDateInput } from "../validation.ts";
import { commitmentToday, readOne, type CommitmentDatabase, type CommitmentKind } from "./commitments.ts";
import { validSettlementSql } from "./effective-entries.ts";

type Statement = ReturnType<CommitmentDatabase["prepare"]>;
export type { SettlementRow };
export type SettlementDatabase = CommitmentDatabase & { batch(statements: Statement[]): Promise<{ results: unknown[] }[]> };
export type Settlement = {
  id: number; commitmentId: number; kind: CommitmentKind; amountCents: number; settledOn: string;
  expenseId: number | null; incomeId: number | null; createdAt: string;
  /** Visible only to the owning family; lets a client resolve an operation whose response was lost. */
  idempotencyKey: string;
  entry: { type: "expense" | "income"; id: number; amountCents: number; occurredAt: string; categoryId: number | null; paymentMethod: string | null; person: string };
  /** Audit record when this settlement was reversed; the settlement and its entry are kept but no longer effective. */
  reversal: { id: number; reason: string; reversedBy: string; reversedOn: string; createdAt: string } | null;
};
type SettlementRow = Omit<Settlement, "entry" | "reversal"> & { reversalId: number | null; reversalReason: string | null; reversalBy: string | null; reversalOn: string | null; reversalCreatedAt: string | null; entryId: number; entryAmountCents: number; entryOccurredAt: string; entryCategoryId: number | null; entryPaymentMethod: string | null; entryPerson: string };

const RECEIVABLES_DISABLED = "Contas a receber não estão habilitadas para esta família.";
const fail = (message: string, status = 400): never => { throw new AccessError(message, status); };
const keys = ["commitmentId","idempotencyKey","amountCents","settledOn","person","paymentMethod","categoryId"];

type Input = { commitmentId: number; idempotencyKey: string; amountCents: number; settledOn: string; person: string; paymentMethod: string | null; categoryId: number | null };
function parse(body: Record<string, unknown>, today: string): Input {
  if (Object.keys(body).some(k => !keys.includes(k))) return fail("Propriedade de baixa inválida. Saldos e lançamentos são calculados no servidor.");
  const { commitmentId, idempotencyKey, amountCents, settledOn, person, paymentMethod, categoryId } = body;
  if (typeof commitmentId !== "number" || !Number.isSafeInteger(commitmentId) || commitmentId < 1) return fail("Compromisso inválido.");
  if (typeof idempotencyKey !== "string" || !/^[0-9A-Za-z_-]{16,64}$/.test(idempotencyKey)) return fail("Informe uma chave de idempotência com 16 a 64 caracteres (letras, números, - ou _).");
  if (typeof amountCents !== "number" || !Number.isSafeInteger(amountCents) || amountCents < 1 || amountCents > MAX_MONEY_CENTS) return fail("O valor da baixa deve ser informado em centavos inteiros positivos.");
  if (!isValidDateInput(settledOn)) return fail("Informe a data efetiva como data válida (AAAA-MM-DD), entre 2000 e 2200.");
  if ((settledOn as string) > today) return fail("A data efetiva da baixa não pode ser futura.");
  if (typeof person !== "string" || !person) return fail("Selecione um integrante válido.");
  if (paymentMethod != null && (typeof paymentMethod !== "string" || !paymentMethod)) return fail("Selecione uma forma de pagamento válida.");
  if (categoryId != null && (typeof categoryId !== "number" || !Number.isSafeInteger(categoryId) || categoryId < 1)) return fail("Categoria inválida.");
  return { commitmentId, idempotencyKey, amountCents, settledOn: settledOn as string, person, paymentMethod: (paymentMethod as string | null | undefined) ?? null, categoryId: (categoryId as number | null | undefined) ?? null };
}

/** Every condition that authorizes the settlement, evaluated INSIDE the writing statements. */
function guard(kind: CommitmentKind, input: Input, householdId: number) {
  const entryCategory = kind === "payable" ? "expense" : "income";
  const sql = `c.id=? AND c.household_id=? AND c.kind=? AND c.canceled_at IS NULL
    AND ? <= c.amount_cents - COALESCE((SELECT SUM(s.amount_cents) FROM commitment_settlements s WHERE s.commitment_id=c.id AND ${validSettlementSql("s")}),0)
    AND NOT EXISTS(SELECT 1 FROM commitment_settlements s WHERE s.household_id=c.household_id AND s.idempotency_key=?)
    AND EXISTS(SELECT 1 FROM household_members m WHERE m.household_id=c.household_id AND m.display_name=?)
    AND (c.category_id IS NULL OR ? IS NULL)
    AND (COALESCE(c.category_id,?) IS NULL OR EXISTS(SELECT 1 FROM categories cat WHERE cat.id=COALESCE(c.category_id,?) AND cat.household_id=c.household_id AND cat.kind='${entryCategory}'))
    ${kind === "payable"
      ? "AND EXISTS(SELECT 1 FROM payment_methods p WHERE p.household_id=c.household_id AND p.key=?)"
      : "AND ? IS NULL AND COALESCE(c.category_id,?) IS NOT NULL AND EXISTS(SELECT 1 FROM households h WHERE h.id=c.household_id AND h.allow_income=1)"}`;
  const params = [input.commitmentId, householdId, kind, input.amountCents, input.idempotencyKey, input.person, input.categoryId, input.categoryId, input.categoryId,
    ...(kind === "payable" ? [input.paymentMethod] : [input.paymentMethod, input.categoryId])];
  return { sql, params };
}

export const settlementColumns = `s.id,s.commitment_id AS commitmentId,s.kind,s.amount_cents AS amountCents,s.settled_on AS settledOn,s.expense_id AS expenseId,s.income_id AS incomeId,s.created_at AS createdAt,s.idempotency_key AS idempotencyKey,
  COALESCE(e.id,i.id) AS entryId,COALESCE(e.amount_cents,i.amount_cents) AS entryAmountCents,COALESCE(e.occurred_at,i.occurred_at) AS entryOccurredAt,
  COALESCE(e.category_id,i.category_id) AS entryCategoryId,e.payment_method AS entryPaymentMethod,COALESCE(e.person,i.person) AS entryPerson,
  rvs.id AS reversalId,rvs.reason AS reversalReason,rvs.reversed_by AS reversalBy,rvs.reversed_on AS reversalOn,rvs.created_at AS reversalCreatedAt`;
export const settlementFrom = "commitment_settlements s LEFT JOIN expenses e ON e.id=s.expense_id LEFT JOIN incomes i ON i.id=s.income_id LEFT JOIN settlement_reversals rvs ON rvs.settlement_id=s.id";
export function present(row: SettlementRow): Settlement {
  const { entryId, entryAmountCents, entryOccurredAt, entryCategoryId, entryPaymentMethod, entryPerson, reversalId, reversalReason, reversalBy, reversalOn, reversalCreatedAt, ...settlement } = row;
  const reversal = reversalId === null ? null : { id: reversalId, reason: reversalReason!, reversedBy: reversalBy!, reversedOn: reversalOn!, createdAt: reversalCreatedAt! };
  return { ...settlement, reversal, entry: { type: row.kind === "payable" ? "expense" : "income", id: entryId, amountCents: entryAmountCents, occurredAt: entryOccurredAt, categoryId: entryCategoryId, paymentMethod: entryPaymentMethod, person: entryPerson } };
}

/**
 * Registers one settlement and exactly one accounting entry in ONE D1 batch (a single transaction).
 * D1 executes a batch atomically and serializes writers, so the balance and idempotency checks inside the
 * statements cannot be invalidated by a concurrent request. Retries with the same key return the original.
 */
export async function settleCommitment(db: SettlementDatabase, householdId: number, body: Record<string, unknown>, today = commitmentToday()) {
  const input = parse(body, today);
  const target = await db.prepare("SELECT kind FROM commitments WHERE id=? AND household_id=?").bind(input.commitmentId, householdId).first<{ kind: CommitmentKind }>();
  if (!target) return fail("Compromisso não encontrado.", 404);
  const kind = target.kind, g = guard(kind, input, householdId);
  const entry = kind === "payable"
    ? db.prepare(`INSERT INTO expenses(household_id,amount_cents,description,category_id,payment_method,person,occurred_at)
        SELECT c.household_id,?,c.description,COALESCE(c.category_id,?),?,?,? FROM commitments c WHERE ${g.sql}`)
        .bind(input.amountCents, input.categoryId, input.paymentMethod, input.person, input.settledOn, ...g.params)
    : db.prepare(`INSERT INTO incomes(household_id,amount_cents,description,category_id,person,occurred_at)
        SELECT c.household_id,?,c.description,COALESCE(c.category_id,?),?,? FROM commitments c WHERE ${g.sql}`)
        .bind(input.amountCents, input.categoryId, input.person, input.settledOn, ...g.params);
  const entryTable = kind === "payable" ? "expenses" : "incomes", entryColumn = kind === "payable" ? "expense_id" : "income_id";
  // changes()=1 and the re-evaluated guard tie this row to the entry inserted by the previous statement.
  const settlement = db.prepare(`INSERT INTO commitment_settlements(commitment_id,household_id,kind,idempotency_key,amount_cents,settled_on,${entryColumn})
      SELECT c.id,c.household_id,c.kind,?,?,?,last_insert_rowid() FROM commitments c
      WHERE changes()=1 AND ${g.sql}
        AND EXISTS(SELECT 1 FROM ${entryTable} x WHERE x.id=last_insert_rowid() AND x.household_id=c.household_id AND x.amount_cents=? AND x.occurred_at=?
          AND NOT EXISTS(SELECT 1 FROM commitment_settlements linked WHERE linked.${entryColumn}=x.id))
      RETURNING id`)
    .bind(input.idempotencyKey, input.amountCents, input.settledOn, ...g.params, input.amountCents, input.settledOn);
  // Defense in depth: any violated invariant raises an error and rolls the WHOLE batch back.
  const invariant = db.prepare(`SELECT CASE WHEN
      (SELECT COALESCE(SUM(vs.amount_cents),0) FROM commitment_settlements vs WHERE vs.commitment_id=? AND ${validSettlementSql("vs")}) <= (SELECT amount_cents FROM commitments WHERE id=?)
      AND NOT EXISTS(SELECT 1 FROM ${settlementFrom} WHERE s.commitment_id=? AND (COALESCE(e.amount_cents,i.amount_cents) IS NOT s.amount_cents OR COALESCE(e.occurred_at,i.occurred_at) IS NOT s.settled_on OR COALESCE(e.household_id,i.household_id) IS NOT s.household_id))
    THEN 1 ELSE json('invariante de baixa violada') END AS ok`).bind(input.commitmentId, input.commitmentId, input.commitmentId);
  const results = await db.batch([entry, settlement, invariant]);
  const created = results[1]?.results?.[0] as { id: number } | undefined;
  if (created) return { ...await respond(db, householdId, created.id, today), replayed: false };

  // Nothing was written. Same key already recorded → idempotent replay of the original result.
  const previous = await db.prepare(`SELECT ${settlementColumns} FROM ${settlementFrom} WHERE s.household_id=? AND s.idempotency_key=?`).bind(householdId, input.idempotencyKey).first<SettlementRow>();
  if (previous) {
    const same = previous.commitmentId === input.commitmentId && previous.amountCents === input.amountCents && previous.settledOn === input.settledOn
      && previous.entryPerson === input.person && (kind === "receivable" || previous.entryPaymentMethod === input.paymentMethod)
      && (input.categoryId === null || previous.entryCategoryId === input.categoryId);
    if (!same) return fail("Esta chave de idempotência já foi usada em outra baixa com dados diferentes.", 409);
    return { ...await respond(db, householdId, previous.id, today), replayed: true };
  }
  return diagnose(db, householdId, kind, input);
}

async function respond(db: SettlementDatabase, householdId: number, settlementId: number, today: string) {
  const row = await db.prepare(`SELECT ${settlementColumns} FROM ${settlementFrom} WHERE s.id=? AND s.household_id=?`).bind(settlementId, householdId).first<SettlementRow>();
  if (!row) return fail("Baixa não encontrada.", 404);
  const settlement = present(row);
  // Budgets consume expenses only; incomes never change budget consumption or alerts.
  return { settlement, commitment: await readOne(db, householdId, settlement.commitmentId, today), affectedMonths: settlement.kind === "payable" ? [settlement.settledOn.slice(0, 7)] : [] };
}

/** Explains a refused settlement. The guarded batch above already decided atomically. */
async function diagnose(db: SettlementDatabase, householdId: number, kind: CommitmentKind, input: Input): Promise<never> {
  const c = await db.prepare(`SELECT c.canceled_at AS canceledAt,c.amount_cents AS amountCents,c.category_id AS categoryId,h.allow_income AS allowIncome,
      CAST(COALESCE((SELECT SUM(s.amount_cents) FROM commitment_settlements s WHERE s.commitment_id=c.id AND ${validSettlementSql("s")}),0) AS TEXT) AS settled
    FROM commitments c JOIN households h ON h.id=c.household_id WHERE c.id=? AND c.household_id=?`).bind(input.commitmentId, householdId)
    .first<{ canceledAt: string | null; amountCents: number; categoryId: number | null; allowIncome: number; settled: string }>();
  if (!c) return fail("Compromisso não encontrado.", 404);
  if (kind === "receivable" && c.allowIncome !== 1) return fail(RECEIVABLES_DISABLED, 403);
  if (c.canceledAt) return fail("Compromisso cancelado não aceita baixas.", 409);
  const remaining = BigInt(c.amountCents) - BigInt(c.settled);
  if (remaining <= 0n) return fail("Este compromisso já está quitado.", 409);
  if (BigInt(input.amountCents) > remaining) return fail(`O valor excede o saldo restante deste compromisso (${remaining} centavos).`, 409);
  if (c.categoryId !== null && input.categoryId !== null) return fail("O compromisso já possui categoria; ela será usada no lançamento.");
  const categoryId = c.categoryId ?? input.categoryId;
  if (kind === "receivable" && categoryId === null) return fail("Selecione uma categoria de entrada para o recebimento.");
  if (categoryId !== null && !await db.prepare(`SELECT 1 AS ok FROM categories WHERE id=? AND household_id=? AND kind=?`).bind(categoryId, householdId, kind === "payable" ? "expense" : "income").first())
    return fail(kind === "payable" ? "Selecione uma categoria de despesa da família ativa." : "Selecione uma categoria de entrada da família ativa.");
  if (kind === "receivable" && input.paymentMethod !== null) return fail("Recebimentos não usam forma de pagamento.");
  if (kind === "payable" && (input.paymentMethod === null || !await db.prepare("SELECT 1 AS ok FROM payment_methods WHERE household_id=? AND key=?").bind(householdId, input.paymentMethod).first()))
    return fail("Selecione uma forma de pagamento válida.");
  if (!await db.prepare("SELECT 1 AS ok FROM household_members WHERE household_id=? AND display_name=?").bind(householdId, input.person).first()) return fail("Selecione um integrante válido.");
  return fail("A baixa não pôde ser confirmada porque o compromisso mudou. Atualize e tente novamente.", 409);
}

/** Settlement history, oldest first. Receivables of families without incomes stay hidden. */
export async function readSettlements(db: SettlementDatabase, householdId: number, params: URLSearchParams, today = commitmentToday()) {
  const keysIn = Array.from(params.keys());
  if (keysIn.length !== 1 || keysIn[0] !== "commitmentId" || params.getAll("commitmentId").length !== 1 || !/^[1-9]\d{0,15}$/.test(params.get("commitmentId")!)) return fail("Parâmetros inválidos.");
  const commitmentId = Number(params.get("commitmentId"));
  const visible = await db.prepare("SELECT c.id FROM commitments c JOIN households h ON h.id=c.household_id WHERE c.id=? AND c.household_id=? AND (c.kind='payable' OR h.allow_income=1)").bind(commitmentId, householdId).first();
  if (!visible) return fail("Compromisso não encontrado.", 404);
  const { results } = await db.prepare(`SELECT ${settlementColumns} FROM ${settlementFrom} WHERE s.commitment_id=? AND s.household_id=? ORDER BY s.settled_on,s.id`).bind(commitmentId, householdId).all<SettlementRow>();
  return { commitment: await readOne(db, householdId, commitmentId, today), settlements: results.map(present) };
}
