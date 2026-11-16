"use client";
import { useState } from "react";
import { formatMoney } from "../lib/finance-ui";
import { monthCaption, type CategoryTotal } from "../lib/reports";
import { EmptyState } from "./ui";

type Series = { month: string; expenses: number; incomes: number }[];
export function MonthlyReportBars({ series, allowIncome, initialMonth }: { series: Series; allowIncome: boolean; initialMonth?: string }) {
  const [selected, setSelected] = useState(series.find(row=>row.month===initialMonth)?.month??series.at(-1)?.month);
  const max = Math.max(0, ...series.flatMap(row => allowIncome ? [row.expenses, row.incomes] : [row.expenses]));
  const current = series.find(row => row.month === selected) ?? series.at(-1)!;
  if (!max) return <EmptyState icon="report" title="Nenhuma movimentação neste período" description="Escolha outro período ou registre um lançamento."/>;
  return <>
    {allowIncome && <div className="report-series-legend"><span><i className="report-income-color"/>Entradas</span><span><i className="report-expense-color"/>Gastos</span></div>}
    <div className={`report-month-bars ${series.length === 1 ? "single-month" : ""}`} aria-label="Valores por mês">{series.map(row => <button type="button" key={row.month} className={row.month === current.month ? "selected" : ""} aria-pressed={row.month === current.month} aria-label={`${monthCaption(row.month, true)}: gastos ${formatMoney(row.expenses)}${allowIncome ? `; entradas ${formatMoney(row.incomes)}` : ""}`} onClick={() => setSelected(row.month)}><span className="report-bar-pair" aria-hidden="true">{allowIncome && <i className="report-income-color" style={{height:`${row.incomes / max * 100}%`}}/>}<i className="report-expense-color" style={{height:`${row.expenses / max * 100}%`}}/></span><span className="report-month-caption">{monthCaption(row.month)}</span></button>)}</div>
    <div className="report-selected-values" role="status"><b>{monthCaption(current.month, true)}</b>{allowIncome && <span>Entradas<strong>{formatMoney(current.incomes)}</strong></span>}<span>Gastos<strong>{formatMoney(current.expenses)}</strong></span></div>
    <details className="report-values"><summary>Ver todos os valores</summary><dl>{series.map(row => <div key={row.month}><dt>{monthCaption(row.month, true)}</dt>{allowIncome && <dd><span>Entradas</span><strong>{formatMoney(row.incomes)}</strong></dd>}<dd><span>Gastos</span><strong>{formatMoney(row.expenses)}</strong></dd></div>)}</dl></details>
  </>;
}

export function CategoryDonut({ rows, total, onCategory }: { rows: CategoryTotal[]; total: number; onCategory: (id: number | null) => void }) {
  const [expanded, setExpanded] = useState(false);
  if (!total || !rows.length) return <EmptyState icon="categories" title="Nenhum gasto neste período" description="A distribuição aparecerá quando houver gastos no período selecionado."/>;
  const many = rows.length > 7, head = many ? rows.slice(0, 6) : rows, tail = many ? rows.slice(6) : [];
  const other = { id: null, name: "Outras", color: "#68766f", total: tail.reduce((sum,row) => sum + row.total, 0), percent: tail.reduce((sum,row) => sum + row.percent, 0) };
  const segments = many ? [...head, other] : head;
  const circumference = 2 * Math.PI * 76;
  const legendRow = (row: CategoryTotal) => <button key={row.id ?? "uncategorized"} type="button" className="report-category-row" onClick={() => onCategory(row.id)}><i style={{backgroundColor:row.color}} aria-hidden="true"/><span>{row.name}</span><strong>{formatMoney(row.total)}</strong><small>{row.percent.toLocaleString("pt-BR",{maximumFractionDigits:1})}%</small></button>;
  return <div className="report-donut-layout"><div className="report-donut"><svg viewBox="0 0 200 200" role="group" aria-label="Distribuição de gastos por categoria">{segments.map((row,index) => {
    const size = row.total / total * circumference, start = segments.slice(0,index).reduce((sum,segment)=>sum+segment.total/total*circumference,0);
    const action = () => { if (many && index === segments.length - 1) setExpanded(value => !value); else onCategory(row.id); };
    return <circle key={index} cx="100" cy="100" r="76" fill="none" stroke={row.color} strokeWidth="27" strokeDasharray={`${size} ${circumference - size}`} strokeDashoffset={-start} transform="rotate(-90 100 100)" role="button" tabIndex={0} aria-label={`${row.name}: ${formatMoney(row.total)}`} onClick={action} onKeyDown={event => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); action(); } }}><title>{row.name}: {formatMoney(row.total)}</title></circle>;
  })}</svg><div className="report-donut-total"><span>Total de gastos</span><strong style={{fontSize:formatMoney(total).length > 20 ? "10px" : formatMoney(total).length > 16 ? "14px" : undefined}}>{formatMoney(total)}</strong></div></div><div className="report-category-legend" aria-label="Categorias e percentuais">{head.map(legendRow)}{many && <><button type="button" className="report-category-row" aria-expanded={expanded} onClick={() => setExpanded(value => !value)}><i style={{backgroundColor:other.color}}/><span>Outras · {tail.length} categorias</span><strong>{formatMoney(other.total)}</strong><small>{other.percent.toLocaleString("pt-BR",{maximumFractionDigits:1})}%</small></button><button type="button" className="report-expand secondary" onClick={() => setExpanded(value => !value)}>{expanded ? "Recolher categorias" : "Ver categorias de Outras"}</button><div className="report-other-categories" hidden={!expanded}>{tail.map(legendRow)}</div></>}</div></div>;
}
