/**
 * Server-side idempotency for manual entries and import commits (drizzle/0012_request_idempotency.sql).
 *
 * Contract (backward compatible):
 * - no `idempotencyKey` in the body → legacy behavior, the table is never queried (works on schema 11);
 * - first request with a key → entries and the key row are written in ONE atomic batch (201);
 * - same key and same normalized content → nothing is written, the original result is returned (200, replayed);
 * - same key with different content → 409, nothing is written;
 * - key sent to a database without migration 0012 → 503, nothing is written (fails closed, never unprotected).
 * Pure helpers only: routes run the queries with their own database handles.
 */
export type IdempotentOperation = "import.commit" | "expense.create" | "income.create";
export type IdempotencyRecord = { operation: IdempotentOperation; requestHash: string; importBatchId: number | null; expenseId: number | null; incomeId: number | null; installmentGroupId: string | null };

export const IDEMPOTENCY_KEY_ERROR = "Informe uma chave de idempotência com 16 a 64 caracteres (letras, números, - ou _).";
export const IDEMPOTENCY_CONFLICT = "Esta chave de idempotência já foi usada em outra operação com dados diferentes. Nada foi gravado.";
export const IDEMPOTENCY_UNAVAILABLE = "A proteção contra duplicidade ainda não está disponível neste banco. Nada foi gravado; tente novamente mais tarde.";
/** Machine-readable codes: clients must not confuse these with other 409/503 answers (e.g. a category changed). */
export const IDEMPOTENCY_CODES = { conflict: "idempotency_conflict", unavailable: "idempotency_unavailable" } as const;

/** `null` key means a legacy request without a key; an invalid key is refused before any write. */
export function parseIdempotencyKey(body: Record<string, unknown>): { ok: true; key: string | null } | { ok: false } {
  const value = body.idempotencyKey;
  if (value === undefined) return { ok: true, key: null };
  return typeof value === "string" && /^[0-9A-Za-z_-]{16,64}$/.test(value) ? { ok: true, key: value } : { ok: false };
}

/** SHA-256 of the operation and its NORMALIZED content; volatile or server-generated values never enter it. */
export async function requestHash(operation: IdempotentOperation, content: unknown) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify([operation, content])));
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
}

/** The original operation may only be replayed by an identical request. */
export function sameRequest(record: Pick<IdempotencyRecord, "operation" | "requestHash">, operation: IdempotentOperation, hash: string) {
  return record.operation === operation && record.requestHash === hash;
}

/** Detects the schema-11 database (migration 0012 not applied) without parsing other database errors. */
export function isMissingIdempotencyTable(error: unknown): boolean {
  for (let current = error, depth = 0; current && depth < 5; current = (current as { cause?: unknown }).cause, depth++) {
    const message = current instanceof Error ? current.message : typeof current === "string" ? current : "";
    if (/no such table:?\s*(main\.)?request_idempotency\b/i.test(message)) return true;
  }
  return false;
}
