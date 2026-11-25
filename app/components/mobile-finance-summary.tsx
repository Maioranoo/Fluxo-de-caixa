"use client";

import { useMemo, useState } from "react";
import { Icon } from "./icons";
import { PrivacyEyeButton, usePrivateMoney } from "./mobile-value-privacy";
import { CategoryIcon, categoryForMovement } from "./category-icon";
import { summaryCategoryColor, type SummaryTotalRow } from "./summary-category-appearance";
import { formatDate, type Category, type Expense, type Income } from "../lib/finance-ui";

type TotalRow = SummaryTotalRow;
type Movement = Expense | Income;
type Props = {
  allowIncome: boolean;
  monthLabel: string;
  expenses: Expense[];
  incomes: Income[];
  expensesTotal: number;
  incomeTotal: number;
  categories: TotalRow[];
  categoryCatalog?: Category[];
  paymentTotals: TotalRow[];
  cardTotals: TotalRow[];
  cardsTotal: number;
  paymentName: (key: string | null) => string;
  onNavigate: (tab: string) => void;
  onEditExpense: (expense: Expense) => void;
  onEditIncome: (income: Income) => void;
  /** Family and month of this summary; scopes the DOM ids so they never collide. */
  idScope?: string;
  /** Shortcut card between the indicators and the categories (Contas a pagar e receber). */
  shortcut?: React.ReactNode;
  /** Opens the Extrato filtered by an identified category of this month (id null = Sem categoria). */
  onOpenCategory?: (categoryId: number | null) => void;
};

/**
 * Deterministic DOM ids for the ARIA relations of the summary. `useId` depends on the position of the
 * component in the whole React tree; the framework root is not always composed identically on the server
 * and during hydration, which produced different ids (an unpatched hydration mismatch). These ids depend
 * only on the scope, so server and browser always agree.
 */
export function summaryDomIds(scope = "resumo") {
  const safe = scope.replace(/[^0-9A-Za-z_-]+/g, "-").replace(/^-+|-+$/g, "") || "resumo";
  return { recent: `finora-summary-${safe}-recentes`, categories: `finora-summary-${safe}-categorias` };
}

/** Presentation only: use the already loaded month; never fetch or mutate records. */
export function recentMovements<T extends { id: number; occurredAt: string | null }>(rows: T[]): T[] {
  return [...rows].sort((a, b) => (b.occurredAt ?? "").localeCompare(a.occurredAt ?? "") || b.id - a.id).slice(0, 3);
}

function Chevron({ direction = "right" }: { direction?: "right" | "down" | "up" }) {
  return <svg className={`finora-chevron ${direction}`} viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m7 4 6 6-6 6"/></svg>;
}

export function MobileSummaryHeader({ monthLabel, onOpenMonth }: { monthLabel: string; onOpenMonth: () => void }) {
  return <header className="finora-summary-header">
    <h1>Seu dinheiro, sob <span>controle</span></h1>
    <button type="button" onClick={onOpenMonth} aria-label={`Selecionar período: ${monthLabel}`} aria-haspopup="dialog">
      <span>Resumo financeiro · {monthLabel}</span><Chevron direction="down"/>
    </button>
  </header>;
}

function SummaryEmpty({ title, children }: { title: string; children: React.ReactNode }) {
  return <div className="finora-summary-empty"><span className="finora-empty-symbol"><Icon name="wallet" size={28}/></span><strong>{title}</strong><p>{children}</p></div>;
}

export function MobileRecentMovements({ type, rows, categoryCatalog, paymentName, onEdit, onViewAll }: { type: "expense" | "income"; rows: Movement[]; categoryCatalog?:Category[]; paymentName: Props["paymentName"]; onEdit: (row: Movement) => void; onViewAll: () => void }) {
  const {money,spokenMoney}=usePrivateMoney();
  const income = type === "income";
  const categoryById=useMemo(()=>new Map((categoryCatalog??[]).map(category=>[category.id,category])),[categoryCatalog]);
  return <div className={`finora-recents ${type}`}>
    <h2>{income ? "Receitas recentes" : "Despesas recentes"}</h2>
    {rows.length ? <ul>{rows.map(row => <li key={row.id}>
      <button type="button" className="finora-movement" onClick={() => onEdit(row)} aria-label={`Editar ${income ? "entrada" : "gasto"}: ${row.description || "Sem descrição"}, ${spokenMoney(row.amountCents)}`}>
        <span className="finora-movement-icon summary-movement-category"><CategoryIcon category={categoryForMovement(categoryById,row.categoryId,type)}/></span>
        <span className="finora-movement-copy"><strong>{row.description || "Sem descrição"}</strong><span>{row.category || "Sem categoria"}{!income && ` · ${paymentName((row as Expense).paymentMethod)}`}</span><small>{row.person ? `${row.person} · ` : ""}{row.occurredAt ? formatDate(row.occurredAt) : "Data não informada"}</small></span>
        <b className="finora-movement-value">{income ? "+" : "−"} {money(row.amountCents)}</b>
      </button>
    </li>)}</ul> : <SummaryEmpty title={income ? "Nenhuma receita neste mês" : "Nenhuma despesa neste mês"}>Os lançamentos deste período aparecerão aqui.</SummaryEmpty>}
    <button type="button" className="finora-text-action" onClick={onViewAll}>{income ? "Ver todas as entradas" : "Ver todos os gastos"}<Chevron/></button>
  </div>;
}

export function SummaryBars({ rows, onSelect }: { rows: TotalRow[]; onSelect?: (categoryId: number | null) => void }) {
  const {money,spokenMoney}=usePrivateMoney();
  const max = Math.max(1, ...rows.map(row => row.total));
  return <ul className="finora-summary-bars">{rows.map((row, index) => <li key={row.name} data-action={onSelect && row.categoryId !== undefined || undefined}>
    <div><span className={"category" in row?"summary-category-label":undefined}>{"category" in row?<><CategoryIcon category={row.category} size={20}/><span>{row.name}</span></>:row.name}</span><b>{money(row.total)}</b></div>
    <div className="finora-summary-track" aria-hidden="true"><i className={index ? "secondary" : undefined} style={{ width: `${Math.max(0, Math.min(100, row.total / max * 100))}%`, ...("category" in row?{backgroundColor:summaryCategoryColor(row.category)}:{}) }}/></div>
    {/* Last child: the approved `li > div:first-child` layout is untouched. Only groups with ONE identity can be filtered by id. */}
    {onSelect && row.categoryId !== undefined && <button type="button" className="finora-summary-bar-action" onClick={() => onSelect(row.categoryId ?? null)} aria-label={`Ver no Extrato: ${row.name}, ${spokenMoney(row.total)}`}/>}
  </li>)}</ul>;
}

export function MobileFinanceSummary({ allowIncome, monthLabel, expenses, incomes, expensesTotal, incomeTotal, categories, categoryCatalog, paymentTotals, cardTotals, cardsTotal, paymentName, onNavigate, onEditExpense, onEditIncome, idScope, shortcut, onOpenCategory }: Props) {
  const {money}=usePrivateMoney();
  const [expanded, setExpanded] = useState<"expense" | "income" | null>(null);
  const [allCategories, setAllCategories] = useState(false);
  const { recent: recentId, categories: categoryId } = summaryDomIds(idScope);
  const activeExpanded = expanded === "income" && !allowIncome ? null : expanded;
  const balance = incomeTotal - expensesTotal;
  const expand = (type: "expense" | "income") => setExpanded(current => current === type ? null : type);
  const expandButton = (type: "expense" | "income") => <button type="button" className="finora-expand" aria-expanded={activeExpanded === type} aria-controls={recentId} onClick={() => expand(type)}><span>{activeExpanded === type ? "Esconder recentes" : "Mostrar recentes"}</span><Chevron direction={activeExpanded === type ? "up" : "down"}/></button>;
  const largePair = allowIncome && Math.max(money(expensesTotal).length, money(incomeTotal).length) > 16;

  return <section className="finora-mobile-summary" aria-label="Resumo financeiro do mês">
    <article className="finora-balance-card">
      <PrivacyEyeButton/>
      <h2>{allowIncome ? "SALDO MENSAL" : "GASTOS DO MÊS"}</h2>
      <strong className={money(allowIncome ? balance : expensesTotal).length > 16 ? "compact" : undefined}>{money(allowIncome ? balance : expensesTotal)}</strong>
      <p>{allowIncome ? "Entradas menos gastos no período" : `${expenses.length} lançamento${expenses.length === 1 ? "" : "s"} no período`}</p>
      {!allowIncome && expandButton("expense")}
    </article>

    {allowIncome && <div className="finora-summary-pair" data-stacked={largePair || undefined}>
      <article className="finora-indicator income"><h2>RECEITAS</h2><strong>{money(incomeTotal)}</strong>{expandButton("income")}</article>
      <article className="finora-indicator expense"><h2>DESPESAS</h2><strong>{money(expensesTotal)}</strong>{expandButton("expense")}</article>
    </div>}

    {/* The stable target stays mounted so aria-controls always resolves. */}
    <div id={recentId} hidden={!activeExpanded}>
      {activeExpanded && <MobileRecentMovements type={activeExpanded} rows={activeExpanded === "income" ? recentMovements(incomes) : recentMovements(expenses)} categoryCatalog={categoryCatalog} paymentName={paymentName} onEdit={row => activeExpanded === "income" ? onEditIncome(row as Income) : onEditExpense(row as Expense)} onViewAll={() => onNavigate(activeExpanded === "income" ? "entradas" : "gastos")}/>}
    </div>

    {shortcut}

    <section className="finora-category-section" aria-labelledby={categoryId}>
      <div className="finora-section-heading"><h2 id={categoryId}>Onde você gastou</h2><button type="button" className="finora-text-action" onClick={() => onNavigate("relatorio")}>Ver relatório<Chevron/></button></div>
      {categories.length ? <>
        <SummaryBars rows={allCategories ? categories : categories.slice(0, 3)} onSelect={onOpenCategory}/>
        {categories.length > 3 && <button type="button" className="finora-text-action finora-all-categories" aria-expanded={allCategories} onClick={() => setAllCategories(value => !value)}>{allCategories ? "Mostrar principais" : `Ver todas as categorias (${categories.length})`}<Chevron direction={allCategories ? "up" : "down"}/></button>}
      </> : <SummaryEmpty title="Sem gastos neste mês">Escolha outro período ou registre um gasto para acompanhar suas categorias.</SummaryEmpty>}
    </section>

    {cardTotals.length > 0 && <section className="finora-secondary-section" aria-label="Totais dos cartões"><h2>Cartões</h2><dl className="finora-card-totals">{cardTotals.map(row => <div key={row.name}><dt>{row.name}</dt><dd>{money(row.total)}</dd></div>)}{cardTotals.length > 1 && <div className="combined"><dt>Cartões somados</dt><dd>{money(cardsTotal)}</dd></div>}</dl></section>}
    <section className="finora-secondary-section" aria-label="Distribuição por pagamento"><h2>Por pagamento</h2>{paymentTotals.length ? <div className="finora-payment-bars"><SummaryBars rows={paymentTotals}/></div> : <SummaryEmpty title="Nenhum pagamento neste período">Os totais por forma de pagamento aparecem ao registrar gastos.</SummaryEmpty>}</section>
    <span className="sr-only">Resumo de {monthLabel}.</span>
  </section>;
}

export function MobileSummaryLoading({ allowIncome = false }: { allowIncome?: boolean }) {
  return <div className="finora-summary-loading" role="status" aria-label="Carregando resumo"><div className="finora-loading-balance"><span/><span/><span/></div>{allowIncome && <div className="finora-loading-pair"><div/><div/></div>}<p><Icon name="retry"/>Carregando resumo…</p></div>;
}
