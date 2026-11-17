"use client";

import { useEffect, useId, useState } from "react";
import { Icon } from "./icons";
import { EmptyState, Panel } from "./ui";
import { formatMoney } from "../lib/finance-ui";

type RecentTransaction = { id: number; occurredAt: string | null; description: string | null; amountCents: number; category?: string | null; paymentMethod?: string | null };

export function latestTransactions(rows: RecentTransaction[]) {
  return [...rows].sort((a,b) => (b.occurredAt ?? "").localeCompare(a.occurredAt ?? "") || b.id-a.id).slice(0,3);
}

function RecentTransactions({ kind, id, paymentName, householdId, through }: { householdId: string; through: string; kind: "gastos" | "entradas"; id: string; paymentName?: (key: string | null) => string }) {
  const [result,setResult] = useState<{rows:RecentTransaction[];error:boolean;loading:boolean}>({rows:[],error:false,loading:true});
  const [retry,setRetry] = useState(0);
  useEffect(()=>{
    const controller=new AbortController();
    void fetch(`/api/finance?recentThrough=${encodeURIComponent(through)}`,{cache:"no-store",headers:{"x-household-id":householdId},signal:controller.signal}).then(async response=>{
      if(!response.ok)throw new Error("recent");
      const payload=await response.json();
      if(String(payload.householdId)!==householdId || !Array.isArray(payload.expenses) || !Array.isArray(payload.incomes) || kind === "entradas" && !payload.allowIncome)throw new Error("recent");
      if(!controller.signal.aborted)setResult({rows:kind === "gastos"?payload.expenses:payload.incomes,error:false,loading:false});
    }).catch(()=>{if(!controller.signal.aborted)setResult({rows:[],error:true,loading:false});});
    return()=>controller.abort();
  },[householdId,through,kind,retry]);
  const rows=result.rows;
  const label = kind === "gastos" ? "Gastos recentes" : "Entradas recentes";
  return <section className={`summary-recents ${kind}`} id={id} aria-labelledby={`${id}-title`}><h2 id={`${id}-title`}>{label}</h2>{result.loading ? <p role="status">Carregando lançamentos recentes…</p> : result.error ? <div role="alert"><p>Não foi possível carregar os lançamentos recentes.</p><button type="button" className="secondary" onClick={()=>{setResult({rows:[],error:false,loading:true});setRetry(value=>value+1)}}>Tentar novamente</button></div> : rows.length ? <ul>{latestTransactions(rows).map(row=><li key={row.id}><div className="recent-icon" aria-hidden="true"><Icon name={kind === "gastos" ? "arrowUp" : "arrowDown"}/></div><div className="recent-copy"><b>{row.description || "Sem descrição"}</b><div>{row.category || "Sem categoria"}{row.paymentMethod && paymentName && <> · {paymentName(row.paymentMethod)}</>}</div><small>{row.occurredAt ? <time dateTime={row.occurredAt}>{row.occurredAt.slice(0,10).split("-").reverse().join("/")}</time> : "Sem data"}</small></div><strong className="recent-amount">{kind === "entradas" ? "+ " : ""}{formatMoney(row.amountCents)}</strong></li>)}</ul> : <p>Nenhum{kind === "gastos" ? " gasto" : "a entrada"} até hoje.</p>}</section>;
}

type TotalRow = { name: string; total: number; color?: string };

export function Metric({ label, value }: { label: string; value: number }) {
  return <div className="metric"><span>{label}</span><strong>{formatMoney(value)}</strong></div>;
}

export function FinancialSummary({ allowIncome, monthLabel, expensesTotal, incomeTotal, balance, expenseCount, incomeCount, householdId = "", recentThrough = "", paymentName }: { allowIncome: boolean; monthLabel: string; expensesTotal: number; incomeTotal: number; balance: number; expenseCount: number; incomeCount: number; householdId?: string; recentThrough?: string; paymentName?: (key: string | null) => string }) {
  const [showExpenses, setShowExpenses] = useState(false);
  const [showIncomes, setShowIncomes] = useState(false);
  const recentId = useId();
  const toggle = (kind: "gastos" | "entradas") => {
    const open = kind === "gastos" ? showExpenses : showIncomes;
    return <button type="button" className="summary-recent-toggle" aria-expanded={open} aria-controls={`${recentId}-${kind}`} onClick={()=>kind === "gastos" ? setShowExpenses(!open) : setShowIncomes(!open)}>{open ? "Esconder" : "Mostrar"} {kind === "gastos" ? "últimos gastos" : "últimas entradas"}<Icon name="chevronRight"/></button>;
  };
  const recentLists = <>{allowIncome && showIncomes && <RecentTransactions householdId={householdId} through={recentThrough} kind="entradas" id={`${recentId}-entradas`}/>} {showExpenses && <RecentTransactions householdId={householdId} through={recentThrough} kind="gastos" id={`${recentId}-gastos`} paymentName={paymentName}/>}</>;
  if (!allowIncome) return <> <div className="hero-card" data-tone="negative"><div className="summary-card-icon"><Icon name="arrowUp"/></div><div><small>Gastos em {monthLabel}</small><strong>{formatMoney(expensesTotal)}</strong><span>{expenseCount} lançamento{expenseCount === 1 ? "" : "s"} no período</span>{toggle("gastos")}</div></div>{recentLists}</>;
  return <><div className="summary-finance-grid">
    <article className={`summary-money balance ${balance < 0 ? "negative" : "positive"}`} data-tone={balance < 0 ? "negative" : "positive"}><span className="summary-card-icon"><Icon name={balance < 0 ? "arrowDown" : "wallet"}/></span><small>Saldo em {monthLabel}</small><strong>{balance < 0 ? "−" : "+"} {formatMoney(Math.abs(balance))}</strong><span>Entradas menos gastos</span></article>
    <article className="summary-money incomes" data-tone="positive"><span className="summary-card-icon"><Icon name="arrowDown"/></span><small>Entradas</small><strong>+ {formatMoney(incomeTotal)}</strong><span>{incomeCount} entrada{incomeCount === 1 ? "" : "s"}</span>{toggle("entradas")}</article>
    <article className="summary-money expenses" data-tone="negative"><span className="summary-card-icon"><Icon name="arrowUp"/></span><small>Gastos</small><strong>{formatMoney(expensesTotal)}</strong><span>{expenseCount} gasto{expenseCount === 1 ? "" : "s"}</span>{toggle("gastos")}</article>
  </div>{recentLists}</>;
}

export function Bars({ rows, emptyText = "Nenhum gasto neste mês." }: { rows: TotalRow[]; emptyText?: string }) {
  const max = Math.max(...rows.map(row => row.total), 1);
  return <div className="bars" role="list">{rows.map(row => <div key={row.name} role="listitem" aria-label={`${row.name}: ${formatMoney(row.total)}`}><span>{row.name}</span><div className="bar-track"><i style={{ backgroundColor: row.color, width: `${Math.max(0, row.total / max * 100)}%` }}/></div><b>{formatMoney(row.total)}</b></div>)}{!rows.length && <EmptyState icon="report" title={emptyText} description="Escolha outro período ou adicione um lançamento."/>}</div>;
}

export function DistributionPanel({ title, rows, emptyText }: { title: string; rows: TotalRow[]; emptyText?: string }) {
  return <Panel title={title}><Bars rows={rows} emptyText={emptyText}/></Panel>;
}
