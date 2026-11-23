"use client";

import {useEffect,useId,useMemo,useState,type ReactNode} from "react";
import {MobileFinanceReport} from "./mobile-finance-report";
import {MobileReportDistribution} from "./mobile-report-distribution";
import {HistoricalMonthBars} from "./report-history-bars";
import {usePrivateMoney} from "./mobile-value-privacy";
import {DialogFrame,useResponsiveConfirm} from "./ui";
import {parseReportPeriod,type ReportMonthCount} from "../lib/report-period";
import {reportCategoryDestination,reportRangeLabel,reportSlicesFromAggregates} from "../lib/report-presentation";
import type {ReportsPayload} from "../lib/reports";
import type {ReportCategoryTarget} from "../lib/report-statement-navigation";
import type {Category,Expense,Income} from "../lib/finance-ui";
import {readReports} from "../lib/reports-client";
import {ReportComparisonCard} from "./report-comparison-card";

type Props={householdId:string;allowIncome:boolean;month:string;monthLabel:string;months:ReportMonthCount;onMonthsChange:(months:ReportMonthCount)=>void;onReadiness:(key:string|null,revision:unknown)=>void;expenses:Expense[];incomes:Income[];categories:Category[];revision:unknown;paymentName:(key:string|null)=>string;onOpenCategory:(target:ReportCategoryTarget)=>void;children:ReactNode};
type Result={key:string;revision:unknown;report?:ReportsPayload;error?:string};

export function HistoricalFinanceReport(props:Props) {
  const {householdId,month,monthLabel,allowIncome,revision,months,onMonthsChange,onReadiness}=props;
  const {hidden}=usePrivateMoney();
  const [result,setResult]=useState<Result|null>(null),[retry,setRetry]=useState(0);
  const [target,setTarget]=useState<ReportCategoryTarget|null>(null);
  const {confirmAction,confirmation}=useResponsiveConfirm();
  const key=`${householdId}:${month}:${months}:${allowIncome}:${retry}`;
  const rangeId=useId();
  const requestedPeriod=useMemo(()=>{try{return parseReportPeriod(new URLSearchParams({month,months:String(months)}));}catch{return null;}},[month,months]);
  useEffect(()=>{
    if(!requestedPeriod)return;
    const controller=new AbortController();let active=true;
    readReports({householdId,month,months,allowIncome,comparePrevious:true},controller.signal)
      .then(report=>{if(active)setResult({key,revision,report});})
      .catch(error=>{if(active&&!controller.signal.aborted)setResult({key,revision,error:error instanceof Error?error.message:"Não foi possível consultar os relatórios."});});
    return()=>{active=false;controller.abort();};
  },[key,householdId,month,months,allowIncome,revision,requestedPeriod]);
  const current=result?.key===key&&result.revision===revision?result:null;
  const report=current?.report;
  // History restores scroll/focus only when the queried report's actual DOM is ready.
  useEffect(()=>{onReadiness(current||!requestedPeriod?`${householdId}:${month}:${months}`:null,revision);},[current,requestedPeriod,householdId,month,months,revision,onReadiness]);
  useEffect(()=>()=>onReadiness(null,revision),[revision,onReadiness]);
  const openCategory=(category:ReportCategoryTarget)=>{
    if(!report)return;
    const destination=reportCategoryDestination(category,report);
    if(!destination)return;
    if(destination.requiresMonthlyNotice)setTarget(category);
    else props.onOpenCategory(category);
  };
  const printMonthly=async()=>{
    if(months>1||hidden){
      const message=`A impressão/PDF contém somente ${monthLabel}, não o período consolidado.${hidden?" Os valores reais serão incluídos, mesmo com a privacidade ativa.":""}`;
      if(!await confirmAction(message))return;
    }
    window.print();
  };
  return <div className="historical-reports" data-historical={months>1||undefined}>
    <div className="report-period-controls no-print">
      <div className="report-period-choices" role="group" aria-label="Duração do relatório">{([1,3,12] as const).map(count=>{
        let valid=true;try{parseReportPeriod(new URLSearchParams({month,months:String(count)}));}catch{valid=false;}
        return <button key={count} type="button" aria-pressed={months===count} disabled={!valid} onClick={()=>{setTarget(null);onMonthsChange(count);}}>{count} {count===1?"mês":"meses"}</button>;
      })}</div>
      <p id={rangeId} className="report-range" aria-live="polite">{requestedPeriod?reportRangeLabel(requestedPeriod):"O período ultrapassa o limite de janeiro de 2000. Selecione um período menor."}</p>
      {months===12&&<p className="report-window-note">Janela móvel de 12 meses, terminando em {monthLabel}. Não representa necessariamente o ano-calendário.</p>}
    </div>
    {!requestedPeriod?<p className="report-query-error no-print" role="alert">Selecione um período válido para este mês.</p>:!current?<div className="report-history-status no-print" role="status" aria-label="Carregando relatório"><span className="report-loading-mark" aria-hidden="true"/>Carregando relatório de {months} {months===1?"mês":"meses"}…</div>:current.error?<div className="report-query-error no-print" role="alert"><p>{current.error}</p><button type="button" className="secondary" onClick={()=>setRetry(value=>value+1)}>Tentar novamente</button></div>:report&&<>
      <MobileFinanceReport allowIncome={allowIncome} monthLabel={monthLabel} expenses={props.expenses} incomes={props.incomes} categories={props.categories} expensesTotal={report.totals.expensesCents} incomeTotal={allowIncome&&"incomeCents" in report.totals?report.totals.incomeCents:0} paymentName={props.paymentName} onPrint={()=>void printMonthly()} onOpenCategory={openCategory} report={report}/>
      <DesktopReportOverview report={report}/>
    </>}
    <div className="monthly-report-export no-print"><p>Impressão e PDF mensais: <strong>{monthLabel}</strong>. {months>1?"O arquivo não inclui os demais meses deste período.":""}</p>{hidden&&<p>Privacidade ativa: o arquivo incluirá os valores reais.</p>}<button type="button" className="primary" onClick={()=>void printMonthly()}>Imprimir / salvar PDF mensal</button></div>
    <div className="report-monthly-document">{props.children}</div>
    {target&&report&&<DialogFrame titleId="report-monthly-statement-title" title="O Extrato ainda é mensal" onClose={()=>setTarget(null)}><p>O Relatório reúne {reportRangeLabel(report.period)}. O Extrato disponível mostra somente um mês por vez.</p><p>Para esta categoria, você pode consultar apenas <strong>{monthLabel}</strong>. Esses lançamentos não representam o total de {months} meses.</p><div className="modal-actions"><button type="button" className="secondary" onClick={()=>setTarget(null)}>Continuar no Relatório</button><button type="button" className="primary" onClick={()=>{const selected=target;setTarget(null);requestAnimationFrame(()=>props.onOpenCategory(selected));}}>Ver apenas {monthLabel}</button></div></DialogFrame>}
    {confirmation}
  </div>;
}

function DesktopReportOverview({report}:{report:ReportsPayload}) {
  const {money}=usePrivateMoney(),[selected,setSelected]=useState<string|null>(null);
  const slices=useMemo(()=>reportSlicesFromAggregates(report),[report]);
  const allowIncome=report.household.allowIncome;
  return <section className="report-desktop-overview no-print" aria-label="Visão consolidada do relatório"><div className="report-mobile-card"><h2>{allowIncome?"Receitas x despesas":"Despesas do período"}</h2><p className="report-consolidated-note">{report.period.months>1?"Totais consolidados":"Totais do mês"} · {reportRangeLabel(report.period)}</p><dl className="report-chart-legend">{allowIncome&&"incomeCents" in report.totals&&<div><dt><i className="income"/>Receitas</dt><dd className="report-positive">+ {money(report.totals.incomeCents)}</dd></div>}<div><dt><i className="expense"/>Despesas</dt><dd className="report-negative">− {money(report.totals.expensesCents)}</dd></div>{allowIncome&&"balanceCents" in report.totals&&<div><dt>Saldo {report.period.months>1?"do período":"do mês"}</dt><dd>{money(report.totals.balanceCents)}</dd></div>}</dl><HistoricalMonthBars report={report}/>{report.totals.expenseCount===0&&(!allowIncome||!("incomeCount" in report.totals)||report.totals.incomeCount===0)&&<p role="status">Nenhuma movimentação neste período.</p>}</div><MobileReportDistribution slices={slices} total={report.totals.expensesCents} selected={selected} onSelect={setSelected} selectionOnly onOpenCategory={target=>setSelected(target.categoryId===null?"uncategorized":`expense:${target.categoryId}`)}/><ReportComparisonCard comparison={report.comparison} allowIncome={allowIncome}/></section>;
}
