"use client";

import { MobileFeedbackFields } from "../mobile-feedback";
import {useMobileNavigationGuard} from "../mobile-history";

import { FinancialSelect, FinancialMoneyInput, FinancialDateInput } from "../financial-fields";

import { useMemo, useRef, useState } from "react";
import type { FinanceData } from "../../lib/finance-ui";
import { formatMoney } from "../../lib/finance-ui";
import { hashFile } from "../../lib/imports/fingerprint.ts";
import { parseDigitalPdf } from "../../lib/imports/pdf-parser.ts";
import { inspectTabularFile, mapTabularRows, parseImportedAmount, parseImportedDate, type TabularInspection } from "../../lib/imports/tabular-parser.ts";
import type { ColumnMapping, ImportSourceType, ParsedImportRow, PreviewImportRow } from "../../lib/imports/types.ts";
import { DialogFrame, StatusNotice, useResponsiveConfirm } from "../ui";
import { ColumnMapper } from "./column-mapper";
import { FileStep, type ImportConfig } from "./file-step";
import { ImportHistory } from "./import-history";
import { PreviewCards } from "./preview-cards";
import { PreviewTable } from "./preview-table";

import { ImportProgress, ImportCategoryPreview, ImportEditorSupport } from "./mobile-import-support";
import {validBudgetMonths} from "../../lib/budget-affected-months";
import { ENTRY_MESSAGES, entryIntent, importBatchSummary, importCreatedAfterUncertainMessage, importReplayMessage, sendEntry } from "../../lib/entry-idempotency";

const PAGE_SIZE = 50;
type ImportStep = "configure" | "mapping" | "preview" | "confirming" | "complete";
const WARNING_LABELS = { date_mismatch: "Data divergente", possible_duplicate: "Possível duplicidade", excluded_credit: "Crédito, estorno ou pagamento", invalid_amount: "Valor precisa ser corrigido" } as const;

export function ImportWorkspace({ month, data, householdId, onImported, onFinancialMutation, onClose }: { month: string; data: FinanceData; householdId: string; onImported: (confirmed?: boolean | { message: string; tone: "success" | "info" }) => void; onFinancialMutation?:(months:string[])=>void; onClose: () => void }) {
  const { confirmAction, confirmation } = useResponsiveConfirm();
  const [step, setStep] = useState<ImportStep>("configure");
  const [config, setConfig] = useState<ImportConfig>({ referenceMonth: month, mode: "full", defaultPaymentMethod: "", defaultPerson: data.currentMember || "" });
  const [file, setFile] = useState<File | null>(null), [fileHash, setFileHash] = useState(""), [sourceType, setSourceType] = useState<ImportSourceType>("xlsx");
  const [inspection, setInspection] = useState<TabularInspection | null>(null), [mapping, setMapping] = useState<ColumnMapping>({ amount: "" });
  const [rows, setRows] = useState<PreviewImportRow[]>([]), [page, setPage] = useState(1), [busy, setBusy] = useState(false), [error, setError] = useState(""), [existingFile, setExistingFile] = useState(false);
  const [editing, setEditing] = useState<PreviewImportRow | null>(null), [editingAmount, setEditingAmount] = useState(""), [bulkCategory, setBulkCategory] = useState(""), [bulkPayment, setBulkPayment] = useState(""), [bulkPerson, setBulkPerson] = useState("");
  const [historyKey, setHistoryKey] = useState(0);
  const committing = useRef(false);
  // Import intent left unconfirmed (timeout, navigation or reload) for THIS family and person: only its key is kept.
  const [intentVersion, setIntentVersion] = useState(0), [recoveryNotice, setRecoveryNotice] = useState<{ tone: "success" | "info"; message: string } | null>(null);
  const pendingImport = useMemo(() => intentVersion >= 0 && entryIntent(householdId, data.viewerKey, "import").recovered(), [householdId, data.viewerKey, intentVersion]);
  useMobileNavigationGuard({dirty:Boolean(file&&step!=="complete"),busy,discard:reset});
  const headers = useMemo(() => ({ "Content-Type": "application/json", ...(householdId ? { "x-household-id": householdId } : {}) }), [householdId]);
  const pageCount = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const visibleRows = rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const selected = rows.filter(row => row.selected);
  const selectedTotal = selected.reduce((sum, row) => sum + (row.amountCents ?? 0), 0);
  const expenseCategories = data.categories.filter(category => category.kind === "expense");

  async function chooseFile(nextFile: File) {
    setError(""); setRecoveryNotice(null); setBusy(true);
    try {
      const extension = nextFile.name.split(".").pop()?.toLowerCase() as ImportSourceType;
      if (!(["xlsx", "xls", "csv", "pdf"] as string[]).includes(extension)) throw new Error("Escolha um arquivo Excel, CSV ou PDF digital.");
      if (!config.referenceMonth) throw new Error("Escolha o mês de destino antes do arquivo.");
      const nextHash = await hashFile(nextFile);
      setFile(nextFile); setSourceType(extension); setFileHash(nextHash);
      if (await recoverPendingImport(nextFile, nextHash, extension)) return;
      if (extension === "pdf") {
        const parsed = await parseDigitalPdf(nextFile);
        await requestPreview(parsedToRows(parsed), nextFile, await hashFile(nextFile), extension);
      } else {
        const result = await inspectTabularFile(nextFile);
        setInspection(result); setMapping(autoMapping(result.headers)); setStep("mapping");
      }
    } catch (reason) { setError(messageOf(reason)); }
    finally { setBusy(false); }
  }

  /**
   * Selecting a file while an import is pending checks it against the pending key. The check carries NO rows, so it can
   * never import: the server answers from the original result (same file → replayed, other file → conflict) or refuses
   * it in validation (no confirmation yet → the key and its uncertainty are kept). Returns true when it was resolved.
   */
  async function recoverPendingImport(nextFile: File, nextHash: string, extension: ImportSourceType) {
    const intent = entryIntent(householdId, data.viewerKey, "import");
    if (!intent.recovered()) return false;
    const attempt = intent.begin();
    const outcome = await sendEntry<{ error?: string; code?: string; replayed?: boolean; batch?: unknown; affectedMonths?: string[] }>(() => fetch("/api/imports", { method: "POST", headers, body: JSON.stringify({ fileName: nextFile.name, fileHash: nextHash, sourceType: extension, mode: config.mode, referenceMonth: config.referenceMonth, rows: [], idempotencyKey: attempt.key }) }), ENTRY_MESSAGES.importStillPending);
    intent.settle(attempt.key, outcome, attempt.wasUncertain); setIntentVersion(version => version + 1);
    if (outcome.kind === "replayed" || outcome.kind === "created") {
      const original = importBatchSummary(outcome.body.batch);
      if (original) onFinancialMutation?.(validBudgetMonths(outcome.body.affectedMonths));
      // Reported by the dashboard (like "Importação concluída"): refreshing its data may remount this workspace.
      // The summary is the server's ORIGINAL batch; nothing from this file or selection was applied.
      setHistoryKey(key => key + 1); reset();
      onImported({ tone: "info", message: original ? importReplayMessage(original.itemCount, formatMoney(original.totalCents), false) : ENTRY_MESSAGES.importRecoveredDeleted });
      return true;
    }
    // Proven: the pending import was recorded with ANOTHER file. Resolved; this file may continue as a new import.
    if (outcome.kind === "conflict") { setHistoryKey(key => key + 1); setRecoveryNotice({ tone: "info", message: ENTRY_MESSAGES.importOtherFile }); return false; }
    setRecoveryNotice({ tone: "info", message: ENTRY_MESSAGES.importStillPending });
    return false;
  }

  async function continueMapping() {
    if (!inspection || !file || !mapping.amount) return;
    setBusy(true); setError("");
    try { await requestPreview(parsedToRows(mapTabularRows(inspection, mapping)), file, fileHash, sourceType); }
    catch (reason) { setError(messageOf(reason)); }
    finally { setBusy(false); }
  }

  function parsedToRows(parsed: ParsedImportRow[]): PreviewImportRow[] {
    return parsed.map(item => {
      const amountCents = parseImportedAmount(item.rawAmount);
      const occurredAt = config.mode === "full" ? parseImportedDate(item.rawDate, config.referenceMonth) : null;
      return { clientId: item.clientId, selected: Boolean(amountCents && amountCents > 0), amountCents, description: item.rawDescription?.trim() || null, occurredAt, categoryId: null, categoryReviewed: false, newCategoryName: null, learnCategory: false, paymentMethod: config.mode === "full" ? config.defaultPaymentMethod || null : null, person: config.mode === "full" ? config.defaultPerson || null : null, warnings: amountCents ? [] : ["invalid_amount"], fingerprint: null };
    });
  }

  async function requestPreview(nextRows: PreviewImportRow[], nextFile = file, nextHash = fileHash, nextType = sourceType) {
    if (!nextFile) throw new Error("Escolha novamente o arquivo.");
    const response = await fetch("/api/imports/preview", { method: "POST", headers, body: JSON.stringify({ fileName: nextFile.name, fileHash: nextHash, sourceType: nextType, mode: config.mode, referenceMonth: config.referenceMonth, defaultPaymentMethod: config.defaultPaymentMethod || null, defaultPerson: config.defaultPerson || null, rows: nextRows }) });
    const result = await response.json() as { rows?: PreviewImportRow[]; existingFile?: boolean; error?: string };
    if (!response.ok || !result.rows) throw new Error(result.error ?? "Não foi possível preparar a conferência.");
    setRows(result.rows); setExistingFile(Boolean(result.existingFile)); setStep("preview"); setPage(1);
  }

  function updateRow(id: string, changes: Partial<PreviewImportRow>) {
    setRows(current => current.map(row => row.clientId === id ? { ...row, ...changes } : row));
  }

  async function saveEditing() {
    if (!editing) return;
    setBusy(true); setError("");
    try {
      const amountCents = parseImportedAmount(editingAmount);
      const edited = { ...editing, amountCents, selected: Boolean(amountCents && amountCents > 0) };
      const next = rows.map(row => row.clientId === editing.clientId ? edited : row);
      await requestPreview(next);
      setEditing(null);
    } catch (reason) { setError(messageOf(reason)); }
    finally { setBusy(false); }
  }

  function openEditor(row: PreviewImportRow) {
    setEditing(row);
    setEditingAmount(row.amountCents == null ? "" : (row.amountCents / 100).toFixed(2).replace(".", ","));
  }

  function applyBulk() {
    setRows(current => current.map(row => row.selected ? { ...row, ...(bulkCategory ? { categoryId: bulkCategory === "uncategorized" ? null : Number(bulkCategory), categoryReviewed: true, newCategoryName: null, suggestedCategoryName: null, suggestionSource: null, learnCategory: bulkCategory !== "uncategorized" } : {}), ...(bulkPayment ? { paymentMethod: bulkPayment } : {}), ...(bulkPerson ? { person: bulkPerson } : {}) } : row));
  }

  async function confirmImport() {
    if (!file || !selected.length || busy || committing.current) return;
    committing.current = true;
    setBusy(true); setStep("confirming"); setError("");
    // One idempotency key per confirmed review (family + person). Retries reuse it, so the batch is imported at most once.
    const intent = entryIntent(householdId, data.viewerKey, "import"), attempt = intent.begin();
    try {
      const outcome = await sendEntry<{ error?: string; code?: string; replayed?: boolean; batch?: { id: number; itemCount: number; totalCents: number } | null;affectedMonths?:string[] }>(() => fetch("/api/imports", { method: "POST", headers, body: JSON.stringify({ fileName: file.name, fileHash, sourceType, mode: config.mode, referenceMonth: config.referenceMonth, defaultPaymentMethod: config.defaultPaymentMethod || null, defaultPerson: config.defaultPerson || null, rows, idempotencyKey: attempt.key }) }), ENTRY_MESSAGES.uncertainImport);
      intent.settle(attempt.key, outcome, attempt.wasUncertain); setIntentVersion(version => version + 1);
      if (outcome.kind === "conflict") { setHistoryKey(key => key + 1); throw new Error(ENTRY_MESSAGES.conflictImport); }
      if (outcome.kind !== "created" && outcome.kind !== "replayed") throw new Error(outcome.message || "Não foi possível confirmar a importação.");
      const result = outcome.body;
      // Replay of a batch deleted afterwards: never presented as an active import.
      if (outcome.kind === "replayed" && !result.batch) { setHistoryKey(key => key + 1); throw new Error("A importação original deste arquivo já tinha sido confirmada e depois excluída. Nada foi importado de novo e a seleção atual não foi aplicada."); }
      // Replay: the server recognized the ORIGINAL import of this file (the key is per file and month, not per
      // selection). Never shown as the current review: its own summary, and an explicit "selection not applied".
      if (outcome.kind === "replayed") {
        const original = importBatchSummary(result.batch);
        if (!original) throw new Error("O servidor não confirmou o resultado. Consulte o histórico antes de tentar novamente.");
        onFinancialMutation?.(validBudgetMonths(result.affectedMonths)); setHistoryKey(key => key + 1); reset();
        onImported({ tone: "info", message: importReplayMessage(original.itemCount, formatMoney(original.totalCents), true) });
        return;
      }
      if (!result.batch || !Number.isSafeInteger(result.batch.id) || result.batch.id <= 0 || !Number.isSafeInteger(result.batch.itemCount) || result.batch.itemCount <= 0 || !Number.isSafeInteger(result.batch.totalCents)) throw new Error("O servidor não confirmou o resultado. Consulte o histórico antes de tentar novamente.");
      onFinancialMutation?.(validBudgetMonths(result.affectedMonths));
      // Created after an uncertain attempt with this key: THIS review owns the key now (the earlier attempt can never
      // be recorded), so the confirmation states what the server recorded for it.
      setStep("complete"); setHistoryKey(key => key + 1);
      onImported(attempt.wasUncertain ? { tone: "success", message: importCreatedAfterUncertainMessage(result.batch.itemCount, formatMoney(result.batch.totalCents)) } : true);
    } catch (reason) { setError(messageOf(reason)); setStep("preview"); }
    finally { committing.current = false; setBusy(false); }
  }

  function reset() {
    setStep("configure"); setFile(null); setInspection(null); setRows([]); setPage(1); setExistingFile(false); setError("");
  }

  const warningLabels = (row: PreviewImportRow) => row.warnings.map(warning => WARNING_LABELS[warning]);
  const categoryName = (row: PreviewImportRow) => row.newCategoryName || expenseCategories.find(category => category.id === row.categoryId)?.name || row.suggestedCategoryName || "Sem categoria";
  const paymentName = (key: string | null) => data.payments.find(payment => payment.key === key)?.name || "Não informado";

  async function closeWorkspace() {
    if (busy) return;
    if (file && step !== "complete" && window.matchMedia("(max-width: 800px)").matches && !await confirmAction("Descartar a conferência não importada? Nenhum gasto deste arquivo será salvo.")) return;
    onClose();
  }

  return <MobileFeedbackFields feedback={error?{message:error,tone:"error"}:null} busy={busy}><section className="import-workspace" aria-labelledby="import-title"><div className="import-workspace-head"><div><h2 id="import-title">Importar gastos</h2><p>Revise tudo antes de adicionar à carteira.</p></div><button className="secondary" type="button" disabled={busy} onClick={() => void closeWorkspace()}>Fechar</button></div>
    <ImportProgress step={step} family={data.household?.name ?? "Família ativa"} busy={busy}/>
    {confirmation}
    {pendingImport && step === "configure" && <div className="import-alert" role="status"><b>{ENTRY_MESSAGES.pendingImportTitle}</b><span>{ENTRY_MESSAGES.pendingImport}</span></div>}
    {recoveryNotice && <StatusNotice tone={recoveryNotice.tone} message={recoveryNotice.message} onClose={() => setRecoveryNotice(null)}/>}
    {error && <StatusNotice tone="error" message={error} onClose={() => setError("")}/>}
    {step === "configure" && <FileStep config={config} data={data} busy={busy} onChange={setConfig} onFile={file => void chooseFile(file)}/>}
    {step === "mapping" && inspection && <ColumnMapper busy={busy} fileName={file?.name ?? "Planilha"} headers={inspection.headers} mapping={mapping} minimal={config.mode === "minimal"} onChange={setMapping} onBack={reset} onContinue={() => void continueMapping()}/>}
    {(step === "preview" || step === "confirming") && <div className="import-review">{existingFile && <div className="import-alert" role="status"><b>Este arquivo já foi importado antes.</b><span>Confira as possíveis duplicidades antes de continuar.</span></div>}<div className="import-review-summary"><div><span>Selecionados</span><strong>{selected.length} de {rows.length}</strong></div><div><span>Total selecionado</span><strong>{formatMoney(selectedTotal)}</strong></div><label className="select-all"><input type="checkbox" checked={selected.length === rows.length && rows.length > 0} onChange={event => setRows(current => current.map(row => ({ ...row, selected: event.target.checked && Boolean(row.amountCents && row.amountCents > 0) })))} />Selecionar todos os valores válidos</label></div>{config.mode === "full" && <div className="bulk-editor"><label>Categoria<FinancialSelect label="Categoria" categoryOptions={{categories:expenseCategories,kind:"expense"}} value={bulkCategory} onChange={event => setBulkCategory(event.target.value)}><option value="">Manter atual</option><option value="uncategorized">Sem categoria</option>{expenseCategories.map(category => <option key={category.id} value={category.id}>{category.name}</option>)}</FinancialSelect></label><label>Pagamento<FinancialSelect label="Pagamento" value={bulkPayment} onChange={event => setBulkPayment(event.target.value)}><option value="">Manter atual</option>{data.payments.map(payment => <option key={payment.id} value={payment.key}>{payment.name}</option>)}</FinancialSelect></label><label>Pessoa<FinancialSelect label="Pessoa" value={bulkPerson} onChange={event => setBulkPerson(event.target.value)}><option value="">Manter atual</option>{data.members.map(member => <option key={member.id} value={member.name}>{member.name}</option>)}</FinancialSelect></label><button className="secondary" type="button" onClick={applyBulk}>Aplicar aos selecionados</button></div>}<PreviewTable rows={visibleRows} minimal={config.mode === "minimal"} categoryName={categoryName} paymentName={paymentName} warningLabels={warningLabels} onToggle={(id, value) => updateRow(id, { selected: value })} onEdit={openEditor}/><PreviewCards categories={expenseCategories} rows={visibleRows} minimal={config.mode === "minimal"} categoryName={categoryName} paymentName={paymentName} warningLabels={warningLabels} onToggle={(id, value) => updateRow(id, { selected: value })} onEdit={openEditor}/>{pageCount > 1 && <nav className="import-pagination" aria-label="Páginas da conferência"><button className="secondary" type="button" disabled={page === 1} onClick={() => setPage(value => value - 1)}>Anterior</button><span>Página {page} de {pageCount}</span><button className="secondary" type="button" disabled={page === pageCount} onClick={() => setPage(value => value + 1)}>Próxima</button></nav>}<div className="import-actions"><button className="secondary" type="button" disabled={busy} onClick={reset}>Trocar arquivo</button><button className="primary" type="button" disabled={busy || !selected.length} onClick={() => void confirmImport()}>{busy ? "Confirmando…" : "Confirmar importação"}</button></div></div>}
    {step === "complete" && <div className="import-complete"><span aria-hidden="true">✓</span><h3>Importação concluída</h3><p>Os gastos já foram somados ao mês de {config.referenceMonth.split("-").reverse().join("/")}.</p><button className="primary" type="button" onClick={reset}>Importar outro arquivo</button></div>}
    <ImportHistory paymentName={paymentName} month={config.referenceMonth} headers={headers} refreshKey={historyKey} onFinancialMutation={onFinancialMutation} onDeleted={() => { setHistoryKey(key => key + 1); onImported(); }}/>
    {editing && <DialogFrame className="import-editor-modal" protectChanges busy={busy} titleId="import-row-edit-title" title="Editar gasto importado" description="As mesmas validações dos gastos manuais são aplicadas ao valor." onClose={() => setEditing(null)} footer={close => <><button className="secondary" type="button" onClick={close}>Cancelar</button><button className="primary" type="button" disabled={busy} onClick={() => void saveEditing()}>Salvar alteração</button></>}><ImportEditorSupport/>{error && <div className="import-editor-error" role="alert">{error}</div>}<MobileFeedbackFields feedback={error?{message:error,tone:"error"}:null} busy={busy}><div className="import-row-editor"><label>Local ou descrição<input value={editing.description ?? ""} maxLength={160} onChange={event => setEditing({ ...editing, description: event.target.value || null })}/></label><label>Valor<FinancialMoneyInput inputMode="decimal" value={editingAmount} onChange={event => setEditingAmount(event.target.value)}/></label>{config.mode === "full" && <><label>Data<FinancialDateInput type="date" min="2000-01-01" max="2200-12-31" value={editing.occurredAt ?? ""} onChange={event => setEditing({ ...editing, occurredAt: event.target.value || null })}/></label><label>Categoria<FinancialSelect label="Categoria" categoryOptions={{categories:expenseCategories,kind:"expense"}} value={editing.categoryId ?? ""} onChange={event => setEditing({ ...editing, categoryId: event.target.value ? Number(event.target.value) : null, newCategoryName: null, suggestedCategoryName: null, suggestionSource: null, learnCategory: Boolean(event.target.value), categoryReviewed: true })}><option value="">Sem categoria</option>{expenseCategories.map(category => <option key={category.id} value={category.id}>{category.name}</option>)}</FinancialSelect></label><ImportCategoryPreview category={expenseCategories.find(category => category.id === editing.categoryId)} name={categoryName(editing)}/><label>Ou criar categoria<input value={editing.newCategoryName ?? ""} maxLength={60} placeholder="Ex.: Saúde" onChange={event => setEditing({ ...editing, newCategoryName: event.target.value || null, categoryId: null, suggestedCategoryName: null, suggestionSource: null, learnCategory: Boolean(event.target.value), categoryReviewed: true })}/></label><label>Pagamento<FinancialSelect label="Pagamento" value={editing.paymentMethod ?? ""} onChange={event => setEditing({ ...editing, paymentMethod: event.target.value || null })}><option value="">Não informado</option>{data.payments.map(payment => <option key={payment.id} value={payment.key}>{payment.name}</option>)}</FinancialSelect></label><label>Pessoa<FinancialSelect label="Pessoa" value={editing.person ?? ""} onChange={event => setEditing({ ...editing, person: event.target.value || null })}><option value="">Não informado</option>{data.members.map(member => <option key={member.id} value={member.name}>{member.name}</option>)}</FinancialSelect></label></>}</div></MobileFeedbackFields></DialogFrame>}
  </section></MobileFeedbackFields>;
}

function autoMapping(headers: string[]): ColumnMapping {
  const find = (terms: string[]) => headers.find(header => terms.some(term => header.toLocaleLowerCase("pt-BR").includes(term)));
  return { amount: find(["valor", "total", "amount", "preço", "preco"]) ?? "", description: find(["descr", "local", "estabelecimento", "origem", "nome"]), date: find(["data", "date"]) };
}

function messageOf(reason: unknown) {
  return reason instanceof Error ? reason.message : "Não foi possível processar o arquivo.";
}
