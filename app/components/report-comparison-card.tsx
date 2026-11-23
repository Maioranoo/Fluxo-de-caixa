"use client";

import {useId} from "react";
import {Icon} from "./icons";
import {usePrivateMoney} from "./mobile-value-privacy";
import {reportRangeLabel} from "../lib/report-presentation";
import {formatReportVariation} from "../lib/report-comparison-presentation";
import type {ReportComparison,ReportMetricChange} from "../lib/reports";

export function ReportComparisonCard({comparison,allowIncome}:{comparison?:ReportComparison;allowIncome:boolean}) {
  const {hidden,money}=usePrivateMoney(),titleId=useId();
  if(!comparison)return null;
  if(comparison.status==="unavailable")return <section className="report-comparison-card report-mobile-card no-print" aria-labelledby={titleId}><h2 id={titleId}>Comparação indisponível</h2><p>Não há um período anterior completo dentro do intervalo suportado, a partir de janeiro de 2000.</p></section>;
  const rows:{key:string;name:string;change:ReportMetricChange}[]=[{key:"expenses",name:"Despesas",change:comparison.changes.expenses}];
  if(allowIncome&&comparison.changes.income)rows.push({key:"income",name:"Receitas",change:comparison.changes.income});
  if(allowIncome&&comparison.changes.balance)rows.push({key:"balance",name:"Saldo",change:comparison.changes.balance});
  return <section className="report-comparison-card report-mobile-card no-print" aria-labelledby={titleId}>
    <h2 id={titleId}>Comparado a {reportRangeLabel(comparison.period)}</h2>
    <p className="report-comparison-caption">Diferenças em relação ao período anterior de mesma duração.</p>
    <dl>{rows.map(({key,name,change})=>{
      const direction=change.direction==="increase"?"Aumento":change.direction==="decrease"?"Redução":"Sem alteração";
      const outcome=change.outcome==="favorable"?"Favorável":change.outcome==="unfavorable"?"Desfavorável":"Neutro";
      const sign=change.direction==="increase"?"+ ":change.direction==="decrease"?"− ":"";
      const value=hidden?money(change.differenceCents):`${sign}${money(Math.abs(change.differenceCents))}`;
      const percent=hidden?"Variação oculta":formatReportVariation(change);
      return <div key={key} className={`report-comparison-row ${hidden?"neutral":change.outcome}`} data-comparison-metric={key}>
        <dt>{name}</dt><dd aria-label={hidden?`${name}: valores ocultos`:`${name}: ${direction}; diferença ${value}; ${percent}; ${outcome}`}>
          <span className="report-comparison-value"><Icon name={hidden||change.direction==="unchanged"?"more":change.direction==="increase"?"arrowUp":"arrowDown"} size={16}/><strong>{value}</strong><span className="report-comparison-percent">{percent}</span></span>
          <small>{hidden?"Valores ocultos":`${direction} · ${outcome}`}</small>
        </dd>
      </div>;
    })}</dl>
    {!hidden&&<p className="report-comparison-note">Despesas menores são favoráveis. As setas indicam a variação entre os períodos, não o sinal dos lançamentos.</p>}
    {!hidden&&rows.some(row=>row.change.previousCents<0)&&<p className="report-comparison-note">Quando a base é negativa, o percentual usa o valor absoluto do período anterior.</p>}
  </section>;
}
