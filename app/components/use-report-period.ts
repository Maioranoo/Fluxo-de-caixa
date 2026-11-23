"use client";

import {useEffect,useRef,useState,useSyncExternalStore} from "react";
import {useMobileHistory} from "./mobile-history";
import type {ReportMonthCount} from "../lib/report-period";

const subscribe=(notify:()=>void)=>{const media=window.matchMedia("(max-width: 800px)");media.addEventListener("change",notify);return()=>media.removeEventListener("change",notify);};

/** Mirror only the duration across breakpoints; saved mobile history takes precedence. */
export function useReportPeriod():[ReportMonthCount,(months:ReportMonthCount)=>void] {
  const history=useMobileHistory(),family=useRef("");
  const mobile=useSyncExternalStore(subscribe,()=>window.matchMedia("(max-width: 800px)").matches,()=>false);
  const [state]=useState(()=>{
    let value:ReportMonthCount=1;const listeners=new Set<()=>void>();
    return {snapshot:()=>value,subscribe:(notify:()=>void)=>{listeners.add(notify);return()=>{listeners.delete(notify);};},set:(next:ReportMonthCount)=>{if(next!==value){value=next;listeners.forEach(notify=>notify());}}};
  });
  const months=useSyncExternalStore(state.subscribe,state.snapshot,():ReportMonthCount=>1);
  useEffect(()=>{
    if(!mobile||!history)return;
    const sync=()=>{
      if(!history.active)return;
      if(family.current&&family.current!==history.route.family)state.set(1);
      family.current=history.route.family;
      const saved=history.readView<ReportMonthCount>("report-month-count");
      if(saved!==undefined)state.set(saved);
      else history.replaceView("report-month-count",state.snapshot());
    };
    const unsubscribe=history.subscribe(sync);sync();return unsubscribe;
  },[mobile,history,state]);
  return [months,count=>{state.set(count);if(mobile&&history?.active)history.replaceView("report-month-count",count);}];
}
