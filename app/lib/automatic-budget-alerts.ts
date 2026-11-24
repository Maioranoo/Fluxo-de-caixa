import {isBudgetAlertResponse,type BudgetAlert} from "./budget-alerts.ts";
import {validBudgetMonths} from "./budget-affected-months.ts";
import {isBudgetResponse} from "./budget-presentation.ts";

type Callbacks={fetcher?:typeof fetch;onAlerts:(alerts:BudgetAlert[])=>void;onInvalidate:(months:string[])=>void;onError:(message:string)=>void};
const failure="Operação financeira concluída. Não foi possível verificar todos os limites. Use “Verificar alertas” em Metas e Limites.";

/** Created per active household. Never called from a financial GET or an optimistic update. */
export function createAutomaticBudgetAlertQueue(householdId:string,callbacks:Callbacks){
  const fetcher=callbacks.fetcher??fetch,months=new Set<string>();
  const versions=new Map<string,number>(),held=new Map<string,BudgetAlert[]>();
  let running:Promise<void>|null=null,epoch=0,controller:AbortController|null=null;
  async function drain(){
    while(months.size){
      const month=months.values().next().value!;months.delete(month);
      const generation=epoch,version=versions.get(month),own=new AbortController();controller=own;
      try{
        const signal=AbortSignal.any([own.signal,AbortSignal.timeout(15000)]);
        const response=await fetcher("/api/budgets/alerts",{method:"POST",headers:{"Content-Type":"application/json","x-household-id":householdId},body:JSON.stringify({month}),signal});
        const data=await response.json();if(generation!==epoch)continue;
        if(!response.ok||!isBudgetAlertResponse(data,householdId,month))throw new Error("Verificação não confirmada.");
        const merged=new Map((held.get(month)??[]).map(a=>[a.budgetId,a]));
        for(const alert of data.alerts){if(!merged.has(alert.budgetId)||merged.get(alert.budgetId)!.threshold<alert.threshold)merged.set(alert.budgetId,alert);}
        const claimed=[...merged.values()];
        if(version!==versions.get(month)){held.set(month,claimed);continue;}
        let ready=claimed;
        if(held.has(month)&&claimed.length){
          held.set(month,claimed);
          const current=await fetcher(`/api/budgets?month=${encodeURIComponent(month)}`,{headers:{"x-household-id":householdId},cache:"no-store",signal});
          const payload=await current.json();if(generation!==epoch)continue;
          if(!current.ok||!isBudgetResponse(payload,householdId,month))throw new Error("Consumo atualizado não confirmado.");
          if(version!==versions.get(month)){held.set(month,claimed);continue;}
          ready=claimed.flatMap(alert=>{const budget=payload.budgets.find(b=>b.id===alert.budgetId&&b.categoryId===alert.categoryId);return budget&&BigInt(budget.consumedCents)*100n>=BigInt(budget.limitCents)*BigInt(alert.threshold)?[{...alert,categoryName:budget.categoryName,consumedCents:budget.consumedCents,limitCents:budget.limitCents,remainingCents:budget.remainingCents}]:[];});
        }
        held.delete(month);if(ready.length)callbacks.onAlerts(ready);
      }catch{if(generation===epoch){try{callbacks.onError(failure);}catch{/* Notification handlers never propagate into financial operations. */}}}
      finally{if(controller===own)controller=null;}
    }
  }
  function start(){if(running||!months.size)return;running=Promise.resolve().then(drain).finally(()=>{running=null;if(months.size)start();});}
  return {
    afterMutation(input:readonly string[]){
      const affected=validBudgetMonths(input);if(!affected.length)return;
      try{callbacks.onInvalidate(affected);}catch{/* A UI failure must not affect the committed mutation. */}
      for(const month of affected){versions.set(month,(versions.get(month)??0)+1);months.add(month);}start();
    },
    cancel(){epoch++;months.clear();held.clear();versions.clear();controller?.abort();},
    async idle(){while(running)await running;},
  };
}
