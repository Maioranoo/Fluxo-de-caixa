"use client";

import {usePrivateMoney} from "./mobile-value-privacy";
import type {ReportsPayload} from "../lib/reports";
import {useEffect,useRef} from "react";

export function HistoricalMonthBars({report}:{report:ReportsPayload}) {
  const {money,spokenMoney}=usePrivateMoney();
  const scrollRef=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    const region=scrollRef.current;if(!region)return;
    let width=-1;
    const showLatest=()=>{if(width===region.clientWidth)return;width=region.clientWidth;region.scrollLeft=region.scrollWidth;};
    showLatest();const observer=new ResizeObserver(showLatest);observer.observe(region);
    return()=>observer.disconnect();
  },[report.period.endMonth,report.period.months]);
  const allowIncome=report.household.allowIncome;
  const max=Math.max(1,...report.series.map(row=>Math.max(row.expensesCents,allowIncome&&"incomeCents" in row?row.incomeCents:0)));
  return <><div ref={scrollRef} className="historical-chart-scroll" role="region" tabIndex={0} aria-label="Gráfico mensal. Role horizontalmente para consultar todos os meses.">
    <ul className="historical-month-bars" style={{minWidth:report.series.length>3?`${report.series.length*52}px`:undefined}} aria-label="Valores por mês">
      {report.series.map(row=>{
        const income=allowIncome&&"incomeCents" in row?row.incomeCents:0;
        const date=new Date(`${row.month}-01T12:00:00Z`);
        const label=`${new Intl.DateTimeFormat("pt-BR",{month:"short",timeZone:"UTC"}).format(date)} ${row.month.slice(0,4)}`;
        return <li key={row.month}><div className="historical-bar-pair" role="img" aria-label={`${label}: ${allowIncome?`receitas ${spokenMoney(income)}; `:""}despesas ${spokenMoney(row.expensesCents)}`}>
          {allowIncome&&<i className="income" style={{height:`${income/max*100}%`}}/>}<i className="expense" style={{height:`${row.expensesCents/max*100}%`}}/>
        </div><span className="historical-month-label">{label}</span><details className="historical-bar-values"><summary aria-label={`Consultar valores de ${label}`}>Valores</summary><dl>{allowIncome&&<div><dt>Receitas</dt><dd>{money(income)}</dd></div>}<div><dt>Despesas</dt><dd>{money(row.expensesCents)}</dd></div></dl></details></li>;
      })}
    </ul>
  </div>{report.period.months===12&&<p className="report-chart-scroll-hint">Meses em ordem cronológica. Role o gráfico para consultar todos eles.</p>}</>;
}
