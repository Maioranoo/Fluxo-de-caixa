import { BrandMark } from "./brand-mark";
import { Icon, type IconName } from "./icons";
import type { Household } from "../lib/finance-ui";
import { MobileMoreMenu, type MobileMoreMenuProps } from "./mobile-more-menu";

export type NavigationItem = { id: string; icon: IconName; label: string };

export function AppSidebar({ items, tab, onNavigate, isAdmin, households, selectedHousehold, householdName, onHouseholdChange }: { items: NavigationItem[]; tab: string; onNavigate: (id: string) => void; isAdmin: boolean; households: Household[]; selectedHousehold: string; householdName: string; onHouseholdChange: (id: string) => void }) {
  return <aside className="app-sidebar"><div className="brand"><span><BrandMark/></span><div><strong>Finanças</strong><small>da família</small></div></div><nav aria-label="Navegação principal">{items.map(item => <button key={item.id} className={tab === item.id ? "active" : ""} aria-current={tab === item.id ? "page" : undefined} onClick={() => onNavigate(item.id)}><i><Icon name={item.icon}/></i><span>{item.label}</span></button>)}</nav><div className="side-note"><span className="side-note-label">{isAdmin ? "Administrador" : "Carteira atual"}</span>{isAdmin && households.length ? <select aria-label="Selecionar carteira" value={selectedHousehold} onChange={event => onHouseholdChange(event.target.value)}>{households.map(household => <option key={household.id} value={household.id}>{household.name}</option>)}</select> : <strong>{householdName}</strong>}{isAdmin && <button className={tab === "admin" ? "admin-link active" : "admin-link"} onClick={() => onNavigate("admin")}><Icon name="settings"/><span>Painel administrativo</span></button>}</div></aside>;
}

function MobileTabIcon({ id, active, fallback }: { id: string; active: boolean; fallback: IconName }) {
  const shape = id === "resumo" ? active
    ? <path fill="currentColor" stroke="none" d="m12 2 11 9h-3v11h-6v-7h-4v7H4V11H1Z"/>
    : <path d="m3 11 9-8 9 8M5 10v11h5v-7h4v7h5V10"/>
    : id === "gastos" ? <><path d="M4 8h16m-4-4 4 4-4 4M20 16H4m4-4-4 4 4 4"/></>
    : id === "lancar" || id === "novo" ? <><circle cx="12" cy="12" r="9" fill={active ? "currentColor" : "none"}/><path d="M12 7v10M7 12h10" stroke={active ? "var(--paper)" : "currentColor"}/></>
    : id === "metas" ? <><path d="M4 6h14a2 2 0 0 1 2 2v11H4a2 2 0 0 1-2-2V6a3 3 0 0 1 3-3h11" fill={active ? "currentColor" : "none"}/><path d="M15 11h5v5h-5a2.5 2.5 0 0 1 0-5Z" fill={active ? "var(--paper)" : "none"} stroke={active ? "var(--paper)" : "currentColor"}/></>
    : id === "mais" ? <><circle cx="5" cy="12" r="1.5" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.5" fill="currentColor" stroke="none"/><circle cx="19" cy="12" r="1.5" fill="currentColor" stroke="none"/></>
    : null;
  return shape ? <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">{shape}</svg> : <Icon name={fallback} size={24}/>;
}

export function MobileNavigation({ items, tab, onNavigate }: { items: NavigationItem[]; tab: string; onNavigate: (id: string) => void }) {
  return <nav className="mobile-bottom-nav" aria-label="Navegação principal">{items.map(item => <button key={item.id} type="button" className={tab === item.id ? "active" : undefined} aria-current={tab === item.id ? "page" : undefined} onClick={() => onNavigate(item.id)}><MobileTabIcon id={item.id} active={tab === item.id} fallback={item.icon}/><span>{item.label}</span></button>)}</nav>;
}

export function MobileWalletContext({ householdName, isAdmin }: { householdName: string; isAdmin: boolean }) {
  return <div className="mobile-wallet-context mobile-only"><strong>{householdName}</strong><span>{isAdmin ? "Administrador" : "Carteira da família"}</span></div>;
}

export function MobileMoreOptions(props: MobileMoreMenuProps) {
  const { allowIncome, isAdmin, households, selectedHousehold, onNavigate, onHouseholdChange } = props;
  return <><div className="mobile-more-options more-desktop-content">
    {allowIncome && <button type="button" onClick={() => onNavigate("entradas")}><Icon name="income"/><span>Entradas</span></button>}
    <button type="button" onClick={() => onNavigate("categorias")}><Icon name="categories"/><span>Categorias</span></button>
    <button type="button" onClick={() => onNavigate("relatorio")}><Icon name="report"/><span>Relatório</span></button>
    <button type="button" onClick={() => onNavigate("contas")}><Icon name="bills"/><span>Contas a pagar e receber</span></button>
    <button type="button" onClick={() => onNavigate("metas")}><Icon name="wallet"/><span>Metas e Limites</span></button>
    {isAdmin && <>
      <button type="button" onClick={() => onNavigate("admin")}><Icon name="settings"/><span>Painel administrativo</span></button>
      {households.length > 0 && <label>Selecionar carteira<select value={selectedHousehold} onChange={event => onHouseholdChange(event.target.value)}>{households.map(household => <option key={household.id} value={household.id}>{household.name}</option>)}</select></label>}
    </>}
  </div><MobileMoreMenu {...props}/></>;
}

export function PageHeader({ eyebrow, title, monthLabel, onOpenMonth }: { eyebrow: string; title: string; monthLabel: string; onOpenMonth: () => void }) {
  return <header className="app-header"><div><p>{eyebrow}</p><h1>{title}</h1></div><button className="month-trigger" type="button" onClick={onOpenMonth} aria-haspopup="dialog"><Icon name="calendar"/><span><small>Período</small><b>{monthLabel}</b></span></button></header>;
}
