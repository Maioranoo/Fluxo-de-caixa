import type {Category,Expense} from "../lib/finance-ui";
import {resolveCategoryAppearance} from "../lib/category-appearance";
import {categoryForMovement} from "./category-icon";

export type SummaryTotalRow = {name:string;total:number;category?:Category|null};

/** Decorate existing financial groups, without regrouping or recalculating them.
 * Names locate the existing group only; identity always comes from its transactions.
 * Multiple identities in a legacy name group deliberately have no category appearance.
 */
export function summaryCategoryRows(rows:SummaryTotalRow[],expenses:Expense[],categories:Category[]):SummaryTotalRow[] {
  const identities=new Map<string,Set<number|null>>();
  for(const expense of expenses){
    const name=expense.category??"Sem categoria";
    const ids=identities.get(name)??new Set<number|null>();
    ids.add(expense.categoryId);identities.set(name,ids);
  }
  const byId=new Map(categories.map(category=>[category.id,category]));
  return rows.map(row=>{
    const ids=identities.get(row.name);
    const id=ids?.size===1?ids.values().next().value:null;
    return {...row,category:categoryForMovement(byId,id??null,"expense")??null};
  });
}

export function summaryCategoryColor(category?:Category|null) {
  return resolveCategoryAppearance(category??{colorKey:"neutral"}).color;
}
