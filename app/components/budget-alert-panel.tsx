"use client";

import {useCallback,useEffect,useId,useImperativeHandle,useRef,useState,type Ref} from "react";
import {budgetAlertMessage,isBudgetAlertResponse,type BudgetAlert} from "../lib/budget-alerts";
import type {MonthlyBudget} from "../lib/budget-presentation";
import {usePrivateMoney} from "./mobile-value-privacy";
import {useMobileNavigationGuard} from "./mobile-history";
import {Icon} from "./icons";

export type BudgetAlertHandle={verify:(announceEmpty?:boolean)=>Promise<void>;reconcile:(budgets:readonly MonthlyBudget[])=>void};
const applies=(alert:BudgetAlert,budget?:MonthlyBudget)=>Boolean(budget&&BigInt(budget.consumedCents)*100n>=BigInt(budget.limitCents)*BigInt(alert.threshold));

export function BudgetAlertNotice({alert,hidden,onDismiss,contextLabel}:{alert:BudgetAlert;hidden:boolean;onDismiss:()=>void;contextLabel?:string}){
  const id=useId(),message=budgetAlertMessage(alert,hidden),name=alert.categoryId===null?"Orçamento geral":alert.categoryName??"Categoria";
  return <article className={`budget-alert-notice ${hidden?"budget-alert-private":`budget-alert-level-${alert.threshold}`}`} role="status" aria-live="polite" aria-atomic="true" aria-labelledby={`${id}-title`} aria-describedby={`${id}-message`}>
    <Icon name="alert" size={22}/><div><span className="budget-alert-scope">{name}</span><h3 id={`${id}-title`}>{message.title}</h3><p id={`${id}-message`}>{contextLabel&&<span className="sr-only">{contextLabel} </span>}{message.message}</p></div>
    <button type="button" aria-label={`Dispensar aviso de ${name}`} onClick={onDismiss}><Icon name="close" size={20}/></button>
  </article>;
}

export function BudgetAlertPanel({householdId,month,budgets,onRefresh,ref}:{householdId:string;month:string;budgets:readonly MonthlyBudget[];onRefresh:()=>Promise<void>;ref?:Ref<BudgetAlertHandle>}){
  const {hidden}=usePrivateMoney();
  const [alerts,setAlerts]=useState<BudgetAlert[]>([]),[checking,setChecking]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState("");
  const alive=useRef(true),pending=useRef(false),queued=useRef(false),headingId=useId(),checkButton=useRef<HTMLButtonElement>(null),root=useRef<HTMLElement>(null);
  useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
  useMobileNavigationGuard({dirty:false,busy:checking});
  const verify=useCallback(async function verifyAlerts(announceEmpty=true){
    if(!alive.current)return;
    // A saved budget is a new explicit command, not a duplicate button click.
    // Coalesce saves during an in-flight check into one fresh server evaluation.
    if(pending.current){if(!announceEmpty)queued.current=true;return;}
    pending.current=true;setChecking(true);setError("");setNotice("");
    try{
      const response=await fetch("/api/budgets/alerts",{method:"POST",headers:{"Content-Type":"application/json","x-household-id":householdId},body:JSON.stringify({month}),signal:AbortSignal.timeout(15000)});
      const payload=await response.json();if(!alive.current)return;
      if(!response.ok||!isBudgetAlertResponse(payload,householdId,month))throw new Error(payload?.error??"Não foi possível confirmar a verificação dos alertas.");
      setAlerts(current=>{
        const merged=new Map(current.map(a=>[a.budgetId,a]));
        for(const alert of payload.alerts)merged.set(alert.budgetId,alert);
        return [...merged.values()];
      });
      if(announceEmpty&&!payload.alerts.length)setNotice("Nenhum novo aviso. Patamares já registrados não são repetidos.");
      await onRefresh();
      if(payload.alerts.length)requestAnimationFrame(()=>{
        const dialog=[...document.querySelectorAll<HTMLElement>('[role="dialog"]')].some(node=>node.getClientRects().length>0);
        if(alive.current&&!dialog)root.current?.querySelector<HTMLElement>(".budget-alert-notice")?.scrollIntoView({block:"nearest",behavior:"instant"});
      });
    }catch(cause){if(alive.current)setError(cause instanceof Error&&cause.name!=="TimeoutError"?cause.message:"A verificação não foi confirmada. Confira os limites antes de tentar novamente.");}
    finally{pending.current=false;if(alive.current){setChecking(false);if(queued.current){queued.current=false;void verifyAlerts(false);}}}
  },[householdId,month,onRefresh]);
  useImperativeHandle(ref,()=>({verify,reconcile:currentBudgets=>setAlerts(current=>{
    const next=current.filter(alert=>applies(alert,currentBudgets.find(b=>b.id===alert.budgetId)));
    return next.length===current.length?current:next;
  })}),[verify]);
  // A deleted/reclassified expense can lower consumption. Receipts remain intact,
  // but a no-longer-applicable transient warning must not show obsolete amounts.
  const visible=alerts.flatMap(alert=>{
    const budget=budgets.find(b=>b.id===alert.budgetId);
    if(!budget||!applies(alert,budget))return [];
    return [{...alert,categoryName:budget.categoryName,consumedCents:budget.consumedCents,limitCents:budget.limitCents,remainingCents:budget.remainingCents}];
  });
  return <section ref={root} className="budget-alert-panel" aria-labelledby={headingId}>
    <div className="budget-alert-heading"><div><h2 id={headingId}>Alertas do mês</h2><p>Verifique os patamares de 80%, 90% e 100%. Consultar a tela não registra avisos.</p></div><button ref={checkButton} className="secondary" type="button" aria-busy={checking} disabled={checking||!budgets.length} onClick={()=>void verify()}><Icon name="alert" size={18}/>{checking?"Verificando…":"Verificar alertas"}</button></div>
    {checking&&<p className="budget-alert-feedback" role="status">Verificando os limites desta família e deste mês…</p>}
    {error&&<p className="budget-alert-error" role="alert">{error}</p>}
    {notice&&<p className="budget-alert-feedback" role="status">{notice}</p>}
    {visible.length>0&&<div className="budget-alert-list">{visible.map(alert=><BudgetAlertNotice key={alert.budgetId} alert={alert} hidden={hidden} onDismiss={()=>{setAlerts(current=>current.filter(a=>a.budgetId!==alert.budgetId));requestAnimationFrame(()=>checkButton.current?.focus({preventScroll:true}));}}/>)}</div>}
  </section>;
}
