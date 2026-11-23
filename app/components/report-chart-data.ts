import type {Category,Expense} from "../lib/finance-ui";
import {categoryForMovement} from "./category-icon";
import {resolveCategoryAppearance} from "../lib/category-appearance";

export type ReportCategorySlice = {key:string;categoryId:number|null;name:string;total:number;ratio:number;category:Category|null;color:string};

/** Report presentation only: sum the loaded cent amounts; never infer category identity from names. */
export function reportCategorySlices(expenses:Expense[],categories:Category[]):ReportCategorySlice[] {
  const byId=new Map(categories.map(category=>[category.id,category]));
  const groups=new Map<number|null,{total:number;name:string}>();
  let total=0;
  for(const expense of expenses){
    total+=expense.amountCents;
    const group=groups.get(expense.categoryId);
    groups.set(expense.categoryId,{total:(group?.total??0)+expense.amountCents,name:group?.name??expense.category??"Sem categoria"});
  }
  return [...groups].map(([categoryId,group])=>{
    const category=categoryForMovement(byId,categoryId,"expense")??null;
    return {key:categoryId===null?"uncategorized":`expense:${categoryId}`,categoryId,name:category?.name??group.name,total:group.total,ratio:total>0?group.total/total:0,category,color:resolveCategoryAppearance(category??{colorKey:"neutral"}).color};
  }).sort((a,b)=>b.total-a.total);
}

export function donutSegments<T extends {ratio:number}>(slices:readonly T[]) {
  let start=0;
  return slices.filter(slice=>slice.ratio>0).map(slice=>{const sweep=slice.ratio*360,segment={...slice,start,sweep};start+=sweep;return segment;});
}

export function reportPercent(ratio:number) {
  if(ratio>0&&ratio<.001)return "<0,1%";
  return new Intl.NumberFormat("pt-BR",{style:"percent",maximumFractionDigits:1}).format(ratio);
}

/** Actual arc geometry keeps pointer hit areas confined to each visible slice. */
export function donutSegmentPath(start:number,sweep:number) {
  if(sweep===360)return "M 75 11 A 64 64 0 1 1 75 139 A 64 64 0 1 1 75 11";
  const gap=Math.min(1,sweep/4),angle=(degrees:number)=>(degrees-90)*Math.PI/180;
  const from=angle(start+gap/2),to=angle(start+sweep-gap/2);
  return `M ${75+64*Math.cos(from)} ${75+64*Math.sin(from)} A 64 64 0 ${sweep-gap>180?1:0} 1 ${75+64*Math.cos(to)} ${75+64*Math.sin(to)}`;
}
