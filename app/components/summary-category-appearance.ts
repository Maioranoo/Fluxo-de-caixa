import type {Category,Expense} from "../lib/finance-ui";
import {resolveCategoryAppearance} from "../lib/category-appearance";
import {categoryForMovement} from "./category-icon";

/** `categoryId` is present only when the group has ONE identity (null = Sem categoria); then it can open the Extrato. */
export type SummaryTotalRow = {name:string;total:number;category?:Category|null;categoryId?:number|null};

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
    return {...row,category:categoryForMovement(byId,id??null,"expense")??null,...(ids?.size===1?{categoryId:id??null}:{})};
  });
}

/** Light swatches are badge backgrounds; on the light bar track (#dbe3de, the same as "neutral") they vanish.
 * Bars only: use the strong colour of the same family. The category badge keeps its own colour. */
const VISIBLE_BAR_COLOR:Partial<Record<string,string>>={neutral:"muted","light-green":"green","light-red":"red"};
export function summaryCategoryColor(category?:Category|null) {
  const resolved=resolveCategoryAppearance(category??{colorKey:"neutral"});
  const strong=VISIBLE_BAR_COLOR[resolved.colorKey];
  return strong?resolveCategoryAppearance({colorKey:strong as "muted"}).color:resolved.color;
}
