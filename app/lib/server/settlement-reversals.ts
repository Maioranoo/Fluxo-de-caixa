import { AccessError } from "./http-security.ts";
import { normalizePlainText } from "../validation.ts";
import { commitmentToday, readOne, type CommitmentKind } from "./commitments.ts";
import { present, settlementColumns, settlementFrom, type SettlementDatabase, type SettlementRow } from "./commitment-settlements.ts";
import { validSettlementSql } from "./effective-entries.ts";

const fail = (message: string, status = 400): never => { throw new AccessError(message, status); };
const RECEIVABLES_DISABLED = "Contas a receber não estão habilitadas para esta família.";
type Input = { settlementId: number; idempotencyKey: string; reason: string };

function parse(body: Record<string, unknown>): Input {
  if (Object.keys(body).some(k => !["settlementId","idempotencyKey","reason"].includes(k))) return fail("Propriedade de estorno inválida. Valores e efeitos são calculados no servidor.");
  const { settlementId, idempotencyKey, reason } = body;
  if (typeof settlementId !== "number" || !Number.isSafeInteger(settlementId) || settlementId < 1) return fail("Baixa inválida.");
  if (typeof idempotencyKey !== "string" || !/^[0-9A-Za-z_-]{16,64}$/.test(idempotencyKey)) return fail("Informe uma chave de idempotência com 16 a 64 caracteres (letras, números, - ou _).");
  const normalized = normalizePlainText(reason, 300);
  if (!normalized || normalized.length < 3) return fail("Informe a justificativa do estorno (3 a 300 caracteres).");
  return { settlementId, idempotencyKey, reason: normalized };
}

async function respond(db: SettlementDatabase, householdId: number, settlementId: number, today: string, replayed: boolean) {
  const row = await db.prepare(`SELECT ${settlementColumns} FROM ${settlementFrom} WHERE s.id=? AND s.household_id=?`).bind(settlementId, householdId).first<SettlementRow>();
  if (!row) return fail("Baixa não encontrada.", 404);
  const settlement = present(row);
  // The reversed expense leaves the budget consumption of its ORIGINAL competence; incomes never touch budgets.
  const affectedMonths = settlement.kind === "payable" ? [settlement.entry.occurredAt.slice(0, 7)] : [];
  return { reversal: settlement.reversal!, settlement, commitment: await readOne(db, householdId, settlement.commitmentId, today), affectedMonths, replayed };
}

/**
 * Reverses one settlement exactly once, auditably. A single guarded INSERT records the reversal; the financial
 * effect (entry no longer effective, commitment balance restored) is derived from that row, so there is no second
 * write to keep in sync. UNIQUE(settlement_id) and UNIQUE(household_id, idempotency_key) settle any concurrency.
 */
export async function reverseSettlement(db: SettlementDatabase, householdId: number, actor: string, body: Record<string, unknown>, today = commitmentToday()) {
  const input = parse(body);
  const reversedBy = normalizePlainText(actor, 80) ?? fail("Integrante não identificado.", 403);
  const insert = db.prepare(`INSERT INTO settlement_reversals(settlement_id,household_id,idempotency_key,reason,reversed_by,reversed_on)
      SELECT s.id,s.household_id,?,?,?,? FROM commitment_settlements s JOIN households h ON h.id=s.household_id
      WHERE s.id=? AND s.household_id=? AND (s.kind='payable' OR h.allow_income=1)
        AND NOT EXISTS(SELECT 1 FROM settlement_reversals r WHERE r.settlement_id=s.id)
        AND NOT EXISTS(SELECT 1 FROM settlement_reversals r WHERE r.household_id=s.household_id AND r.idempotency_key=?)
      RETURNING id`).bind(input.idempotencyKey, input.reason, reversedBy, today, input.settlementId, householdId, input.idempotencyKey);
  // Defense in depth: the commitment's valid settlements never exceed its amount and the settlement keeps its entry.
  // Only meaningful when the settlement exists; otherwise the guarded INSERT wrote nothing and diagnosis answers 404.
  const invariant = db.prepare(`SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM commitment_settlements WHERE id=?) THEN 1 WHEN
      (SELECT COALESCE(SUM(vs.amount_cents),0) FROM commitment_settlements vs WHERE vs.commitment_id=(SELECT commitment_id FROM commitment_settlements WHERE id=?) AND ${validSettlementSql("vs")})
        <= (SELECT c.amount_cents FROM commitments c WHERE c.id=(SELECT commitment_id FROM commitment_settlements WHERE id=?))
      AND (SELECT count(*) FROM settlement_reversals WHERE settlement_id=?) <= 1
      AND EXISTS(SELECT 1 FROM commitment_settlements s LEFT JOIN expenses e ON e.id=s.expense_id LEFT JOIN incomes i ON i.id=s.income_id WHERE s.id=? AND COALESCE(e.id,i.id) IS NOT NULL)
    THEN 1 ELSE json('invariante de estorno violada') END AS ok`).bind(input.settlementId, input.settlementId, input.settlementId, input.settlementId, input.settlementId);
  const results = await db.batch([insert, invariant]);
  const created = results[0]?.results?.[0] as { id: number } | undefined;
  if (created) return respond(db, householdId, input.settlementId, today, false);

  // Nothing was written. Same key already used → idempotent replay of the original reversal.
  const previous = await db.prepare("SELECT settlement_id AS settlementId,reason FROM settlement_reversals WHERE household_id=? AND idempotency_key=?").bind(householdId, input.idempotencyKey).first<{ settlementId: number; reason: string }>();
  if (previous) {
    if (previous.settlementId !== input.settlementId || previous.reason !== input.reason) return fail("Esta chave de idempotência já foi usada em outro estorno com dados diferentes.", 409);
    return respond(db, householdId, input.settlementId, today, true);
  }
  const target = await db.prepare(`SELECT s.kind,h.allow_income AS allowIncome,(SELECT count(*) FROM settlement_reversals r WHERE r.settlement_id=s.id) AS reversals
      FROM commitment_settlements s JOIN households h ON h.id=s.household_id WHERE s.id=? AND s.household_id=?`).bind(input.settlementId, householdId)
    .first<{ kind: CommitmentKind; allowIncome: number; reversals: number }>();
  if (!target) return fail("Baixa não encontrada.", 404);
  if (target.kind === "receivable" && target.allowIncome !== 1) return fail(RECEIVABLES_DISABLED, 403);
  if (target.reversals > 0) return fail("Esta baixa já foi estornada.", 409);
  return fail("O estorno não pôde ser confirmado. Atualize e tente novamente.", 409);
}
