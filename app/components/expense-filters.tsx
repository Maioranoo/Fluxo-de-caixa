"use client";
import { useState } from "react";
import { Icon } from "./icons";
import { DialogFrame } from "./ui";
import type { ExpenseFilters } from "../lib/expense-filters";

export function MobileExpenseFilters({ applied, categories, payments, onApply }: { applied: ExpenseFilters; categories: { id: number; name: string }[]; payments: string[][]; onApply: (filters: ExpenseFilters) => void }) {
  const [draft, setDraft] = useState<ExpenseFilters | null>(null);
  const count = Number(applied.category !== "all") + Number(applied.payment !== "all");
  return <div className="mobile-expense-filters mobile-only">
    <button className="secondary" type="button" aria-haspopup="dialog" aria-expanded={draft !== null} onClick={() => setDraft({ ...applied })}><Icon name="filter"/>Filtros<span aria-label={`${count} ${count === 1 ? "filtro ativo" : "filtros ativos"}`}>{count}</span></button>
    {count > 0 && <div className="expense-filter-chips" aria-label="Filtros ativos">
      {applied.category !== "all" && <button type="button" className="secondary" aria-label="Remover filtro de categoria" onClick={() => onApply({ ...applied, category: "all" })}>Categoria: {(applied.category === "uncategorized" ? "Sem categoria" : categories.find(c => String(c.id) === applied.category)?.name ?? "Categoria")}<Icon name="close"/></button>}
      {applied.payment !== "all" && <button type="button" className="secondary" aria-label="Remover filtro de pagamento" onClick={() => onApply({ ...applied, payment: "all" })}>Pagamento: {payments.find(p => p[0] === applied.payment)?.[1] ?? applied.payment}<Icon name="close"/></button>}
    </div>}
    {draft && <DialogFrame titleId="expense-filters-title" title="Filtrar gastos" description="As seleções serão aplicadas somente ao tocar em Aplicar." className="expense-filters-sheet" onClose={() => setDraft(null)} footer={<><button type="button" className="secondary" onClick={() => setDraft({ category: "all", payment: "all" })}>Limpar</button><button type="button" className="secondary" onClick={() => setDraft(null)}>Cancelar</button><button type="button" className="primary" onClick={() => { onApply(draft); setDraft(null); }}>Aplicar</button></>}>
      <div className="expense-filter-draft">
        <label>Categoria<select aria-label="Categoria" value={draft.category} onChange={e => setDraft({ ...draft, category: e.target.value })}><option value="all">Todas as categorias</option><option value="uncategorized">Sem categoria</option>{categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
        <label>Forma de pagamento<select aria-label="Forma de pagamento" value={draft.payment} onChange={e => setDraft({ ...draft, payment: e.target.value })}><option value="all">Todos os pagamentos</option>{payments.map(([key, name]) => <option key={key} value={key}>{name}</option>)}</select></label>
        <p>Limpar redefine estas seleções. Confirme em Aplicar para atualizar a lista.</p>
      </div>
    </DialogFrame>}
  </div>;
}
