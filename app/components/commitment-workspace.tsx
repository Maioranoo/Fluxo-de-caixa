"use client";

import "./commitment-workspace.css";

import {useCallback,useEffect,useId,useRef,useState,type FormEvent} from "react";
import {createPortal} from "react-dom";
import {
  DEFAULT_COMMITMENT_FILTERS,commitmentActions,commitmentQuery,dateSeal,findSettlementByKey,isCommitment,isCommitmentList,isSettlementHistory,kindLabel,longDate,newIdempotencyKey,
  parsePendingStore,pendingStorageKey,resolvesPending,serializePendingStore,settledLabel,settlementPreview,shortDate,statusLabel,statusTone,submitSettlement,
  type Commitment,type CommitmentFilters,type CommitmentKind,type CommitmentList,type CommitmentSummary,type PendingSettlement,type Settlement,
  canReverse,newReversalKey,normalizeReversalReason,parsePendingReversals,pendingReversalStorageKey,reversalReasonError,reversalResolvesPending,serializePendingReversals,submitReversal,isPendingViewer,pendingReversalBody,
  REVERSAL_REASON_MAX,type PendingReversal,type ReversalOutcome,
} from "../lib/commitment-presentation";
import {formatMoney,type Category,type Member,type Payment} from "../lib/finance-ui";
import {resolveCategoryAppearance,type CategoryAppearance} from "../lib/category-appearance";
import {MAX_DESCRIPTION_LENGTH,parseMoneyInput} from "../lib/validation";
import {CategoryIcon} from "./category-icon";
import {FinancialDateInput,FinancialMoneyInput,FinancialSelect} from "./financial-fields";
import {PrivacyEyeButton,usePrivateMoney} from "./mobile-value-privacy";
import {useMobileViewState} from "./mobile-history";
import {DialogFrame} from "./ui";
import {Icon} from "./icons";
import {BudgetDialogSupport} from "./budget-workspace";

type Props={householdId:string;categories:Category[];members:Member[];payments:Payment[];currentMember:string;viewerKey?:string;onBack:()=>void;onFinancialMutation:(months:string[])=>void};
type Shared=Pick<Props,"householdId"|"categories"|"members"|"payments"|"currentMember">;
type SettledOutcome={settlement:Settlement;commitment:Commitment;affectedMonths:string[];replayed:boolean};
type PendingApi={get:(id:number)=>PendingSettlement|null;set:(op:PendingSettlement)=>void;clear:(id:number)=>void};
/** Unresolved reversals, keyed by settlement: same safety rules as settlements (no discard while uncertain). */
type ReversalApi={get:(settlementId:number)=>PendingReversal|null;set:(op:PendingReversal)=>void;clear:(settlementId:number)=>void;forCommitment:(commitmentId:number)=>PendingReversal[]};
type ReversedOutcome=Extract<ReversalOutcome,{kind:"confirmed"|"replayed"}>;
/** Success notices keep amounts structured so the privacy toggle also applies after they are shown. */
type Notice={text:string}|{settled:{kind:CommitmentKind;amountCents:number;replayed:boolean}}|{reversed:{kind:CommitmentKind;amountCents:number;replayed:boolean}}|null;
const plain=(cents:number)=>formatMoney(cents).replace(/^R\$\s*/,"");
const todaySaoPaulo=()=>new Intl.DateTimeFormat("en-CA",{timeZone:"America/Sao_Paulo",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
const CONNECTION="Falha de conexão. Confira se a operação foi concluída antes de tentar novamente.";

async function request(householdId:string,method:"GET"|"POST"|"PATCH"|"DELETE",path:string,body?:Record<string,unknown>,signal?:AbortSignal){
  const response=await fetch(path,{method,cache:"no-store",signal,headers:{"x-household-id":householdId,...(body?{"Content-Type":"application/json"}:{})},...(body?{body:JSON.stringify(body)}:{})});
  let payload:unknown=null;try{payload=await response.json();}catch{payload=null;}
  return {ok:response.ok,status:response.status,payload,error:(payload as {error?:unknown}|null)?.error};
}
function categoryOf(c:Commitment):Category|undefined{
  if(c.categoryId===null)return undefined;
  const resolved=resolveCategoryAppearance({iconKey:c.iconKey,colorKey:c.colorKey} as CategoryAppearance);
  return {id:c.categoryId,kind:c.kind==="payable"?"expense":"income",name:c.categoryName??"Categoria",iconKey:resolved.iconKey,colorKey:resolved.colorKey};
}
const Chevron=()=><svg className="commitments-chevron" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true" focusable="false"><path d="m9 6 6 6-6 6"/></svg>;
function FieldError({id,message}:{id:string;message:string}){return message?<small id={id} className="financial-field-error" role="alert"><Icon name="alert" size={16}/>{message}</small>:null;}
function NoticeLine({notice}:{notice:Notice}){
  const {money,spokenMoney}=usePrivateMoney();
  if(!notice)return null;
  if("text" in notice)return <p className="commitments-notice" role="status"><Icon name="check" size={18}/>{notice.text}</p>;
  if("reversed" in notice){
    const {kind,amountCents,replayed}=notice.reversed,name=kind==="payable"?"pagamento":"recebimento",total=kind==="payable"?"pago":"recebido";
    const text=(value:string)=>replayed?`O estorno do ${name} de ${value} já estava registrado.`:`Estorno do ${name} de ${value} registrado. O valor deixou de compor o total ${total}.`;
    return <p className="commitments-notice" role="status"><Icon name="check" size={18}/><span aria-hidden="true">{text(money(amountCents))}</span><span className="sr-only">{text(spokenMoney(amountCents))}</span></p>;
  }
  const {kind,amountCents,replayed}=notice.settled,name=kind==="payable"?"Pagamento":"Recebimento";
  const text=(value:string)=>replayed?`${name} de ${value} já estava registrado. Nenhum lançamento novo foi criado.`:`${name} de ${value} registrado.`;
  return <p className="commitments-notice" role="status"><Icon name="check" size={18}/><span aria-hidden="true">{text(money(amountCents))}</span><span className="sr-only">{text(spokenMoney(amountCents))}</span></p>;
}

/* ---------- List ---------- */

export function SummaryCard({kind,summary}:{kind:CommitmentKind;summary:CommitmentSummary}){
  const {money,spokenMoney}=usePrivateMoney();
  const label=kind==="payable"?"A pagar":"A receber";
  const details=[`${summary.openCount} em aberto`,summary.overdueCount?`${summary.overdueCount} atrasada${summary.overdueCount===1?"":"s"}`:null,summary.partialCount?`${summary.partialCount} parcia${summary.partialCount===1?"l":"is"}`:null].filter(Boolean).join(" · ");
  return <section className={`commitments-summary commitments-summary-${kind}`} aria-label={`${label}: ${spokenMoney(summary.openRemainingCents)} pendente. ${details}.${summary.overdueCount?` Atrasado: ${spokenMoney(summary.overdueRemainingCents)}.`:""}`}>
    <span className="commitments-summary-label" aria-hidden="true"><span className={`commitments-summary-icon commitments-kind-${kind}`}><Icon name={kind==="payable"?"arrowUp":"arrowDown"} size={15}/></span>{label.toUpperCase()}</span>
    <strong aria-hidden="true">{money(summary.openRemainingCents)}</strong>
    <span className="commitments-summary-details" aria-hidden="true">{details}</span>
    {summary.overdueCount>0&&<span className="commitments-summary-overdue" aria-hidden="true"><Icon name="alert" size={14}/>{money(summary.overdueRemainingCents)} atrasado</span>}
  </section>;
}

export function CommitmentRow({commitment:c,pending=false,onOpen}:{commitment:Commitment;pending?:boolean;onOpen:()=>void}){
  const {money,spokenMoney}=usePrivateMoney(),seal=dateSeal(c.dueDate),tone=statusTone(c),closed=c.status==="settled"||c.status==="canceled";
  const category=c.categoryName??"Sem categoria",value=closed?c.amountCents:c.remainingCents;
  const spoken=`${c.description}, ${kindLabel(c.kind).toLowerCase()}, vence ${longDate(c.dueDate)}, ${category}, ${closed?`valor ${spokenMoney(c.amountCents)}`:`${spokenMoney(c.remainingCents)} pendente${c.status==="partial"?` de ${spokenMoney(c.amountCents)}`:""}`}, ${statusLabel(c)}${pending?", confirmação pendente":""}`;
  return <li><button type="button" className={`commitments-row commitments-tone-${tone}`} onClick={onOpen} aria-label={spoken} data-mobile-history-focus={`commitment-${c.id}`}>
    <span className="commitments-seal" aria-hidden="true"><b>{seal.day}</b><span>{seal.month}</span></span>
    <span className="commitments-row-body" aria-hidden="true">
      <strong>{c.description}</strong>
      <span className="commitments-row-meta"><span className={`commitments-kind commitments-kind-${c.kind}`}><Icon name={c.kind==="payable"?"arrowUp":"arrowDown"} size={14}/>{c.kind==="payable"?"Pagar":"Receber"}</span>{category}{c.status==="partial"?` · de ${money(c.amountCents)}`:""}</span>
      <span className="commitments-row-foot"><b className={closed?"commitments-muted":`commitments-amount-${c.kind}`}>{money(value)}</b><span className="commitments-row-badges">{pending&&<span className="commitments-status commitments-status-pending-check">Confirmação pendente</span>}<span className={`commitments-status commitments-status-${tone}`}>{statusLabel(c)}</span></span></span>
    </span>
    <Chevron/>
  </button></li>;
}

// Stored per family AND per signed-in person (viewer). Without a viewer, pending operations live only in memory.
// Other people's unresolved operations are never read, shown or resent here, and are not deleted either:
// deleting them would remove their owner's protection against paying twice if they return to this tab.
function readPendingReversals(householdId:string,viewer:string){if(!isPendingViewer(viewer))return {};try{return parsePendingReversals(window.sessionStorage.getItem(pendingReversalStorageKey(householdId,viewer)),householdId,viewer);}catch{return {};}}
function writePendingReversals(householdId:string,viewer:string,pending:Record<string,PendingReversal>){
  if(!isPendingViewer(viewer))return;
  try{const key=pendingReversalStorageKey(householdId,viewer);if(Object.keys(pending).length)window.sessionStorage.setItem(key,serializePendingReversals(householdId,viewer,pending));else window.sessionStorage.removeItem(key);}catch{/* Memory state still protects this session. */}
}
function readPending(householdId:string,viewer:string){if(!isPendingViewer(viewer))return {};try{return parsePendingStore(window.sessionStorage.getItem(pendingStorageKey(householdId,viewer)),householdId,viewer);}catch{return {};}}
function writePending(householdId:string,viewer:string,pending:Record<string,PendingSettlement>){
  if(!isPendingViewer(viewer))return;
  try{const key=pendingStorageKey(householdId,viewer);if(Object.keys(pending).length)window.sessionStorage.setItem(key,serializePendingStore(householdId,viewer,pending));else window.sessionStorage.removeItem(key);}catch{/* Memory state still protects this session. */}
}

export function CommitmentWorkspace({householdId,categories,members,payments,currentMember,viewerKey,onBack,onFinancialMutation}:Props){
  const viewer=viewerKey??"";
  const [filters,setFilters]=useMobileViewState<CommitmentFilters>("commitments-filters",DEFAULT_COMMITMENT_FILTERS);
  const [list,setList]=useState<CommitmentList|null>(null),[rows,setRows]=useState<Commitment[]>([]),[error,setError]=useState(""),[notice,setNotice]=useState<Notice>(null);
  const [loadingMore,setLoadingMore]=useState(false),[moreError,setMoreError]=useState(""),[reload,setReload]=useState(0);
  const [detail,setDetail]=useState<number|null>(null),[creating,setCreating]=useState(false);
  // Unresolved settlements survive closing the dialogs and leaving the screen (per family, this browser session).
  const [pending,setPendingState]=useState<Record<string,PendingSettlement>>(()=>typeof window==="undefined"?{}:readPending(householdId,viewer));
  const [pendingReversals,setPendingReversals]=useState<Record<string,PendingReversal>>(()=>typeof window==="undefined"?{}:readPendingReversals(householdId,viewer));
  const active=useRef(true),reader=useRef<AbortController|null>(null),epoch=useRef(0),today=list?.today??todaySaoPaulo();
  const allowIncome=list?.allowIncome??false,shared:Shared={householdId,categories,members,payments,currentMember};
  const pendingApi:PendingApi={
    get:id=>pending[String(id)]??null,
    set:op=>setPendingState(current=>{const next={...current,[String(op.commitmentId)]:op};writePending(householdId,viewer,next);return next;}),
    clear:id=>setPendingState(current=>{if(!current[String(id)])return current;const next={...current};delete next[String(id)];writePending(householdId,viewer,next);return next;}),
  };
  const reversalApi:ReversalApi={
    get:id=>pendingReversals[String(id)]??null,
    set:op=>setPendingReversals(current=>{const next={...current,[String(op.settlementId)]:op};writePendingReversals(householdId,viewer,next);return next;}),
    clear:id=>setPendingReversals(current=>{if(!current[String(id)])return current;const next={...current};delete next[String(id)];writePendingReversals(householdId,viewer,next);return next;}),
    forCommitment:id=>Object.values(pendingReversals).filter(op=>op.commitmentId===id),
  };
  // useMobileViewState returns a new setter on every render: keep it (and the filters) out of the read dependencies,
  // otherwise each response would schedule another read. Reads depend only on the filters' serialized value.
  const filterKey=JSON.stringify(filters),setFiltersRef=useRef(setFilters);
  useEffect(()=>{setFiltersRef.current=setFilters;});
  // Settlements happen inside the (modal) detail, which makes the rest of the page inert. Budget alerts and the
  // dashboard refresh are therefore delivered when the detail closes, so the alert is announced and dismissible.
  const pendingMonths=useRef<Set<string>|null>(null),mutationRef=useRef(onFinancialMutation);
  useEffect(()=>{mutationRef.current=onFinancialMutation;});
  const flushMutations=useCallback(()=>{const months=pendingMonths.current;pendingMonths.current=null;if(months)mutationRef.current([...months]);},[]);
  useEffect(()=>()=>flushMutations(),[flushMutations]);
  const queueMonths=(months:string[])=>{const set=pendingMonths.current??new Set<string>();months.forEach(m=>set.add(m));pendingMonths.current=set;};
  const read=useCallback(async()=>{
    const filters=JSON.parse(filterKey) as CommitmentFilters;
    if(!active.current)return;
    const version=++epoch.current;reader.current?.abort();const controller=new AbortController();reader.current=controller;
    try{
      const result=await request(householdId,"GET",`/api/commitments?${commitmentQuery(filters,todaySaoPaulo())}`,undefined,controller.signal);
      if(!active.current||version!==epoch.current)return;
      if(result.status===403&&filters.kind==="receivable"){setFiltersRef.current(current=>({...current,kind:"all"}));return;}
      if(!result.ok||!isCommitmentList(result.payload,householdId))throw new Error(typeof result.error==="string"?result.error:"Não foi possível consultar as contas.");
      setList(result.payload);setRows(result.payload.commitments);setError("");setMoreError("");
    }catch(cause){if(active.current&&version===epoch.current&&!(cause instanceof DOMException&&cause.name==="AbortError")){setList(null);setError(cause instanceof Error?cause.message:"Não foi possível consultar as contas.");}}
  },[householdId,filterKey]);
  useEffect(()=>{active.current=true;void Promise.resolve().then(read);return()=>{active.current=false;reader.current?.abort();};},[read,reload]);
  async function loadMore(){
    if(!list?.nextCursor||loadingMore)return;
    const version=epoch.current;setLoadingMore(true);setMoreError("");
    try{
      const result=await request(householdId,"GET",`/api/commitments?${commitmentQuery(filters,todaySaoPaulo(),list.nextCursor)}`);
      if(!active.current||version!==epoch.current)return;
      if(!result.ok||!isCommitmentList(result.payload,householdId))throw new Error(typeof result.error==="string"?result.error:"Não foi possível carregar mais contas.");
      const page=result.payload;setRows(current=>[...current,...page.commitments.filter(c=>!current.some(x=>x.id===c.id))]);setList(page);
    }catch(cause){if(active.current&&version===epoch.current)setMoreError(cause instanceof Error?cause.message:"Não foi possível carregar mais contas.");}
    finally{if(active.current)setLoadingMore(false);}
  }
  const changed=(next:Notice)=>{setNotice(next);void read();};
  const update=(next:Partial<CommitmentFilters>)=>{setNotice(null);setFilters(current=>({...current,...next}));};
  /** Confirmed by the server: close settlement + detail, return to the list (same filters) and refresh everything. */
  const settledAndReturn=(outcome:SettledOutcome)=>{
    queueMonths(outcome.affectedMonths);setDetail(null);
    changed({settled:{kind:outcome.settlement.kind,amountCents:outcome.settlement.amountCents,replayed:outcome.replayed}});
    flushMutations();
    requestAnimationFrame(()=>document.querySelector<HTMLElement>(".commitments-workspace .commitments-notice")?.scrollIntoView({block:"nearest"}));
  };
  /** Reversal confirmed by the server: same return-to-list flow as a settlement; values reload from the API. */
  const reversedAndReturn=(outcome:ReversedOutcome)=>{
    queueMonths(outcome.affectedMonths);setDetail(null);
    changed({reversed:{kind:outcome.settlement.kind,amountCents:outcome.settlement.amountCents,replayed:outcome.kind==="replayed"}});
    flushMutations();
    requestAnimationFrame(()=>document.querySelector<HTMLElement>(".commitments-workspace .commitments-notice")?.scrollIntoView({block:"nearest"}));
  };
  const summaries=(["payable","receivable"] as const).filter(kind=>list?.summary[kind]&&(filters.kind==="all"||filters.kind===kind));
  return <section className="commitments-workspace" aria-label="Contas a pagar e receber">
    <header className="commitments-header">
      <button className="commitments-back" type="button" onClick={onBack}><span aria-hidden="true">‹</span> Voltar</button>
      <div className="commitments-title"><div><h1 tabIndex={-1}>Contas a pagar e receber</h1><p>Acompanhe vencimentos, pagamentos e recebimentos</p></div><PrivacyEyeButton/></div>
    </header>
    <NoticeLine notice={notice}/>
    <div className="commitments-filters" role="group" aria-label="Filtros das contas">
      <div className="commitments-chips" role="group" aria-label="Tipo">{([["all","Todas"],["payable","A pagar"],...(allowIncome?[["receivable","A receber"]]:[])] as [CommitmentFilters["kind"],string][]).map(([value,label])=><button key={value} type="button" aria-pressed={filters.kind===value} className={filters.kind===value?"active":undefined} onClick={()=>update({kind:value})}>{label}</button>)}</div>
      <div className="commitments-filter-fields">
        <label>Situação<select value={filters.status} onChange={e=>update({status:e.target.value as CommitmentFilters["status"]})}><option value="open">Em aberto</option><option value="overdue">Atrasadas</option><option value="pending">Pendentes</option><option value="partial">Parciais</option><option value="settled">Quitadas</option><option value="canceled">Canceladas</option><option value="all">Todas</option></select></label>
        <label>Vencimento<select value={filters.period} onChange={e=>update({period:e.target.value as CommitmentFilters["period"]})}><option value="all">Qualquer data</option><option value="month">Este mês</option><option value="next30">Próximos 30 dias</option><option value="custom">Personalizado</option></select></label>
        {filters.period==="custom"&&<><label>De<FinancialDateInput type="date" min="2000-01-01" max="2200-12-31" value={filters.dueFrom} onChange={e=>update({dueFrom:e.target.value})}/></label><label>Até<FinancialDateInput type="date" min="2000-01-01" max="2200-12-31" value={filters.dueTo} onChange={e=>update({dueTo:e.target.value})}/></label></>}
      </div>
      {filters.period==="custom"&&filters.dueFrom&&filters.dueTo&&filters.dueFrom>filters.dueTo&&<p className="commitments-inline-error" role="alert">A data inicial deve ser anterior ou igual à final.</p>}
    </div>
    {error?<div className="commitments-empty commitments-error" role="alert"><Icon name="alert"/><h2>Não foi possível carregar as contas</h2><p>{error}</p><button className="secondary" type="button" onClick={()=>{setError("");setReload(n=>n+1);}}>Tentar novamente</button></div>
    :list===null?<div className="commitments-loading" role="status" aria-label="Carregando contas"><div/><div/><div/><span className="sr-only">Carregando contas…</span></div>
    :<>
      <div className={`commitments-summaries${summaries.length===1?" commitments-summaries-single":""}`}>{summaries.map(kind=><SummaryCard key={kind} kind={kind} summary={list.summary[kind]!}/>)}</div>
      <p className="commitments-hint">Os totais mostram o saldo que ainda falta no filtro atual; o valor original fica em cada conta.</p>
      <div className="commitments-section-heading"><h2>Por vencimento</h2><span>{rows.length} de {summaries.reduce((n,kind)=>n+(list.summary[kind]?.total??0),0)}</span></div>
      {rows.length?<ul className="commitments-list">{rows.map(c=><CommitmentRow key={c.id} commitment={c} pending={Boolean(pending[String(c.id)])||reversalApi.forCommitment(c.id).length>0} onOpen={()=>{setNotice(null);setDetail(c.id);}}/>)}</ul>
      :<div className="commitments-empty"><Icon name="bills" size={28}/><h3>{filters.status==="open"&&filters.kind==="all"&&filters.period==="all"?"Nenhuma conta em aberto":"Nenhuma conta neste filtro"}</h3><p>Cadastre uma conta para acompanhar o vencimento e os pagamentos{allowIncome?" ou recebimentos":""}. Cadastrar uma conta não altera o saldo nem os relatórios.</p></div>}
      {list.nextCursor&&<button type="button" className="secondary commitments-more" disabled={loadingMore} onClick={()=>void loadMore()}>{loadingMore?"Carregando…":"Carregar mais contas"}</button>}
      {moreError&&<p className="commitments-inline-error" role="alert">{moreError}</p>}
      <button className="primary commitments-create" type="button" onClick={()=>{setNotice(null);setCreating(true);}}><Icon name="plus" size={19}/>Nova conta</button>
      <p className="commitments-hint">Sem juros ou multa automáticos. Contas pendentes não entram no saldo, no Extrato nem nos orçamentos; somente pagamentos e recebimentos registrados geram lançamentos.</p>
    </>}
    {creating&&list&&<CommitmentEditor shared={shared} commitment={null} allowIncome={allowIncome} onClose={()=>setCreating(false)} onSaved={(saved)=>{setCreating(false);changed({text:`${kindLabel(saved.kind)} cadastrada. Nenhum lançamento foi criado.`});}}/>}
    {detail!==null&&list&&<CommitmentDetail shared={shared} id={detail} allowIncome={allowIncome} today={today} pendingApi={pendingApi} reversalApi={reversalApi}
      onClose={()=>{setDetail(null);flushMutations();}} onChanged={message=>changed({text:message})} onQueueMonths={queueMonths} onSettled={settledAndReturn} onReversed={reversedAndReturn}/>}
  </section>;
}

/* ---------- Detail ---------- */

function CommitmentDetail({shared,id,allowIncome,today,pendingApi,reversalApi,onClose,onChanged,onQueueMonths,onSettled,onReversed}:{shared:Shared;id:number;allowIncome:boolean;today:string;pendingApi:PendingApi;reversalApi:ReversalApi;onClose:()=>void;onChanged:(message:string)=>void;onQueueMonths:(months:string[])=>void;onSettled:(outcome:SettledOutcome)=>void;onReversed:(outcome:ReversedOutcome)=>void}){
  const {householdId,payments}=shared,{money,spokenMoney}=usePrivateMoney();
  const [data,setData]=useState<{commitment:Commitment;settlements:Settlement[]}|null>(null),[error,setError]=useState(""),[notice,setNotice]=useState("");
  const [confirm,setConfirm]=useState<"cancel"|"delete"|"reopen"|null>(null),[busy,setBusy]=useState(false),[actionError,setActionError]=useState("");
  const [settling,setSettling]=useState(false),[editing,setEditing]=useState(false),[reversing,setReversing]=useState<Settlement|null>(null);
  const titleId=useId(),active=useRef(true),pending=useRef(false),confirmRef=useRef<HTMLButtonElement>(null),settledRef=useRef(onSettled),finished=useRef<SettledOutcome|null>(null);
  const reversedRef=useRef(onReversed),finishedReversal=useRef<ReversedOutcome|null>(null);
  useEffect(()=>{settledRef.current=onSettled;reversedRef.current=onReversed;});
  // A settlement shown as reversed in the history is definitive (one reversal per settlement in the database):
  // any pending reversal for it is resolved by this consultation, never by guessing.
  const reversalApiRef=useRef(reversalApi);useEffect(()=>{reversalApiRef.current=reversalApi;});
  useEffect(()=>{if(!data)return;for(const op of reversalApiRef.current.forCommitment(id))if(data.settlements.find(x=>x.id===op.settlementId)?.reversal)reversalApiRef.current.clear(op.settlementId);},[data,id]);
  // Same ordering rule for the reversal dialog: close the detail only after it has unmounted.
  useEffect(()=>{const outcome=finishedReversal.current;if(outcome&&!reversing){finishedReversal.current=null;reversedRef.current(outcome);}},[reversing]);
  // Stacked dialogs each restore the page's inert state on unmount. Closing both in the same commit would let the
  // settlement dialog re-apply the stale state after the detail restored the page. Close the detail only once the
  // settlement dialog is gone: React runs all unmount cleanups before the effects of the same commit.
  useEffect(()=>{const outcome=finished.current;if(outcome&&!settling){finished.current=null;settledRef.current(outcome);}},[settling]);
  const load=useCallback(async()=>{
    try{
      const result=await request(householdId,"GET",`/api/commitments/settlements?commitmentId=${id}`);
      if(!active.current)return null;
      if(!result.ok||!isSettlementHistory(result.payload,householdId,id))throw new Error(typeof result.error==="string"?result.error:"Não foi possível consultar esta conta.");
      setData(result.payload);setError("");return result.payload;
    }catch(cause){if(active.current)setError(cause instanceof Error?cause.message:"Não foi possível consultar esta conta.");return null;}
  },[householdId,id]);
  useEffect(()=>{active.current=true;void Promise.resolve().then(load);return()=>{active.current=false;};},[load]);
  useEffect(()=>{if(confirm)confirmRef.current?.focus();},[confirm]);
  const c=data?.commitment,actions=c?commitmentActions(c,allowIncome):null,category=c?categoryOf(c):undefined,unresolved=pendingApi.get(id),reversalsPending=reversalApi.forCommitment(id);
  async function act(kind:"cancel"|"delete"|"reopen"){
    if(pending.current||!c)return;
    pending.current=true;setBusy(true);setActionError("");
    try{
      const result=kind==="delete"?await request(householdId,"DELETE",`/api/commitments?id=${c.id}`):await request(householdId,"PATCH","/api/commitments",{id:c.id,canceled:kind==="cancel"});
      if(!active.current)return;
      if(!result.ok){setActionError(typeof result.error==="string"?result.error:"Não foi possível concluir a ação.");await load();return;}
      if(kind==="delete"){onChanged("Conta excluída. Nenhum lançamento foi alterado.");onClose();return;}
      setConfirm(null);setNotice(kind==="cancel"?"Conta cancelada. Os pagamentos já registrados continuam no Extrato.":"Conta reativada.");await load();onChanged(kind==="cancel"?"Conta cancelada.":"Conta reativada.");
    }catch{if(active.current)setActionError(CONNECTION);}
    finally{pending.current=false;if(active.current)setBusy(false);}
  }
  const remainingSpoken=c?spokenMoney(c.remainingCents):"",verb=c?.kind==="receivable"?"recebimento":"pagamento";
  return createPortal(<DialogFrame titleId={titleId} title={c?.description??"Conta"} description={c?kindLabel(c.kind):"Carregando…"} className="commitments-dialog commitments-detail financial-editor-modal" onClose={()=>{if(!busy)onClose();}} busy={busy}>
    <BudgetDialogSupport titleId={titleId}/>
    {error?<div className="commitments-empty commitments-error" role="alert"><Icon name="alert"/><p>{error}</p><button className="secondary" type="button" onClick={()=>{setError("");void load();}}>Tentar novamente</button></div>
    :!c?<div className="commitments-loading" role="status" aria-label="Carregando conta"><div/><div/><span className="sr-only">Carregando conta…</span></div>
    :confirm?<div className="commitments-confirm">
      {confirm==="delete"&&<><p>Excluir <strong>{c.description}</strong>?</p><p>A conta não tem pagamentos nem recebimentos. Esta ação não pode ser desfeita.</p></>}
      {confirm==="cancel"&&<><p>Cancelar <strong>{c.description}</strong>?</p><p aria-label={`O valor de ${remainingSpoken} que falta deixa de ser cobrado.`}>{c.status==="partial"?<>Os {money(c.remainingCents)} que faltam deixam de ser cobrados. Os {settledLabel(c.kind).toLowerCase()}s já registrados ({money(c.settledCents)}) continuam no Extrato.</>:<>Os {money(c.remainingCents)} deixam de ser cobrados. Você poderá reativar a conta depois.</>}</p></>}
      {confirm==="reopen"&&<><p>Reativar <strong>{c.description}</strong>?</p><p>O saldo de {money(c.remainingCents)} volta a ficar pendente.</p></>}
      {actionError&&<p role="alert" className="commitments-inline-error">{actionError}</p>}
      <div className="commitments-actions"><button type="button" className="secondary" disabled={busy} onClick={()=>{setConfirm(null);setActionError("");}}>Voltar</button><button ref={confirmRef} type="button" className={confirm==="reopen"?"primary":"danger-button"} disabled={busy} onClick={()=>void act(confirm)}>{busy?"Aguarde…":confirm==="delete"?"Confirmar exclusão":confirm==="cancel"?"Confirmar cancelamento":"Confirmar reativação"}</button></div>
    </div>
    :<div className="commitments-detail-body">
      {notice&&<p className="commitments-notice" role="status"><Icon name="check" size={18}/>{notice}</p>}
      {reversalsPending.length>0&&<div className="commitments-settle-message commitments-settle-uncertain" role="status"><Icon name="alert" size={18}/><p>Há {reversalsPending.length===1?"um estorno":"estornos"} sem confirmação do servidor. Use “Resolver estorno pendente” no histórico abaixo.</p></div>}
      {unresolved&&<div className="commitments-settle-message commitments-settle-uncertain" role="status"><Icon name="alert" size={18}/><p>Há um {verb} de <span aria-hidden="true">{money(Number(unresolved.body.amountCents))}</span><span className="sr-only">{spokenMoney(Number(unresolved.body.amountCents))}</span> sem confirmação do servidor. Resolva-o antes de registrar outro.</p></div>}
      <section className={`commitments-balance commitments-balance-${c.kind} commitments-tone-${statusTone(c)}`} aria-label={`Restante: ${remainingSpoken}. Situação: ${statusLabel(c)}.`}>
        <span className="commitments-balance-label" aria-hidden="true">{c.status==="settled"?"QUITADA":c.status==="canceled"?"CANCELADA":"RESTANTE"}</span>
        <strong aria-hidden="true">{money(c.status==="settled"?c.amountCents:c.remainingCents)}</strong>
        <span className={`commitments-status commitments-status-${statusTone(c)}`} aria-hidden="true">{statusLabel(c)}</span>
      </section>
      <dl className="commitments-lines">
        <div><dt>Valor original</dt><dd>{money(c.amountCents)}</dd></div>
        <div><dt>{settledLabel(c.kind)}</dt><dd>{money(c.settledCents)}</dd></div>
        <div className="commitments-line-strong"><dt>{c.status==="canceled"?"Restante cancelado":"Restante"}</dt><dd>{money(c.remainingCents)}</dd></div>
        <div><dt>Vencimento</dt><dd>{longDate(c.dueDate)}{c.overdue?" · atrasada":""}</dd></div>
        <div><dt>Categoria</dt><dd className="commitments-category">{category?<><CategoryIcon category={category} size={24}/>{category.name}</>:"Sem categoria"}</dd></div>
        <div><dt>Situação</dt><dd>{statusLabel(c)}</dd></div>
      </dl>
      {!allowIncome&&c.kind==="receivable"&&<p className="commitments-hint">Entradas estão desativadas nesta família; esta conta a receber está somente para consulta.</p>}
      <div className="commitments-detail-actions">
        {(unresolved||actions!.settle)&&<button type="button" className="primary" onClick={()=>{setNotice("");setSettling(true);}}><Icon name={unresolved?"alert":"check"} size={19}/>{unresolved?`Resolver ${verb} pendente`:c.kind==="payable"?"Registrar pagamento":"Registrar recebimento"}</button>}
        {actions!.edit&&<button type="button" className="secondary" onClick={()=>{setNotice("");setEditing(true);}}><Icon name="edit" size={18}/>Editar</button>}
        {actions!.cancel&&<button type="button" className="secondary" onClick={()=>{setActionError("");setConfirm("cancel");}}>{c.status==="partial"?"Cancelar restante":"Cancelar conta"}</button>}
        {actions!.reopen&&<button type="button" className="secondary" onClick={()=>{setActionError("");setConfirm("reopen");}}>Reativar conta</button>}
        {actions!.remove&&!unresolved&&<button type="button" className="commitments-delete" onClick={()=>{setActionError("");setConfirm("delete");}}><Icon name="trash" size={18}/>Excluir conta</button>}
      </div>
      <section className="commitments-history" aria-labelledby={`${titleId}-history`}>
        <h3 id={`${titleId}-history`}>{c.kind==="payable"?"Pagamentos":"Recebimentos"}</h3>
        {data!.settlements.length?<ol>{data!.settlements.map(s=>{const payment=payments.find(p=>p.key===s.entry.paymentMethod)?.name??s.entry.paymentMethod,name=s.kind==="payable"?"Pagamento":"Recebimento",reversalPending=reversalApi.get(s.id);return <li key={s.id} className={s.reversal?"commitments-history-reversed":undefined}>
          <div className="commitments-history-row" role="group" aria-label={`${name} de ${spokenMoney(s.amountCents)} em ${longDate(s.settledOn)}${payment?`, ${payment}`:""}, ${s.entry.person}. ${s.entry.type==="expense"?"Despesa":"Receita"} número ${s.entry.id}.${s.reversal?` Estornado em ${longDate(s.reversal.reversedOn)}; não compõe o valor ${settledLabel(s.kind).toLowerCase()}.`:""}`}>
            <span className={`commitments-history-icon commitments-kind-${s.kind}`} aria-hidden="true"><Icon name={s.kind==="payable"?"arrowUp":"arrowDown"} size={18}/></span>
            <span aria-hidden="true"><strong>{shortDate(s.settledOn)}{s.reversal&&<span className="commitments-status commitments-status-reversed">Estornado</span>}</strong><small>{[payment,s.entry.person,`${s.entry.type==="expense"?"Despesa":"Receita"} nº ${s.entry.id}`].filter(Boolean).join(" · ")}</small></span>
            <b aria-hidden="true">{money(s.amountCents)}</b>
          </div>
          {s.reversal?<details className="commitments-reversal-details"><summary>Ver estorno</summary>
            <dl><div><dt>Justificativa</dt><dd>{s.reversal.reason}</dd></div><div><dt>Estornado em</dt><dd>{longDate(s.reversal.reversedOn)}</dd></div><div><dt>Por</dt><dd>{s.reversal.reversedBy}</dd></div></dl>
            <p>Este {name.toLowerCase()} continua registrado, mas não compõe o valor {settledLabel(s.kind).toLowerCase()} nem os totais financeiros desde o estorno.</p>
          </details>
          :reversalPending?<button type="button" className="commitments-reverse-action commitments-reverse-pending" onClick={()=>{setNotice("");setReversing(s);}}><Icon name="alert" size={16}/>Resolver estorno pendente</button>
          :canReverse(s,allowIncome)&&<button type="button" className="commitments-reverse-action" aria-label={`Estornar ${name.toLowerCase()} de ${spokenMoney(s.amountCents)} em ${longDate(s.settledOn)}`} onClick={()=>{setNotice("");setReversing(s);}}><Icon name="retry" size={16}/>Estornar {name.toLowerCase()}</button>}
        </li>;})}</ol>:<p className="commitments-hint">Nenhum {verb} registrado.</p>}
        {(c.reversalCount??0)>0&&<p className="commitments-hint">{c.reversalCount===1?"Uma baixa estornada aparece":`${c.reversalCount} baixas estornadas aparecem`} no histórico, mas não compõe{c.reversalCount===1?"":"m"} o valor {settledLabel(c.kind).toLowerCase()}.</p>}
        <p className="commitments-hint">{c.kind==="payable"?"Pagamentos":"Recebimentos"} registrados não podem ser editados. Um registro incorreto pode ser estornado: ele continua no histórico com a justificativa. Contas com {c.kind==="payable"?"pagamentos":"recebimentos"} não podem ser excluídas; use “Cancelar restante”.</p>
      </section>
    </div>}
    {settling&&c&&<SettlementDialog shared={shared} commitment={c} today={today} pendingApi={pendingApi} onStale={()=>void load()} onVerify={load}
      onClose={uncertain=>{setSettling(false);void load();if(uncertain){onChanged("Conferimos os dados atualizados da conta.");onQueueMonths(uncertain.months);}}}
      onSettled={outcome=>{finished.current=outcome;setSettling(false);}}/>}
    {reversing&&c&&<ReversalDialog shared={shared} commitment={c} settlement={reversing} reversalApi={reversalApi} onStale={()=>void load()} onVerify={load}
      onClose={uncertain=>{setReversing(null);void load();if(uncertain){onChanged("Conferimos os dados atualizados da conta.");onQueueMonths(uncertain.months);}}}
      onReversed={outcome=>{finishedReversal.current=outcome;setReversing(null);}}/>}
    {editing&&c&&<CommitmentEditor shared={shared} commitment={c} allowIncome={allowIncome} onClose={()=>setEditing(false)} onSaved={()=>{setEditing(false);setNotice("Alterações salvas. Pagamentos já registrados não mudam.");void load();onChanged("Conta atualizada.");}}/>}
  </DialogFrame>,document.body);
}

/* ---------- Create / edit ---------- */

function CommitmentEditor({shared,commitment,allowIncome,onClose,onSaved}:{shared:Shared;commitment:Commitment|null;allowIncome:boolean;onClose:()=>void;onSaved:(saved:Commitment)=>void}){
  const {householdId,categories}=shared,{money}=usePrivateMoney();
  const initial={kind:(commitment?.kind??"payable") as CommitmentKind,description:commitment?.description??"",amount:commitment?plain(commitment.amountCents):"",dueDate:commitment?.dueDate??todaySaoPaulo(),categoryId:commitment?.categoryId?String(commitment.categoryId):""};
  const [form,setForm]=useState(initial),[errors,setErrors]=useState<Record<string,string>>({}),[error,setError]=useState(""),[busy,setBusy]=useState(false);
  const titleId=useId(),ids={description:useId(),amount:useId(),due:useId(),category:useId()},pending=useRef(false),active=useRef(true);
  useEffect(()=>{active.current=true;return()=>{active.current=false;};},[]);
  const options=categories.filter(c=>c.kind===(form.kind==="payable"?"expense":"income")),amountCents=parseMoneyInput(form.amount);
  const set=(patch:Partial<typeof form>)=>{setForm(current=>({...current,...patch}));setErrors({});setError("");};
  async function submit(event:FormEvent){
    event.preventDefault();if(pending.current)return;
    const next:Record<string,string>={};
    if(!form.description.trim())next.description="Informe a descrição.";
    if(!amountCents)next.amount="Informe um valor entre R$ 0,01 e R$ 999.999.999,99.";
    else if(commitment&&amountCents<commitment.settledCents)next.amount=`O valor não pode ser menor que o já ${settledLabel(commitment.kind).toLowerCase()} (${money(commitment.settledCents)}).`;
    if(!/^\d{4}-\d{2}-\d{2}$/.test(form.dueDate))next.due="Informe o vencimento.";
    if(form.kind==="receivable"&&!allowIncome)next.kind="Entradas não estão habilitadas para esta família.";
    if(Object.keys(next).length){setErrors(next);const first=next.description?ids.description:next.amount?ids.amount:ids.due;document.getElementById(first)?.focus();return;}
    pending.current=true;setBusy(true);setError("");
    const categoryId=form.categoryId?Number(form.categoryId):null;
    const body=commitment?{id:commitment.id,description:form.description,amountCents,dueDate:form.dueDate,categoryId}:{kind:form.kind,description:form.description,amountCents,dueDate:form.dueDate,categoryId};
    try{
      const result=await request(householdId,commitment?"PATCH":"POST","/api/commitments",body);
      if(!active.current)return;
      const saved=(result.payload as {commitment?:unknown}|null)?.commitment;
      if(!result.ok||!isCommitment(saved,householdId)){setError(typeof result.error==="string"?result.error:"Não foi possível salvar a conta.");return;}
      onSaved(saved);
    }catch{if(active.current)setError(CONNECTION);}
    finally{pending.current=false;if(active.current)setBusy(false);}
  }
  return createPortal(<DialogFrame titleId={titleId} title={commitment?"Editar conta":form.kind==="payable"?"Nova conta a pagar":"Nova conta a receber"} description="Vencimento e valor total" className="commitments-dialog commitments-editor financial-editor-modal" onClose={onClose} protectChanges busy={busy}>
    <BudgetDialogSupport titleId={titleId}/>
    <form className="commitments-form" aria-busy={busy} onSubmit={event=>void submit(event)} noValidate>
      {error&&<p className="commitments-inline-error" role="alert">{error}</p>}
      {commitment?<p className="commitments-fixed-kind"><Icon name={commitment.kind==="payable"?"arrowUp":"arrowDown"} size={18}/>{kindLabel(commitment.kind)} · o tipo não muda na edição.</p>
      :<fieldset className="commitments-kind-picker"><legend>Tipo</legend>
        <label><input type="radio" name={`${titleId}-kind`} checked={form.kind==="payable"} disabled={busy} onChange={()=>set({kind:"payable",categoryId:""})}/>A pagar</label>
        <label className={!allowIncome?"commitments-disabled":undefined}><input type="radio" name={`${titleId}-kind`} checked={form.kind==="receivable"} disabled={busy||!allowIncome} onChange={()=>set({kind:"receivable",categoryId:""})}/>A receber</label>
        {!allowIncome&&<small>Contas a receber exigem entradas habilitadas para esta família.</small>}
        {errors.kind&&<small className="financial-field-error" role="alert">{errors.kind}</small>}
      </fieldset>}
      <label htmlFor={ids.description}>Descrição<input id={ids.description} maxLength={MAX_DESCRIPTION_LENGTH} disabled={busy} placeholder="Ex.: Aluguel de novembro" value={form.description} aria-invalid={Boolean(errors.description)} aria-describedby={errors.description?`${ids.description}-e`:undefined} onChange={e=>set({description:e.target.value})}/><FieldError id={`${ids.description}-e`} message={errors.description??""}/></label>
      <label htmlFor={ids.amount}>Valor total (R$)<FinancialMoneyInput id={ids.amount} inputMode="decimal" maxLength={16} placeholder="0,00" disabled={busy} value={form.amount} aria-invalid={Boolean(errors.amount)} aria-describedby={errors.amount?`${ids.amount}-e`:undefined} onChange={e=>set({amount:e.target.value})}/><FieldError id={`${ids.amount}-e`} message={errors.amount??""}/></label>
      {commitment&&commitment.settledCents>0&&<p className="commitments-hint">Já {settledLabel(commitment.kind).toLowerCase()}: {money(commitment.settledCents)}. O total não pode ficar abaixo disso.</p>}
      <label htmlFor={ids.due}>Vencimento<FinancialDateInput id={ids.due} type="date" min="2000-01-01" max="2200-12-31" disabled={busy} value={form.dueDate} aria-invalid={Boolean(errors.due)} onChange={e=>set({dueDate:e.target.value})}/><FieldError id={`${ids.due}-e`} message={errors.due??""}/></label>
      <label htmlFor={ids.category}>Categoria<FinancialSelect id={ids.category} label="Categoria da conta" categoryOptions={{categories,kind:form.kind==="payable"?"expense":"income"}} disabled={busy} value={form.categoryId} onChange={e=>set({categoryId:e.target.value})}><option value="">Sem categoria</option>{options.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</FinancialSelect></label>
      {form.kind==="receivable"&&!form.categoryId&&<p className="commitments-hint">Sem categoria, ela será escolhida ao registrar o recebimento.</p>}
      <p className="commitments-hint">Sem juros ou multa automáticos. Mudar o vencimento não desfaz pagamentos já feitos. Cadastrar a conta não cria lançamentos.</p>
      <div className="commitments-actions"><button className="secondary" type="button" disabled={busy} onClick={event=>event.currentTarget.closest("[role=dialog]")?.querySelector<HTMLButtonElement>(".dialog-heading button")?.click()}>Cancelar</button><button className="primary" type="submit" disabled={busy}>{busy?"Salvando…":commitment?"Salvar alterações":"Cadastrar"}</button></div>
    </form>
  </DialogFrame>,document.body);
}

/* ---------- Settlement ---------- */

type Phase="editing"|"sending"|"uncertain"|"recover"|"verifying"|"notFound"|"locked";
function SettlementDialog({shared,commitment:c,today,pendingApi,onClose,onStale,onVerify,onSettled}:{shared:Shared;commitment:Commitment;today:string;pendingApi:PendingApi;onClose:(uncertain:{months:string[]}|null)=>void;onStale:()=>void;onVerify:()=>Promise<{commitment:Commitment;settlements:Settlement[]}|null>;onSettled:(outcome:SettledOutcome)=>void}){
  const {householdId,payments,members,currentMember,categories}=shared,{money,spokenMoney}=usePrivateMoney();
  const payable=c.kind==="payable",verb=payable?"pagamento":"recebimento";
  // An unresolved operation for this commitment is always resumed with its own key and exact body.
  const [resumed]=useState(()=>pendingApi.get(c.id));
  const fromBody=(body:Record<string,unknown>)=>({amount:plain(Number(body.amountCents)),settledOn:String(body.settledOn),paymentMethod:typeof body.paymentMethod==="string"?body.paymentMethod:"",person:String(body.person??""),categoryId:body.categoryId!=null?String(body.categoryId):"",confirmed:true});
  const [form,setForm]=useState(()=>resumed?fromBody(resumed.body):{amount:plain(c.remainingCents),settledOn:today,paymentMethod:"",person:members.some(m=>m.name===currentMember)?currentMember:members[0]?.name??"",categoryId:"",confirmed:false});
  const [retrying,setRetrying]=useState(false),[phase,setPhase]=useState<Phase>(resumed?"recover":"editing"),[message,setMessage]=useState(resumed?`Este ${verb} foi enviado, mas ainda não temos a confirmação do servidor. Verifique o resultado ou reenvie com a mesma identificação, que evita duplicidade.`:""),[errors,setErrors]=useState<Record<string,string>>({});
  // One key per logical settlement attempt; reused by every retry. Never regenerated on timeout.
  const key=useRef(resumed?.key??newIdempotencyKey()),lastBody=useRef<Record<string,unknown>|null>(resumed?.body??null),pending=useRef(false),active=useRef(true),titleId=useId();
  const ids={amount:useId(),date:useId(),payment:useId(),person:useId(),category:useId(),confirm:useId()};
  useEffect(()=>{active.current=true;return()=>{active.current=false;};},[]);
  const amountCents=parseMoneyInput(form.amount),needsCategory=c.categoryId===null||Boolean(resumed?.body.categoryId),options=categories.filter(x=>x.kind===(payable?"expense":"income"));
  // While an operation is unresolved, its own amount is what matters (the balance may already include it).
  const preview=phase==="editing"?settlementPreview(c.remainingCents,amountCents):amountCents?{valid:true as const,amountCents,afterCents:Math.max(0,c.remainingCents-amountCents),full:false}:settlementPreview(c.remainingCents,amountCents);
  const locked=phase!=="editing",busy=phase==="sending"||phase==="verifying",unresolved=phase==="uncertain"||phase==="recover"||phase==="notFound";
  const set=(patch:Partial<typeof form>)=>{if(locked)return;setForm(current=>({...current,...patch}));setErrors({});setMessage("");};
  const months=(body:Record<string,unknown>)=>payable?[String(body.settledOn).slice(0,7)]:[];
  async function send(body:Record<string,unknown>){
    if(pending.current)return;
    // Resending an operation that already had an unknown outcome: an earlier request with this key may still arrive.
    const wasPending=phase!=="editing"||Boolean(pendingApi.get(c.id)),previous=pendingApi.get(c.id);
    pending.current=true;setPhase("sending");setMessage("");lastBody.current=body;if(phase==="editing")setRetrying(false);
    const outcome=await submitSettlement(fetch,householdId,body,c);
    pending.current=false;if(!active.current)return;
    if(resolvesPending(outcome,wasPending))pendingApi.clear(c.id);
    if(outcome.kind==="confirmed"||outcome.kind==="replayed"){onSettled({...outcome,replayed:outcome.kind==="replayed"});return;}
    if(outcome.kind==="uncertain"){
      pendingApi.set({commitmentId:c.id,kind:c.kind,key:String(body.idempotencyKey),body,createdAt:previous?.createdAt??new Date().toISOString()});
      setPhase("uncertain");setMessage(outcome.message);return;
    }
    if(outcome.kind!=="rejected")return;
    if(wasPending){
      onStale();
      if(outcome.status===404){setPhase("locked");setMessage(`Esta conta não existe mais, então o ${verb} pendente não poderá ser registrado.`);return;}
      // Not proof that the original will never be recorded: keep the same key and body until it is resolved.
      setPhase("recover");setMessage(`${outcome.message} O ${verb} enviado antes ainda pode ser processado, por isso continua pendente. Verifique novamente ou reenvie com a mesma identificação.`);return;
    }
    // First and only request with this key was definitively refused: nothing was or will be written with it.
    if(outcome.keyConflict){setPhase("locked");setMessage(`Uma tentativa anterior deste ${verb} já foi registrada. Feche e confira os detalhes atualizados antes de registrar outro.`);onStale();return;}
    setPhase("editing");setMessage(outcome.message);setForm(current=>({...current,confirmed:false}));
    // Balance, status or ownership changed on the server: show its current values, never a local guess.
    if(outcome.status===409||outcome.status===404)onStale();
  }
  /** Asks the server whether this key was recorded. Absence is NOT proof: the original may still be in transit. */
  async function verify(){
    if(pending.current||!lastBody.current)return;
    pending.current=true;setPhase("verifying");setMessage("");
    const history=await onVerify();
    pending.current=false;if(!active.current)return;
    if(!history){setPhase("recover");setMessage("Não foi possível consultar o servidor agora. Tente verificar novamente; nada foi alterado.");return;}
    const found=findSettlementByKey(history.settlements,key.current);
    if(found){pendingApi.clear(c.id);onSettled({settlement:found,commitment:history.commitment,affectedMonths:months(lastBody.current),replayed:true});return;}
    setPhase("notFound");setMessage(`Ainda não encontramos este ${verb} no servidor. Ele pode estar sendo processado. Verifique de novo em instantes ou reenvie com a mesma identificação: o reenvio nunca cria um segundo ${verb}.`);
  }
  // After an unknown outcome the settlement may exist: refresh everything that could depend on it.
  const close=()=>{if(busy)return;const body=lastBody.current;onClose(unresolved&&body?{months:months(body)}:phase==="locked"&&body?{months:months(body)}:null);};
  function submit(event:FormEvent){
    event.preventDefault();
    if(unresolved&&lastBody.current){setRetrying(true);void send(lastBody.current);return;}
    if(locked)return;
    const next:Record<string,string>={};
    if(!preview.valid)next.amount=preview.reason==="exceeds"?`O valor passa do restante (${money(c.remainingCents)}).`:"Informe um valor entre R$ 0,01 e o restante.";
    if(!/^\d{4}-\d{2}-\d{2}$/.test(form.settledOn))next.date="Informe a data efetiva.";else if(form.settledOn>today)next.date="A data efetiva não pode ser futura.";
    if(payable&&!form.paymentMethod)next.payment="Selecione a forma de pagamento.";
    if(!form.person)next.person="Selecione o integrante.";
    if(!payable&&c.categoryId===null&&!form.categoryId)next.category="Selecione a categoria de entrada.";
    if(!form.confirmed)next.confirm=`Confirme que este ${verb} não poderá ser desfeito.`;
    if(Object.keys(next).length){setErrors(next);const first=next.amount?ids.amount:next.date?ids.date:next.payment?ids.payment:next.person?ids.person:next.category?ids.category:ids.confirm;const target=document.getElementById(first);(target?.closest("label")?.querySelector<HTMLElement>(".financial-select-trigger")??target)?.focus();return;}
    void send({commitmentId:c.id,idempotencyKey:key.current,amountCents,settledOn:form.settledOn,person:form.person,...(payable?{paymentMethod:form.paymentMethod}:{}),...(c.categoryId===null&&form.categoryId?{categoryId:Number(form.categoryId)}:{})});
  }
  const entryLabel=payable?"despesa":"receita";
  return createPortal(<DialogFrame titleId={titleId} title={unresolved||phase==="verifying"?`${payable?"Pagamento":"Recebimento"} sem confirmação`:payable?"Registrar pagamento":"Registrar recebimento"} description={c.description} className="commitments-dialog commitments-settle financial-editor-modal" onClose={close} busy={busy} protectChanges={phase==="editing"}>
    <BudgetDialogSupport titleId={titleId}/>
    <form className="commitments-form" aria-busy={busy} onSubmit={submit} noValidate>
      <p className="commitments-settle-context" aria-label={`Restante: ${spokenMoney(c.remainingCents)}, vence em ${longDate(c.dueDate)}.`}><span aria-hidden="true">Restante: <b>{money(c.remainingCents)}</b> · vence em {longDate(c.dueDate)}.</span> Pode ser parcial; cada {verb} vira uma {entryLabel} no Extrato.</p>
      {message&&<div className={`commitments-settle-message${unresolved||phase==="locked"?" commitments-settle-uncertain":""}`} role="alert"><Icon name="alert" size={18}/><p>{message}</p></div>}
      <label htmlFor={ids.amount}>Valor (R$)<FinancialMoneyInput id={ids.amount} inputMode="decimal" maxLength={16} disabled={locked} value={form.amount} aria-invalid={Boolean(errors.amount)} aria-describedby={errors.amount?`${ids.amount}-e`:undefined} onChange={e=>set({amount:e.target.value})}/><FieldError id={`${ids.amount}-e`} message={errors.amount??""}/></label>
      {!locked&&<button type="button" className="commitments-fill" disabled={preview.valid&&preview.full} onClick={()=>set({amount:plain(c.remainingCents)})}>Quitar o restante ({money(c.remainingCents)})</button>}
      <label htmlFor={ids.date}>Data efetiva<FinancialDateInput id={ids.date} type="date" min="2000-01-01" max={today} disabled={locked} value={form.settledOn} aria-invalid={Boolean(errors.date)} aria-describedby={errors.date?`${ids.date}-e`:undefined} onChange={e=>set({settledOn:e.target.value})}/><FieldError id={`${ids.date}-e`} message={errors.date??""}/></label>
      {payable&&<label htmlFor={ids.payment}>Forma de pagamento<FinancialSelect id={ids.payment} label="Forma de pagamento" disabled={locked} value={form.paymentMethod} aria-invalid={Boolean(errors.payment)} onChange={e=>set({paymentMethod:e.target.value})}><option value="">Selecione</option>{payments.map(p=><option key={p.key} value={p.key}>{p.name}</option>)}</FinancialSelect><FieldError id={`${ids.payment}-e`} message={errors.payment??""}/></label>}
      <label htmlFor={ids.person}>Quem {payable?"pagou":"recebeu"}?<FinancialSelect id={ids.person} label="Integrante" disabled={locked} value={form.person} onChange={e=>set({person:e.target.value})}>{members.map(m=><option key={m.id} value={m.name}>{m.name}</option>)}</FinancialSelect><FieldError id={`${ids.person}-e`} message={errors.person??""}/></label>
      {needsCategory&&<label htmlFor={ids.category}>Categoria{payable?" (opcional)":""}<FinancialSelect id={ids.category} label="Categoria do lançamento" categoryOptions={{categories,kind:payable?"expense":"income"}} disabled={locked} value={form.categoryId} onChange={e=>set({categoryId:e.target.value})}><option value="">{payable?"Sem categoria":"Selecione"}</option>{options.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</FinancialSelect><FieldError id={`${ids.category}-e`} message={errors.category??""}/></label>}
      {!unresolved&&phase!=="verifying"&&<section className="commitments-preview" aria-live="polite" aria-label="Prévia da baixa">
        {preview.valid?<><p><span>Será contabilizado</span><b>{money(preview.amountCents)}</b></p><p><span>Como</span><b>{payable?"Despesa":"Receita"} em {shortDate(form.settledOn||today)}</b></p><p><span>Restará</span><b>{money(preview.afterCents)}</b></p>{preview.full&&<small>A conta ficará quitada.</small>}</>:<p><span>Informe um valor até {money(c.remainingCents)}.</span></p>}
      </section>}
      {phase==="editing"&&<><div className="commitments-irreversible"><Icon name="lock" size={18}/><p>Um {verb} confirmado não poderá ser editado nem desfeito nesta versão.</p></div>
      <label className="commitments-confirm-check" htmlFor={ids.confirm}><input id={ids.confirm} type="checkbox" checked={form.confirmed} aria-invalid={Boolean(errors.confirm)} aria-describedby={errors.confirm?`${ids.confirm}-e`:undefined} onChange={e=>set({confirmed:e.target.checked})}/><span>Confirmo os dados e entendo que este {verb} não poderá ser desfeito.</span></label>
      <FieldError id={`${ids.confirm}-e`} message={errors.confirm??""}/></>}
      {(unresolved||phase==="verifying")&&<p className="commitments-hint">A mesma identificação garante que este {verb} será registrado no máximo uma vez, mesmo que seja enviado de novo.</p>}
      {unresolved||phase==="verifying"||(phase==="sending"&&retrying)?<div className="commitments-actions commitments-actions-stack">
        <button className="primary" type="button" disabled={busy} onClick={()=>void verify()}>{phase==="verifying"?"Verificando…":phase==="notFound"?"Verificar novamente":"Verificar no servidor"}</button>
        <button className="secondary" type="submit" disabled={busy}>{phase==="sending"?"Enviando…":"Enviar com a mesma identificação"}</button>
        <button className="commitments-link" type="button" disabled={busy} onClick={event=>event.currentTarget.closest("[role=dialog]")?.querySelector<HTMLButtonElement>(".dialog-heading button")?.click()}>Fechar e conferir depois</button>
      </div>:<div className="commitments-actions">
        <button className="secondary" type="button" disabled={busy} onClick={event=>event.currentTarget.closest("[role=dialog]")?.querySelector<HTMLButtonElement>(".dialog-heading button")?.click()}>{phase==="locked"?"Fechar e conferir":"Cancelar"}</button>
        {phase!=="locked"&&<button className="primary" type="submit" disabled={busy}>{phase==="sending"?"Enviando…":payable?"Registrar pagamento":"Registrar recebimento"}</button>}
      </div>}
    </form>
  </DialogFrame>,document.body);
}

/* ---------- Reversal ---------- */

const MONTHS_LONG=["janeiro","fevereiro","março","abril","maio","junho","julho","agosto","setembro","outubro","novembro","dezembro"];
const competenceLabel=(date:string)=>`${MONTHS_LONG[Number(date.slice(5,7))-1]} de ${date.slice(0,4)}`;
type ReversalPhase="editing"|"sending"|"uncertain"|"recover"|"verifying"|"notFound"|"locked";
function ReversalDialog({shared,commitment:c,settlement:s,reversalApi,onClose,onStale,onVerify,onReversed}:{shared:Shared;commitment:Commitment;settlement:Settlement;reversalApi:ReversalApi;onClose:(uncertain:{months:string[]}|null)=>void;onStale:()=>void;onVerify:()=>Promise<{commitment:Commitment;settlements:Settlement[]}|null>;onReversed:(outcome:ReversedOutcome)=>void}){
  const {householdId,payments}=shared,{money,spokenMoney}=usePrivateMoney();
  const payable=s.kind==="payable",name=payable?"pagamento":"recebimento",total=payable?"pago":"recebido";
  // An unresolved reversal of this settlement is always resumed with its own key. The justification is kept only in
  // memory: after a reload it must be typed again (retype) before resending with the same key.
  const [resumed]=useState(()=>reversalApi.get(s.id));
  const [retype,setRetype]=useState(Boolean(resumed&&resumed.reason===undefined));
  const [reason,setReason]=useState(resumed?.reason??""),[confirmed,setConfirmed]=useState(false),[errors,setErrors]=useState<Record<string,string>>({});
  const [phase,setPhase]=useState<ReversalPhase>(resumed?"recover":"editing"),[retrying,setRetrying]=useState(false);
  const [message,setMessage]=useState(resumed?`Este estorno foi enviado, mas ainda não temos a confirmação do servidor. Verifique o resultado ou reenvie com a mesma identificação, que evita duplicidade.`:"");
  // One key per reversal intent; reused by every retry. Never regenerated on timeout.
  const key=useRef(resumed?.key??newReversalKey()),lastBody=useRef<Record<string,unknown>|null>(resumed?pendingReversalBody(resumed):null),pending=useRef(false),active=useRef(true),titleId=useId();
  const ids={reason:useId(),confirm:useId(),count:useId()};
  useEffect(()=>{active.current=true;return()=>{active.current=false;};},[]);
  const locked=phase!=="editing",busy=phase==="sending"||phase==="verifying",unresolved=phase==="uncertain"||phase==="recover"||phase==="notFound";
  const months=payable?[s.entry.occurredAt.slice(0,7)]:[],payment=payments.find(p=>p.key===s.entry.paymentMethod)?.name??s.entry.paymentMethod;
  async function send(body:Record<string,unknown>){
    if(pending.current)return;
    const wasPending=phase!=="editing"||Boolean(reversalApi.get(s.id)),previous=reversalApi.get(s.id);
    pending.current=true;setPhase("sending");setMessage("");lastBody.current=body;if(phase==="editing")setRetrying(false);
    const outcome=await submitReversal(fetch,householdId,body,s);
    pending.current=false;if(!active.current)return;
    if(reversalResolvesPending(outcome,wasPending))reversalApi.clear(s.id);
    if(outcome.kind==="confirmed"||outcome.kind==="replayed"){onReversed(outcome);return;}
    if(outcome.kind==="uncertain"){
      reversalApi.set({settlementId:s.id,commitmentId:s.commitmentId,key:String(body.idempotencyKey),reason:String(body.reason),createdAt:previous?.createdAt??new Date().toISOString()});setRetype(false);
      setPhase("uncertain");setMessage(outcome.message);return;
    }
    if(outcome.kind!=="rejected")return;
    onStale();
    if(outcome.alreadyReversed){setPhase("locked");setMessage(`Este ${name} já foi estornado. Feche para ver o histórico atualizado.`);return;}
    if(wasPending){
      if(outcome.status===404){setPhase("locked");setMessage(`Esta baixa não foi encontrada, então o estorno pendente não poderá ser registrado.`);return;}
      // Same key already recorded with another justification (typed again after a reload): the original exists.
      if(outcome.keyConflict){void verify();return;}
      // Not proof that the original will never be recorded: keep the same key and justification until resolved.
      setPhase("recover");setMessage(`${outcome.message} O estorno enviado antes ainda pode ser processado, por isso continua pendente. Verifique novamente ou reenvie com a mesma identificação.`);return;
    }
    // First and only request with this key was definitively refused: nothing was or will be written with it.
    if(outcome.keyConflict){setPhase("locked");setMessage("Esta identificação já foi usada em outro estorno. Feche e confira o histórico atualizado.");return;}
    setPhase("editing");setMessage(outcome.message);setConfirmed(false);
  }
  /** Looks for this settlement's reversal in the history. Absence is NOT proof: the original may still be in transit. */
  async function verify(){
    if(pending.current)return;
    pending.current=true;setPhase("verifying");setMessage("");
    const history=await onVerify();
    pending.current=false;if(!active.current)return;
    if(!history){setPhase("recover");setMessage("Não foi possível consultar o servidor agora. Tente verificar novamente; nada foi alterado.");return;}
    const found=history.settlements.find(x=>x.id===s.id);
    if(found?.reversal){reversalApi.clear(s.id);onReversed({kind:"replayed",reversal:found.reversal,settlement:found,commitment:history.commitment,affectedMonths:months});return;}
    setPhase("notFound");setMessage(`Ainda não encontramos este estorno no servidor. Ele pode estar sendo processado. Verifique de novo em instantes ou reenvie com a mesma identificação: o reenvio nunca cria um segundo estorno.`);
  }
  // After an unknown outcome the reversal may exist: refresh everything that could depend on it.
  const close=()=>{if(busy)return;onClose(unresolved||(phase==="locked"&&lastBody.current)?{months}:null);};
  function submit(event:FormEvent){
    event.preventDefault();
    if(unresolved&&retype&&!lastBody.current){
      const reasonError=reversalReasonError(reason);
      if(reasonError){setErrors({reason:reasonError});document.getElementById(ids.reason)?.focus();return;}
      setRetrying(true);void send({settlementId:s.id,idempotencyKey:key.current,reason:normalizeReversalReason(reason)});return;
    }
    if(unresolved&&lastBody.current){setRetrying(true);void send(lastBody.current);return;}
    if(locked)return;
    const next:Record<string,string>={},reasonError=reversalReasonError(reason);
    if(reasonError)next.reason=reasonError;
    if(!confirmed)next.confirm=`Confirme o estorno deste ${name}.`;
    if(Object.keys(next).length){setErrors(next);document.getElementById(next.reason?ids.reason:ids.confirm)?.focus();return;}
    void send({settlementId:s.id,idempotencyKey:key.current,reason:normalizeReversalReason(reason)});
  }
  return createPortal(<DialogFrame titleId={titleId} title={unresolved||phase==="verifying"?"Estorno sem confirmação":`Estornar ${name}`} description={c.description} className="commitments-dialog commitments-reversal financial-editor-modal" onClose={close} busy={busy} protectChanges={phase==="editing"}>
    <BudgetDialogSupport titleId={titleId}/>
    <form className="commitments-form" aria-busy={busy} onSubmit={submit} noValidate>
      <dl className="commitments-lines commitments-reversal-summary" aria-label={`${payable?"Pagamento":"Recebimento"} de ${spokenMoney(s.amountCents)} em ${longDate(s.settledOn)} da conta ${c.description}.`}>
        <div><dt>Conta</dt><dd>{c.description}</dd></div>
        <div><dt>Tipo</dt><dd>{payable?"Pagamento":"Recebimento"}</dd></div>
        <div className="commitments-line-strong"><dt>Valor original</dt><dd>{money(s.amountCents)}</dd></div>
        <div><dt>Data efetiva</dt><dd>{longDate(s.settledOn)}</dd></div>
        <div><dt>Registro</dt><dd>{[payment,s.entry.person,`${s.entry.type==="expense"?"Despesa":"Receita"} nº ${s.entry.id}`].filter(Boolean).join(" · ")}</dd></div>
      </dl>
      <div className="commitments-reversal-effect"><Icon name="retry" size={18}/><p>Este estorno anulará o efeito financeiro deste {name} na competência original ({competenceLabel(s.entry.occurredAt)}). A baixa continuará registrada no histórico, junto com a justificativa do estorno, e o valor voltará a ficar pendente na conta. Não é uma exclusão.</p></div>
      {message&&<div className={`commitments-settle-message${unresolved||phase==="locked"?" commitments-settle-uncertain":""}`} role="alert"><Icon name="alert" size={18}/><p>{message}</p></div>}
      <label htmlFor={ids.reason}>Justificativa<textarea id={ids.reason} className="commitments-reason" rows={3} maxLength={REVERSAL_REASON_MAX} disabled={locked&&!(retype&&unresolved&&!lastBody.current)} value={reason} placeholder={`Ex.: ${payable?"pagamento lançado em duplicidade":"recebimento não ocorreu"}`} aria-invalid={Boolean(errors.reason)} aria-describedby={`${ids.count}${errors.reason?` ${ids.reason}-e`:""}`} onChange={e=>{setReason(e.target.value);setErrors({});setMessage(phase==="editing"?"":message);}}/>
        <small id={ids.count} className="commitments-reason-count">{normalizeReversalReason(reason).length}/{REVERSAL_REASON_MAX}</small>
        <FieldError id={`${ids.reason}-e`} message={errors.reason??""}/></label>
      {phase==="editing"&&<><label className="commitments-confirm-check" htmlFor={ids.confirm}><input id={ids.confirm} type="checkbox" checked={confirmed} aria-invalid={Boolean(errors.confirm)} aria-describedby={errors.confirm?`${ids.confirm}-e`:undefined} onChange={e=>{setConfirmed(e.target.checked);setErrors({});}}/><span>Confirmo o estorno deste {name}. O valor deixará de compor o total {total}.</span></label>
      <FieldError id={`${ids.confirm}-e`} message={errors.confirm??""}/></>}
      {retype&&unresolved&&!lastBody.current&&<p className="commitments-hint">Por privacidade, a justificativa não fica salva neste navegador. Para reenviar, digite-a novamente. Verificar no servidor não exige a justificativa.</p>}
      {(unresolved||phase==="verifying")&&<p className="commitments-hint">A mesma identificação garante que este estorno será registrado no máximo uma vez, mesmo que seja enviado de novo.</p>}
      {unresolved||phase==="verifying"||(phase==="sending"&&retrying)?<div className="commitments-actions commitments-actions-stack">
        <button className="primary" type="button" disabled={busy} onClick={()=>void verify()}>{phase==="verifying"?"Verificando…":phase==="notFound"?"Verificar novamente":"Verificar no servidor"}</button>
        <button className="secondary" type="submit" disabled={busy}>{phase==="sending"?"Enviando…":"Enviar com a mesma identificação"}</button>
        <button className="commitments-link" type="button" disabled={busy} onClick={event=>event.currentTarget.closest("[role=dialog]")?.querySelector<HTMLButtonElement>(".dialog-heading button")?.click()}>Fechar e conferir depois</button>
      </div>:<div className="commitments-actions">
        <button className="secondary" type="button" disabled={busy} onClick={event=>event.currentTarget.closest("[role=dialog]")?.querySelector<HTMLButtonElement>(".dialog-heading button")?.click()}>{phase==="locked"?"Fechar":"Cancelar"}</button>
        {phase!=="locked"&&<button className="danger-button" type="submit" disabled={busy}>{phase==="sending"?"Estornando…":`Estornar ${name}`}</button>}
      </div>}
    </form>
  </DialogFrame>,document.body);
}
