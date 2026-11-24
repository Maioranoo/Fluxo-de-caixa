import type {StatementPayload} from "./statement";
import type {StatementQuery} from "./statement-query";
export type StatementReadQuery=Omit<StatementQuery,"cursor">&{householdId:string;allowIncome:boolean};
export type StatementReadResult=StatementPayload&{loadedPages:number;changed:boolean};
export function statementQueryParams(query:StatementReadQuery){
  const p=new URLSearchParams();const period=query.period;
  if(period.mode==="all")p.set("all","true");else if(period.mode==="month")p.set("month",period.month);else{p.set("from",period.from);p.set("to",period.to);}
  p.set("type",query.type);p.set("category",query.category);if(query.categoryType)p.set("categoryType",query.categoryType);if(query.q)p.set("q",query.q);p.set("payment",query.payment);p.set("limit",String(query.limit));return p;
}
/** Per-panel memory only. No cursor, row or value is persisted in browser storage/history. */
export function createStatementClient(fetcher:typeof fetch=fetch){
  const cache=new Map<string,{revision:unknown;pages:StatementPayload[]}>();let generation=0;
  const invalidate=()=>{generation++;cache.clear();};
  async function read(query:StatementReadQuery,wanted:number,revision:unknown,signal?:AbortSignal):Promise<StatementReadResult>{
    const key=JSON.stringify(query),version=generation,previous=cache.get(key);let changed=Boolean(previous&&previous.revision!==revision);
    let pages=previous&&previous.revision===revision?[...previous.pages]:[];if(changed)wanted=1;
    const check=()=>{if(signal?.aborted||version!==generation)throw new DOMException("Leitura substituída","AbortError");};
    const get=async(cursor:string|null)=>{
      check();const params=statementQueryParams(query);if(cursor)params.set("cursor",cursor);
      let response:Response,body:StatementPayload&{error?:string};
      try{response=await fetcher(`/api/statement?${params}`,{cache:"no-store",headers:{"x-household-id":query.householdId},signal});body=await response.json();}
      catch(error){if(signal?.aborted)throw error;throw new Error("Não foi possível consultar o Extrato. Verifique a conexão e tente novamente.");}check();
      if(response.status===409&&cursor)return null;
      if(!response.ok||body.error)throw new Error(body.error??"Não foi possível consultar o Extrato.");
      if(String(body.household.id)!==query.householdId||body.household.allowIncome!==query.allowIncome)throw new Error("A família mudou. Atualize o Extrato.");
      return body;
    };
    while(!pages.length||pages.length<wanted&&pages.at(-1)!.page.nextCursor){
      const next=await get(pages.at(-1)?.page.nextCursor??null);
      if(!next){pages=[];changed=true;wanted=1;continue;}
      if(pages.length&&next.page.revision!==pages[0].page.revision){pages=[];changed=true;wanted=1;continue;}
      pages.push(next);
    }
    check();cache.delete(key);cache.set(key,{revision,pages});while(cache.size>8)cache.delete(cache.keys().next().value!);
    const identities=new Set<string>(),rows=pages.flatMap(page=>page.rows).filter(row=>{const id=`${row.type}:${row.record.id}`;if(identities.has(id))return false;identities.add(id);return true;});
    return {...pages[0],rows,page:pages.at(-1)!.page,loadedPages:pages.length,changed};
  }
  function find(householdId:string,type:"expense",id:number,revision?:unknown):import("./finance-ui").Expense|null;
  function find(householdId:string,type:"income",id:number,revision?:unknown):import("./finance-ui").Income|null;
  function find(householdId:string,type:"expense"|"income",id:number,revision?:unknown){for(const entry of [...cache.values()].reverse()){if(revision!==undefined&&entry.revision!==revision)continue;for(const page of entry.pages){if(String(page.household.id)!==householdId||type==="income"&&!page.household.allowIncome)continue;const row=page.rows.find(row=>row.type===type&&row.record.id===id);if(row)return row.record;}}return null;}
  return {read,invalidate,find};
}
export type StatementClient=ReturnType<typeof createStatementClient>;
