"use client";

import { useEffect, useState } from "react";
import { Icon } from "./icons";
import { addDays, isCommitmentList, type CommitmentList } from "../lib/commitment-presentation";
import { COMMITMENT_DUE_SOON_DAYS, commitmentShortcutCounts, commitmentShortcutLine, type CommitmentShortcutCounts } from "../lib/commitment-shortcut";

async function readList(householdId: string, query: string, signal: AbortSignal): Promise<CommitmentList | null> {
  const response = await fetch(`/api/commitments?${query}`, { cache: "no-store", signal, headers: { "x-household-id": householdId } });
  if (!response.ok) return null;
  const payload: unknown = await response.json().catch(() => null);
  return isCommitmentList(payload, householdId) ? payload : null;
}

/**
 * Shortcut to Contas a Pagar e Receber on the Resumo (FINORA style: white surface, icon, chevron).
 * Read-only: two GETs of the existing API; it never creates, settles or edits anything.
 */
export function CommitmentShortcut({ householdId, allowIncome, refreshKey, onOpen }: { householdId: string; allowIncome: boolean; refreshKey?: unknown; onOpen: () => void }) {
  const [state, setState] = useState<{ key: string; counts: CommitmentShortcutCounts | null } | null>(null);
  const key = `${householdId}:${allowIncome}`;
  useEffect(() => {
    if (!householdId) return;
    const controller = new AbortController();
    void (async () => {
      try {
        const open = await readList(householdId, "status=open&limit=1", controller.signal);
        if (!open || open.allowIncome !== allowIncome) throw new Error("unavailable");
        const soon = await readList(householdId, `status=open&dueFrom=${open.today}&dueTo=${addDays(open.today, COMMITMENT_DUE_SOON_DAYS)}&limit=1`, controller.signal);
        if (!soon) throw new Error("unavailable");
        if (!controller.signal.aborted) setState({ key, counts: commitmentShortcutCounts(open, soon, allowIncome) });
      } catch {
        if (!controller.signal.aborted) setState({ key, counts: null });
      }
    })();
    return () => controller.abort();
  }, [householdId, allowIncome, key, refreshKey]);
  const counts = state?.key === key ? state.counts : null;
  const title = allowIncome ? "Contas a pagar e receber" : "Contas a pagar";
  const alert = Boolean(counts?.overdue);
  return <button type="button" className="finora-summary-shortcut commitment-shortcut" data-alert={alert || undefined} onClick={onOpen} aria-label={`${title}: ${commitmentShortcutLine(counts, allowIncome)}`}>
    <span className="finora-shortcut-icon"><Icon name="bills"/></span>
    <span><strong>{title}</strong><small>{commitmentShortcutLine(counts, allowIncome)}</small></span>
    <svg className="finora-chevron" viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m7 4 6 6-6 6"/></svg>
  </button>;
}
