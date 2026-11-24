"use client";

import {useEffect,useId,useMemo,useRef} from "react";
import {Icon} from "./icons";
import {usePrivateMoney} from "./mobile-value-privacy";
import {useMobileViewState} from "./mobile-history";
import {ExpenseTable,IncomeTable} from "./transactions";
import {reportCategorySlices} from "./report-chart-data";
import {MobileReportDistribution} from "./mobile-report-distribution";
export {ReportDonut} from "./mobile-report-distribution";
import {type Category,type Expense,type Income} from "../lib/finance-ui";
import type {ReportCategoryTarget} from "../lib/report-statement-navigation";
import type {ReportsPayload} from "../lib/reports";
import {reportSlicesFromAggregates,reportRangeLabel} from "../lib/report-presentation";
import {HistoricalMonthBars} from "./report-history-bars";
import {ReportComparisonCard} from "./report-comparison-card";

type Props={allowIncome:boolean;monthLabel:string;expenses:Expense[];incomes:Income[];categories:Category[];expensesTotal:number;incomeTotal:number;paymentName:(key:string|null)=>string;onPrint:()=>void;onOpenCategory?:(target:ReportCategoryTarget)=>void;report?:ReportsPayload};

export function MobileReportHeader({monthLabel,onOpenMonth,onBack}:{monthLabel:string;onOpenMonth:()=>void;onBack:()=>void}) {
  return <header className="mobile-report-header no-print"><button type="button" className="report-back" onClick={onBack}><span aria-hidden="true">‹</span> Voltar</button><h1>Relatórios</h1><p>Veja padrões no seu dinheiro</p><button type="button" className="report-period" onClick={onOpenMonth} aria-haspopup="dialog" aria-label={`Selecionar período: ${monthLabel}`}><Icon name="calendar" size={16}/><span>{monthLabel}</span><span aria-hidden="true">⌄</span></button></header>;
}

export function ReportMonthBars({allowIncome,monthLabel,expensesTotal,incomeTotal}:{allowIncome:boolean;monthLabel:string;expensesTotal:number;incomeTotal:number}) {
  const {spokenMoney,hidden}=usePrivateMoney();
  const max=Math.max(1,expensesTotal,allowIncome?incomeTotal:0);
  return <div className="report-month-chart" role="img" aria-label={`${monthLabel}: ${allowIncome?`receitas ${spokenMoney(incomeTotal)}; `:""}despesas ${spokenMoney(expensesTotal)}`}><div className="report-month-columns" aria-hidden="true">{allowIncome&&<i className="income" data-cents={hidden?undefined:incomeTotal} style={{height:`${incomeTotal/max*100}%`}}/>}<i className="expense" data-cents={hidden?undefined:expensesTotal} style={{height:`${expensesTotal/max*100}%`}}/></div><span aria-hidden="true">{monthLabel}</span></div>;
}

export function MobileFinanceReport({allowIncome,monthLabel,expenses,incomes,categories,expensesTotal,incomeTotal,paymentName,onPrint,onOpenCategory,report}:Props) {
  const {hidden,money}=usePrivateMoney();
  const exportNoteId=useId();
  const slices=useMemo(()=>report?reportSlicesFromAggregates(report):reportCategorySlices(expenses,categories),[report,expenses,categories]);
  const [selected,setSelected]=useMobileViewState<string|null>("report-selection",null),chartTitle=useId();
  const reportRef=useRef<HTMLElement>(null);
  useEffect(()=>{if(window.matchMedia("(max-width: 800px)").matches)reportRef.current?.focus({preventScroll:true});},[]);
  const historical=Boolean(report&&report.period.months>1);
  const balance=report&&"balanceCents" in report.totals?report.totals.balanceCents:incomeTotal-expensesTotal;
  const empty=report?report.totals.expenseCount===0&&(!allowIncome||!("incomeCount" in report.totals)||report.totals.incomeCount===0):expenses.length===0&&(!allowIncome||incomes.length===0);
  return <section ref={reportRef} tabIndex={-1} className="mobile-finance-report no-print" aria-label={historical?"Relatório financeiro do período":"Relatório financeiro do mês"}>
    <section className="report-mobile-card" aria-labelledby={chartTitle}><h2 id={chartTitle}>{allowIncome?"Receitas x despesas":historical?"Despesas do período":"Despesas do mês"}</h2>{historical&&<p className="report-consolidated-note">Totais consolidados · {reportRangeLabel(report!.period)}</p>}<dl className="report-chart-legend">{allowIncome&&<div><dt><i className="income"/>Receitas</dt><dd className="report-positive">+ {money(incomeTotal)}</dd></div>}<div><dt><i className="expense"/>Despesas</dt><dd className="report-negative">− {money(expensesTotal)}</dd></div></dl>{empty?<div className="report-mobile-empty"><Icon name="report" size={28}/><strong>Nenhuma movimentação neste período</strong><p>Escolha outro mês ou registre um lançamento.</p></div>:null}{report?<HistoricalMonthBars report={report}/>:!empty&&<ReportMonthBars allowIncome={allowIncome} monthLabel={monthLabel} expensesTotal={expensesTotal} incomeTotal={incomeTotal}/>}</section>
    {allowIncome&&<div className={`report-mobile-card report-month-balance ${balance<0?"negative":"positive"}`}><span>{historical?"Saldo do período":"Saldo do mês"}</span><strong>{balance<0?"−":"+"} {money(Math.abs(balance))}</strong><small>{historical?"Total consolidado de entradas menos despesas":"Total de entradas menos total de gastos"}</small></div>}
    <ReportComparisonCard comparison={report?.comparison} allowIncome={allowIncome}/>
    <MobileReportDistribution slices={slices} total={expensesTotal} selected={selected} onSelect={setSelected} onOpenCategory={onOpenCategory}/>
    {!historical&&<details className="report-mobile-card report-mobile-details"><summary>Lançamentos do mês<span>{expenses.length+(allowIncome?incomes.length:0)} movimentações</span></summary><div className="report-section"><h3>Gastos</h3><ExpenseTable expenses={expenses} categories={categories} showCategoryAppearance concealOnMobile readonly paymentName={paymentName} onDelete={()=>{}}/><div className="report-total"><span>Total de gastos</span><strong>{money(expensesTotal)}</strong></div></div>{allowIncome&&<div className="report-section"><h3>Entradas</h3><IncomeTable incomes={incomes} categories={categories} showCategoryAppearance concealOnMobile readonly onDelete={()=>{}}/><div className="report-total income-total"><span>Total de entradas</span><strong>{money(incomeTotal)}</strong></div></div>}</details>}
    {historical&&<p className="report-monthly-limitation" role="note">A consulta reúne {report!.period.months} meses. O Extrato consulta todo este período. A exportação em PDF continua mensal.</p>}
    {hidden&&<p id={exportNoteId} className="privacy-export-note" role="note">Privacidade ativa: a impressão e o PDF incluirão os valores reais.</p>}
    <button type="button" className="report-print-button" aria-describedby={hidden?exportNoteId:undefined} onClick={onPrint}><Icon name="report" size={18}/>{historical?`PDF mensal · ${monthLabel}`:"Imprimir / salvar PDF"}</button>
  </section>;
}

export function MobileReportLoading(){return <div className="mobile-finance-report report-loading no-print" role="status" aria-label="Carregando relatório"><div className="report-mobile-card"><Icon name="retry"/>Carregando relatório…</div><div className="report-mobile-card" aria-hidden="true"/></div>;}
