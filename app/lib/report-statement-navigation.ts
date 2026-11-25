import type {CategoryKind} from "./finance-ui";

export type ReportCategoryTarget = {categoryId:number|null;kind:CategoryKind;period?:{startMonth:string;endMonth:string;months?:1|3|12}};
/** `origin` says where Voltar returns: the Relatório (default) or the Resumo that opened the filtered Extrato. */
export type ReportStatementLink = {householdId:string;month:string;category:string;type:CategoryKind;from?:string;to?:string;origin?:"relatorio"|"resumo"};

/** Mobile view state only. The caller keeps the authorized family and loaded month. */
export function statementFiltersForReportCategory(target:ReportCategoryTarget,allowIncome:boolean) {
  if(target.kind!=="expense"&&target.kind!=="income")return null;
  if(target.kind==="income"&&!allowIncome)return null;
  if(target.categoryId!==null&&(!Number.isSafeInteger(target.categoryId)||target.categoryId<=0))return null;
  return {type:target.kind,category:target.categoryId===null?"uncategorized":String(target.categoryId),query:"",payment:"all"};
}
