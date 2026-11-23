"use client";

import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { Icon, type IconName } from "./icons";
import {useMobileBackDismiss,useMobileNavigationGuard} from "./mobile-history";

/** Adds keyboard containment to legacy editors only on the mobile surface. */
export function useMobileEditorFocus(titleId: string | null) {
  const returnFocus = useRef<HTMLElement | null>(null);
  const activeEditor = useRef(titleId);
  useEffect(() => { activeEditor.current = titleId; }, [titleId]);
  useEffect(() => {
    const remember = (event: FocusEvent) => {
      if (!activeEditor.current && event.target instanceof HTMLElement && !event.target.closest(".modal-backdrop")) returnFocus.current = event.target;
    };
    document.addEventListener("focusin", remember);
    return () => document.removeEventListener("focusin", remember);
  }, []);
  useEffect(() => {
    if (!titleId) return;
    const media = window.matchMedia("(max-width: 800px)");
    const dialog = document.getElementById(titleId)?.closest<HTMLElement>("[role='dialog']");
    if (!dialog) return;
    const focusable = () => [...dialog.querySelectorAll<HTMLElement>("input, select, button, [href], [tabindex]:not([tabindex='-1'])")].filter(item => !item.hasAttribute("disabled") && item.getClientRects().length > 0);
    const contain = (event: KeyboardEvent) => {
      if (!media.matches || event.key !== "Tab") return;
      const items = focusable(), first = items[0], last = items.at(-1);
      if (!first || !last) return;
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    };
    const keepInside = (event: FocusEvent) => {
      if (media.matches && event.target instanceof Node && !dialog.contains(event.target)) focusable()[0]?.focus();
    };
    document.addEventListener("keydown", contain);
    document.addEventListener("focusin", keepInside);
    return () => {
      document.removeEventListener("keydown", contain);
      document.removeEventListener("focusin", keepInside);
      if (media.matches && returnFocus.current?.isConnected) returnFocus.current.focus();
    };
  }, [titleId]);
}

export function Panel({ title, eyebrow, action, children, className = "" }: { title: string; eyebrow?: string; action?: ReactNode; children: ReactNode; className?: string }) {
  return <section className={`panel ${className}`.trim()}><div className="panel-heading"><div>{eyebrow && <span className="eyebrow">{eyebrow}</span>}<h2>{title}</h2></div>{action}</div>{children}</section>;
}

export function EmptyState({ icon = "wallet", title, description, action }: { icon?: IconName; title: string; description: string; action?: ReactNode }) {
  return <div className="empty-state"><span className="empty-state-icon"><Icon name={icon}/></span><div><strong>{title}</strong><p>{description}</p></div>{action}</div>;
}

export function Empty({ text }: { text: string }) {
  return <EmptyState title={text} description="Os dados aparecerão aqui assim que houver um lançamento."/>;
}

export function IconButton({ icon, label, tone = "neutral", ...props }: { icon: IconName; label: string; tone?: "neutral" | "danger" } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type="button" className={`icon-button ${tone === "danger" ? "delete-icon" : "edit-icon"}`} aria-label={label} title={label} {...props}><Icon name={icon}/></button>;
}

const subscribeNotice=(notify:()=>void)=>{const media=window.matchMedia("(max-width: 800px)");media.addEventListener("change",notify);return()=>media.removeEventListener("change",notify);};
export function StatusNotice({ message, tone = "success", onClose }: { message: string; tone?: "success" | "error" | "info"; onClose: () => void }) {
  const mobile=useSyncExternalStore(subscribeNotice,()=>window.matchMedia("(max-width: 800px)").matches,()=>false);
  const pending=mobile&&tone==="info"&&/^(salvando|criando|apagando|excluindo|atualizando)/i.test(message);
  return <div className={`notice ${tone}`} role={tone === "error" ? "alert" : "status"}>{pending?<span className="mobile-feedback-spinner" aria-hidden="true"/>:<Icon name={tone === "success" ? "check" : mobile&&tone==="error"?"alert":"retry"}/>}<span>{message}</span><IconButton icon="close" label="Fechar mensagem" onClick={onClose}/></div>;
}

export function LoadingSkeleton() {
  return <div className="skeleton-layout" role="status" aria-label="Carregando seus dados"><div className="skeleton-card large"/><div className="skeleton-card"/><div className="skeleton-card"/><div className="skeleton-panel"/><div className="skeleton-panel"/></div>;
}

export function DialogFrame({ titleId, title, description, onClose, children, className = "", footer, protectChanges = false, busy = false, mobileBusy = false }: { titleId: string; title: string; description?: string; onClose: () => void; children: ReactNode | ((close: () => void) => ReactNode); className?: string; footer?: ReactNode | ((close: () => void) => ReactNode); protectChanges?: boolean; busy?: boolean; mobileBusy?:boolean }) {
  const mobile=useSyncExternalStore(subscribeNotice,()=>window.matchMedia("(max-width: 800px)").matches,()=>false);
  const blocked=busy||(mobile&&mobileBusy);
  const dialogRef = useRef<HTMLElement>(null);
  const previousFocus = useRef<HTMLElement | null>(null);
  const [dirty, setDirty] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  useMobileNavigationGuard({dirty:protectChanges&&dirty,busy:blocked,discard:()=>setDirty(false)});
  const continueRef = useRef<HTMLButtonElement>(null);
  const requestClose = () => {
    if (blocked) return;
    if (protectChanges && dirty && window.matchMedia("(max-width: 800px)").matches) setConfirmDiscard(true);
    else onClose();
  };
  const requestRef = useRef(requestClose);
  const ownedHistory=["mobile-more-title","mobile-launch-title","month-modal-title","expense-edit-title","income-edit-title","member-edit-title","expense-delete-title","category-delete-title","mobile-navigation-leave-title"].includes(titleId)||className.includes("finora-expense-filter-dialog");
  useMobileBackDismiss(()=>requestRef.current(),!ownedHistory);
  useEffect(() => { requestRef.current = requestClose; });
  useEffect(() => { if (confirmDiscard) continueRef.current?.focus(); }, [confirmDiscard]);
  useEffect(() => {
    previousFocus.current = document.activeElement as HTMLElement;
    const dialog = dialogRef.current;
    const focusable = dialog?.querySelector<HTMLElement>("input, select, button, [href], [tabindex]:not([tabindex='-1'])");
    focusable?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if(window.matchMedia("(max-width: 800px)").matches&&dialog&&!dialog.contains(document.activeElement))return;
      if (event.key === "Escape") { event.preventDefault(); requestRef.current(); }
      if (event.key !== "Tab" || !dialog) return;
      const items = [...dialog.querySelectorAll<HTMLElement>("input, select, button, [href], [tabindex]:not([tabindex='-1'])")].filter(item => !item.hasAttribute("disabled") && item.getClientRects().length > 0);
      if (!items.length) return;
      const first = items[0]; const last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => { document.removeEventListener("keydown", onKeyDown); previousFocus.current?.focus(); };
  }, []);
  return <div className="modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) requestClose(); }}><section ref={dialogRef} className={`edit-modal ${className}`.trim()} role="dialog" aria-modal="true" aria-labelledby={titleId} aria-describedby={description ? `${titleId}-description` : undefined} onChangeCapture={() => setDirty(true)}><div className="dialog-heading"><div><h2 id={titleId}>{title}</h2>{description && <p id={`${titleId}-description`}>{description}</p>}</div><IconButton icon="close" label="Fechar" disabled={blocked} onClick={requestClose}/></div><div hidden={confirmDiscard}>{typeof children === "function" ? children(requestClose) : children}{footer && <div className="modal-actions">{typeof footer === "function" ? footer(requestClose) : footer}</div>}</div>{confirmDiscard && <div role="group" aria-label="Alterações não salvas"><p>Descartar as alterações não salvas?</p><div className="modal-actions"><button ref={continueRef} type="button" className="secondary" onClick={() => { setConfirmDiscard(false); requestAnimationFrame(() => dialogRef.current?.querySelector<HTMLElement>("input, select")?.focus()); }}>Continuar editando</button><button type="button" className="danger-button" onClick={onClose}>Descartar alterações</button></div></div>}</section></div>;
}

const subscribeMobile = (callback: () => void) => { const media = window.matchMedia("(max-width: 800px)"); media.addEventListener("change", callback); return () => media.removeEventListener("change", callback); };
const mobileSnapshot = () => window.matchMedia("(max-width: 800px)").matches;

/** Desktop retains its existing editor structure; mobile shares the accessible frame. */
export function EditorFrame({ titleId, title, onClose, children, busy = false, error, financial = false }: { titleId: string; title: string; onClose: () => void; children: (close: () => void) => ReactNode; busy?: boolean; error?: string; financial?: boolean }) {
  const mobile = useSyncExternalStore(subscribeMobile, mobileSnapshot, () => false);
  const close = () => { if (!busy) onClose(); };
  const body = (requestClose: () => void) => <>{error && <p className="delete-confirm-error" role="alert">{error}</p>}{children(requestClose)}</>;
  if (mobile) return <DialogFrame titleId={titleId} title={title} description={financial ? "Altere os dados e salve as mudanças." : undefined} className={financial ? "financial-editor-modal" : ""} onClose={onClose} protectChanges busy={busy}>{body}</DialogFrame>;
  return <div className="modal-backdrop" onClick={titleId === "member-edit-title" ? close : undefined}><section className={titleId === "member-edit-title" ? "edit-modal member-edit-modal" : "edit-modal"} role="dialog" aria-modal="true" aria-labelledby={titleId} onClick={event => event.stopPropagation()}><h2 id={titleId}>{title}</h2>{body(close)}</section></div>;
}

/** Keeps desktop browser confirmations and uses the shared mobile dialog. */
export function useResponsiveConfirm() {
  const [pending, setPending] = useState<{ message: string; financial: boolean; resolve: (value: boolean) => void } | null>(null);
  const confirmAction = (message: string, financial = false): Promise<boolean> => {
    if (!mobileSnapshot()) return Promise.resolve(window.confirm(message));
    return new Promise(resolve => setPending({ message, financial, resolve }));
  };
  const finish = (value: boolean) => { pending?.resolve(value); setPending(null); };
  const confirmation = pending && <DialogFrame titleId="action-confirm-title" title="Confirmar ação" description={pending.message} className={pending.financial ? "financial-delete-confirm" : ""} onClose={() => finish(false)} footer={<><button type="button" className="secondary" onClick={() => finish(false)}>Cancelar</button><button type="button" className="danger-button" onClick={() => finish(true)}>Confirmar</button></>}>{null}</DialogFrame>;
  return { confirmAction, confirmation };
}
