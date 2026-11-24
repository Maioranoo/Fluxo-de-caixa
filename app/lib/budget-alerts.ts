import {formatMoney} from "./finance-ui.ts";

export type BudgetAlert = {
  receiptId:number; budgetId:number; householdId:number; month:string;
  categoryId:number|null; categoryName:string|null; threshold:80|90|100;
  consumedCents:number; limitCents:number; remainingCents:number;
};
export type BudgetAlertResponse={month:string;alerts:BudgetAlert[];registeredThresholdCount:number};

export function budgetAlertMessage(alert:BudgetAlert,hidden:boolean) {
  if(hidden)return {title:"Aviso de orçamento",message:"Um patamar do limite foi alcançado. Os valores e o consumo estão ocultos."};
  const title=alert.threshold===80?"Aproximando-se do limite":alert.threshold===90?"Atenção: limite quase atingido":alert.remainingCents<0?"Limite excedido":"Limite atingido";
  const amount=alert.remainingCents<0?`Excedido em ${formatMoney(-alert.remainingCents)}.`:`Restam ${formatMoney(alert.remainingCents)}.`;
  return {title,message:`${alert.threshold}% do limite alcançado. Utilizado ${formatMoney(alert.consumedCents)} de ${formatMoney(alert.limitCents)}. ${amount} Os lançamentos continuam permitidos.`};
}

export function isBudgetAlertResponse(value:unknown,householdId:string,month:string):value is BudgetAlertResponse {
  if(!value||typeof value!=="object")return false;
  const data=value as BudgetAlertResponse;
  return data.month===month&&Number.isSafeInteger(data.registeredThresholdCount)&&data.registeredThresholdCount>=0&&Array.isArray(data.alerts)&&data.alerts.every(a=>a&&String(a.householdId)===householdId&&a.month===month&&Number.isSafeInteger(a.budgetId)&&a.budgetId>0&&Number.isSafeInteger(a.receiptId)&&a.receiptId>0&&[80,90,100].includes(a.threshold)&&Number.isSafeInteger(a.consumedCents)&&Number.isSafeInteger(a.limitCents)&&a.limitCents>0&&Number.isSafeInteger(a.remainingCents)&&(a.categoryId===null||Number.isSafeInteger(a.categoryId)&&a.categoryId>0));
}
