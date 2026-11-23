"use client";

import {useEffect,useRef,useState} from "react";
import {CategoryIcon,categoryForMovement} from "./category-icon";
import {Icon} from "./icons";
import {usePrivateMoney} from "./mobile-value-privacy";
import {formatDate,type Category,type Expense,type Income} from "../lib/finance-ui";

export type StatementMovement={type:"expense";record:Expense}|{type:"income";record:Income};
export type StatementSelection={type:"expense"|"income";id:number};

/** Only the authorized, currently loaded family's records are consulted. */
export function statementMovementForId(expenses:Expense[],incomes:Income[],selection:StatementSelection|null,allowIncome:boolean):StatementMovement|null {
  if(!selection)return null;
  if(selection.type==="expense"){const record=expenses.find(item=>item.id===selection.id);return record?{type:"expense",record}:null;}
  if(!allowIncome)return null;
  const record=incomes.find(item=>item.id===selection.id);return record?{type:"income",record}:null;
}

export function installmentLabel(expense:Expense):string|null {
  if(!expense.installmentGroupId)return null;
  const match=expense.description?.match(/\((\d+)\/(\d+)\)$/);
  const index=Number(match?.[1]),count=Number(match?.[2]);
  return match&&Number.isSafeInteger(index)&&Number.isSafeInteger(count)&&index>0&&index<=count&&count>1?`Parcela ${index} de ${count}`:"Compra parcelada";
}

type Origin={id:number;originalFilename:string;sourceType:string;referenceMonth:string;importedByName:string};
function ImportOrigin({expense,householdId}:{expense:Expense;householdId?:string}) {
  const [origin,setOrigin]=useState<Origin|null>(null),[loading,setLoading]=useState(Boolean(householdId&&expense.referenceMonth&&expense.importBatchId)),[failed,setFailed]=useState(false);
  useEffect(()=>{
    if(!householdId||!expense.referenceMonth||!expense.importBatchId)return;
    const controller=new AbortController();
    void fetch(`/api/imports?month=${encodeURIComponent(expense.referenceMonth)}`,{headers:{"x-household-id":householdId},signal:controller.signal}).then(async response=>{
      if(!response.ok)throw Error("Importação indisponível");
      const result=await response.json() as {batches?:Origin[]};
      if(!controller.signal.aborted)setOrigin(result.batches?.find(batch=>batch.id===expense.importBatchId)??null);
    }).catch(()=>{if(!controller.signal.aborted)setFailed(true);}).finally(()=>{if(!controller.signal.aborted)setLoading(false);});
    return()=>controller.abort();
  },[householdId,expense.referenceMonth,expense.importBatchId]);
  return <section className="movement-detail-origin" aria-label="Origem da importação" aria-busy={loading}><h2>Origem da importação</h2><dl><DetailRow label="Origem" value="Importação"/><DetailRow label="Lote de importação" value={String(expense.importBatchId)}/>{expense.referenceMonth&&<DetailRow label="Mês de destino" value={expense.referenceMonth.split("-").reverse().join("/")}/>}<DetailRow label="Arquivo" value={origin?.originalFilename??(loading?"Carregando…":"Não disponível")}/>{origin&&<><DetailRow label="Formato" value={({csv:"CSV",xlsx:"Excel",xls:"Excel",pdf:"PDF digital"} as Record<string,string>)[origin.sourceType]??"Arquivo"}/><DetailRow label="Importado por" value={origin.importedByName||"Não informado"}/></>}</dl>{loading&&<p role="status">Carregando os dados do arquivo…</p>}{failed&&<p role="status">Não foi possível carregar os dados do arquivo. As informações do lançamento continuam disponíveis.</p>}</section>;
}

function DetailRow({label,value}:{label:string;value:string}){return <div><dt>{label}</dt><dd>{value}</dd></div>;}

export function MobileMovementDetail({movement,categories,paymentName,householdId,onBack,onEdit,onDelete,busy=false}:{movement:StatementMovement;categories:Category[];paymentName:(key:string|null)=>string;householdId?:string;onBack:()=>void;onEdit:()=>void;onDelete:()=>void;busy?:boolean}) {
  const heading=useRef<HTMLHeadingElement>(null),{money,spokenMoney}=usePrivateMoney();
  const {record,type}=movement,expense=type==="expense"?movement.record:null;
  const category=categoryForMovement(new Map(categories.map(item=>[item.id,item])),record.categoryId,type);
  const description=record.description||"Sem descrição",kind=type==="income"?"Receita":"Despesa",installment=expense?installmentLabel(expense):null;
  useEffect(()=>{window.scrollTo({top:0,behavior:"instant"});heading.current?.focus({preventScroll:true});},[]);
  return <section className="mobile-movement-detail" aria-label="Detalhes do lançamento">
    <header><button type="button" className="movement-detail-back" aria-label="Voltar ao Extrato" onClick={onBack}><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="m14 6-6 6 6 6"/></svg>Voltar</button><h1 ref={heading} tabIndex={-1}>Transação</h1><p>{kind}</p></header>
    <section className={`movement-detail-summary ${type}`} aria-label="Resumo do lançamento"><CategoryIcon category={category} size={52}/><h2>{description}</h2><strong><span className="sr-only">{kind}: {spokenMoney(record.amountCents)}</span><span aria-hidden="true">{type==="income"?"+":"−"} {money(record.amountCents)}</span></strong><span className="movement-detail-type">{kind}</span></section>
    <dl className="movement-detail-information"><DetailRow label="Categoria" value={category?.name||record.category||"Sem categoria"}/><DetailRow label="Integrante" value={record.person||"Não informado"}/><DetailRow label="Data" value={record.occurredAt?formatDate(record.occurredAt):"Não informada"}/>{expense&&<DetailRow label="Forma de pagamento" value={expense.paymentMethod?paymentName(expense.paymentMethod):"Não informado"}/>} {installment&&<DetailRow label="Parcelamento" value={installment}/>}</dl>
    {expense?.importBatchId&&<ImportOrigin key={`${householdId}:${expense.importBatchId}:${expense.referenceMonth}`} expense={expense} householdId={householdId}/>}
    <div className="movement-detail-actions" aria-busy={busy}><button type="button" className="movement-detail-edit" data-mobile-history-focus="movement-edit" disabled={busy||record.id<=0} onClick={onEdit}><Icon name="edit"/>Editar</button><button type="button" className="movement-detail-delete" data-mobile-history-focus="movement-delete" disabled={busy||record.id<=0} onClick={onDelete}><Icon name="trash"/>{busy?"Aguarde…":"Excluir"}</button></div>
  </section>;
}
