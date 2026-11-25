"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import {MobileMovementDetail,statementMovementForId,type StatementSelection} from "./mobile-movement-detail";
import { Icon } from "./icons";
import { usePrivateMoney } from "./mobile-value-privacy";
import { DialogFrame } from "./ui";
import {useMobileHistory,useMobileViewState} from "./mobile-history";
import { FilterChoices, MobileExpenseCard } from "./mobile-expenses";
import { CategoryIcon, categoryForMovement } from "./category-icon";
import { formatDate, type Category, type Expense, type Income, type Payment } from "../lib/finance-ui";
import {useHistoricalStatement} from "./use-historical-statement";
import {StatementPeriodPicker,statementPeriodLabel} from "./statement-period-picker";
import type {StatementPeriod} from "../lib/statement-query";
import type {StatementClient} from "../lib/statement-client";

export type StatementType = "all" | "expense" | "income";
type Movement = ({ type: "expense"; record: Expense } | { type: "income"; record: Income })&{competence?:string};
type Filters = { type: StatementType; query: string; category: string; payment: string };
export type StatementContext={query:string;category:string;payment:string;page:number;selection:StatementSelection|null;filtersOpen?:boolean;period?:StatementPeriod;categoryType?:"expense"|"income"|null};
export const initialStatementContext=(category="all",period?:StatementPeriod,categoryType?:"expense"|"income"|null):StatementContext=>({query:"",category,payment:"all",page:1,selection:null,filtersOpen:false,...(period?{period}:{}),...(categoryType?{categoryType}:{})});
type Props = {
  expenses: Expense[]; incomes: Income[]; allowIncome: boolean; type: StatementType;
  monthLabel: string; categories: Category[]; payments: Payment[];
  paymentName: (key: string | null) => string; onTypeChange: (type: StatementType) => void;
  onOpenMonth: () => void; onImport: () => void; onNewExpense: () => void;
  onEditExpense: (record: Expense) => void; onDeleteExpense: (id: number) => void;
  onEditIncome: (record: Income) => void; onDeleteIncome: (id: number) => void; deletingIncome?: boolean;
  initialCategory?: string; onReturnToReport?: () => void; householdId?:string;
  /** Desktop has no history store: the opening context (period of a report, category kind) seeds local state. */
  initialPeriod?: StatementPeriod; initialCategoryType?: "expense"|"income"|null; returnLabel?: string;
  historical?:{client:StatementClient;month:string;revision:unknown;navigation:number;onReadiness:(ready:boolean,revision:unknown)=>void};
};
const normalize = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR").trim();

/** Presentation only: the caller supplies the authorized family's already-loaded month. */
export function selectMobileStatement(expenses: Expense[], incomes: Income[], allowIncome: boolean, filters: Filters): Movement[] {
  const type = allowIncome ? filters.type : "expense", search = normalize(filters.query);
  const rows: Movement[] = [...expenses.map(record => ({type:"expense" as const,record})), ...(allowIncome ? incomes.map(record => ({type:"income" as const,record})) : [])];
  return rows.filter(row => (type === "all" || row.type === type)
    && (filters.category === "all" || (filters.category === "uncategorized" ? row.record.categoryId === null : String(row.record.categoryId) === filters.category))
    && (filters.payment === "all" || (row.type === "expense" && row.record.paymentMethod === filters.payment))
    && (!search || normalize(`${row.record.description ?? ""} ${row.record.category ?? "Sem categoria"}`).includes(search)))
    .sort((a,b) => (b.record.occurredAt ?? "").localeCompare(a.record.occurredAt ?? "") || b.record.id - a.record.id || a.type.localeCompare(b.type));
}

export function MobileStatementHeader({allowIncome}: {allowIncome: boolean}) {
  return <header className="finora-expenses-header"><h1>Extrato</h1><p>{allowIncome ? "Acompanhe cada entrada e saída" : "Acompanhe cada saída da família"}</p></header>;
}

export function MobileStatementLoading() {
  return <div className="finora-expenses-loading" role="status" aria-label="Carregando extrato"><div className="finora-expense-search-placeholder"/><p><Icon name="retry"/>Carregando extrato…</p>{[0,1,2].map(key=><div className="finora-expense-placeholder" key={key} aria-hidden="true"><i/><span/><b/></div>)}</div>;
}

function IncomeCard({income,category,onView,onDelete,busy}: {income: Income; category?:Category; onView: Props["onEditIncome"]; onDelete: Props["onDeleteIncome"]; busy?: boolean}) {
  const {money,spokenMoney}=usePrivateMoney();
  return <li className="finora-expense-card finora-income-card" data-mobile-movement-id={income.id} data-mobile-movement-kind="income" data-wide-value={money(income.amountCents).length > 15 || undefined}>
    <button type="button" className="finora-expense-select" disabled={income.id <= 0} onClick={() => onView(income)} aria-label={`Ver detalhes da entrada: ${income.description}, ${spokenMoney(income.amountCents)}`}>
      <span className="finora-expense-symbol finora-category-symbol"><CategoryIcon category={category}/></span>
      <span className="finora-expense-copy"><strong>{income.description}</strong><span>{income.category || "Sem categoria"}</span><small>{income.person} · {formatDate(income.occurredAt)}</small></span>
      <b className="finora-expense-value">+ {money(income.amountCents)}</b>
    </button><button type="button" className="finora-expense-delete" disabled={busy || income.id <= 0} aria-label={`Excluir entrada: ${income.description}`} onClick={() => onDelete(income.id)}><Icon name="trash" size={17}/></button>
  </li>;
}

export function MobileStatement({expenses,incomes,allowIncome,type:requestedType,monthLabel,categories,payments,paymentName,onTypeChange,onOpenMonth,onImport,onNewExpense,onEditExpense,onDeleteExpense,onEditIncome,onDeleteIncome,deletingIncome,initialCategory,onReturnToReport,householdId,historical,initialPeriod,initialCategoryType,returnLabel="Relatório"}: Props) {
  const {money}=usePrivateMoney();
  const type = allowIncome ? requestedType : "expense";
  const categoryById = useMemo(()=>new Map(categories.filter(category=>allowIncome||category.kind==="expense").map(category=>[category.id,category])),[categories,allowIncome]);
  const history=useMobileHistory();
  const [context,setContext]=useMobileViewState<StatementContext>("statement",initialStatementContext(initialCategory,initialPeriod,initialCategoryType));
  const {query,category,payment,page,selection}=context;
  const setQuery=(query:string)=>setContext(current=>({...current,query}));
  const setCategory=(category:string)=>setContext(current=>({...current,category,categoryType:categories.find(item=>String(item.id)===category)?.kind??null}));
  const setPayment=(payment:string)=>setContext(current=>({...current,payment}));
  const setPage=useCallback((value:number|((page:number)=>number))=>setContext(current=>({...current,page:typeof value==="function"?value(current.page):value})),[setContext]);
  const setSelection=useCallback((selection:StatementSelection|null)=>{if(history?.active){const current=history.readView<StatementContext>("statement")??initialStatementContext(initialCategory);history.replaceView("statement",{...current,selection});}else setContext(current=>({...current,selection}));},[history,initialCategory,setContext]);
  const filtersOpen=Boolean(context.filtersOpen);
  const setFiltersOpen=useCallback((open:boolean)=>{if(history?.active){const current=history.readView<StatementContext>("statement")??initialStatementContext(initialCategory);if(open)history.pushView("statement",{...current,filtersOpen:true});else history.closeView("statement",{...current,filtersOpen:false});}else setContext(current=>({...current,filtersOpen:open}));},[history,initialCategory,setContext]);
  const [draftCategory,setDraftCategory] = useState(category);
  const [draftPayment,setDraftPayment] = useState(payment);
  const [periodOpen,setPeriodOpen]=useState(false),[retry,setRetry]=useState(0);
  const period:StatementPeriod=context.period??{mode:"month",month:historical?.month??""};
  const remote=useHistoricalStatement(historical?.client,{householdId:householdId??"",allowIncome,period,type,category,categoryType:category==="all"?null:context.categoryType??categories.find(item=>String(item.id)===category)?.kind??null,q:query,payment,limit:50},page,historical?.revision,retry);
  const onHistoricalReadiness=historical?.onReadiness,revision=historical?.revision,navigation=historical?.navigation;
  useEffect(()=>{onHistoricalReadiness?.(remote.ready,revision);return()=>onHistoricalReadiness?.(false,revision);},[onHistoricalReadiness,remote.ready,revision,navigation]);
  useEffect(()=>{if(remote.data?.changed&&remote.ready&&!remote.error&&page!==remote.data.loadedPages)setPage(remote.data.loadedPages);},[remote.data,remote.ready,remote.error,page,setPage]);
  const statementRef=useRef<HTMLElement>(null);
  const returnPosition=useRef<{top:number;trigger:HTMLElement|null}>({top:0,trigger:null});
  const movement=statementMovementForId(historical?remote.data?.rows.flatMap(row=>row.type==="expense"?[row.record]:[])??[]:expenses,historical?remote.data?.rows.flatMap(row=>row.type==="income"?[row.record]:[])??[]:incomes,selection,allowIncome);
  // Adjust a selection removed by the existing edit/delete flow before painting.
  useEffect(()=>{if(selection&&!movement&&(!historical||remote.ready)){const frame=requestAnimationFrame(()=>setSelection(null));return()=>cancelAnimationFrame(frame);}},[selection,movement,setSelection,historical,remote.ready]);
  const closeDetails=useCallback(()=>{if(history?.active){const current=history.readView<StatementContext>("statement")??initialStatementContext(initialCategory);history.backView("statement",{...current,selection:null});}else setSelection(null);},[history,initialCategory,setSelection]);
  const wasDetailVisible=useRef(false);
  const hasMovement=Boolean(movement);
  useEffect(()=>{
    const returning=wasDetailVisible.current&&!hasMovement;
    wasDetailVisible.current=hasMovement;
    if(!returning||!window.matchMedia("(max-width: 800px)").matches)return;
    const frame=requestAnimationFrame(()=>{
      const target=returnPosition.current.trigger;
      (target?.isConnected?target:statementRef.current)?.focus({preventScroll:true});
      window.scrollTo({top:returnPosition.current.top,behavior:"instant"});
    });
    return()=>cancelAnimationFrame(frame);
  },[hasMovement]);
  const openDetails=(next:StatementSelection)=>{
    returnPosition.current={top:window.scrollY,trigger:document.activeElement instanceof HTMLElement?document.activeElement:null};
    if(history?.active)history.pushView("statement",{...context,selection:next});else setSelection(next);
  };
  useEffect(()=>{
    if(initialCategory!==undefined)statementRef.current?.focus({preventScroll:true});
  },[initialCategory]);
  useEffect(() => {
    const media = window.matchMedia("(max-width: 800px)");
    const close = () => { if (!media.matches&&!history?.active) {setFiltersOpen(false);closeDetails();} };
    media.addEventListener("change",close);
    return () => media.removeEventListener("change",close);
  },[closeDetails,setFiltersOpen,history]);
  const filterId = useId(), monthId = useId();
  const choices = categories.filter(item => (allowIncome || item.kind === "expense") && (type === "all" || item.kind === type));
  const filtered = useMemo(() => historical?remote.data?.rows??[]:selectMobileStatement(expenses,incomes,allowIncome,{type,query,category,payment}),[historical,remote.data,expenses,incomes,allowIncome,type,query,category,payment]);
  const draftCount = filtersOpen ? selectMobileStatement(expenses,incomes,allowIncome,{type,query,category:draftCategory,payment:draftPayment}).length : 0;
  const pages = Math.max(1,Math.ceil(filtered.length / 50)), currentPage = Math.min(page,pages);
  const visible = historical?filtered:filtered.slice((currentPage-1)*50,currentPage*50);
  const filterCount = Number(category !== "all") + Number(payment !== "all"), constrained = Boolean(query.trim()) || filterCount > 0;
  const totals = historical?{expense:remote.data?.totals.expensesCents??0,income:remote.data&&"incomeCents" in remote.data.totals?remote.data.totals.incomeCents:0}:filtered.reduce((sum,row) => ({...sum,[row.type]:sum[row.type]+row.record.amountCents}),{expense:0,income:0});
  const count=historical?remote.data?.count??0:filtered.length;
  const periodLabel=historical?statementPeriodLabel(period):monthLabel;
  const renderRow=(row:Movement)=>row.type==="expense"?<MobileExpenseCard key={`expense:${row.record.id}`} expense={row.record} category={categoryForMovement(categoryById,row.record.categoryId,"expense")} paymentName={paymentName} onEdit={onEditExpense} onView={record=>openDetails({type:"expense",id:record.id})} onDelete={onDeleteExpense}/>:<IncomeCard key={`income:${row.record.id}`} income={row.record} category={categoryForMovement(categoryById,row.record.categoryId,"income")} onView={record=>openDetails({type:"income",id:record.id})} onDelete={onDeleteIncome} busy={deletingIncome}/>;
  const reset = () => {setQuery("");setCategory("all");setPayment("all");setPage(1);};
  const changeType = (next: StatementType) => {onTypeChange(next);setPage(1);if(next === "income")setPayment("all");if(category==="uncategorized")setContext(current=>({...current,categoryType:next==="all"?null:next}));if(category !== "all" && category !== "uncategorized" && !categories.some(item => String(item.id) === category && (next === "all" || item.kind === next)))setCategory("all");};

  return <section ref={statementRef} tabIndex={-1} className="finora-mobile-expenses finora-mobile-statement" aria-label="Extrato da família">
    <div className="statement-list-surface" hidden={Boolean(selection)}>
    {onReturnToReport&&<button type="button" className="report-statement-return" onClick={onReturnToReport}><span aria-hidden="true">‹</span> Voltar ao {returnLabel}</button>}
    <div className="finora-expense-search"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/></svg><input type="search" aria-label="Buscar movimentação por descrição ou categoria" placeholder="Buscar por descrição ou categoria" value={query} onChange={event=>{setQuery(event.target.value);setPage(1);}} autoComplete="off" spellCheck={false}/>{query && <button type="button" aria-label="Limpar busca" onClick={()=>{setQuery("");setPage(1);}}><Icon name="close" size={18}/></button>}</div>
    <div className="finora-expense-chips">{allowIncome ? ([['all','Todas'],['expense','Despesas'],['income','Receitas']] as const).map(([value,label])=><button key={value} type="button" className={type===value?"active":undefined} aria-pressed={type===value} onClick={()=>changeType(value)}>{label}</button>) : <span className="statement-expense-only">Despesas</span>}<button type="button" className={filterCount?"active":undefined} onClick={()=>{setDraftCategory(category);setDraftPayment(payment);setFiltersOpen(true);}} aria-haspopup="dialog"><Icon name="filter" size={15}/>{filterCount?`Filtros (${filterCount})`:"Filtros"}</button></div>
    <div className="statement-tools"><button type="button" onClick={onImport}><Icon name="report" size={15}/>Importar arquivo</button>{constrained && <button type="button" onClick={reset}>Limpar busca e filtros<Icon name="close" size={14}/></button>}</div>
    {filterCount>0 && <div className="finora-expense-active-filters" aria-label="Filtros ativos">{category!=="all" && <button type="button" aria-label="Remover filtro de categoria" onClick={()=>{setCategory("all");setPage(1);}}>{category==="uncategorized"?"Sem categoria":categories.find(item=>String(item.id)===category)?.name}<Icon name="close" size={13}/></button>}{payment!=="all" && <button type="button" aria-label="Remover filtro de pagamento" onClick={()=>{setPayment("all");setPage(1);}}>{paymentName(payment)}<Icon name="close" size={13}/></button>}</div>}
    <div className="finora-expense-period"><h2 id={monthId}>{periodLabel}</h2><button type="button" onClick={historical?()=>setPeriodOpen(true):onOpenMonth} aria-haspopup="dialog">{historical?"Alterar período":"Alterar mês"}<Icon name="calendar" size={16}/></button></div>
    {historical&&remote.error&&<div className="statement-query-error" role="alert"><p>{remote.error}</p><button type="button" onClick={()=>setRetry(value=>value+1)}>Tentar novamente</button></div>}
    {historical&&remote.loading&&!remote.data&&<MobileStatementLoading/>}
    {historical&&remote.data?.changed&&<p className="statement-refresh-note" role="status">O histórico foi alterado. A lista e os totais foram atualizados.</p>}
    {(!historical||remote.data)&&<>
    <div className="finora-expense-results" role="status" aria-live="polite"><span>{count} movimentaç{count===1?"ão":"ões"}{constrained?" encontrada"+(count===1?"":"s"):historical?" no período":" no mês"}</span><div className="statement-totals">{allowIncome && type!=="expense" && <strong>Receitas: {money(totals.income)}</strong>}{type!=="income" && <strong>Despesas: {money(totals.expense)}</strong>}</div></div>
    {visible.length ? historical?<div className="statement-month-groups">{[...new Set(visible.map(row=>row.competence??""))].map(key=><section key={key} className="statement-month-group"><h3>{key?statementPeriodLabel({mode:"month",month:key}):"Sem competência informada"}</h3><ul className="finora-expense-list">{visible.filter(row=>row.competence===key).map(renderRow)}</ul></section>)}</div>:<ul className="finora-expense-list" aria-labelledby={monthId}>{visible.map(renderRow)}</ul> : <div className="finora-expenses-empty"><span><Icon name={constrained?"filter":"expenses"} size={28}/></span><h2>{constrained?"Nenhuma movimentação encontrada":"Nenhuma movimentação neste período"}</h2><p>{constrained?"Tente outra busca ou remova os filtros.":historical?"Não há lançamentos no período selecionado.":"Os lançamentos deste mês aparecerão aqui."}</p><button type="button" onClick={constrained?reset:onNewExpense}>{constrained?"Limpar busca e filtros":"Adicionar lançamento"}</button></div>}
    {!historical&&pages>1 && <nav className="finora-expense-pagination" aria-label="Páginas do extrato"><button type="button" disabled={currentPage===1} onClick={()=>setPage(currentPage-1)}>Anterior</button><span>Página {currentPage} de {pages}</span><button type="button" disabled={currentPage===pages} onClick={()=>setPage(currentPage+1)}>Próxima</button></nav>}
    {historical&&remote.data&&<div className="statement-load-more"><span>{remote.data.rows.length} de {remote.data.count} movimentações carregadas</span>{remote.data.page.nextCursor&&<button type="button" disabled={remote.loading} onClick={()=>setPage(page+1)}>{remote.loading?"Carregando…":"Carregar mais movimentações"}</button>}</div>}
    </>}
    {filtersOpen && <DialogFrame titleId={filterId} title="Filtros" onClose={()=>setFiltersOpen(false)} className="finora-expense-filter-dialog" footer={<><button type="button" className="secondary" onClick={()=>{setDraftCategory("all");setDraftPayment("all");}}>Limpar filtros</button><button type="button" className="primary" onClick={()=>{setCategory(draftCategory);setPayment(draftPayment);setPage(1);setFiltersOpen(false);}}>{historical?"Aplicar filtros":`Ver ${draftCount} movimentaç${draftCount===1?"ão":"ões"}`}</button></>}>
      <p className="finora-expense-filter-help">{historical?"Consulte todas as movimentações do período selecionado.":"Consulte as movimentações deste mês."}</p>
      <FilterChoices title="Categoria" value={draftCategory} options={[{value:"all",label:"Todas"},{value:"uncategorized",label:"Sem categoria"},...choices.map(item=>({category:item,value:String(item.id),label:type==="all"?`${item.name} · ${item.kind==="income"?"Receita":"Despesa"}`:item.name}))]} onChange={setDraftCategory}/>
      {type!=="income" && <FilterChoices title="Forma de pagamento (despesas)" value={draftPayment} options={[{value:"all",label:"Todos"},...payments.map(item=>({value:item.key,label:item.name}))]} onChange={setDraftPayment}/>}
    </DialogFrame>}
    </div>
    {periodOpen&&historical&&<StatementPeriodPicker period={period} month={historical.month} onClose={()=>setPeriodOpen(false)} onApply={next=>{setPeriodOpen(false);requestAnimationFrame(()=>{if(history?.active)history.pushView("statement",{...context,period:next,page:1,selection:null});else setContext(current=>({...current,period:next,page:1,selection:null}));});}}/>}
    {historical&&selection&&!movement&&remote.loading&&<MobileStatementLoading/>}
    {movement&&<MobileMovementDetail key={movement.type+":"+movement.record.id} movement={movement} categories={categories} householdId={householdId} paymentName={paymentName} onBack={closeDetails} onEdit={()=>movement.type==="expense"?onEditExpense(movement.record):onEditIncome(movement.record)} onDelete={()=>movement.type==="expense"?onDeleteExpense(movement.record.id):onDeleteIncome(movement.record.id)} busy={movement.type==="income"&&deletingIncome}/>}
  </section>;
}
