"use client";

import {useEffect,useId,useRef,useState,useSyncExternalStore} from "react";
import {createPortal} from "react-dom";
import {CATEGORY_COLORS,CATEGORY_ICONS,resolveCategoryAppearance,type CategoryAppearance} from "../lib/category-appearance";
import {MAX_CATEGORY_LENGTH,normalizeCategoryName,normalizePaymentName} from "../lib/validation";
import type {Category,CategoryKind,Payment} from "../lib/finance-ui";
import {CategoryBadge,categoryIconForeground} from "./category-icon";
import {Icon} from "./icons";
import {DialogFrame} from "./ui";
import {FeedbackForm} from "./mobile-feedback";

export type CatalogDraft = ({type:"category";kind:CategoryKind;iconKey:CategoryAppearance["iconKey"];colorKey:CategoryAppearance["colorKey"]}|{type:"payment";isCard:boolean}) & {id?:number;name:string};
export type CatalogWrite = (entry:CatalogDraft,method:"POST"|"PATCH"|"DELETE")=>Promise<string|null>;
type Props={categories:Category[];payments:Payment[];allowIncome:boolean;onWrite:CatalogWrite};
const subscribe=(notify:()=>void)=>{const media=window.matchMedia("(max-width: 800px)");media.addEventListener("change",notify);return()=>media.removeEventListener("change",notify);};
const mobile=()=>window.matchMedia("(max-width: 800px)").matches;
function CatalogChevron(){return <svg className="category-row-chevron" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false"><path d="m9 6 6 6-6 6"/></svg>;}

export function CategoryAppearancePicker({appearance,onChange}:{appearance:CategoryAppearance;onChange:(value:CategoryAppearance)=>void}) {
  const id=useId(),resolved=resolveCategoryAppearance(appearance);
  return <div className="category-appearance-picker"><fieldset><legend>Cor</legend><div className="category-choice-grid">{CATEGORY_COLORS.map(color=><label className="category-choice" key={color.key}><input className="sr-only" type="radio" name={`${id}-color`} value={color.key} checked={resolved.colorKey===color.key} onChange={()=>onChange({...appearance,colorKey:color.key})}/><span className="category-choice-target"><span className="category-color-swatch" style={{background:color.value,color:categoryIconForeground(color.value)}}>{resolved.colorKey===color.key&&<Icon name="check" size={20}/>}</span></span><span className="sr-only">{color.label}</span></label>)}</div></fieldset>
    <fieldset><legend>Ícone</legend><div className="category-choice-grid">{CATEGORY_ICONS.map(icon=><label className="category-choice" key={icon.key}><input className="sr-only" type="radio" name={`${id}-icon`} value={icon.key} checked={resolved.iconKey===icon.key} onChange={()=>onChange({...appearance,iconKey:icon.key})}/><span className="category-choice-target"><CategoryBadge appearance={{...appearance,iconKey:icon.key}} size={34}/></span><span className="sr-only">{icon.label}</span></label>)}</div></fieldset></div>;
}

/** Child of DialogFrame: capture the trigger before the frame focuses its close button. */
function CatalogDialogSupport({titleId}:{titleId:string}) {
  useEffect(()=>{
    const previous=document.activeElement instanceof HTMLElement?document.activeElement:null;
    const dialog=document.getElementById(titleId)?.closest<HTMLElement>("[role='dialog']");
    const backdrop=dialog?.closest(".modal-backdrop"),overflow=document.body.style.overflow;
    const background=[...(backdrop?.parentElement?.children??[])].filter((node):node is HTMLElement=>node instanceof HTMLElement&&node!==backdrop).map(node=>({node,inert:node.inert}));
    background.forEach(({node})=>{node.inert=true;});document.body.style.overflow="hidden";
    const resize=()=>{dialog?.style.setProperty("--category-dialog-height",`${window.visualViewport?.height??innerHeight}px`);const active=document.activeElement;if(active instanceof HTMLElement&&dialog?.contains(active)&&active.matches("input,select"))requestAnimationFrame(()=>active.scrollIntoView({block:"nearest"}));};
    const focus=(event:FocusEvent)=>{if(event.target instanceof HTMLElement&&event.target.matches("input,select"))requestAnimationFrame(()=>(event.target as HTMLElement).scrollIntoView({block:"nearest"}));};
    resize();window.visualViewport?.addEventListener("resize",resize);dialog?.addEventListener("focusin",focus);
    return()=>{window.visualViewport?.removeEventListener("resize",resize);dialog?.removeEventListener("focusin",focus);background.forEach(({node,inert})=>{node.inert=inert;});document.body.style.overflow=overflow;if(previous?.isConnected)previous.focus();else document.querySelector<HTMLElement>(".mobile-categories h1")?.focus();};
  },[titleId]);
  return null;
}

export function CatalogEditor({entry,allowIncome,onClose,onWrite}:{entry:CatalogDraft;allowIncome:boolean;onClose:()=>void;onWrite:CatalogWrite}) {
  const [draft,setDraft]=useState(entry),[phase,setPhase]=useState<"form"|"discard"|"delete">("form"),[error,setError]=useState(""),[busy,setBusy]=useState(false);
  const submitting=useRef(false),titleId=useId(),category=draft.type==="category",editing=Boolean(entry.id),dirty=JSON.stringify(draft)!==JSON.stringify(entry);
  const previousPhase=useRef(phase);
  useEffect(()=>{if(previousPhase.current===phase)return;previousPhase.current=phase;const dialog=document.getElementById(titleId)?.closest("[role='dialog']");dialog?.querySelector<HTMLElement>(phase==="form"?'input[name="name"]':'.category-editor-actions button')?.focus();},[phase,titleId]);
  const close=()=>{if(submitting.current)return;if(phase!=="form"){setPhase("form");setError("");return;}if(dirty)setPhase("discard");else onClose();};
  const mutate=async(method:"POST"|"PATCH"|"DELETE",value:CatalogDraft)=>{if(submitting.current)return;submitting.current=true;setBusy(true);setError("");try{const message=await onWrite(value,method);if(message)setError(message);else onClose();}catch{setError("Não foi possível confirmar a operação. Seus dados continuam preenchidos.");}finally{submitting.current=false;setBusy(false);}};
  const title=phase==="delete"?(category?"Excluir categoria?":"Excluir método?"):phase==="discard"?"Descartar alterações?":editing?(category?"Editar categoria":"Editar método"):(category?"Nova categoria":"Novo método");
  return <DialogFrame titleId={titleId} title={title} description={phase==="form"?(editing?entry.name:category?"Organize seus lançamentos":"Forma de pagamento"):phase==="delete"?"Esta ação não pode ser desfeita.":"Suas alterações ainda não foram salvas."} onClose={close} busy={busy} className="category-editor-dialog">
    <CatalogDialogSupport titleId={titleId}/>
    {error&&<p className="category-editor-error" role="alert">{error}</p>}
    {phase==="discard"?<div className="category-editor-actions"><button className="primary" type="button" onClick={()=>setPhase("form")}>Continuar editando</button><button className="secondary" type="button" onClick={onClose}>Descartar alterações</button></div>:phase==="delete"?<div className="category-delete-content"><strong>{entry.name}</strong><p>{category?"Categorias com lançamentos vinculados não podem ser excluídas.":"Métodos com gastos vinculados não podem ser excluídos."} Nenhum lançamento será apagado por esta ação.</p><div className="category-editor-actions"><button className="danger-button" type="button" disabled={busy} onClick={()=>void mutate("DELETE",entry)}>{busy?"Excluindo…":category?"Excluir categoria":"Excluir método"}</button><button className="secondary" type="button" disabled={busy} onClick={()=>{setPhase("form");setError("");}}>Cancelar</button></div></div>:<FeedbackForm feedback={error?{message:error,tone:"error"}:null} className="category-editor-form" aria-busy={busy} onSubmit={event=>{event.preventDefault();const name=category?normalizeCategoryName(draft.name):normalizePaymentName(draft.name);if(!name){setError("Informe um nome com letras e até 60 caracteres.");return;}void mutate(editing?"PATCH":"POST",{...draft,name});}}>
      <fieldset className="category-editor-fields" disabled={busy}>
        <label>Nome<input type="text" name="name" value={draft.name} maxLength={MAX_CATEGORY_LENGTH} required autoComplete="off" placeholder={category?"Ex.: Pets":"Ex.: Cartão da família"} onChange={event=>{setError("");setDraft({...draft,name:event.target.value});}}/></label>
        {draft.type==="category"?<>
          {allowIncome&&<label>Uso<select value={draft.kind} onChange={event=>setDraft({...draft,kind:event.target.value as CategoryKind})}><option value="expense">Despesa</option><option value="income">Receita</option></select></label>}
          <section className="category-preview" aria-label="Prévia da categoria"><CategoryBadge appearance={draft} size={60}/><div><strong>{draft.name.trim()||"Nova categoria"}</strong><small>{draft.kind==="income"?"Receita":"Despesa"} · {!draft.iconKey&&!draft.colorKey?"Padrão":"Personalizada"}</small></div></section>
          <CategoryAppearancePicker appearance={draft} onChange={appearance=>setDraft({...draft,...appearance})}/>
          <button className="category-reset" type="button" disabled={!draft.iconKey&&!draft.colorKey} onClick={()=>setDraft({...draft,iconKey:null,colorKey:null})}><Icon name="retry" size={18}/>Redefinir ícone e cor</button>
          <p className="category-editor-help">O padrão usa Etiqueta e Verde.{editing&&allowIncome?" Alterar o uso está sujeito aos vínculos existentes.":""}</p>
        </>:<label className="category-payment-checkbox"><input type="checkbox" checked={draft.isCard} onChange={event=>setDraft({...draft,isCard:event.target.checked})}/><span>Permite parcelamento</span></label>}
      </fieldset>
      <div className="category-editor-actions"><button type="submit" className="primary" disabled={busy}>{busy?"Salvando…":editing?"Salvar alterações":"Criar"}</button><button type="button" className="secondary" disabled={busy} onClick={close}>Cancelar</button>{editing&&<button type="button" className="category-delete-action" disabled={busy} onClick={()=>{setPhase("delete");setError("");}}><Icon name="trash" size={18}/>{category?"Excluir categoria":"Excluir método"}</button>}</div>
    </FeedbackForm>}
  </DialogFrame>;
}

export function MobileCategories({categories,payments,allowIncome,onWrite}:Props) {
  const isMobile=useSyncExternalStore(subscribe,mobile,()=>false),root=useRef<HTMLElement>(null);
  const [group,setGroup]=useState<CategoryKind|"all"|"payment">("expense");
  const [editor,setEditor]=useState<{entry:CatalogDraft;host:HTMLElement}|null>(null);
  const active=!allowIncome&&group!=="payment"?"expense":group;
  const open=(entry:CatalogDraft)=>{const host=root.current?.closest<HTMLElement>(".app-shell");if(host)setEditor({entry,host});};
  if(!isMobile)return null;
  const visible=categories.filter(c=>(allowIncome||c.kind==="expense")&&(active==="all"||c.kind===active));
  const choices=allowIncome?[["expense","Despesas"],["income","Receitas"],["all","Todas"],["payment","Métodos"]] as const:[["expense","Despesas"],["payment","Métodos"]] as const;
  const create=()=>open(active==="payment"?{type:"payment",name:"",isCard:false}:{type:"category",name:"",kind:active==="income"?"income":"expense",iconKey:null,colorKey:null});
  return <section ref={root} className="mobile-categories" aria-label="Gerenciar categorias e métodos">
    <header className="mobile-categories-header"><h1 tabIndex={-1}>Categorias e métodos</h1><p>Organize como classifica seus gastos</p></header>
    <div className="category-tabs" role="group" aria-label="Filtrar categorias e métodos">{choices.map(([value,label])=><button key={value} type="button" className={active===value?"active":undefined} aria-pressed={active===value} onClick={()=>setGroup(value)}>{label}</button>)}</div>
    <ul className="mobile-category-list">{active==="payment"?payments.map(payment=><li key={payment.id}><button type="button" onClick={()=>open({type:"payment",id:payment.id,name:payment.name,isCard:payment.isCard})} aria-label={`Editar método ${payment.name}`}><span className="category-payment-icon"><Icon name="wallet" size={24}/></span><span><strong>{payment.name}</strong><small>{payment.isCard?"Permite parcelamento":"Pagamento à vista"}</small></span><CatalogChevron/></button></li>):visible.map(category=><li key={category.id}><button type="button" onClick={()=>open({type:"category",id:category.id,name:category.name,kind:category.kind,iconKey:category.iconKey??null,colorKey:category.colorKey??null})} aria-label={`Editar categoria ${category.name}`}><CategoryBadge appearance={category}/><span><strong>{category.name}</strong><small>{category.kind==="income"?"Receita":"Despesa"}</small></span><CatalogChevron/></button></li>)}</ul>
    {(active==="payment"?!payments.length:!visible.length)&&<div className="category-empty"><Icon name="categories" size={28}/><h2>{active==="payment"?"Nenhum método cadastrado":"Nenhuma categoria neste filtro"}</h2><p>Cadastre um novo para organizar os lançamentos.</p></div>}
    <button type="button" className="primary category-new" onClick={create}><Icon name="plus" size={20}/>{active==="payment"?"Novo método de pagamento":active==="income"?"Nova categoria de receita":"Nova categoria de despesa"}</button>
    {editor&&createPortal(<CatalogEditor entry={editor.entry} allowIncome={allowIncome} onClose={()=>setEditor(null)} onWrite={onWrite}/>,editor.host)}
  </section>;
}

export function MobileCategoriesLoading(){return <div className="mobile-categories-loading" role="status" aria-label="Carregando categorias"><p>Carregando categorias…</p>{[0,1,2].map(i=><span key={i} aria-hidden="true"/>)}</div>;}
