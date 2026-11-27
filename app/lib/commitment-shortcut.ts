/** Presentation only for the Resumo shortcut to Contas a Pagar e Receber. Counts always come from /api/commitments. */
import type { CommitmentList } from "./commitment-presentation.ts";

/** Days ahead that count as "próximas do vencimento" (today included). */
export const COMMITMENT_DUE_SOON_DAYS = 7;

export type CommitmentShortcutCounts = { overdue: number; dueSoon: number; open: number };

/** Counts straight from the server summaries (whole filtered set, never a loaded page). Receivables only when allowed. */
export function commitmentShortcutCounts(open: CommitmentList, dueSoon: CommitmentList, allowIncome: boolean): CommitmentShortcutCounts {
  const kinds = allowIncome ? (["payable", "receivable"] as const) : (["payable"] as const);
  const sum = (list: CommitmentList, field: "openCount" | "overdueCount") => kinds.reduce((total, kind) => total + (list.summary[kind]?.[field] ?? 0), 0);
  // Due soon = open with due date in [today, today+N]; overdue items (before today) are not counted twice.
  return { overdue: sum(open, "overdueCount"), dueSoon: sum(dueSoon, "openCount"), open: sum(open, "openCount") };
}

/** Discreet line; null counts (loading or failure) never invent numbers. */
export function commitmentShortcutLine(counts: CommitmentShortcutCounts | null, allowIncome: boolean) {
  if (!counts) return allowIncome ? "Acompanhe vencimentos, pagamentos e recebimentos" : "Acompanhe vencimentos e pagamentos";
  if (!counts.open) return allowIncome ? "Nenhuma conta em aberto" : "Nenhuma conta a pagar em aberto";
  const parts = [
    counts.overdue ? `${counts.overdue} ${counts.overdue === 1 ? "atrasada" : "atrasadas"}` : "",
    counts.dueSoon ? `${counts.dueSoon} ${counts.dueSoon === 1 ? "vence" : "vencem"} em ${COMMITMENT_DUE_SOON_DAYS} dias` : "",
  ].filter(Boolean);
  return parts.length ? parts.join(" · ") : `${counts.open} em aberto, sem vencimentos próximos`;
}
