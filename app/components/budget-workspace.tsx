"use client";

import "./budget-workspace.css";

import {useCallback,useEffect,useId,useRef,useState,type FormEvent} from "react";
import {createPortal} from "react-dom";
import {budgetChoices,budgetView,isBudgetResponse,type MonthlyBudget} from "../lib/budget-presentation";
import {formatMoney,type Category} from "../lib/finance-ui";
import {resolveCategoryAppearance} from "../lib/category-appearance";
import {parseMoneyInput} from "../lib/validation";
import {CategoryIcon} from "./category-icon";
import {FinancialMoneyInput,FinancialSelect} from "./financial-fields";
import {usePrivateMoney} from "./mobile-value-privacy";
import {FeedbackForm} from "./mobile-feedback";
import {DialogFrame} from "./ui";
import {Icon} from "./icons";
import {BudgetAlertPanel,type BudgetAlertHandle} from "./budget-alert-panel";

type Props={householdId:string;month:string;monthLabel:string;categories:Category[];onOpenMonth:()=>void;onBack:()=>void};
type Write=(method:"POST"|"PATCH"|"DELETE",body:Record<string,unknown>)=>Promise<string|null>;

export function BudgetCard({budget,onEdit,hidden=false}:{budget:MonthlyBudget;onEdit:()=>void;hidden?:boolean}) {
  const descriptionId=useId();
  const view=budgetView(budget,hidden),general=budget.categoryId===null;
  const resolved=resolveCategoryAppearance(budget);
  const category:Category|undefined=general?undefined:{id:budget.categoryId!,kind:"expense",name:budget.categoryName??"Categoria",iconKey:resolved.iconKey,colorKey:resolved.colorKey};
  const color=resolveCategoryAppearance(category).color;
  return <button type="button" className={`budget-card${general?" budget-general":""} budget-${view.state}`} onClick={onEdit} aria-label={`Editar limite: ${general?"orçamento geral":category!.name}`} aria-describedby={descriptionId}>
    <span id={descriptionId} className="sr-only">{hidden?"Valores e consumo ocultos.":`Utilizado ${view.used} de ${view.limit}. ${view.percent}. ${view.status}. ${budget.remainingCents<0?"Excedido em":"Restante"} ${view.remaining}.`}</span>
    <span className="budget-card-heading">{!general&&<CategoryIcon category={category} size={36}/>}<strong>{general?"ORÇAMENTO DO MÊS":category!.name}</strong><Icon name="edit" size={18}/></span>
    <span className="budget-values"><b>{view.used}</b><span>{general?" / ":" de "}{view.limit}</span><strong className="budget-percent">{hidden?"•••":view.percent}</strong></span>
    <span className="budget-progress" aria-hidden="true"><span style={{width:`${view.width}%`,background:general?undefined:color}}/></span>
    <span className="budget-card-foot"><span>{hidden?"Valores ocultos":`${view.percent} utilizado · ${budget.remainingCents<0?"excedido em":"restam"} ${view.remaining}`}</span><span className="budget-status">{view.state!=="normal"&&<Icon name="alert" size={15}/>} {view.status}</span></span>
  </button>;
}

export function BudgetDialogSupport({titleId}:{titleId:string}) {
  useEffect(()=>{
    const previousFocus=document.activeElement instanceof HTMLElement?document.activeElement:null;
    const dialog=document.getElementById(titleId)?.closest<HTMLElement>("[role=dialog]"),backdrop=dialog?.closest(".modal-backdrop"),overflow=document.body.style.overflow;
    const background=[...document.body.children].filter((node):node is HTMLElement=>node instanceof HTMLElement&&node!==backdrop).map(node=>({node,inert:node.inert}));
    background.forEach(({node})=>{node.inert=true;});document.body.style.overflow="hidden";
    const resize=()=>dialog?.style.setProperty("--budget-dialog-height",`${window.visualViewport?.height??innerHeight}px`);
    const focus=(event:FocusEvent)=>{if(event.target instanceof HTMLElement&&event.target.matches("input,select"))requestAnimationFrame(()=>(event.target as HTMLElement).scrollIntoView({block:"nearest"}));};
    resize();window.visualViewport?.addEventListener("resize",resize);dialog?.addEventListener("focusin",focus);
    return()=>{background.forEach(({node,inert})=>{node.inert=inert;});document.body.style.overflow=overflow;window.visualViewport?.removeEventListener("resize",resize);dialog?.removeEventListener("focusin",focus);requestAnimationFrame(()=>{if(previousFocus?.isConnected&&previousFocus.getClientRects().length)previousFocus.focus({preventScroll:true});});};
  },[titleId]);
  return null;
}

/** Own the new limit's validation without changing the shared transaction-field mapper. */
function BudgetMoneyField({id,errorId,error,value,busy,onChange,onInvalid}:{id:string;errorId:string;error:string;value:string;busy:boolean;onChange:(value:string)=>void;onInvalid:()=>void}) {
  return <label htmlFor={id}>Limite mensal (R$)<FinancialMoneyInput id={id} required disabled={busy} inputMode="decimal" value={value} placeholder="0,00" maxLength={16} aria-invalid={Boolean(error)} aria-describedby={error?errorId:undefined} onInvalid={event=>{event.preventDefault();onInvalid();event.currentTarget.focus();}} onChange={e=>onChange(e.target.value)}/>{error&&<small id={errorId} className="financial-field-error" role="alert"><Icon name="alert" size={16}/>{error}</small>}</label>;
}

function BudgetScopeField({id,value,error,busy,categories,options,onChange}:{id:string;value:string;error:string;busy:boolean;categories:Category[];options:{value:string;label:string}[];onChange:(value:string)=>void}) {
  return <label htmlFor={id}>Categoria<FinancialSelect id={id} label="Categoria do limite" categoryOptions={{categories,kind:"expense"}} value={value} disabled={busy} aria-invalid={Boolean(error)} aria-describedby={error?`${id}-error`:undefined} onChange={e=>onChange(e.target.value)}><option value="">Selecionar categoria</option>{options.map(o=><option key={o.value} value={o.value}>{o.label}</option>)}</FinancialSelect>{error&&<small id={`${id}-error`} className="financial-field-error" role="alert"><Icon name="alert" size={16}/>{error}</small>}</label>;
}

function BudgetEditor({budget,initialCategory,categories,budgets,month,monthLabel,onClose,onWrite}:{budget:MonthlyBudget|null;initialCategory:string;categories:Category[];budgets:MonthlyBudget[];month:string;monthLabel:string;onClose:()=>void;onWrite:Write}) {
  const [categoryId,setCategoryId]=useState(budget?budget.categoryId===null?"general":String(budget.categoryId):initialCategory);
  const [amount,setAmount]=useState(budget?formatMoney(budget.limitCents).replace(/^R\$\s*/,""):"");
  const [error,setError]=useState(""),[amountError,setAmountError]=useState(""),[busy,setBusy]=useState(false),[deleting,setDeleting]=useState(false);
  const pending=useRef(false),titleId=useId(),errorId=useId(),amountId=useId(),categorySelectId=useId(),confirmRef=useRef<HTMLButtonElement>(null);
  const options=budgetChoices(categories,budgets),selected=categories.find(c=>String(c.id)===categoryId&&c.kind==="expense"),limitCents=parseMoneyInput(amount);
  const name=categoryId==="general"?"Orçamento geral":selected?.name??budget?.categoryName??"Selecionar categoria";
  const scopeError=/^(Escolha|Selecione uma categoria)/.test(error)?error:"";
  const dirty=amount!==(budget?formatMoney(budget.limitCents).replace(/^R\$\s*/,""):"")||categoryId!==(budget?budget.categoryId===null?"general":String(budget.categoryId):initialCategory);
  const closeEditor=()=>{if(busy)return;if(!window.matchMedia("(max-width:800px)").matches&&dirty&&!window.confirm("Descartar as alterações não salvas?"))return;onClose();};
  useEffect(()=>{if(deleting)confirmRef.current?.focus();},[deleting]);
  async function write(method:"POST"|"PATCH"|"DELETE") {
    if(pending.current)return;
    if(method!=="DELETE"&&(!limitCents||(!budget&&!options.some(o=>o.value===categoryId)))){
      setAmountError(!limitCents?"Informe um limite entre R$ 0,01 e R$ 999.999.999,99.":"");
      setError(!budget&&!options.some(o=>o.value===categoryId)?"Escolha o orçamento geral ou uma categoria de despesa disponível para este mês.":"");
      const field=document.getElementById(!limitCents?amountId:categorySelectId);
      const target=field?.closest("label")?.querySelector<HTMLElement>(".financial-select-trigger")??field;
      target?.focus();return;
    }
    pending.current=true;setBusy(true);setError("");setAmountError("");
    const body=method==="DELETE"?{id:budget!.id}:budget?{id:budget.id,limitCents}:{month,categoryId:categoryId==="general"?null:Number(categoryId),limitCents};
    try{const message=await onWrite(method,body);if(message)setError(message);else onClose();}
    catch{setError("Falha de conexão. Confira se a operação foi concluída antes de tentar novamente.");}
    finally{pending.current=false;setBusy(false);}
  }
  return createPortal(<DialogFrame titleId={titleId} title={budget?"Editar limite":"Novo limite"} description={monthLabel} className="budget-editor financial-editor-modal" onClose={closeEditor} protectChanges busy={busy}>
    <BudgetDialogSupport titleId={titleId}/>
    {deleting?<div className="budget-delete-confirm"><p>Excluir o limite de <strong>{name}</strong> de {monthLabel.toLowerCase()}?</p><p>As despesas continuam no Extrato. Outros meses não serão alterados.</p>{error&&<p role="alert" className="budget-error">{error}</p>}<div className="budget-editor-actions"><button type="button" className="secondary" disabled={busy} onClick={()=>{setDeleting(false);setError("");}}>Cancelar</button><button ref={confirmRef} type="button" className="danger-button" disabled={busy} onClick={()=>void write("DELETE")}>{busy?"Excluindo…":"Confirmar exclusão"}</button></div></div>:
    <FeedbackForm className="budget-form" aria-busy={busy} onSubmit={(event:FormEvent)=>{event.preventDefault();void write(budget?"PATCH":"POST");}}>
      {error&&!scopeError&&<p className="budget-error" role="alert">{error}</p>}
      {budget?<div className="budget-fixed-category"><CategoryIcon category={selected} size={38}/><div><strong>{name}</strong><p>Competência e categoria não mudam na edição.</p></div></div>:<BudgetScopeField id={categorySelectId} value={categoryId} error={scopeError} busy={busy} categories={categories} options={options} onChange={value=>{setCategoryId(value);setError("");}}/>}
      <BudgetMoneyField id={amountId} errorId={errorId} error={amountError} busy={busy} value={amount} onInvalid={()=>setAmountError("Informe um limite entre R$ 0,01 e R$ 999.999.999,99.")} onChange={value=>{setAmount(value);setAmountError("");}}/>
      <div className="budget-form-preview" aria-label="Prévia do limite"><CategoryIcon category={selected} size={36}/><div><strong>{name}</strong><span>{limitCents?formatMoney(limitCents):"Defina o limite mensal"} · {monthLabel}</span></div></div>
      <p className="budget-hint">O limite é orientativo e não bloqueia lançamentos. Ele vale somente para este mês.</p>
      <div className="budget-editor-actions"><button className="secondary" type="button" disabled={busy} onClick={event=>{const close=event.currentTarget.closest("[role=dialog]")?.querySelector<HTMLButtonElement>('.dialog-heading button');close?.click();}}>Cancelar</button><button className="primary" type="submit" disabled={busy}>{busy?"Salvando…":budget?"Salvar alterações":"Criar limite"}</button></div>
      {budget&&<button className="budget-delete-button" type="button" disabled={busy} onClick={()=>{setError("");setDeleting(true);}}><Icon name="trash" size={18}/>Excluir limite</button>}
    </FeedbackForm>}
  </DialogFrame>,document.body);
}

export function BudgetWorkspace({householdId,month,monthLabel,categories,onOpenMonth,onBack}:Props) {
  const {hidden}=usePrivateMoney();
  const [rows,setRows]=useState<MonthlyBudget[]|null>(null),[error,setError]=useState(""),[notice,setNotice]=useState(""),[editor,setEditor]=useState<{budget:MonthlyBudget|null;category:string}|null>(null);
  const [reload,setReload]=useState(0),active=useRef(true),reader=useRef<AbortController|null>(null),epoch=useRef(0);
  const alertPanel=useRef<BudgetAlertHandle>(null);
  const read=useCallback(async()=>{
    if(!active.current)return;
    const version=++epoch.current;reader.current?.abort();const controller=new AbortController();reader.current=controller;
    try{
      const response=await fetch(`/api/budgets?month=${encodeURIComponent(month)}`,{headers:{"x-household-id":householdId},cache:"no-store",signal:controller.signal});
      const payload=await response.json();if(!active.current||version!==epoch.current)return;
      if(!response.ok||!isBudgetResponse(payload,householdId,month))throw new Error(payload?.error??"Não foi possível consultar os limites.");
      alertPanel.current?.reconcile(payload.budgets);
      setRows(payload.budgets);setError("");
    }catch(cause){if(active.current&&version===epoch.current&&!(cause instanceof DOMException&&cause.name==="AbortError")){setRows(null);setError(cause instanceof Error?cause.message:"Não foi possível consultar os limites.");}}
  },[householdId,month]);
  useEffect(()=>{active.current=true;void Promise.resolve().then(read);return()=>{active.current=false;reader.current?.abort();};},[read,reload]);
  const onWrite:Write=async(method,body)=>{
    const response=await fetch(method==="DELETE"?`/api/budgets?id=${body.id}`:"/api/budgets",{method,headers:{"x-household-id":householdId,...(method!=="DELETE"?{"Content-Type":"application/json"}:{})},...(method!=="DELETE"?{body:JSON.stringify(body)}:{})});
    const payload=await response.json();if(!active.current)return null;
    if(!response.ok)return payload?.error??"Não foi possível salvar o limite.";
    setNotice(method==="DELETE"?"Limite excluído. As despesas foram preservadas.":method==="PATCH"?"Limite atualizado para este mês.":"Limite criado para este mês.");
    await read();
    if(method!=="DELETE")requestAnimationFrame(()=>{if(active.current)void alertPanel.current?.verify(false);});
    return null;
  };
  const general=rows?.find(b=>b.categoryId===null),categoryRows=rows?.filter(b=>b.categoryId!==null)??[],choices=budgetChoices(categories,rows??[]);
  return <section className="budget-workspace" aria-label="Metas e limites financeiros">
    <header className="budget-mobile-header"><button className="budget-back" type="button" onClick={onBack}><span aria-hidden="true">‹</span> Voltar</button><h1 tabIndex={-1}>Metas e limites</h1><p>Planeje o mês e acompanhe seu ritmo</p><button type="button" className="budget-month" onClick={onOpenMonth}><Icon name="calendar" size={19}/>{monthLabel}</button></header>
    {notice&&<p className="budget-notice" role="status"><Icon name="check" size={18}/>{notice}</p>}
    {error?<div className="budget-empty budget-error" role="alert"><Icon name="alert"/><h2>Não foi possível carregar os limites</h2><p>{error}</p><button className="secondary" type="button" onClick={()=>{setError("");setReload(n=>n+1);}}>Tentar novamente</button></div>:rows===null?<div className="budget-loading" role="status" aria-label="Carregando limites"><div/><div/><div/><span className="sr-only">Carregando limites…</span></div>:<>
      {general?<BudgetCard budget={general} hidden={hidden} onEdit={()=>setEditor({budget:general,category:"general"})}/>:<button type="button" className="budget-card budget-general budget-general-empty" onClick={()=>setEditor({budget:null,category:"general"})}><strong>ORÇAMENTO DO MÊS</strong><span>Nenhum orçamento geral definido para este mês.</span><b><Icon name="plus" size={18}/>Definir orçamento do mês</b></button>}
      <BudgetAlertPanel ref={alertPanel} householdId={householdId} month={month} budgets={rows} onRefresh={read}/>
      <div className="budget-section-heading"><h2>Categorias</h2></div>
      {categoryRows.length?<div className="budget-category-grid">{categoryRows.map(b=><BudgetCard key={b.id} budget={b} hidden={hidden} onEdit={()=>setEditor({budget:b,category:String(b.categoryId)})}/>)}</div>:<div className="budget-empty"><Icon name="categories" size={28}/><h3>Nenhum limite por categoria</h3><p>Defina quanto quer gastar por categoria e acompanhe o ritmo do mês.</p></div>}
      <button className="primary budget-create" type="button" disabled={!choices.length} onClick={()=>setEditor({budget:null,category:""})}><Icon name="plus" size={19}/>{choices.length?"Novo limite":"Todos os limites definidos"}</button>
      <p className="budget-hint">Os limites são orientativos. Os indicadores de 80%, 90% e 100% não bloqueiam lançamentos. O orçamento geral e os limites por categoria são independentes; seus consumos não são somados. Nenhum limite é criado automaticamente em outro mês.</p>
    </>}
    {editor&&rows&&<BudgetEditor budget={editor.budget} initialCategory={editor.category} categories={categories} budgets={rows} month={month} monthLabel={monthLabel} onClose={()=>setEditor(null)} onWrite={onWrite}/>}
  </section>;
}
