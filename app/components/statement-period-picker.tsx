"use client";
import {useState} from "react";
import {DialogFrame} from "./ui";
import {isValidMonthInput} from "../lib/validation";
import type {StatementPeriod} from "../lib/statement-query";
export function statementPeriodLabel(period:StatementPeriod){
  const label=(month:string)=>new Intl.DateTimeFormat("pt-BR",{month:"long",year:"numeric",timeZone:"UTC"}).format(new Date(`${month}-01T12:00:00Z`));
  return period.mode==="all"?"Todo o histórico":period.mode==="month"?label(period.month):`${label(period.from)} – ${label(period.to)}`;
}
export function StatementPeriodPicker({period,month,onApply,onClose}:{period:StatementPeriod;month:string;onApply:(period:StatementPeriod)=>void;onClose:()=>void}){
  const [mode,setMode]=useState(period.mode),[single,setSingle]=useState(period.mode==="month"?period.month:month),[from,setFrom]=useState(period.mode==="range"?period.from:month),[to,setTo]=useState(period.mode==="range"?period.to:month),[error,setError]=useState("");
  return <DialogFrame titleId="statement-period-title" title="Período do Extrato" onClose={onClose}><form onSubmit={event=>{event.preventDefault();if(mode==="month"&&!isValidMonthInput(single)||mode==="range"&&(!isValidMonthInput(from)||!isValidMonthInput(to)||from>to)){setError("Selecione meses válidos entre 2000 e 2200, com o início anterior ou igual ao fim.");return;}onApply(mode==="all"?{mode:"all"}:mode==="month"?{mode:"month",month:single}:{mode:"range",from,to});}}>
    <div className="statement-period-modes" role="group" aria-label="Tipo de período">{([['month','Um mês'],['range','Intervalo'],['all','Todo o histórico']] as const).map(([value,label])=><button key={value} type="button" aria-pressed={mode===value} onClick={()=>{setMode(value);setError("");}}>{label}</button>)}</div>
    {mode==="month"&&<label>Mês<input aria-label="Mês do Extrato" type="month" min="2000-01" max="2200-12" required value={single} onChange={event=>setSingle(event.target.value)}/></label>}
    {mode==="range"&&<><label>Mês inicial<input aria-label="Mês inicial" type="month" min="2000-01" max="2200-12" required value={from} onChange={event=>setFrom(event.target.value)}/></label><label>Mês final<input aria-label="Mês final" type="month" min="2000-01" max="2200-12" required value={to} onChange={event=>setTo(event.target.value)}/></label></>}
    {mode==="all"&&<p>Consulte todos os meses da família. As movimentações serão carregadas em páginas.</p>}
    {error&&<p role="alert">{error}</p>}<div className="modal-actions"><button type="button" className="secondary" onClick={onClose}>Cancelar</button><button type="submit" className="primary">Aplicar período</button></div>
  </form></DialogFrame>;
}
