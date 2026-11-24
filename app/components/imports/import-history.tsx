"use client";

import { useEffect, useRef, useState } from "react";
import { formatDate } from "../../lib/finance-ui";
import { usePrivateMoney } from "../mobile-value-privacy";
import { EmptyState, useResponsiveConfirm } from "../ui";
import {validBudgetMonths} from "../../lib/budget-affected-months";

const HISTORY_PAGE_SIZE = 50;

type ImportBatch = { id: number; originalFilename: string; sourceType: string; mode: string; referenceMonth: string; importedByName: string; itemCount: number; totalCents: number; createdAt: string };
type ImportItem = { id: number; amountCents: number; description: string | null; occurredAt: string | null; category: string | null; paymentMethod: string | null; person: string | null };

export function ImportHistory({ month, headers, refreshKey, onDeleted, onFinancialMutation, paymentName }: { month: string; headers: Record<string, string>; refreshKey: number; onDeleted: () => void; onFinancialMutation?:(months:string[])=>void; paymentName: (key: string | null) => string }) {
  const {money}=usePrivateMoney();
  const { confirmAction, confirmation } = useResponsiveConfirm();
  const [batches, setBatches] = useState<ImportBatch[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [openBatchId, setOpenBatchId] = useState<number | null>(null);
  const [items, setItems] = useState<ImportItem[]>([]);
  const [itemsLoading, setItemsLoading] = useState(false);
  const [itemsPage, setItemsPage] = useState(1);
  const itemsRequestId = useRef(0);
  const deletingRef = useRef(false);
  const lifecycle = useRef(0);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    let active = true;
    void fetch(`/api/imports?month=${month}`, { headers })
      .then(async response => ({ response, result: await response.json() as { batches?: ImportBatch[]; error?: string } }))
      .then(({ response, result }) => {
        if (!active) return;
        if (!response.ok) throw new Error(result.error);
        setBatches(result.batches ?? []);
        setError("");
        setLoading(false);
        setOpenBatchId(null);
        setItems([]);
        setItemsPage(1);
        itemsRequestId.current += 1;
      })
      .catch(reason => {
        if (active) {
          setError(reason instanceof Error ? reason.message : "Não foi possível carregar as importações.");
          setLoading(false);
        }
      });
    return () => { active = false; lifecycle.current += 1; itemsRequestId.current += 1; };
  }, [headers, month, refreshKey]);

  async function loadItems(batch: ImportBatch, page: number) {
    const requestId = ++itemsRequestId.current;
    setItemsLoading(true);
    setError("");
    try {
      const response = await fetch(`/api/imports?batchId=${batch.id}&page=${page}`, { headers });
      const result = await response.json() as { items?: ImportItem[]; error?: string };
      if (!response.ok) throw new Error(result.error ?? "Não foi possível carregar os itens.");
      if (requestId !== itemsRequestId.current) return;
      setItems(result.items ?? []);
      setItemsPage(page);
    } catch (reason) {
      if (requestId !== itemsRequestId.current) return;
      setError(reason instanceof Error ? reason.message : "Não foi possível carregar os itens.");
      setOpenBatchId(null);
    } finally {
      if (requestId === itemsRequestId.current) setItemsLoading(false);
    }
  }

  async function toggleItems(batch: ImportBatch) {
    if (openBatchId === batch.id) {
      itemsRequestId.current += 1;
      setOpenBatchId(null);
      setItems([]);
      setItemsPage(1);
      return;
    }
    setOpenBatchId(batch.id);
    setItems([]);
    setItemsPage(1);
    await loadItems(batch, 1);
  }

  async function remove(batch: ImportBatch) {
    if (deletingRef.current) return;
    deletingRef.current = true; setDeleting(true);
    const view = lifecycle.current;
    try {
      if (!await confirmAction(`Excluir a importação “${batch.originalFilename}” com ${batch.itemCount} item(ns)?`)) return;
      if (view !== lifecycle.current) return;
      const response = await fetch(`/api/imports?id=${batch.id}`, { method: "DELETE", headers });
      const result = await response.json() as { error?: string;affectedMonths?:string[] };
      if(response.ok&&!result.error)onFinancialMutation?.(validBudgetMonths(result.affectedMonths));
      if (view !== lifecycle.current) return;
      if (!response.ok || result.error) return setError(result.error ?? "Não foi possível excluir a importação.");
      setBatches(current => current.filter(item => item.id !== batch.id));
      itemsRequestId.current += 1; setOpenBatchId(null); setItems([]); setItemsPage(1);
      onDeleted();
    } catch {
      if (view === lifecycle.current) setError("A exclusão não foi confirmada. Consulte o histórico antes de tentar novamente.");
    } finally { deletingRef.current = false; setDeleting(false); }
  }

  return <section className="import-history">{confirmation}
    <div className="import-section-heading"><div><h3>Importações deste mês</h3><p>Consulte os itens ou exclua um arquivo inteiro.</p></div></div>
    {loading ? <p className="import-muted">Carregando histórico…</p> : error ? <p className="field-error" role="alert">{error}</p> : batches.length ? <div className="import-batch-list">{batches.map(batch => {
      const pageCount = Math.max(1, Math.ceil(batch.itemCount / HISTORY_PAGE_SIZE));
      return <article key={batch.id} className="import-batch">
        <div className="import-batch-summary">
          <div><b>{batch.originalFilename}</b><span>{batch.itemCount} itens · {batch.importedByName} · {new Date(batch.createdAt).toLocaleDateString("pt-BR")}</span></div>
          <strong>{money(batch.totalCents)}</strong>
          <div className="import-batch-actions"><button type="button" className="secondary" aria-expanded={openBatchId === batch.id} onClick={() => void toggleItems(batch)}>{openBatchId === batch.id ? "Ocultar itens" : "Ver itens"}</button><button type="button" className="secondary danger-text" disabled={deleting} onClick={() => void remove(batch)}>{deleting ? "Excluindo…" : "Excluir importação"}</button></div>
        </div>
        {openBatchId === batch.id && <div className="import-batch-items">
          <h4>Itens de {batch.originalFilename}</h4>
          {itemsLoading ? <p className="import-muted">Carregando itens…</p> : items.length ? <>
            <div className="import-batch-items-list">{items.map(item => <div key={item.id}><span>{item.description || "Sem descrição"}</span><small>{item.occurredAt ? formatDate(item.occurredAt) : "Sem data"} · {item.category || "Sem categoria"} · <><span className="desktop-payment-key">{item.paymentMethod || "Não informado"}</span><span className="mobile-only">{paymentName(item.paymentMethod)}</span></> · {item.person || "Não informado"}</small><b>{money(item.amountCents)}</b></div>)}</div>
            {pageCount > 1 && <nav className="import-pagination" aria-label="Páginas dos itens importados"><button className="secondary" type="button" disabled={itemsPage === 1 || itemsLoading} onClick={() => void loadItems(batch, itemsPage - 1)}>Anterior</button><span>Página {itemsPage} de {pageCount}</span><button className="secondary" type="button" disabled={itemsPage === pageCount || itemsLoading} onClick={() => void loadItems(batch, itemsPage + 1)}>Próxima</button></nav>}
          </> : <p className="import-muted">Nenhum item encontrado.</p>}
        </div>}
      </article>;
    })}</div> : <EmptyState icon="report" title="Nenhuma importação neste mês" description="Os arquivos confirmados aparecerão aqui."/>}
  </section>;
}
