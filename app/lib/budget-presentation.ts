import {formatMoney,type Category} from "./finance-ui.ts";

export type MonthlyBudget = {
  id:number; householdId:number; month:string; categoryId:number|null;
  limitCents:number; consumedCents:number; remainingCents:number;
  categoryName:string|null; iconKey:string|null; colorKey:string|null;
  reachedThresholds:readonly number[]; createdAt:string; updatedAt:string;
};
export type BudgetState = "normal"|"attention"|"warning"|"reached"|"exceeded";

/** Presentation only: amounts and consumption always come from /api/budgets. */
export function budgetProgress(budget:MonthlyBudget) {
  const used=BigInt(budget.consumedCents),limit=BigInt(budget.limitCents);
  const state:BudgetState=used>limit?"exceeded":used===limit?"reached":used*100n>=limit*90n?"warning":used*100n>=limit*80n?"attention":"normal";
  const scaled=used*100n, rounded=scaled>=0n?(scaled+limit/2n)/limit:-((-scaled+limit/2n)/limit);
  return {state,percent:`${rounded}%`,width:used<=0n?0:used>=limit?100:Number(used*10000n/limit)/100};
}
export function budgetView(budget:MonthlyBudget,hidden:boolean) {
  if(hidden)return {used:"R$ •••••",limit:"R$ •••••",remaining:"R$ •••••",percent:"Percentual oculto",status:"Consumo oculto",state:"normal" as BudgetState,width:0};
  const progress=budgetProgress(budget);
  const status={normal:"Dentro do limite",attention:"Atenção · 80% atingido",warning:"Perto do limite · 90% atingido",reached:"Limite atingido",exceeded:"Limite excedido"}[progress.state];
  return {...progress,used:formatMoney(budget.consumedCents),limit:formatMoney(budget.limitCents),remaining:formatMoney(Math.abs(budget.remainingCents)),status};
}
export function budgetChoices(categories:readonly Category[],budgets:readonly MonthlyBudget[]) {
  const used=new Set(budgets.map(b=>b.categoryId));
  return [...(!used.has(null)?[{value:"general",label:"Geral (todas as despesas)"}]:[]),...categories.filter(c=>c.kind==="expense"&&!used.has(c.id)).map(c=>({value:String(c.id),label:c.name}))];
}

export function isBudgetResponse(value:unknown,householdId:string,month:string):value is {month:string;budgets:MonthlyBudget[]} {
  if(!value||typeof value!=="object")return false;
  const payload=value as {month?:unknown;budgets?:unknown};
  return payload.month===month&&Array.isArray(payload.budgets)&&payload.budgets.every(b=>b&&String(b.householdId)===householdId&&b.month===month&&Number.isSafeInteger(b.id)&&b.id>0&&(b.categoryId===null||Number.isSafeInteger(b.categoryId)&&b.categoryId>0)&&Number.isSafeInteger(b.limitCents)&&b.limitCents>0&&Number.isSafeInteger(b.consumedCents)&&Number.isSafeInteger(b.remainingCents));
}
