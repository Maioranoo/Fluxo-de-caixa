"use client";

import { Children, isValidElement, useCallback, useEffect, useId, useMemo, useRef, useState, useSyncExternalStore, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes } from "react";
import { createPortal } from "react-dom";
import { Icon } from "./icons";
import { formatMoney, type Category, type CategoryKind } from "../lib/finance-ui";
import { CategoryIcon, categoryForMovement } from "./category-icon";
import { isValidDateInput, parseMoneyInput } from "../lib/validation";
import {useMobileBackDismiss} from "./mobile-history";

const subscribeMobile = (notify: () => void) => {
  const media = window.matchMedia("(max-width: 800px)");
  media.addEventListener("change", notify);
  return () => media.removeEventListener("change", notify);
};
const mobileSnapshot = () => window.matchMedia("(max-width: 800px)").matches;
const useFinancialMobile = () => useSyncExternalStore(subscribeMobile, mobileSnapshot, () => false);
const moneyText = (cents: number) => formatMoney(cents).replace(/^R\$\s*/, "");

export function maskFinancialMoney(raw: string) {
  if (!raw || !/^[\d.,\s]+$/.test(raw)) return raw;
  const digits = raw.replace(/\D/g, "").replace(/^0+(?=\d)/, "").padStart(3, "0");
  return `${digits.slice(0, -2).replace(/\B(?=(\d{3})+(?!\d))/g, ".")},${digits.slice(-2)}`;
}

export function stepFinancialDate(value: string, offset: number): string | null {
  if (!isValidDateInput(value)) return null;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day + offset));
  const next = date.toISOString().slice(0, 10);
  return isValidDateInput(next) ? next : null;
}

function changeNativeValue(element: HTMLInputElement | HTMLSelectElement, value: string) {
  const prototype = element instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(prototype, "value")!.set!.call(element, value);
  element.dispatchEvent(new Event(element instanceof HTMLSelectElement ? "change" : "input", { bubbles: true }));
}

export function FinancialMoneyInput(props: InputHTMLAttributes<HTMLInputElement>) {
  const mobile = useFinancialMobile();
  const [error, setError] = useState("");
  const errorId = useId();
  if (!mobile) return <input {...props}/>;
  const parsed = parseMoneyInput(props.value);
  return <><div className={`financial-money-field${error ? " has-error" : ""}`}><span aria-hidden="true">R$</span><input {...props} autoFocus={false} inputMode="numeric" value={parsed === null ? props.value : moneyText(parsed)} aria-invalid={error ? true : props["aria-invalid"]} aria-describedby={error ? errorId : props["aria-describedby"]}
    onChange={event => { event.currentTarget.setCustomValidity(""); setError(""); event.currentTarget.value = maskFinancialMoney(event.currentTarget.value); props.onChange?.(event); }}
    onInvalid={event => { props.onInvalid?.(event); if (!event.defaultPrevented) setError(event.currentTarget.validationMessage); }}
    onPaste={event => {
      event.preventDefault();
      const text = event.clipboardData.getData("text").trim();
      const cents = parseMoneyInput(text);
      if (text && cents === null) {
        const message = "Cole um valor válido, com no máximo duas casas decimais.";
        event.currentTarget.setCustomValidity(message); setError(message); return;
      }
      event.currentTarget.setCustomValidity(""); setError(""); changeNativeValue(event.currentTarget, cents === null ? "" : moneyText(cents));
    }}/></div>{error && <small className="financial-field-error" id={errorId} role="alert"><Icon name="retry" size={15}/>{error}</small>}</>;
}

type Option = { value: string; text: string; disabled: boolean };
type CategorySelectOptions = {categories: readonly Category[]; kind: CategoryKind};

/** Only numeric category IDs are decorated; special options remain unchanged. */
export function FinancialCategoryOptionIcon({value,categoryOptions,categoryById}: {value:string;categoryOptions?:CategorySelectOptions;categoryById?:ReadonlyMap<number,Category>}) {
  if(!categoryOptions||!/^[1-9]\d*$/.test(value)||!Number.isSafeInteger(Number(value)))return null;
  const catalog=categoryById??new Map(categoryOptions.categories.map(category=>[category.id,category]));
  return <CategoryIcon category={categoryForMovement(catalog,Number(value),categoryOptions.kind)} size={28}/>;
}
function optionText(node: ReactNode): string {
  return Children.toArray(node).map(item => isValidElement<{ children?: ReactNode }>(item) ? optionText(item.props.children) : String(item)).join("");
}
function optionsFrom(children: ReactNode): Option[] {
  return Children.toArray(children).flatMap(child => isValidElement<{value?: string | number; children?: ReactNode; disabled?: boolean}>(child) && child.type === "option" ? [{ value: String(child.props.value ?? optionText(child.props.children)), text: optionText(child.props.children), disabled: Boolean(child.props.disabled) }] : []);
}

function FinancialSelectionSheet({ label, options, value, host, onChoose, onClose, categoryOptions, categoryById }: { label: string; options: Option[]; value: string; host: HTMLElement; onChoose: (value: string) => void; onClose: () => void; categoryOptions?:CategorySelectOptions; categoryById:ReadonlyMap<number,Category> }) {
  useMobileBackDismiss(onClose);
  const sheetRef = useRef<HTMLElement>(null);
  const backdropRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  useEffect(() => {
    const sheet = sheetRef.current!;
    const previous = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const background = [...host.children].filter((node): node is HTMLElement => node instanceof HTMLElement && node !== backdropRef.current).map(node => ({node, inert: node.inert}));
    background.forEach(({node}) => { node.inert = true; });
    const options = () => [...sheet.querySelectorAll<HTMLButtonElement>("[role='option']:not(:disabled)")];
    const focusable = () => [...sheet.querySelectorAll<HTMLButtonElement>("button:not(:disabled)")];
    const selected = sheet.querySelector<HTMLButtonElement>("[aria-selected='true']:not(:disabled)") ?? focusable()[0];
    selected?.focus(); selected?.scrollIntoView({block:"nearest"});
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") { event.preventDefault(); event.stopImmediatePropagation(); onClose(); }
      if (event.key === "Tab") {
        const items = focusable(); const index = items.indexOf(document.activeElement as HTMLButtonElement);
        if (event.shiftKey && index <= 0) { event.preventDefault(); items.at(-1)?.focus(); }
        else if (!event.shiftKey && index === items.length - 1) { event.preventDefault(); items[0]?.focus(); }
        event.stopImmediatePropagation();
      }
      if (["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) {
        event.preventDefault(); event.stopImmediatePropagation();
        const items = options(); const current = items.indexOf(document.activeElement as HTMLButtonElement);
        const next = event.key === "Home" ? 0 : event.key === "End" ? items.length - 1 : (current + (event.key === "ArrowDown" ? 1 : -1) + items.length) % items.length;
        items[next]?.focus();
      }
    };
    // Capture prevents Escape/Tab from also closing/trapping the financial editor underneath.
    document.addEventListener("keydown", onKey, true);
    return () => { document.removeEventListener("keydown", onKey, true); background.forEach(({node,inert}) => { node.inert = inert; }); document.body.style.overflow = overflow; previous?.focus(); };
  }, [host, onClose]);
  return createPortal(<div ref={backdropRef} className="financial-selection-backdrop" onMouseDown={event => { event.stopPropagation(); if (event.target === event.currentTarget) onClose(); }} onClick={event => event.stopPropagation()}>
    <section ref={sheetRef} className="financial-selection-sheet" role="dialog" aria-modal="true" aria-labelledby={titleId}>
      <header><h2 id={titleId}>{label}</h2><button type="button" aria-label={`Fechar seleção de ${label}`} onClick={onClose}><Icon name="close" size={24}/></button></header>
      <div role="listbox" aria-label={label}>{options.map(option => <button key={option.value} type="button" role="option" aria-selected={option.value === value} disabled={option.disabled} onClick={() => onChoose(option.value)}><FinancialCategoryOptionIcon value={option.value} categoryOptions={categoryOptions} categoryById={categoryById}/><span>{option.text}</span>{option.value === value && <Icon name="check"/>}</button>)}</div>
    </section>
  </div>, host);
}

export function FinancialSelect({ label, categoryOptions, ...props }: SelectHTMLAttributes<HTMLSelectElement> & {label: string; categoryOptions?:CategorySelectOptions}) {
  const mobile = useFinancialMobile();
  const native = useRef<HTMLSelectElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const [host, setHost] = useState<HTMLElement | null>(null);
  const open = Boolean(host);
  const [error, setError] = useState("");
  const errorId = useId();
  const options = optionsFrom(props.children);
  const close = useCallback(() => { setHost(null); requestAnimationFrame(() => trigger.current?.focus()); }, [setHost]);
  const selected = options.find(option => option.value === String(props.value ?? ""));
  const categoryById=useMemo(()=>new Map(categoryOptions?.categories.map(category=>[category.id,category])),[categoryOptions?.categories]);
  // Category selectors show the icon catalog on every screen; other selectors stay native on desktop.
  if (!mobile && !categoryOptions) return <select {...props}/>;
  return <><div className="financial-select-field"><select {...props} ref={native} className="financial-native-select" tabIndex={-1} aria-hidden="true" onInvalid={event => { event.preventDefault(); props.onInvalid?.(event); if (!props.onInvalid) { setError(event.currentTarget.validationMessage); trigger.current?.focus(); } }}/><button ref={trigger} type="button" className={`financial-select-trigger${error ? " has-error" : ""}`} disabled={props.disabled} aria-label={`${label}: ${selected?.text ?? "Selecionar"}`} aria-haspopup="dialog" aria-expanded={open} data-invalid={error || props["aria-invalid"] ? "true" : undefined} aria-describedby={error ? errorId : props["aria-describedby"]} onClick={event => { event.preventDefault(); (document.activeElement as HTMLElement)?.blur(); setHost(native.current?.closest<HTMLElement>("[role='dialog']") ?? document.body); }}>{selected && <FinancialCategoryOptionIcon value={selected.value} categoryOptions={categoryOptions} categoryById={categoryById}/>}<span>{selected?.text ?? "Selecionar"}</span><svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><path d="m5 7 5 5 5-5"/></svg></button></div>
    {error && <small className="financial-field-error" id={errorId} role="alert">{error}</small>}
    {host && <FinancialSelectionSheet categoryOptions={categoryOptions} categoryById={categoryById} label={label} options={options} value={String(props.value ?? "")} host={host} onClose={close} onChoose={value => { if (props.disabled || !native.current) return; setError(""); changeNativeValue(native.current, value); close(); }}/>}</>;
}

export function FinancialDateInput(props: InputHTMLAttributes<HTMLInputElement>) {
  const mobile = useFinancialMobile();
  const native = useRef<HTMLInputElement>(null);
  if (!mobile || props.type !== "date") return <input {...props}/>;
  const value = String(props.value ?? "");
  const min = String(props.min ?? "2000-01-01"), max = String(props.max ?? "2200-12-31");
  const previous = stepFinancialDate(value, -1), next = stepFinancialDate(value, 1);
  const today = new Intl.DateTimeFormat("sv-SE", {timeZone:"America/Sao_Paulo"}).format(new Date());
  const choose = (date: string) => { if (native.current) changeNativeValue(native.current, date); };
  return <><div className="financial-date-field"><button type="button" aria-label="Dia anterior" disabled={props.disabled || !previous || previous < min} onClick={event => { event.preventDefault(); if (previous) choose(previous); }}><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="m14 6-6 6 6 6"/></svg></button><input {...props} ref={native} aria-label={props["aria-label"] ?? "Data"}/><button type="button" aria-label="Dia seguinte" disabled={props.disabled || !next || next > max} onClick={event => { event.preventDefault(); if (next) choose(next); }}><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg></button></div>{value !== today && <button type="button" className="financial-today" disabled={props.disabled} onClick={event => { event.preventDefault(); choose(today); }}>Usar a data de hoje</button>}</>;
}

export function FinancialFormHeader({ income, allowIncome, onNavigate }: {income: boolean; allowIncome: boolean; onNavigate: (tab: string) => void}) {
  return <header className="financial-form-header"><h1>Nova transação</h1><p>Registre suas movimentações</p><div className="financial-type-chips">{allowIncome ? <><button type="button" aria-pressed={!income} className={!income ? "active" : undefined} onClick={() => onNavigate("novo")}>Despesa</button><button type="button" aria-pressed={income} className={income ? "active" : undefined} onClick={() => onNavigate("nova-entrada")}>Receita</button></> : <span>Despesa</span>}</div></header>;
}

/** Restrict viewport/scroll adjustments to an active mobile financial form/editor. */
export function FinancialFormSupport({ scope }: {scope: string}) {
  useEffect(() => {
    const media = window.matchMedia("(max-width: 800px)");
    const oldOverflow = document.body.style.overflow;
    let locked = false;
    const update = () => {
      const editor = document.querySelector<HTMLElement>(".financial-editor-modal");
      if (editor && media.matches) {
        editor.style.setProperty("--financial-dialog-height", `${window.visualViewport?.height ?? window.innerHeight}px`);
        document.body.style.overflow = "hidden"; locked = true;
      } else if (locked) { document.body.style.overflow = oldOverflow; locked = false; }
    };
    const focus = (event: FocusEvent) => { if (media.matches && event.target instanceof HTMLElement && event.target.matches("input, select") && event.target.closest(".financial-form-surface, .financial-editor-modal")) requestAnimationFrame(() => (event.target as HTMLElement).scrollIntoView({block:"nearest"})); };
    update(); window.visualViewport?.addEventListener("resize", update); media.addEventListener("change", update); document.addEventListener("focusin", focus);
    return () => { window.visualViewport?.removeEventListener("resize", update); media.removeEventListener("change", update); document.removeEventListener("focusin", focus); if (locked) document.body.style.overflow = oldOverflow; };
  }, [scope]);
  return null;
}
