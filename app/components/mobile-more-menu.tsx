"use client";

import { useEffect, useRef } from "react";
import { Icon, type IconName } from "./icons";
import type { Household } from "../lib/finance-ui";

export type MobileMoreMenuProps = {
  allowIncome: boolean;
  isAdmin: boolean;
  households: Household[];
  selectedHousehold: string;
  householdName?: string;
  currentMember?: string;
  onNavigate: (id: string) => void;
  onHouseholdChange: (id: string) => void;
  onImport?: () => void;
};

function MenuRow({ title, description, icon, onClick }: { title: string; description: string; icon: IconName; onClick: () => void }) {
  return <button className="more-settings-row" type="button" onClick={onClick}>
    <Icon name={icon} size={24}/><span><strong>{title}</strong><small>{description}</small></span>
    <svg className="more-settings-chevron" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true" focusable="false"><path d="m9 6 6 6-6 6"/></svg>
  </button>;
}

export function MobileMoreMenu({ isAdmin, households, selectedHousehold, householdName, currentMember, onNavigate, onHouseholdChange, onImport }: MobileMoreMenuProps) {
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const media = window.matchMedia("(max-width: 800px)");
    let restore: (() => void) | undefined;
    const update = () => {
      restore?.(); restore = undefined;
      if (!media.matches) return;
      const overflow = document.body.style.overflow;
      const backdrop = root.current?.closest(".modal-backdrop");
      const background = [...(backdrop?.parentElement?.children ?? [])].filter((node): node is HTMLElement => node instanceof HTMLElement && node !== backdrop).map(node => ({ node, inert: node.inert }));
      background.forEach(({node}) => { node.inert = true; });
      document.body.style.overflow = "hidden";
      restore = () => { document.body.style.overflow = overflow; background.forEach(({node,inert}) => { node.inert = inert; }); };
    };
    update(); media.addEventListener("change", update);
    return () => { media.removeEventListener("change", update); restore?.(); previousFocus?.focus(); };
  }, []);
  const name = householdName || households.find(household => String(household.id) === selectedHousehold)?.name || "Família atual";
  return <div ref={root} className="more-settings-content">
    <section className="more-settings-family" aria-label="Família ativa">
      <span className="more-settings-avatar" aria-hidden="true"><Icon name="users" size={28}/></span>
      <div><small>Família ativa</small><strong>{name}</strong><p>{isAdmin ? "Administrador" : "Integrante"}{currentMember && currentMember !== (isAdmin ? "Administrador" : "Integrante") ? ` · ${currentMember}` : ""}</p></div>
    </section>
    {isAdmin && households.length > 0 && <label className="more-settings-selector">Selecionar carteira
      <select value={selectedHousehold} onChange={event => onHouseholdChange(event.target.value)}>{households.map(household => <option key={household.id} value={household.id}>{household.name}</option>)}</select>
    </label>}
    <section className="more-settings-group" aria-labelledby="more-navigation-heading"><h3 id="more-navigation-heading">Navegar</h3>
      <MenuRow title="Relatório" description="Veja como a família usa seu dinheiro" icon="report" onClick={() => onNavigate("relatorio")}/>
      {onImport && <MenuRow title="Importações" description="Importe e confira planilhas e faturas" icon="expenses" onClick={onImport}/>}
    </section>
    <section className="more-settings-group" aria-labelledby="more-organize-heading"><h3 id="more-organize-heading">Organizar</h3>
      <MenuRow title="Contas a Pagar e Receber" description="Acompanhe vencimentos, pagamentos e recebimentos" icon="bills" onClick={() => onNavigate("contas")}/>
      <MenuRow title="Metas e Limites" description="Planeje o orçamento do mês e das categorias" icon="wallet" onClick={() => onNavigate("metas")}/>
      <MenuRow title="Categorias" description="Organize a classificação dos lançamentos" icon="categories" onClick={() => onNavigate("categorias")}/>
    </section>
    {isAdmin && <section className="more-settings-group" aria-labelledby="more-admin-heading"><h3 id="more-admin-heading">Administração</h3>
      <MenuRow title="Painel administrativo" description="Famílias, integrantes e opções administrativas" icon="settings" onClick={() => onNavigate("admin")}/>
    </section>}
  </div>;
}
