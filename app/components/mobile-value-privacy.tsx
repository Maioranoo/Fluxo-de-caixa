"use client";

import {createContext,useCallback,useContext,useMemo,useState,useSyncExternalStore,type ReactNode} from "react";
import {formatMoney} from "../lib/finance-ui";

export const HIDDEN_MONEY="R$ •••••";
type PrivacyState={hidden:boolean;toggle:()=>void};
export const MobilePrivacyContext=createContext<PrivacyState>({hidden:false,toggle:()=>{}});

function subscribeDisplay(notify:()=>void) {
  const print=window.matchMedia("print");
  print.addEventListener("change",notify);
  return ()=>print.removeEventListener("change",notify);
}
const screenDisplay=()=>!window.matchMedia("print").matches;

/** Session memory only. Applies on every screen (mobile and desktop share the eye toggle); print always shows real values. */
export function MobilePrivacyProvider({children}:{children:ReactNode}) {
  const [concealed,setConcealed]=useState(false);
  const screen=useSyncExternalStore(subscribeDisplay,screenDisplay,()=>false);
  const toggle=useCallback(()=>setConcealed(current=>!current),[]);
  const value=useMemo(()=>({hidden:screen&&concealed,toggle}),[screen,concealed,toggle]);
  return <MobilePrivacyContext.Provider value={value}>{children}</MobilePrivacyContext.Provider>;
}

export const privacyMoney=(cents:number,hidden:boolean)=>hidden?HIDDEN_MONEY:formatMoney(cents);
export const privacySpokenMoney=(cents:number,hidden:boolean)=>hidden?"valor oculto":formatMoney(cents);
export function usePrivateMoney(){
  const {hidden,toggle}=useContext(MobilePrivacyContext);
  return {hidden,toggle,money:(cents:number)=>privacyMoney(cents,hidden),spokenMoney:(cents:number)=>privacySpokenMoney(cents,hidden)};
}

export function PrivacyEyeButton(){
  const {hidden,toggle}=usePrivateMoney();
  return <><button type="button" className="financial-privacy-toggle" onClick={toggle} aria-label={hidden?"Mostrar valores financeiros":"Ocultar valores financeiros"} aria-pressed={hidden}><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>{hidden&&<path d="m3 3 18 18"/>}</svg></button><span className="sr-only" role="status" aria-live="polite">{hidden?"Valores financeiros ocultos.":"Valores financeiros visíveis."}</span></>;
}
