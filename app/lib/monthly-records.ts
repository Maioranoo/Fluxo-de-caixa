import type {Expense,Income} from "./finance-ui";
/** Reconcile a saved historical record with the existing monthly view, without changing competence. */
export function mergeSavedExpense(rows:Expense[],saved:Expense,month:string):Expense[]{
  const next=rows.filter(row=>row.id!==saved.id);
  if((saved.referenceMonth??saved.occurredAt?.slice(0,7))===month)next.push(saved);
  return next.sort((a,b)=>(a.occurredAt??`${a.referenceMonth??"9999-12"}-31`).localeCompare(b.occurredAt??`${b.referenceMonth??"9999-12"}-31`)||a.id-b.id);
}
export function mergeSavedIncome(rows:Income[],saved:Income,month:string):Income[]{
  const next=rows.filter(row=>row.id!==saved.id);if(saved.occurredAt.startsWith(month))next.push(saved);
  return next.sort((a,b)=>a.occurredAt.localeCompare(b.occurredAt)||a.id-b.id);
}
