"use client";

import {useEffect,useImperativeHandle,useRef,useState,type Ref} from "react";
import {createAutomaticBudgetAlertQueue} from "../lib/automatic-budget-alerts";
import type {BudgetAlert} from "../lib/budget-alerts";
import {usePrivateMoney} from "./mobile-value-privacy";
import {BudgetAlertNotice} from "./budget-alert-panel";
import {Icon} from "./icons";

export type AutomaticBudgetAlertHandle={householdId:string;afterMutation:(months:readonly string[])=>void};

/** Non-modal feedback. No request is started by mounting, navigation, or a GET. */
export function AutomaticBudgetAlerts({householdId,ref}:{householdId:string;ref?:Ref<AutomaticBudgetAlertHandle>}){
  const {hidden}=usePrivateMoney();
  const [alerts,setAlerts]=useState<BudgetAlert[]>([]),[error,setError]=useState("");
  const [queue]=useState(()=>createAutomaticBudgetAlertQueue(householdId,{
    onAlerts:next=>setAlerts(current=>{
      const items=new Map(current.map(a=>[`${a.month}:${a.budgetId}`,a]));
      for(const alert of next)items.set(`${alert.month}:${alert.budgetId}`,alert);
      return [...items.values()];
    }),
    onInvalidate:months=>{setAlerts(current=>current.filter(a=>!months.includes(a.month)));setError("");},
    onError:setError,
  }));
  useEffect(()=>()=>queue.cancel(),[queue]);
  useImperativeHandle(ref,()=>({householdId,afterMutation:months=>queue.afterMutation(months)}),[householdId,queue]);
  const root=useRef<HTMLElement>(null),returnFocus=useRef<HTMLElement|null>(null),alert=alerts[0];
  useEffect(()=>{
    const active=document.activeElement;
    if((alert||error)&&active instanceof HTMLElement&&active!==document.body&&!active.closest(".automatic-budget-alerts"))returnFocus.current=active;
  },[alert,error]);
  const restoreFocus=()=>requestAnimationFrame(()=>{
    const next=root.current?.querySelector<HTMLButtonElement>("button");
    const prior=returnFocus.current;
    const heading=[...document.querySelectorAll<HTMLElement>("#main-content h1")].find(node=>node.getClientRects().length>0);
    const target=next??(prior?.isConnected&&prior.getClientRects().length?prior:heading);
    if(target){if(!target.matches("button,input,a,[tabindex]"))target.tabIndex=-1;target.focus({preventScroll:true});}
  });
  if(!alert&&!error)return null;
  const month=alert?new Date(`${alert.month}-02T12:00:00`).toLocaleDateString("pt-BR",{month:"long",year:"numeric"}):"";
  return <aside ref={root} className="automatic-budget-alerts" aria-label="Alertas financeiros">
    {alert?<><div className="automatic-budget-alert-context">Limites de {month}{alerts.length>1&&<span>{alerts.length} avisos</span>}</div><BudgetAlertNotice alert={alert} hidden={hidden} contextLabel={`Competência: ${month}.`} onDismiss={()=>{setAlerts(current=>current.filter(a=>a.receiptId!==alert.receiptId));restoreFocus();}}/></>:
    <div className="automatic-budget-alert-error" role="status"><Icon name="alert" size={22}/><p>{error}</p><button type="button" aria-label="Dispensar informação sobre a verificação dos limites" onClick={()=>{setError("");restoreFocus();}}><Icon name="close" size={20}/></button></div>}
  </aside>;
}
