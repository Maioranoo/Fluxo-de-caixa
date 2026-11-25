/**
 * Client side of server idempotency (drizzle/0012) for manual expenses, incomes, installments and import commits.
 *
 * One key per financial INTENT. The key is reused by every retry (double click, timeout, lost response, 500) and is
 * renewed ONLY after a definitive outcome proven by the server: created (201), replayed (200) or an idempotency
 * conflict (409 with code). Validation errors, other 409s and 503 keep it: an earlier uncertain attempt with the
 * same key may still be committed, and only the same key prevents a duplicate.
 *
 * Persistence: per family AND per signed-in person (opaque viewerKey), in sessionStorage, containing ONLY the key,
 * the operation type and timestamps. Amounts, descriptions, people and dates are never stored. After a reload the
 * next submission of the same operation type reuses the pending key: the same content is recognized (replay), other
 * content is refused as a conflict when the original was recorded, and nothing is ever written twice.
 * There is no "lookup": resending with the same key IS the verification, so "not found" is never inferred.
 */
import { isPendingViewer } from "./commitment-presentation.ts";

export type EntryOperation = "expense" | "income" | "import";
export type StoredEntry = { key: string; createdAt: string; uncertain: boolean };
export type EntryOutcome<T> =
  | { kind: "created"; body: T }
  | { kind: "replayed"; body: T }
  | { kind: "conflict"; message: string }
  | { kind: "unavailable"; message: string }
  | { kind: "rejected"; status: number; message: string }
  | { kind: "uncertain"; message: string };

const PREFIX: Record<EntryOperation, string> = { expense: "despesa", income: "receita", import: "importacao" };
export const ENTRY_MESSAGES = {
  uncertain: "Não foi possível confirmar se o lançamento foi gravado. Seus dados continuam preenchidos: salve novamente e a mesma identificação garante que nada será duplicado.",
  uncertainImport: "Não foi possível confirmar a importação. Confirme novamente: a mesma identificação garante que o lote nunca será importado duas vezes.",
  unavailable: "A proteção contra lançamentos duplicados ainda não está disponível neste ambiente. Nada foi gravado. Tente novamente mais tarde.",
  conflict: "Um envio anterior deste lançamento já foi registrado com outros dados, então nada foi duplicado. Confira o Extrato; para registrar estes dados como um novo lançamento, salve novamente.",
  conflictImport: "A importação anterior com esta identificação já foi registrada com outro arquivo ou mês de destino, então nada foi duplicado. Confira o histórico de importações; para importar este arquivo como uma nova importação, confirme novamente.",
  pendingImportTitle: "Uma importação anterior ficou sem confirmação.",
  pendingImport: "Para recuperá-la, selecione novamente o arquivo original, com o mesmo mês de destino. Se ela já tiver sido registrada, será reconhecida sem importar nada de novo. Até lá, a próxima confirmação usa a mesma identificação, sem risco de duplicar.",
  importRecoveredDeleted: "A importação original deste arquivo foi registrada e depois excluída. Nada foi importado de novo.",
  importOtherFile: "A importação anterior foi registrada com outro arquivo ou mês de destino, então nada foi duplicado. Confira o histórico; se quiser, continue para importar este arquivo como uma nova importação.",
  importStillPending: "Ainda não há confirmação da importação anterior. Se você confirmar uma conferência, ela usará a mesma identificação: se a anterior ainda chegar ao servidor, só uma das duas será registrada, e a tela mostrará exatamente qual, com os valores confirmados pelo servidor.",
  recovered: "Um lançamento enviado antes ficou sem confirmação. Ao salvar o mesmo lançamento de novo ele será reconhecido, sem duplicar. Confira o Extrato.",
} as const;

const importItems = (itemCount: number) => `${itemCount} ${itemCount === 1 ? "gasto" : "gastos"}`;
/**
 * The server recognized the ORIGINAL import of this file (same key): its own summary is shown, never the current
 * selection, which was NOT applied. Used both by the recovery check (no selection yet) and by a confirmation.
 */
export function importReplayMessage(itemCount: number, total: string, currentSelection: boolean) {
  return `O servidor reconheceu a importação original deste arquivo, confirmada antes: ${importItems(itemCount)}, ${total}. Nada foi importado de novo${currentSelection ? " e a seleção atual não foi aplicada" : ""}. Confira os itens no histórico de importações.`;
}
/** Created after an uncertain attempt with the same key: THIS review now owns the key, so the earlier one can never be recorded. */
export function importCreatedAfterUncertainMessage(itemCount: number, total: string) {
  return `Importação concluída com esta conferência: ${importItems(itemCount)}, ${total}, confirmados pelo servidor. A tentativa anterior não foi registrada e não poderá mais ser, então nada foi duplicado.`;
}
/** Server summary of a batch; null when the answer is not a trustworthy summary. */
export function importBatchSummary(batch: unknown): { id: number; itemCount: number; totalCents: number } | null {
  if (!batch || typeof batch !== "object") return null;
  const { id, itemCount, totalCents } = batch as Record<string, unknown>;
  return Number.isSafeInteger(id) && (id as number) > 0 && Number.isSafeInteger(itemCount) && (itemCount as number) > 0 && Number.isSafeInteger(totalCents) ? { id: id as number, itemCount: itemCount as number, totalCents: totalCents as number } : null;
}

export function newEntryKey(operation: EntryOperation, random: () => string = () => crypto.randomUUID()) {
  return `${PREFIX[operation]}-${random()}`.replace(/[^0-9A-Za-z_-]/g, "").slice(0, 64);
}
export const isEntryKey = (value: unknown): value is string => typeof value === "string" && /^[0-9A-Za-z_-]{16,64}$/.test(value);
export const entryStorageKey = (householdId: string, viewer: string, operation: EntryOperation) => `ff-entry-pending:${householdId}:${viewer}:${operation}`;

export function parseStoredEntry(raw: string | null, householdId: string, viewer: string, operation: EntryOperation): StoredEntry | null {
  if (!raw || !isPendingViewer(viewer)) return null;
  try {
    const value = JSON.parse(raw) as Record<string, unknown>;
    const allowed = ["householdId", "viewer", "operation", "key", "createdAt", "uncertain"];
    if (!value || typeof value !== "object" || Object.keys(value).some(name => !allowed.includes(name))) return null;
    if (value.householdId !== householdId || value.viewer !== viewer || value.operation !== operation || !isEntryKey(value.key) || typeof value.createdAt !== "string" || typeof value.uncertain !== "boolean") return null;
    return { key: value.key, createdAt: value.createdAt, uncertain: value.uncertain };
  } catch { return null; }
}
export function serializeStoredEntry(householdId: string, viewer: string, operation: EntryOperation, entry: StoredEntry) {
  return JSON.stringify({ householdId, viewer, operation, key: entry.key, createdAt: entry.createdAt, uncertain: entry.uncertain });
}

/** Maps a server answer to an outcome. Anything without a definitive answer is "uncertain" (resend with the same key). */
export function classifyEntryResponse<T extends { replayed?: unknown; error?: unknown; code?: unknown }>(status: number, body: T | null, uncertainMessage: string = ENTRY_MESSAGES.uncertain): EntryOutcome<T> {
  const message = typeof body?.error === "string" ? body.error : "";
  if (status === 201 && body) return { kind: "created", body };
  if (status === 200 && body?.replayed === true) return { kind: "replayed", body };
  if (status === 409 && body?.code === "idempotency_conflict") return { kind: "conflict", message: ENTRY_MESSAGES.conflict };
  if (status === 503 && body?.code === "idempotency_unavailable") return { kind: "unavailable", message: ENTRY_MESSAGES.unavailable };
  // 4xx answers are definitive for THIS attempt (nothing written by it) but say nothing about earlier attempts.
  if (status >= 400 && status < 500 && message) return { kind: "rejected", status, message };
  return { kind: "uncertain", message: uncertainMessage };
}
/** Only outcomes proven by the server end the intent; everything else keeps the same key. */
export const endsIntent = (outcome: EntryOutcome<unknown>) => outcome.kind === "created" || outcome.kind === "replayed" || outcome.kind === "conflict";

/** Sends one attempt and never throws: network failures and unreadable answers become "uncertain". */
export async function sendEntry<T extends { replayed?: unknown; error?: unknown; code?: unknown }>(send: () => Promise<Response>, uncertainMessage?: string): Promise<EntryOutcome<T>> {
  let response: Response;
  try { response = await send(); } catch { return { kind: "uncertain", message: uncertainMessage ?? ENTRY_MESSAGES.uncertain }; }
  let body: T | null = null;
  try { body = await response.json() as T; } catch { body = null; }
  return classifyEntryResponse(response.status, body, uncertainMessage);
}

type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;
const memory = new Map<string, StoredEntry>();
const memoryKey = (householdId: string, viewer: string, operation: EntryOperation) => `${householdId}\u0000${viewer}\u0000${operation}`;
const defaultStore = (): Store | null => { try { return typeof window === "undefined" ? null : window.sessionStorage; } catch { return null; } };

/**
 * Key registry for one family, person and operation. Memory keeps the intent across unmounts in this page; the
 * session store (only with a valid viewer) keeps it across reloads of the same tab.
 */
export function entryIntent(householdId: string, viewer: string | undefined, operation: EntryOperation, store: Store | null = defaultStore()) {
  const person = viewer ?? "", slot = memoryKey(householdId, person, operation), storageKey = entryStorageKey(householdId, person, operation);
  const persistent = isPendingViewer(person) && store ? store : null;
  const read = (): StoredEntry | null => {
    const cached = memory.get(slot);
    if (cached) return cached;
    try { const stored = persistent ? parseStoredEntry(persistent.getItem(storageKey), householdId, person, operation) : null; if (stored) memory.set(slot, stored); return stored; } catch { return null; }
  };
  const write = (entry: StoredEntry) => { memory.set(slot, entry); try { persistent?.setItem(storageKey, serializeStoredEntry(householdId, person, operation, entry)); } catch { /* memory still protects this page */ } };
  return {
    /** An unresolved earlier attempt exists (e.g. the tab was reloaded while waiting). */
    recovered: () => read()?.uncertain === true,
    /** Starts an attempt: returns the key to send (existing intent or a new one) and marks it uncertain until answered. */
    begin() {
      const current = read() ?? { key: newEntryKey(operation), createdAt: new Date().toISOString(), uncertain: false };
      write({ ...current, uncertain: true });
      return { key: current.key, wasUncertain: current.uncertain };
    },
    /** Records the outcome of the attempt that used `key`. */
    settle(key: string, outcome: EntryOutcome<unknown>, wasUncertain: boolean) {
      const current = read();
      if (!current || current.key !== key) return;
      if (endsIntent(outcome)) { memory.delete(slot); try { persistent?.removeItem(storageKey); } catch { /* ignore */ } return; }
      // Nothing was written by THIS attempt: uncertainty only remains if an earlier attempt was already uncertain.
      write({ ...current, uncertain: outcome.kind === "uncertain" ? true : wasUncertain });
    },
  };
}
/** Test helper: forget in-memory intents. */
export function resetEntryIntents() { memory.clear(); }
