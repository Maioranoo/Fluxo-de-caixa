"use client";

import { useEffect, useId, useMemo, useState } from "react";
import { Icon } from "./icons";
import { usePrivateMoney } from "./mobile-value-privacy";
import { DialogFrame } from "./ui";
import { CategoryIcon } from "./category-icon";
import { formatDate, formatMoney, type Category, type Expense, type Payment } from "../lib/finance-ui";

type Filter = { query: string; category: string; payment: string };
type Props = {
  expenses: Expense[]; monthLabel: string; categories: Category[]; payments: Payment[];
  category: string; payment: string; paymentName: (key: string | null) => string;
  onCategoryChange: (value: string) => void; onPaymentChange: (value: string) => void;
  onOpenMonth: () => void; onImport: () => void; onNewExpense: () => void;
  onEdit: (expense: Expense) => void; onDelete: (id: number) => void;
};
const PAGE_SIZE = 50;
const normalize = (text: string) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR").trim();

/** Search/filter only the already authorized, loaded month; never fetch or mutate data. */
export function selectMobileExpenses(expenses: Expense[], { query, category, payment }: Filter): Expense[] {
  const search = normalize(query);
  return expenses.filter(row => (category === "all" || String(row.categoryId) === category)
    && (payment === "all" || row.paymentMethod === payment)
    && (!search || normalize(`${row.description ?? ""} ${row.category ?? "Sem categoria"}`).includes(search)))
    .sort((a, b) => (b.occurredAt ?? "").localeCompare(a.occurredAt ?? "") || b.id - a.id);
}

function SearchIcon() {
  return <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/></svg>;
}

export function MobileExpensesHeader() {
  return <header className="finora-expenses-header"><h1>Gastos</h1><p>Acompanhe cada saída da família</p></header>;
}

export function MobileExpenseCard({ expense, category, paymentName, onEdit, onDelete, onView }: { expense: Expense; category?:Category; paymentName: Props["paymentName"]; onEdit: Props["onEdit"]; onDelete: Props["onDelete"]; onView?:Props["onEdit"] }) {
  const {money,spokenMoney}=usePrivateMoney();
  const description = expense.description || "Sem descrição";
  return <li className="finora-expense-card" data-mobile-movement-id={expense.id} data-mobile-movement-kind="expense" data-wide-value={formatMoney(expense.amountCents).length > 15 || undefined}>
    <button type="button" className="finora-expense-select" disabled={onView ? expense.id <= 0 : undefined} onClick={() => (onView ?? onEdit)(expense)} aria-label={`${onView ? "Ver detalhes do gasto" : "Editar gasto"}: ${description}, ${spokenMoney(expense.amountCents)}`}>
      <span className="finora-expense-symbol finora-category-symbol"><CategoryIcon category={category}/></span>
      <span className="finora-expense-copy"><strong>{description}</strong><span>{expense.category || "Sem categoria"} · {paymentName(expense.paymentMethod)}</span><small>{expense.person || "Integrante não informado"} · {expense.occurredAt ? formatDate(expense.occurredAt) : "Data não informada"}</small>
        {(expense.importBatchId || expense.installmentGroupId) && <span className="finora-expense-badges">{expense.importBatchId && <span>Importado</span>}{expense.installmentGroupId && <span>Parcelado</span>}</span>}
      </span>
      <b className="finora-expense-value">− {money(expense.amountCents)}</b>
    </button>
    <button type="button" className="finora-expense-delete" aria-label={`Excluir gasto: ${description}`} onClick={() => onDelete(expense.id)}><Icon name="trash" size={17}/></button>
  </li>;
}

export function FilterChoices({ title, value, options, onChange }: { title: string; value: string; options: { value: string; label: string; category?:Category }[]; onChange: (value: string) => void }) {
  const id = useId();
  return <fieldset className="finora-expense-filter-group"><legend>{title}</legend><div>{options.map(option => <label key={option.value}><input className="sr-only" type="radio" name={id} value={option.value} checked={value === option.value} onChange={() => onChange(option.value)}/><span>{option.category&&String(option.category.id)===option.value?<><CategoryIcon category={option.category} size={24}/><span>{option.label}</span></>:option.label}</span></label>)}</div></fieldset>;
}

export function MobileExpenses({ expenses, monthLabel, categories, payments, category, payment, paymentName, onCategoryChange, onPaymentChange, onOpenMonth, onImport, onNewExpense, onEdit, onDelete }: Props) {
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [draftCategory, setDraftCategory] = useState(category);
  const [draftPayment, setDraftPayment] = useState(payment);
  const filterTitle = useId();
  const monthTitle = useId();
  useEffect(() => {
    const media = window.matchMedia("(max-width: 800px)");
    const close = () => { if (!media.matches) setFiltersOpen(false); };
    media.addEventListener("change", close);
    return () => media.removeEventListener("change", close);
  }, []);
  const filtered = useMemo(() => selectMobileExpenses(expenses, { query, category, payment }), [expenses, query, category, payment]);
  const total = filtered.reduce((sum, row) => sum + row.amountCents, 0);
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, pages);
  const visible = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);
  const filterCount = Number(category !== "all") + Number(payment !== "all");
  const constrained = filterCount > 0 || Boolean(query.trim());
  const draftCount = filtersOpen ? selectMobileExpenses(expenses, { query, category: draftCategory, payment: draftPayment }).length : 0;
  const reset = () => { setQuery(""); onCategoryChange("all"); onPaymentChange("all"); setPage(1); };
  const openFilters = () => { setDraftCategory(category); setDraftPayment(payment); setFiltersOpen(true); };

  return <section className="finora-mobile-expenses" aria-label="Gastos da família">
    <div className="finora-expense-search"><SearchIcon/><input type="search" aria-label="Buscar gasto por descrição ou categoria" placeholder="Buscar por descrição ou categoria" value={query} onChange={event => { setQuery(event.target.value); setPage(1); }} autoComplete="off" spellCheck={false}/>{query && <button type="button" aria-label="Limpar busca" onClick={() => { setQuery(""); setPage(1); }}><Icon name="close" size={18}/></button>}</div>
    <div className="finora-expense-chips"><button type="button" className={!constrained ? "active" : undefined} aria-pressed={!constrained} onClick={reset}>Todos</button><button type="button" className={filterCount ? "active" : undefined} onClick={openFilters} aria-haspopup="dialog"><Icon name="filter" size={15}/>{filterCount ? `Filtros (${filterCount})` : "Filtros"}</button><button type="button" className="finora-import-shortcut" onClick={onImport} title="Importe e confira os gastos antes de salvar"><Icon name="report" size={15}/>Importar arquivo</button></div>
    {filterCount > 0 && <div className="finora-expense-active-filters" aria-label="Filtros ativos">{category !== "all" && <button type="button" aria-label="Remover filtro de categoria" onClick={() => { onCategoryChange("all"); setPage(1); }}>{categories.find(item => String(item.id) === category)?.name || "Categoria selecionada"}<Icon name="close" size={13}/></button>}{payment !== "all" && <button type="button" aria-label="Remover filtro de pagamento" onClick={() => { onPaymentChange("all"); setPage(1); }}>{paymentName(payment)}<Icon name="close" size={13}/></button>}</div>}
    <div className="finora-expense-period"><h2 id={monthTitle}>{monthLabel}</h2><button type="button" onClick={onOpenMonth} aria-haspopup="dialog">Alterar mês<Icon name="calendar" size={16}/></button></div>
    <div className="finora-expense-results" role="status" aria-live="polite"><span>{filtered.length} gasto{filtered.length === 1 ? "" : "s"}{constrained ? " encontrado" + (filtered.length === 1 ? "" : "s") : " no mês"}</span><strong>{formatMoney(total)}</strong></div>
    {visible.length ? <ul className="finora-expense-list" aria-labelledby={monthTitle}>{visible.map(expense => <MobileExpenseCard key={expense.id} expense={expense} paymentName={paymentName} onEdit={onEdit} onDelete={onDelete}/>)}</ul> : <div className="finora-expenses-empty"><span><Icon name={constrained ? "filter" : "expenses"} size={28}/></span><h2>{constrained ? "Nenhum gasto encontrado" : "Nenhum gasto neste período"}</h2><p>{constrained ? "Tente outra busca ou remova os filtros para ver os gastos deste mês." : "Os gastos lançados para este mês aparecerão aqui."}</p><button type="button" onClick={constrained ? reset : onNewExpense}>{constrained ? "Limpar busca e filtros" : "Adicionar gasto"}</button></div>}
    {pages > 1 && <nav className="finora-expense-pagination" aria-label="Páginas dos gastos mobile"><button type="button" disabled={currentPage === 1} onClick={() => setPage(currentPage - 1)}>Anterior</button><span>Página {currentPage} de {pages}</span><button type="button" disabled={currentPage === pages} onClick={() => setPage(currentPage + 1)}>Próxima</button></nav>}
    {filtersOpen && <DialogFrame titleId={filterTitle} title="Filtros" onClose={() => setFiltersOpen(false)} className="finora-expense-filter-dialog" footer={<><button type="button" className="secondary" onClick={() => { setDraftCategory("all"); setDraftPayment("all"); }}>Limpar filtros</button><button type="button" className="primary" onClick={() => { onCategoryChange(draftCategory); onPaymentChange(draftPayment); setPage(1); setFiltersOpen(false); }}>Ver {draftCount} gasto{draftCount === 1 ? "" : "s"}</button></>}>
      <p className="finora-expense-filter-help">Escolha como quer consultar os gastos deste mês.</p>
      <FilterChoices title="Categoria" value={draftCategory} options={[{ value: "all", label: "Todas" }, ...categories.map(item => ({ value: String(item.id), label: item.name, category:item }))]} onChange={setDraftCategory}/>
      <FilterChoices title="Forma de pagamento" value={draftPayment} options={[{ value: "all", label: "Todos" }, ...payments.map(item => ({ value: item.key, label: item.name }))]} onChange={setDraftPayment}/>
    </DialogFrame>}
  </section>;
}

export function MobileExpensesLoading() {
  return <div className="finora-expenses-loading" role="status" aria-label="Carregando gastos"><div className="finora-expense-search-placeholder"/><p><Icon name="retry"/>Carregando gastos…</p>{[0, 1, 2].map(key => <div className="finora-expense-placeholder" key={key} aria-hidden="true"><i/><span/><b/></div>)}</div>;
}
