"use client";
import {useEffect,useState,useSyncExternalStore} from "react";
import type {StatementClient,StatementReadQuery,StatementReadResult} from "../lib/statement-client";
const subscribe=(notify:()=>void)=>{const media=window.matchMedia("(max-width:800px)");media.addEventListener("change",notify);return()=>media.removeEventListener("change",notify);};
export function useHistoricalStatement(client:StatementClient|undefined,query:StatementReadQuery,pages:number,revision:unknown,retry=0){
  const mobile=useSyncExternalStore(subscribe,()=>window.matchMedia("(max-width:800px)").matches,()=>false);
  const key=JSON.stringify(query);
  const [result,setResult]=useState<{key:string;revision:unknown;data?:StatementReadResult;error?:string;pages:number}|null>(null);
  useEffect(()=>{
    if(!client||!mobile)return;
    const controller=new AbortController();let active=true;
    const requested=JSON.parse(key) as StatementReadQuery;
    client.read(requested,pages,revision,controller.signal).then(data=>{if(active)setResult(previous=>({key,revision,data:{...data,changed:data.changed||Boolean(previous?.key===key&&previous.revision===revision&&previous.data?.changed)},pages}));}).catch(error=>{if(active&&!controller.signal.aborted)setResult(previous=>({key,revision,pages,data:previous?.key===key&&previous.revision===revision?previous.data:undefined,error:error instanceof Error?error.message:"Não foi possível consultar o Extrato."}));});
    return()=>{active=false;controller.abort();};
  },[client,key,pages,revision,retry,mobile]);
  const current=result?.key===key&&result.revision===revision?result:null;
  return {data:current?.data,error:current?.error,loading:!current||current.pages!==pages,ready:Boolean(current&&current.pages===pages)};
}
