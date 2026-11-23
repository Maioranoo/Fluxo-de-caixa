"use client";

import {useEffect,useId,useMemo,useRef} from "react";
import {CategoryIcon} from "./category-icon";
import {Icon} from "./icons";
import {usePrivateMoney} from "./mobile-value-privacy";
import {useMobileViewState} from "./mobile-history";
import {ExpenseTable,IncomeTable} from "./transactions";
import {donutSegments,donutSegmentPath,reportCategorySlices,reportPercent,type ReportCategorySlice} from "./report-chart-data";
import {type Category,type Expense,type Income} from "../lib/finance-ui";
import type {ReportCategoryTarget} from "../lib/report-statement-navigation";

type Props={allowIncome:boolean;monthLabel:string;expenses:Expense[];incomes:Income[];categories:Category[];expensesTotal:number;incomeTotal:number;paymentName:(key:string|null)=>string;onPrint:()=>void;onOpenCategory?:(target:ReportCategoryTarget)=>void};

export function MobileReportHeader({monthLabel,onOpenMonth,onBack}:{monthLabel:string;onOpenMonth:()=>void;onBack:()=>void}) {
  return <header className="mobile-report-header no-print"><button type="button" className="report-back" onClick={onBack}><span aria-hidden="true">‹</span> Voltar</button><h1>Relatórios</h1><p>Veja padrões no seu dinheiro</p><button type="button" className="report-period" onClick={onOpenMonth} aria-haspopup="dialog" aria-label={`Selecionar período: ${monthLabel}`}><Icon name="calendar" size={16}/><span>{monthLabel}</span><span aria-hidden="true">⌄</span></button></header>;
}

export function ReportMonthBars({allowIncome,monthLabel,expensesTotal,incomeTotal}:{allowIncome:boolean;monthLabel:string;expensesTotal:number;incomeTotal:number}) {
  const {spokenMoney,hidden}=usePrivateMoney();
  const max=Math.max(1,expensesTotal,allowIncome?incomeTotal:0);
  return <div className="report-month-chart" role="img" aria-label={`${monthLabel}: ${allowIncome?`receitas ${spokenMoney(incomeTotal)}; `:""}despesas ${spokenMoney(expensesTotal)}`}><div className="report-month-columns" aria-hidden="true">{allowIncome&&<i className="income" data-cents={hidden?undefined:incomeTotal} style={{height:`${incomeTotal/max*100}%`}}/>}<i className="expense" data-cents={hidden?undefined:expensesTotal} style={{height:`${expensesTotal/max*100}%`}}/></div><span aria-hidden="true">{monthLabel}</span></div>;
}

export function ReportDonut({slices,total,selected,onOpenCategory}:{slices:ReportCategorySlice[];total:number;selected:string|null;onOpenCategory?:(target:ReportCategoryTarget)=>void}) {
  const {money,spokenMoney}=usePrivateMoney();
  const text=money(total);
  return <div className="report-donut"><svg width="150" height="150" viewBox="0 0 150 150" role="group" aria-label="Distribuição de despesas por categoria"><circle cx="75" cy="75" r="64" fill="none" stroke="var(--line)" strokeWidth="22" aria-hidden="true"/>{donutSegments(slices).map(segment=>{
    const open=()=>onOpenCategory?.({categoryId:segment.categoryId,kind:"expense"});
    return <path key={segment.key} data-category-key={segment.key} data-mobile-history-focus={`report-segment-${segment.key}`} data-sweep={segment.sweep} d={donutSegmentPath(segment.start,segment.sweep)} fill="none" stroke={segment.color} strokeWidth="22" opacity={selected&&selected!==segment.key?0.3:1} role="button" tabIndex={0} aria-label={`Abrir Extrato: ${segment.name}, ${spokenMoney(segment.total)}, ${reportPercent(segment.ratio)} das despesas`} onClick={open} onKeyDown={event=>{if(event.key==="Enter"||event.key===" "){event.preventDefault();open();}}}/>;
  })}</svg><div aria-hidden="true"><strong style={{fontSize:text.length>16?9:text.length>12?11:14}}>{text}</strong><span>despesas</span></div></div>;
}

export function MobileFinanceReport({allowIncome,monthLabel,expenses,incomes,categories,expensesTotal,incomeTotal,paymentName,onPrint,onOpenCategory}:Props) {
  const {hidden,money,spokenMoney}=usePrivateMoney();
  const exportNoteId=useId();
  const slices=useMemo(()=>reportCategorySlices(expenses,categories),[expenses,categories]);
  const [selected,setSelected]=useMobileViewState<string|null>("report-selection",null),chartTitle=useId(),categoryTitle=useId();
  const reportRef=useRef<HTMLElement>(null);
  useEffect(()=>{if(window.matchMedia("(max-width: 800px)").matches)reportRef.current?.focus({preventScroll:true});},[]);
  const active=slices.find(slice=>slice.key===selected),balance=incomeTotal-expensesTotal;
  const empty=expenses.length===0&&(!allowIncome||incomes.length===0);
  return <section ref={reportRef} tabIndex={-1} className="mobile-finance-report no-print" aria-label="Relatório financeiro do mês">
    <section className="report-mobile-card" aria-labelledby={chartTitle}><h2 id={chartTitle}>{allowIncome?"Receitas x despesas":"Despesas do mês"}</h2><dl className="report-chart-legend">{allowIncome&&<div><dt><i className="income"/>Receitas</dt><dd className="report-positive">+ {money(incomeTotal)}</dd></div>}<div><dt><i className="expense"/>Despesas</dt><dd className="report-negative">− {money(expensesTotal)}</dd></div></dl>{empty?<div className="report-mobile-empty"><Icon name="report" size={28}/><strong>Nenhuma movimentação neste período</strong><p>Escolha outro mês ou registre um lançamento.</p></div>:<ReportMonthBars allowIncome={allowIncome} monthLabel={monthLabel} expensesTotal={expensesTotal} incomeTotal={incomeTotal}/>}</section>
    {allowIncome&&<div className={`report-mobile-card report-month-balance ${balance<0?"negative":"positive"}`}><span>Saldo do mês</span><strong>{balance<0?"−":"+"} {money(Math.abs(balance))}</strong><small>Total de entradas menos total de gastos</small></div>}
    <section className="report-category-distribution" aria-labelledby={categoryTitle}><h2 id={categoryTitle}>Distribuição por categoria</h2><div className="report-mobile-card">{slices.length&&expensesTotal>0?<><ReportDonut slices={slices} total={expensesTotal} selected={active?.key??null} onOpenCategory={onOpenCategory}/><ul className="report-category-legend">{slices.map(slice=><li key={slice.key}><button type="button" aria-pressed={active?.key===slice.key} onClick={()=>{setSelected(slice.key);onOpenCategory?.({categoryId:slice.categoryId,kind:"expense"});}} data-mobile-history-focus={`report-category-${slice.key}`} aria-label={`Abrir Extrato: ${slice.name}, ${spokenMoney(slice.total)}, ${reportPercent(slice.ratio)} das despesas`}><CategoryIcon category={slice.category} size={28}/><span className="report-category-name">{slice.name}</span><span className="report-category-amount"><strong>{money(slice.total)}</strong><small>{reportPercent(slice.ratio)}</small></span></button></li>)}</ul><p className="report-selection-hint" role="status" aria-live="polite">{active?`${active.name}: ${money(active.total)} · ${reportPercent(active.ratio)} das despesas` : "Toque numa categoria para ver seus lançamentos no Extrato."}</p></>:<p className="report-selection-hint">Nenhuma despesa neste período.</p>}</div></section>
    <details className="report-mobile-card report-mobile-details"><summary>Lançamentos do mês<span>{expenses.length+(allowIncome?incomes.length:0)} movimentações</span></summary><div className="report-section"><h3>Gastos</h3><ExpenseTable expenses={expenses} categories={categories} showCategoryAppearance concealOnMobile readonly paymentName={paymentName} onDelete={()=>{}}/><div className="report-total"><span>Total de gastos</span><strong>{money(expensesTotal)}</strong></div></div>{allowIncome&&<div className="report-section"><h3>Entradas</h3><IncomeTable incomes={incomes} categories={categories} showCategoryAppearance concealOnMobile readonly onDelete={()=>{}}/><div className="report-total income-total"><span>Total de entradas</span><strong>{money(incomeTotal)}</strong></div></div>}</details>
    {hidden&&<p id={exportNoteId} className="privacy-export-note" role="note">Privacidade ativa: a impressão e o PDF incluirão os valores reais.</p>}
    <button type="button" className="report-print-button" aria-describedby={hidden?exportNoteId:undefined} onClick={onPrint}><Icon name="report" size={18}/>Imprimir / salvar PDF</button>
  </section>;
}

export function MobileReportLoading(){return <div className="mobile-finance-report report-loading no-print" role="status" aria-label="Carregando relatório"><div className="report-mobile-card"><Icon name="retry"/>Carregando relatório…</div><div className="report-mobile-card" aria-hidden="true"/></div>;}
