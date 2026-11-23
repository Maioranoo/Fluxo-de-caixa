"use client";

import {createContext,useContext,useEffect,useId,useRef,useState,useSyncExternalStore,type Dispatch,type ReactNode,type SetStateAction} from "react";
import {MobileHistoryStore,type HistoryBrowser,type MobileRoute,type NavigationGuard} from "../lib/mobile-history";

const subscribeMobile=(notify:()=>void)=>{const media=window.matchMedia("(max-width: 800px)");media.addEventListener("change",notify);return()=>media.removeEventListener("change",notify);};
const mobileSnapshot=()=>window.matchMedia("(max-width: 800px)").matches;
const useMobile=()=>useSyncExternalStore(subscribeMobile,mobileSnapshot,()=>false);
const HistoryContext=createContext<MobileHistoryStore|null>(null);

function browserAdapter():HistoryBrowser {
  let restoration=0;
  return {
    get state(){return window.history.state?.ffMobileNavigation;},
    replace:state=>window.history.replaceState({...window.history.state,ffMobileNavigation:state},""),
    push:state=>window.history.pushState({...window.history.state,ffMobileNavigation:state},""),
    go:delta=>window.history.go(delta),
    listen:listener=>{const pop=(event:PopStateEvent)=>listener(event.state?.ffMobileNavigation);window.addEventListener("popstate",pop);return()=>window.removeEventListener("popstate",pop);},
    capture:()=>{
      const active=document.activeElement instanceof Element?document.activeElement:null;
      const row=active?.closest<HTMLElement>("[data-mobile-movement-id]");
      const key=active?.getAttribute("data-mobile-history-focus");
      const focus=row?`[data-mobile-movement-id="${row.dataset.mobileMovementId}"][data-mobile-movement-kind="${row.dataset.mobileMovementKind}"] .finora-expense-select`:key?`[data-mobile-history-focus="${CSS.escape(key)}"]`:active?.matches('input[type="search"]')?'.finora-mobile-statement input[type="search"]':active?.id?`#${CSS.escape(active.id)}`:"";
      return {top:window.scrollY,focus};
    },
    restore:(position,route)=>{
      const version=++restoration;
      requestAnimationFrame(()=>requestAnimationFrame(()=>{
        if(version!==restoration||!mobileSnapshot())return;
        const dialog=[...document.querySelectorAll<HTMLElement>('[role="dialog"]')].some(node=>node.getClientRects().length>0);
        if(!dialog&&!route.edit&&!route.deletion&&!route.menu&&!route.monthPicker){
          const saved=position.focus?document.querySelector<HTMLElement>(position.focus):null;
          const heading=[...document.querySelectorAll<HTMLElement>('[aria-label="Detalhes do lançamento"] h1, main h1, main h2')].find(node=>node.getClientRects().length>0);
          const target=saved?.getClientRects().length?saved:heading;
          if(target){if(!target.matches("input,button,a,[tabindex]"))target.tabIndex=-1;target.focus({preventScroll:true});}
        }
        window.scrollTo({top:position.top,behavior:"instant"});
      }));
    }
  };
}

export function MobileHistoryProvider({children}:{children:ReactNode}) {
  const [store]=useState(()=>new MobileHistoryStore(browserAdapter(),{restore:()=>{},confirm:async()=>false}));
  return <HistoryContext.Provider value={store}>{children}</HistoryContext.Provider>;
}
export function useMobileHistory(){return useContext(HistoryContext);}

/** Registers only while mobile. The dashboard still owns authorized data and mutations. */
export function useMobileHistoryBridge(route:MobileRoute,restore:(route:MobileRoute)=>void,ready:boolean,confirm:()=>Promise<boolean>) {
  const store=useMobileHistory(),mobile=useMobile();
  useEffect(()=>{
    if(!store||!mobile)return;
    const previous=window.history.scrollRestoration;window.history.scrollRestoration="manual";
    const capture=()=>store.capture();window.addEventListener("scroll",capture,{passive:true});
    const unload=(event:BeforeUnloadEvent)=>{if(store.preventUnload()){event.preventDefault();event.returnValue="";}};
    window.addEventListener("beforeunload",unload);
    return()=>{window.removeEventListener("scroll",capture);window.removeEventListener("beforeunload",unload);window.history.scrollRestoration=previous;store.stop();};
  },[store,mobile]);
  useEffect(()=>{
    if(!store||!mobile||!route.family)return;
    store.setHandlers(restore,confirm);store.start(route);store.observe(route);store.setReady(ready,route);
  },[store,mobile,route,restore,ready,confirm]);
  return store;
}

export function useMobileNavigationGuard(guard:NavigationGuard) {
  const store=useMobileHistory(),mobile=useMobile(),id=useId(),current=useRef(guard);
  useEffect(()=>{current.current=guard;},[guard]);
  useEffect(()=>{if(store&&mobile)return store.guard(id,()=>current.current);},[store,mobile,id]);
}
/** Pickers and local dialogs close before leaving their underlying screen. */
export function useMobileBackDismiss(close:()=>void,enabled=true){
  const store=useMobileHistory(),mobile=useMobile(),id=useId(),current=useRef(close);
  useEffect(()=>{current.current=close;},[close]);
  useEffect(()=>{if(store&&mobile&&enabled)return store.dismissOnBack(id,()=>current.current());},[store,mobile,enabled,id]);
}

/** Local fallback keeps standalone renders and the desktop behavior intact. */
export function useMobileViewState<T>(name:string,initial:T):[T,Dispatch<SetStateAction<T>>] {
  const store=useMobileHistory(),mobile=useMobile();
  const [local,setLocal]=useState(initial);
  const views=useSyncExternalStore(store?.subscribe??(()=>()=>{}),store?.snapshot??(()=>undefined),()=>undefined);
  const active=Boolean(mobile&&store?.active);
  const value=active?(views?.[name] as T|undefined)??initial:local;
  const set:Dispatch<SetStateAction<T>>=next=>{
    if(!active){setLocal(next);return;}
    const previous=store!.readView<T>(name)??initial;
    store!.replaceView(name,typeof next==="function"?(next as (value:T)=>T)(previous):next);
  };
  return [value,set];
}
