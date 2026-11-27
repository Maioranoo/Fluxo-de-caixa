/** Presentation only. Balances, statuses and totals always come from /api/commitments. */
export type CommitmentKind = "payable" | "receivable";
export type CommitmentStatus = "pending" | "partial" | "settled" | "canceled";
export type Commitment = {
  id: number; householdId: number; kind: CommitmentKind; description: string; amountCents: number; dueDate: string;
  categoryId: number | null; categoryName: string | null; iconKey: string | null; colorKey: string | null;
  canceledAt: string | null; createdAt: string; updatedAt: string;
  settledCents: number; remainingCents: number; settlementCount: number; status: CommitmentStatus; overdue: boolean;
  /** Reversed settlements kept for audit (Phase 4.4.1); absent in older responses. */
  reversalCount?: number;
};
export type CommitmentSummary = { total: number; openCount: number; openRemainingCents: number; overdueCount: number; overdueRemainingCents: number; partialCount: number; pendingCount: number; settledCount: number; canceledCount: number };
export type CommitmentList = { today: string; allowIncome: boolean; commitments: Commitment[]; nextCursor: string | null; summary: Partial<Record<CommitmentKind, CommitmentSummary>> };
export type Settlement = {
  id: number; commitmentId: number; kind: CommitmentKind; amountCents: number; settledOn: string; expenseId: number | null; incomeId: number | null; createdAt: string; idempotencyKey?: string;
  /** Present when the settlement was reversed: it stays in the history but no longer counts. */
  reversal?: { id: number; reason: string; reversedBy: string; reversedOn: string; createdAt: string } | null;
  entry: { type: "expense" | "income"; id: number; amountCents: number; occurredAt: string; categoryId: number | null; paymentMethod: string | null; person: string };
};
export type CommitmentStatusFilter = "all" | "open" | "overdue" | "pending" | "partial" | "settled" | "canceled";
export type CommitmentFilters = { kind: "all" | CommitmentKind; status: CommitmentStatusFilter; period: "all" | "month" | "next30" | "custom"; dueFrom: string; dueTo: string };
export const DEFAULT_COMMITMENT_FILTERS: CommitmentFilters = { kind: "all", status: "open", period: "all", dueFrom: "", dueTo: "" };

const isInt = (value: unknown, min = Number.MIN_SAFE_INTEGER) => Number.isSafeInteger(value) && (value as number) >= min;
const isDate = (value: unknown) => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value);
export function isCommitment(value: unknown, householdId: string): value is Commitment {
  if (!value || typeof value !== "object") return false;
  const c = value as Commitment;
  return isInt(c.id, 1) && String(c.householdId) === householdId && (c.kind === "payable" || c.kind === "receivable") && typeof c.description === "string"
    && isInt(c.amountCents, 1) && isDate(c.dueDate) && (c.categoryId === null || isInt(c.categoryId, 1)) && isInt(c.settledCents, 0) && isInt(c.remainingCents)
    && c.remainingCents === c.amountCents - c.settledCents && isInt(c.settlementCount, 0) && ["pending","partial","settled","canceled"].includes(c.status) && typeof c.overdue === "boolean";
}
const isSummary = (s: unknown): s is CommitmentSummary => Boolean(s) && typeof s === "object" && ["total","openCount","openRemainingCents","overdueCount","overdueRemainingCents","partialCount","pendingCount","settledCount","canceledCount"].every(k => isInt((s as Record<string, unknown>)[k], 0));
export function isCommitmentList(value: unknown, householdId: string): value is CommitmentList {
  if (!value || typeof value !== "object") return false;
  const v = value as CommitmentList;
  return isDate(v.today) && typeof v.allowIncome === "boolean" && Array.isArray(v.commitments) && v.commitments.every(c => isCommitment(c, householdId))
    && (v.nextCursor === null || typeof v.nextCursor === "string") && Boolean(v.summary) && isSummary(v.summary.payable) && (v.allowIncome ? isSummary(v.summary.receivable) : v.summary.receivable === undefined)
    && (v.allowIncome || v.commitments.every(c => c.kind === "payable"));
}
export function isSettlement(value: unknown, commitment: Pick<Commitment, "id" | "kind">): value is Settlement {
  if (!value || typeof value !== "object") return false;
  const s = value as Settlement;
  return isInt(s.id, 1) && s.commitmentId === commitment.id && s.kind === commitment.kind && isInt(s.amountCents, 1) && isDate(s.settledOn)
    && Boolean(s.entry) && s.entry.type === (s.kind === "payable" ? "expense" : "income") && isInt(s.entry.id, 1) && s.entry.amountCents === s.amountCents
    && (s.kind === "payable" ? s.expenseId === s.entry.id && s.incomeId === null : s.incomeId === s.entry.id && s.expenseId === null)
    && (s.reversal == null || (isInt(s.reversal.id, 1) && typeof s.reversal.reason === "string" && isDate(s.reversal.reversedOn)));
}
export function isSettlementHistory(value: unknown, householdId: string, id: number): value is { commitment: Commitment; settlements: Settlement[] } {
  if (!value || typeof value !== "object") return false;
  const v = value as { commitment: Commitment; settlements: Settlement[] };
  return isCommitment(v.commitment, householdId) && v.commitment.id === id && Array.isArray(v.settlements) && v.settlements.every(s => isSettlement(s, v.commitment))
    // Totals come from valid settlements only; reversed ones are kept for audit.
    && v.settlements.filter(s => !s.reversal).length === v.commitment.settlementCount
    && v.settlements.filter(s => !s.reversal).reduce((sum, s) => sum + s.amountCents, 0) === v.commitment.settledCents;
}

export function commitmentQuery(filters: CommitmentFilters, today: string, cursor?: string | null) {
  const params = new URLSearchParams();
  if (filters.kind !== "all") params.set("kind", filters.kind);
  if (filters.status !== "all") params.set("status", filters.status);
  const range = periodRange(filters, today);
  if (range.from) params.set("dueFrom", range.from);
  if (range.to) params.set("dueTo", range.to);
  if (cursor) params.set("cursor", cursor);
  return params.toString();
}
export function periodRange(filters: CommitmentFilters, today: string): { from: string | null; to: string | null } {
  if (filters.period === "month") { const [y, m] = today.split("-").map(Number); return { from: `${today.slice(0, 7)}-01`, to: `${today.slice(0, 7)}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, "0")}` }; }
  if (filters.period === "next30") return { from: today, to: addDays(today, 30) };
  if (filters.period === "custom") return { from: isDate(filters.dueFrom) ? filters.dueFrom : null, to: isDate(filters.dueTo) ? filters.dueTo : null };
  return { from: null, to: null };
}
export function addDays(date: string, days: number) {
  const [y, m, d] = date.split("-").map(Number), next = new Date(Date.UTC(y, m - 1, d + days));
  return next.toISOString().slice(0, 10);
}

const MONTHS = ["JAN","FEV","MAR","ABR","MAI","JUN","JUL","AGO","SET","OUT","NOV","DEZ"];
const MONTH_NAMES = ["janeiro","fevereiro","março","abril","maio","junho","julho","agosto","setembro","outubro","novembro","dezembro"];
/** Calendar strings only: no Date parsing, so no timezone shift. */
export function dateSeal(date: string) { const [, m, d] = date.split("-"); return { day: d, month: MONTHS[Number(m) - 1] ?? "" }; }
export function longDate(date: string) { const [y, m, d] = date.split("-"); return `${Number(d)} de ${MONTH_NAMES[Number(m) - 1]} de ${y}`; }
export function shortDate(date: string) { return date.split("-").reverse().join("/"); }

export function kindLabel(kind: CommitmentKind) { return kind === "payable" ? "Conta a pagar" : "Conta a receber"; }
export function settledLabel(kind: CommitmentKind) { return kind === "payable" ? "Pago" : "Recebido"; }
export function statusLabel(c: Pick<Commitment, "status" | "overdue">) {
  if (c.status === "canceled") return "Cancelada";
  if (c.status === "settled") return "Quitada";
  if (c.overdue) return c.status === "partial" ? "Atrasada · parcial" : "Atrasada";
  return c.status === "partial" ? "Parcial" : "Pendente";
}
export function statusTone(c: Pick<Commitment, "status" | "overdue">) { return c.status === "canceled" ? "canceled" : c.status === "settled" ? "settled" : c.overdue ? "overdue" : c.status; }
/** Which actions the backend allows; the UI never offers anything else. */
export function commitmentActions(c: Commitment, allowIncome: boolean) {
  const open = c.status === "pending" || c.status === "partial", usable = c.kind === "payable" || allowIncome;
  return { settle: usable && open && c.remainingCents > 0, edit: usable, cancel: usable && open, reopen: usable && c.status === "canceled" && c.remainingCents > 0,
    // Any settlement history (even reversed) keeps the commitment: the backend refuses deletion.
    remove: usable && c.settlementCount === 0 && (c.reversalCount ?? 0) === 0 };
}

/** Integer-cents preview; null when the amount is invalid or exceeds the server's remaining balance. */
export function settlementPreview(remainingCents: number, amountCents: number | null) {
  if (amountCents === null || !Number.isSafeInteger(amountCents) || amountCents < 1) return { valid: false as const, reason: "amount" as const };
  if (amountCents > remainingCents) return { valid: false as const, reason: "exceeds" as const };
  return { valid: true as const, amountCents, afterCents: remainingCents - amountCents, full: amountCents === remainingCents };
}

export type SettlementOutcome =
  | { kind: "confirmed" | "replayed"; settlement: Settlement; commitment: Commitment; affectedMonths: string[] }
  | { kind: "rejected"; status: number; message: string; keyConflict: boolean }
  | { kind: "uncertain"; message: string };
const UNCERTAIN = "Não recebemos a confirmação do servidor. A baixa pode ou não ter sido registrada. Tente novamente: a mesma operação será reaproveitada e nunca duplicada.";
/**
 * Classifies one submission. Only "rejected" (a definitive 4xx: nothing was written) allows editing the form.
 * Timeouts, network failures, 5xx and malformed bodies are "uncertain": retry with the SAME idempotency key.
 */
export async function submitSettlement(fetcher: typeof fetch, householdId: string, body: Record<string, unknown>, commitment: Pick<Commitment, "id" | "kind">, timeoutMs = 20000): Promise<SettlementOutcome> {
  let response: Response;
  try { response = await fetcher("/api/commitments/settlements", { method: "POST", headers: { "Content-Type": "application/json", "x-household-id": householdId }, body: JSON.stringify(body), signal: AbortSignal.timeout(timeoutMs) }); }
  catch { return { kind: "uncertain", message: UNCERTAIN }; }
  let payload: unknown = null;
  try { payload = await response.json(); } catch { payload = null; }
  if (response.status >= 400 && response.status < 500 && payload && typeof (payload as { error?: unknown }).error === "string") {
    const message = (payload as { error: string }).error;
    return { kind: "rejected", status: response.status, message, keyConflict: response.status === 409 && /idempot/i.test(message) };
  }
  const p = payload as { settlement?: unknown; commitment?: unknown; affectedMonths?: unknown; replayed?: unknown } | null;
  if ((response.status === 201 || response.status === 200) && p && isSettlement(p.settlement, commitment) && isCommitment(p.commitment, householdId) && Array.isArray(p.affectedMonths) && typeof p.replayed === "boolean" && (response.status === 200) === p.replayed)
    return { kind: p.replayed ? "replayed" : "confirmed", settlement: p.settlement, commitment: p.commitment, affectedMonths: p.affectedMonths.filter((m): m is string => typeof m === "string") };
  return { kind: "uncertain", message: UNCERTAIN };
}

export function newIdempotencyKey(random: () => string = () => crypto.randomUUID()) { return `baixa-${random()}`.replace(/[^0-9A-Za-z_-]/g, "").slice(0, 64); }

/**
 * A settlement whose outcome is unknown (timeout, lost response, 5xx). It keeps its idempotency key and exact body
 * until resolved, so closing/reopening the form can never start an independent second operation for it.
 */
export type PendingSettlement = { commitmentId: number; kind: CommitmentKind; key: string; body: Record<string, unknown>; createdAt: string };
/**
 * Opaque per-user identifier sent by the server (hash of the authenticated email). Pending operations are stored
 * per family AND per user: another person signed in on the same browser tab never sees nor resends them.
 * Without a valid viewer the operations live only in memory.
 */
export const isPendingViewer = (viewer: unknown): viewer is string => typeof viewer === "string" && /^[0-9a-f]{32}$/.test(viewer);
export const pendingStorageKey = (householdId: string, viewer: string) => `ff-commitment-pending:${householdId}:${viewer}`;
export function parsePendingStore(raw: string | null, householdId: string, viewer: string): Record<string, PendingSettlement> {
  if (!raw || !isPendingViewer(viewer)) return {};
  try {
    const value = JSON.parse(raw) as { householdId?: unknown; viewer?: unknown; pending?: unknown };
    if (!value || value.householdId !== householdId || value.viewer !== viewer || !value.pending || typeof value.pending !== "object") return {};
    const out: Record<string, PendingSettlement> = {};
    for (const [id, p] of Object.entries(value.pending as Record<string, PendingSettlement>)) {
      if (p && isInt(p.commitmentId, 1) && String(p.commitmentId) === id && (p.kind === "payable" || p.kind === "receivable") && typeof p.key === "string" && /^[0-9A-Za-z_-]{16,64}$/.test(p.key)
        && p.body && typeof p.body === "object" && p.body.idempotencyKey === p.key && p.body.commitmentId === p.commitmentId && isInt(p.body.amountCents, 1) && isDate(p.body.settledOn)) out[id] = p;
    }
    return out;
  } catch { return {}; }
}
export function serializePendingStore(householdId: string, viewer: string, pending: Record<string, PendingSettlement>) { return JSON.stringify({ householdId, viewer, pending }); }
/** The settlement recorded with this key, if any. Absence after the request ended means it was not recorded. */
export function findSettlementByKey(settlements: readonly Settlement[], key: string) { return settlements.find(s => s.idempotencyKey === key) ?? null; }

/**
 * Whether an outcome definitively resolves a pending operation (so its key may be forgotten).
 * "Not found" is never proof: the original request may still be in transit. Without a backend cancellation,
 * only an unequivocal success, a definitive rejection of the ONLY request sent with the key, or the commitment no
 * longer existing (its id is never reused, so the original can never be recorded) ends the pending state.
 */
export function resolvesPending(outcome: SettlementOutcome, wasPending: boolean) {
  if (outcome.kind === "confirmed" || outcome.kind === "replayed") return true;
  if (outcome.kind !== "rejected") return false;
  return !wasPending || outcome.status === 404;
}

/* ---------- Reversals (Phase 4.4.2) ---------- */

export type Reversal = { id: number; reason: string; reversedBy: string; reversedOn: string; createdAt: string };
export const REVERSAL_REASON_MIN = 3, REVERSAL_REASON_MAX = 300;
/** Same normalization the server applies (trim + collapse whitespace); length limits from the API contract. */
export function normalizeReversalReason(value: string) { return value.normalize("NFC").trim().replace(/\s+/g, " "); }
export function reversalReasonError(value: string) {
  const reason = normalizeReversalReason(value);
  if (reason.length < REVERSAL_REASON_MIN) return `Informe a justificativa (mínimo de ${REVERSAL_REASON_MIN} caracteres).`;
  if (reason.length > REVERSAL_REASON_MAX) return `A justificativa pode ter no máximo ${REVERSAL_REASON_MAX} caracteres.`;
  if (/[\p{Cc}\p{Cf}]/u.test(value.replace(/[\t\r\n]/g, ""))) return "A justificativa contém caracteres não permitidos.";
  return "";
}
/** Only valid settlements of usable commitments can be reversed; there is no reversal of a reversal. */
export function canReverse(settlement: Pick<Settlement, "reversal" | "kind">, allowIncome: boolean) {
  return !settlement.reversal && (settlement.kind === "payable" || allowIncome);
}

export type ReversalOutcome =
  | { kind: "confirmed" | "replayed"; reversal: Reversal; settlement: Settlement; commitment: Commitment; affectedMonths: string[] }
  | { kind: "rejected"; status: number; message: string; keyConflict: boolean; alreadyReversed: boolean }
  | { kind: "uncertain"; message: string };
const REVERSAL_UNCERTAIN = "Não recebemos a confirmação do servidor. O estorno pode ou não ter sido registrado. Verifique ou reenvie com a mesma identificação: ele nunca é registrado duas vezes.";
export async function submitReversal(fetcher: typeof fetch, householdId: string, body: Record<string, unknown>, settlement: Pick<Settlement, "id" | "commitmentId" | "kind">, timeoutMs = 20000): Promise<ReversalOutcome> {
  let response: Response;
  try { response = await fetcher("/api/commitments/settlements/reversals", { method: "POST", headers: { "Content-Type": "application/json", "x-household-id": householdId }, body: JSON.stringify(body), signal: AbortSignal.timeout(timeoutMs) }); }
  catch { return { kind: "uncertain", message: REVERSAL_UNCERTAIN }; }
  let payload: unknown = null;
  try { payload = await response.json(); } catch { payload = null; }
  if (response.status >= 400 && response.status < 500 && payload && typeof (payload as { error?: unknown }).error === "string") {
    const message = (payload as { error: string }).error;
    return { kind: "rejected", status: response.status, message, keyConflict: response.status === 409 && /idempot/i.test(message), alreadyReversed: response.status === 409 && /já foi estornada/i.test(message) };
  }
  const p = payload as { reversal?: Reversal; settlement?: Settlement; commitment?: unknown; affectedMonths?: unknown; replayed?: unknown } | null;
  const valid = p && p.settlement && isSettlement(p.settlement, { id: settlement.commitmentId, kind: settlement.kind }) && p.settlement.id === settlement.id
    && p.settlement.reversal && p.reversal && p.settlement.reversal.id === p.reversal.id && isInt(p.reversal.id, 1)
    && isCommitment(p.commitment, householdId) && (p.commitment as Commitment).id === settlement.commitmentId && Array.isArray(p.affectedMonths) && typeof p.replayed === "boolean";
  if ((response.status === 201 || response.status === 200) && valid && (response.status === 200) === p!.replayed)
    return { kind: p!.replayed ? "replayed" : "confirmed", reversal: p!.reversal!, settlement: p!.settlement!, commitment: p!.commitment as Commitment, affectedMonths: (p!.affectedMonths as unknown[]).filter((m): m is string => typeof m === "string") };
  return { kind: "uncertain", message: REVERSAL_UNCERTAIN };
}
/**
 * A reversal stays pending until definitively resolved. Absence in the history is never proof (the original may
 * still be in transit). Because the database allows ONE reversal per settlement, "already reversed" (409) and an
 * absent settlement (404) are definitive: no request in transit can reverse it again.
 */
export function reversalResolvesPending(outcome: ReversalOutcome, wasPending: boolean) {
  if (outcome.kind === "confirmed" || outcome.kind === "replayed") return true;
  if (outcome.kind !== "rejected") return false;
  return !wasPending || outcome.status === 404 || outcome.alreadyReversed;
}
/**
 * `reason` (free text) is kept only in memory. It is never written to browser storage: after a reload the person
 * types the justification again to resend. That cannot duplicate anything, because the database accepts ONE
 * reversal per settlement and a key already used with another reason is refused (and then verified by history).
 */
export type PendingReversal = { settlementId: number; commitmentId: number; key: string; reason?: string; createdAt: string };
export const pendingReversalStorageKey = (householdId: string, viewer: string) => `ff-reversal-pending:${householdId}:${viewer}`;
export function parsePendingReversals(raw: string | null, householdId: string, viewer: string): Record<string, PendingReversal> {
  if (!raw || !isPendingViewer(viewer)) return {};
  try {
    const value = JSON.parse(raw) as { householdId?: unknown; viewer?: unknown; pending?: unknown };
    if (!value || value.householdId !== householdId || value.viewer !== viewer || !value.pending || typeof value.pending !== "object") return {};
    const out: Record<string, PendingReversal> = {};
    for (const [id, p] of Object.entries(value.pending as Record<string, Record<string, unknown>>)) {
      if (p && isInt(p.settlementId, 1) && String(p.settlementId) === id && isInt(p.commitmentId, 1) && typeof p.key === "string" && /^[0-9A-Za-z_-]{16,64}$/.test(p.key)
        && typeof p.createdAt === "string" && !("reason" in p) && !("body" in p)) out[id] = { settlementId: p.settlementId as number, commitmentId: p.commitmentId as number, key: p.key, createdAt: p.createdAt };
    }
    return out;
  } catch { return {}; }
}
/** Persists only identifiers and the key; the justification never leaves memory. */
export function serializePendingReversals(householdId: string, viewer: string, pending: Record<string, PendingReversal>) {
  const stored = Object.fromEntries(Object.entries(pending).map(([id, p]) => [id, { settlementId: p.settlementId, commitmentId: p.commitmentId, key: p.key, createdAt: p.createdAt }]));
  return JSON.stringify({ householdId, viewer, pending: stored });
}
/** Request body of a pending reversal; null while the justification must be typed again (after a reload). */
export function pendingReversalBody(p: PendingReversal) { return p.reason === undefined ? null : { settlementId: p.settlementId, idempotencyKey: p.key, reason: p.reason }; }
export function newReversalKey(random: () => string = () => crypto.randomUUID()) { return `estorno-${random()}`.replace(/[^0-9A-Za-z_-]/g, "").slice(0, 64); }
