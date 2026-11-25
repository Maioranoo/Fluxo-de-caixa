"use client";

import {useId,useMemo,useRef,type KeyboardEvent} from "react";
import {CategoryIcon} from "./category-icon";
import {Icon} from "./icons";
import {usePrivateMoney} from "./mobile-value-privacy";
import {useMobileViewState} from "./mobile-history";
import {donutSegments,donutSegmentPath,type ReportCategorySlice} from "./report-chart-data";
import {mobileReportDistribution,roundedReportPercent,type MobileCategorySlice,type MobileChartSlice} from "./report-mobile-presentation";
import type {ReportCategoryTarget} from "../lib/report-statement-navigation";

type OpenCategory=(target:ReportCategoryTarget)=>void;
function moveSliceFocus(event:KeyboardEvent<SVGPathElement>){
  if(!["ArrowLeft","ArrowRight","ArrowUp","ArrowDown","Home","End"].includes(event.key))return;
  const items=[...event.currentTarget.ownerSVGElement!.querySelectorAll<SVGElement>('[role="button"]')],index=items.indexOf(event.currentTarget);
  const next=event.key==="Home"?0:event.key==="End"?items.length-1:(index+(["ArrowLeft","ArrowUp"].includes(event.key)?-1:1)+items.length)%items.length;
  event.preventDefault();items[next]?.focus();
}

export function ReportDonut({slices,total,selected,onOpenCategory,chart,onExpandOthers,othersExpanded=false,othersListId,selectionOnly=false}:{slices:ReportCategorySlice[];total:number;selected:string|null;onOpenCategory?:OpenCategory;chart?:MobileChartSlice[];onExpandOthers?:()=>void;othersExpanded?:boolean;othersListId?:string;selectionOnly?:boolean}){
  const {money,spokenMoney}=usePrivateMoney(),descriptionId=useId(),text=money(total);
  const segments=donutSegments(chart??mobileReportDistribution(slices).chart);
  return <div className="report-donut"><svg width="150" height="150" viewBox="-2 -2 154 154" role="group" aria-label="Distribuição de despesas por categoria" aria-describedby={descriptionId}>
    <desc id={descriptionId}>Use Tab ou as setas para percorrer as fatias e Enter ou Espaço para selecionar. As mesmas ações estão disponíveis na legenda.</desc>
    <circle cx="75" cy="75" r="64" fill="none" stroke="var(--paper)" strokeWidth="22" aria-hidden="true"/>
    {segments.map(segment=>{
      const other=segment.displayKind==="others",percent=roundedReportPercent(segment.percentUnits);
      const open=()=>{if(other)onExpandOthers?.();else onOpenCategory?.({categoryId:segment.categoryId,kind:"expense"});};
      const active=other?segment.children.some(child=>child.key===selected):segment.key===selected;
      return <g key={segment.key} className="report-donut-segment" data-selected={active||undefined}>
        <path className="report-donut-outline" d={donutSegmentPath(segment.start,segment.sweep)} fill="none" stroke="var(--ink)" strokeWidth="22" aria-hidden="true" pointerEvents="none"/>
        <path data-category-key={segment.key} data-mobile-history-focus={`report-segment-${segment.key}`} data-sweep={segment.sweep} data-percent-units={segment.percentUnits} d={donutSegmentPath(segment.start,segment.sweep)} fill="none" stroke={segment.color} strokeWidth="18" role="button" tabIndex={0} aria-expanded={other?othersExpanded:undefined} aria-controls={other?othersListId:undefined} aria-label={`${other?"Expandir Outras":`${selectionOnly?"Destacar categoria":"Abrir Extrato"}: ${segment.name}`}, ${spokenMoney(segment.total)}, ${percent} das despesas`} onClick={open} onKeyDown={event=>{if(event.key==="Enter"||event.key===" "){event.preventDefault();open();}else moveSliceFocus(event);}}/>
      </g>;
    })}
  </svg><div aria-hidden="true"><strong style={{fontSize:text.length>16?12:14}}>{text}</strong><span>despesas</span></div></div>;
}

function CategoryRow({slice,selected,onChoose,selectionOnly=false}:{slice:MobileCategorySlice;selected:string|null;onChoose:(slice:MobileCategorySlice)=>void;selectionOnly?:boolean}){
  const {money,spokenMoney}=usePrivateMoney(),value=money(slice.total),percent=roundedReportPercent(slice.percentUnits);
  return <li className="report-category-row"><button type="button" aria-pressed={selected===slice.key} data-wide-value={value.length>16||undefined} data-mobile-history-focus={`report-category-${slice.key}`} onClick={()=>onChoose(slice)} aria-label={`${selectionOnly?"Destacar categoria":"Abrir Extrato"}: ${slice.name}, ${spokenMoney(slice.total)}, ${percent} das despesas`}>
    <CategoryIcon category={slice.category} size={28}/><span className="report-category-name"><span className="report-category-swatch" style={{backgroundColor:slice.color}} aria-hidden="true"/>{slice.name}</span><span className="report-category-amount"><strong>{value}</strong><small className="report-percentage" data-percent-units={slice.percentUnits}>{percent}</small></span>
  </button></li>;
}

export function MobileReportDistribution({slices,total,selected,onSelect,onOpenCategory,selectionOnly=false}:{slices:ReportCategorySlice[];total:number;selected:string|null;onSelect:(key:string)=>void;onOpenCategory?:OpenCategory;selectionOnly?:boolean}){
  const {money,spokenMoney}=usePrivateMoney(),titleId=useId(),listId=useId(),roundingId=useId(),listRef=useRef<HTMLUListElement>(null);
  const model=useMemo(()=>mobileReportDistribution(slices),[slices]);
  const [expanded,setExpanded]=useMobileViewState("report-others-expanded",false);
  const active=model.all.find(slice=>slice.key===selected),other=model.others;
  const count=other?`${other.children.length} categoria${other.children.length===1?"":"s"}`:"";
  const choose=(slice:MobileCategorySlice)=>{onSelect(slice.key);onOpenCategory?.({categoryId:slice.categoryId,kind:"expense"});};
  const expandFromChart=()=>{setExpanded(true);requestAnimationFrame(()=>{const first=listRef.current?.querySelector<HTMLButtonElement>("button");first?.focus({preventScroll:true});first?.scrollIntoView({block:"nearest",behavior:"instant"});});};
  return <section className="report-category-distribution" aria-labelledby={titleId}><h2 id={titleId}>Distribuição por categoria</h2><div className="report-mobile-card">
    {model.chart.length&&total>0?<>
      <ReportDonut slices={slices} total={total} chart={model.chart} selected={selected} onOpenCategory={onOpenCategory} onExpandOthers={expandFromChart} othersExpanded={expanded} othersListId={listId} selectionOnly={selectionOnly}/>
      <ul className="report-category-legend" aria-label="Categorias de despesas" aria-describedby={roundingId}>
        {model.leading.map(slice=><CategoryRow key={slice.key} slice={slice} selected={selected} onChoose={choose} selectionOnly={selectionOnly}/>)}
        {other&&<li className="report-others-group"><button type="button" className="report-others-toggle" data-wide-value={!expanded&&money(other.total).length>16||undefined} aria-expanded={expanded} aria-controls={listId} onClick={()=>setExpanded(!expanded)} aria-label={expanded?`Recolher Outras: ${count}`:`Expandir Outras: ${count}, ${spokenMoney(other.total)}, ${roundedReportPercent(other.percentUnits)} das despesas`}>
          <span className="report-other-symbol" aria-hidden="true"><Icon name="more" size={20}/></span><span className="report-category-name">Outras<small>{expanded?"Recolher":"Expandir"} {count}</small></span>
          {!expanded&&<span className="report-category-amount"><strong>{money(other.total)}</strong><small className="report-percentage" data-percent-units={other.percentUnits}>{roundedReportPercent(other.percentUnits)}</small></span>}
          {expanded&&<Icon name="arrowUp" size={18}/>}
        </button><ul ref={listRef} id={listId} className="report-others-list" aria-label="Categorias agrupadas em Outras" hidden={!expanded}>{other.children.map(slice=><CategoryRow key={slice.key} slice={slice} selected={selected} onChoose={choose} selectionOnly={selectionOnly}/>)}</ul></li>}
      </ul>
      <p id={roundingId} className="report-rounding-note">Percentuais arredondados para somar 100%. Os valores originais são preservados.</p>
      <p className="report-selection-hint" role="status" aria-live="polite">{active?`${active.name}: ${money(active.total)} · ${roundedReportPercent(active.percentUnits)} das despesas`:selectionOnly?"Selecione uma categoria para destacar sua participação no período.":"Selecione uma categoria para ver seus lançamentos no Extrato."}</p>
    </>:<div className="report-mobile-empty" role="status"><Icon name="categories" size={28}/><strong>Nenhuma despesa neste período</strong><p>A distribuição aparecerá quando houver despesas no período selecionado.</p></div>}
  </div></section>;
}
