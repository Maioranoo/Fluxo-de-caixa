"use client";

import {useEffect, type FormEvent} from "react";
import type {FinanceData, Member} from "../lib/finance-ui";
import {MAX_EMAIL_LENGTH, MAX_MEMBERS, MAX_NAME_LENGTH} from "../lib/validation";
import {AdminBackup} from "./admin-backup";
import {FinancialSelect} from "./financial-fields";
import {Icon} from "./icons";
import {EmptyState} from "./ui";

type MemberDraft={name:string; email:string};
type FamilyDraft={name:string; allowIncome:boolean; members:MemberDraft[]};
type Props={
  data:FinanceData; selectedHousehold:string; adminForm:FamilyDraft; memberForm:MemberDraft;
  isPending:(operation:string)=>boolean;
  onSelectHousehold:(id:string)=>void; onBack:()=>void;
  onAdminFormChange:(draft:FamilyDraft)=>void; onMemberFormChange:(draft:MemberDraft)=>void;
  onCreateHousehold:(event:FormEvent)=>void; onSaveMember:(event:FormEvent)=>void;
  onEditMember:(member:Member)=>void; onRemoveMember:(member:Member)=>void;
  onSetIncome:(id:number,allowIncome:boolean)=>void;
};

function IncomeToggle({checked,disabled,onChange,label,description}:{checked:boolean;disabled:boolean;onChange:(checked:boolean)=>void;label:string;description:string}) {
  return <label className="admin-mobile-toggle"><span><b>{label}</b><small>{description}</small></span><input type="checkbox" checked={checked} disabled={disabled} onChange={event=>onChange(event.target.checked)}/><span className="admin-mobile-switch" aria-hidden="true"/></label>;
}

export function MobileAdministration({data,selectedHousehold,adminForm,memberForm,isPending,onSelectHousehold,onBack,onAdminFormChange,onMemberFormChange,onCreateHousehold,onSaveMember,onEditMember,onRemoveMember,onSetIncome}:Props) {
  if(!data.isAdmin)return null;
  const creating=isPending("createHousehold"),adding=isPending("saveMember"),editing=isPending("updateMember"),removing=isPending("removeMember"),configuring=isPending("setHouseholdIncome");
  const updateInitial=(index:number,changes:Partial<MemberDraft>)=>onAdminFormChange({...adminForm,members:adminForm.members.map((member,i)=>i===index?{...member,...changes}:member)});
  return <section className="mobile-administration" aria-label="Administração de famílias e integrantes">
    <header className="admin-mobile-header"><button type="button" className="admin-mobile-back" onClick={onBack}><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="m14 6-6 6 6 6"/></svg>Voltar</button><h1>Famílias e integrantes</h1><p>Organize as carteiras e os acessos da família</p></header>
    <section className="admin-active-family" aria-label="Família ativa"><span className="admin-mobile-avatar"><Icon name="home" size={26}/></span><div><small>Família ativa</small><h2>{data.household?.name??"Selecione uma família"}</h2><p>{data.members.length} integrante{data.members.length===1?"":"s"} · Administrador</p></div></section>
    <label className="admin-mobile-family-select">Família selecionada<FinancialSelect label="Família selecionada" value={selectedHousehold} disabled={creating||adding||editing||removing||configuring} onChange={event=>onSelectHousehold(event.target.value)}>{data.households.map(household=><option key={household.id} value={household.id}>{household.name}</option>)}</FinancialSelect></label>
    <section className="admin-mobile-members" aria-labelledby="admin-mobile-members-title"><h2 id="admin-mobile-members-title">Integrantes</h2><p className="admin-mobile-help">Acessos de {data.household?.name??"sua família"}. Cada pessoa utiliza o próprio e-mail para entrar.</p>
      <div className="admin-mobile-member-list">{data.members.map(member=><article key={member.id} className="admin-mobile-member"><span className="admin-mobile-avatar" aria-hidden="true">{member.name.trim().slice(0,1).toLocaleUpperCase("pt-BR")}</span><div className="admin-mobile-member-copy"><h3>{member.name}</h3><p>{member.email}</p><small>{member.role==="owner"?"Responsável":"Integrante"}</small></div><div className="admin-mobile-member-actions"><button type="button" aria-label={`Editar ${member.name}`} disabled={editing||removing} onClick={()=>onEditMember(member)}><Icon name="edit"/></button><button type="button" className="admin-mobile-danger" aria-label={`Remover ${member.name}`} disabled={editing||removing} onClick={()=>onRemoveMember(member)}><Icon name="trash"/></button></div></article>)}{!data.members.length&&<EmptyState icon="users" title="Nenhum integrante" description="Adicione um integrante para permitir acesso a esta família."/>}</div>
      <details className="admin-mobile-disclosure"><summary><Icon name="plus"/>Adicionar integrante</summary><form onSubmit={onSaveMember} aria-busy={adding} className="admin-mobile-form"><label>Nome do integrante<input autoComplete="name" maxLength={MAX_NAME_LENGTH} value={memberForm.name} disabled={adding} onChange={event=>onMemberFormChange({...memberForm,name:event.target.value})} required/></label><label>E-mail de acesso<input type="email" autoComplete="email" autoCapitalize="none" spellCheck={false} maxLength={MAX_EMAIL_LENGTH} value={memberForm.email} disabled={adding} onChange={event=>onMemberFormChange({...memberForm,email:event.target.value})} required/></label><p className="admin-mobile-help">Use o mesmo endereço da conta que a pessoa utilizará para entrar.</p><button className="primary" disabled={adding} type="submit">{adding?"Adicionando…":"Adicionar integrante"}</button></form></details>
    </section>
    <section aria-labelledby="admin-mobile-families-title"><h2 id="admin-mobile-families-title">Famílias</h2><p className="admin-mobile-help">Configure o controle financeiro de cada carteira.</p><div className="admin-mobile-family-list">{data.households.map(household=><article key={household.id} className="admin-mobile-family" data-active={String(household.id)===selectedHousehold?"true":undefined}><div className="admin-mobile-family-heading"><span className="admin-mobile-avatar"><Icon name="wallet"/></span><div><h3>{household.name}</h3>{String(household.id)===selectedHousehold&&<small className="admin-mobile-active-badge">Família ativa</small>}</div></div><IncomeToggle checked={household.allowIncome} disabled={configuring} onChange={checked=>onSetIncome(household.id,checked)} label="Habilitar receitas" description={household.allowIncome?"Receitas e despesas":"Somente despesas"}/></article>)}</div></section>
    <details className="admin-mobile-disclosure admin-mobile-create"><summary><Icon name="plus"/>Nova família</summary><form className="admin-mobile-form" onSubmit={onCreateHousehold} aria-busy={creating}><label>Nome da família<input maxLength={MAX_NAME_LENGTH} placeholder="Ex.: Família Oliveira" value={adminForm.name} disabled={creating} onChange={event=>onAdminFormChange({...adminForm,name:event.target.value})} required/></label><IncomeToggle checked={adminForm.allowIncome} disabled={creating} onChange={allowIncome=>onAdminFormChange({...adminForm,allowIncome})} label="Habilitar receitas" description="Permite registrar receitas e acompanhar o saldo mensal."/><fieldset disabled={creating}><legend>Integrantes iniciais</legend>{adminForm.members.map((member,index)=><div className="admin-mobile-initial-member" key={index}><label>Nome do integrante {index+1}<input maxLength={MAX_NAME_LENGTH} value={member.name} onChange={event=>updateInitial(index,{name:event.target.value})} required/></label><label>E-mail do integrante {index+1}<input type="email" autoCapitalize="none" spellCheck={false} maxLength={MAX_EMAIL_LENGTH} value={member.email} onChange={event=>updateInitial(index,{email:event.target.value})} required/></label>{adminForm.members.length>1&&<button type="button" className="admin-mobile-remove-initial" aria-label={`Remover integrante inicial ${index+1}`} onClick={()=>onAdminFormChange({...adminForm,members:adminForm.members.filter((_,i)=>i!==index)})}><Icon name="trash" size={18}/>Remover integrante</button>}</div>)}<button className="secondary" type="button" disabled={adminForm.members.length>=MAX_MEMBERS} onClick={()=>onAdminFormChange({...adminForm,members:[...adminForm.members,{name:"",email:""}]})}><Icon name="plus" size={18}/>Adicionar integrante inicial</button></fieldset><button className="primary" type="submit" disabled={creating}>{creating?"Criando família…":"Criar família"}</button></form></details>
    <details className="admin-mobile-disclosure admin-mobile-backup"><summary><Icon name="lock"/>Proteção dos dados</summary><AdminBackup/></details>
    <p className="admin-mobile-help"><Icon name="lock" size={16}/>Somente o administrador pode gerenciar famílias e acessos.</p>
  </section>;
}

export function MobileAdministrationLoading(){return <section className="mobile-administration admin-mobile-loading" aria-label="Carregando administração" aria-busy="true"><h1>Famílias e integrantes</h1><p role="status">Carregando as famílias e os acessos…</p><div/><div/><div/></section>;}

/** Scoped to member editing. Desktop keeps its existing frame, focus and scroll. */
export function AdministrationEditorSupport(){
  useEffect(()=>{
    const dialog=document.getElementById("member-edit-title")?.closest<HTMLElement>("[role='dialog']");
    if(!dialog)return;
    const media=window.matchMedia("(max-width: 800px)"),overflow=document.body.style.overflow;
    const background=[...(dialog.closest(".modal-backdrop")?.parentElement?.children??[])].filter((node):node is HTMLElement=>node instanceof HTMLElement&&!node.contains(dialog)).map(node=>({node,inert:node.inert}));
    const resize=()=>{dialog.style.setProperty("--admin-editor-height",`${window.visualViewport?.height??window.innerHeight}px`);background.forEach(({node,inert})=>{node.inert=media.matches||inert;});document.body.style.overflow=media.matches?"hidden":overflow;};
    const focus=(event:FocusEvent)=>{if(media.matches&&event.target instanceof HTMLElement)event.target.scrollIntoView({block:"nearest"});};
    resize();media.addEventListener("change",resize);window.visualViewport?.addEventListener("resize",resize);dialog.addEventListener("focusin",focus);
    return()=>{media.removeEventListener("change",resize);window.visualViewport?.removeEventListener("resize",resize);dialog.removeEventListener("focusin",focus);background.forEach(({node,inert})=>{node.inert=inert;});document.body.style.overflow=overflow;};
  },[]);
  return null;
}
