import type {CategoryIconKey,CategoryColorKey} from "../category-appearance";
import type {ReportPeriod} from "../report-period";
import type {ReportsPayload,ReportCategoryAggregate,ReportExpenseTotals,ReportIncomeTotals} from "../reports";

export type ReportAggregateRow={month:string;categoryId:number|null;name:string|null;iconKey:CategoryIconKey|null;colorKey:CategoryColorKey|null;totalCents:string;transactionCount:string};
type Household={id:number;name:string;allowIncome:boolean};
type Accumulator={expensesCents:bigint;expenseCount:bigint;incomeCents:bigint;incomeCount:bigint};
const zero=():Accumulator=>({expensesCents:BigInt(0),expenseCount:BigInt(0),incomeCents:BigInt(0),incomeCount:BigInt(0)});
const max=BigInt(Number.MAX_SAFE_INTEGER);
export class ReportPrecisionError extends Error {
  constructor(){super("Os totais deste período não podem ser representados com precisão em centavos inteiros seguros.");this.name="ReportPrecisionError";}
}
function integer(value:string){if(typeof value!=="string"||! /^-?\d+$/.test(value))throw new ReportPrecisionError();return BigInt(value);}
function safe(value:bigint){if(value>max||value< -max)throw new ReportPrecisionError();return Number(value);}
function totals(value:Accumulator,allowIncome:boolean):ReportExpenseTotals|ReportIncomeTotals {
  const expense={expensesCents:safe(value.expensesCents),expenseCount:safe(value.expenseCount)};
  return allowIncome?{...expense,incomeCents:safe(value.incomeCents),incomeCount:safe(value.incomeCount),balanceCents:safe(value.incomeCents-value.expensesCents)}:expense;
}

/** Folds already scoped SQL aggregates; no transaction rows, floats or percentages. */
export function aggregateReports(household:Household,period:ReportPeriod,expenseRows:readonly ReportAggregateRow[],incomeRows:readonly ReportAggregateRow[]):ReportsPayload {
  const monthly=new Map(period.monthKeys.map(month=>[month,zero()])),grand=zero();
  const categories=new Map<string,{category:Omit<ReportCategoryAggregate,"totalCents"|"transactionCount">;cents:bigint;count:bigint}>();
  const fold=(rows:readonly ReportAggregateRow[],kind:"expense"|"income")=>{
    for(const row of rows){
      const month=monthly.get(row.month);if(!month)throw new Error("Competência agregada fora do período solicitado.");
      if(row.categoryId!==null&&(!Number.isSafeInteger(row.categoryId)||row.categoryId<=0))throw new ReportPrecisionError();
      const cents=integer(row.totalCents),count=integer(row.transactionCount);if(count<BigInt(0))throw new ReportPrecisionError();
      if(kind==="expense"){month.expensesCents+=cents;month.expenseCount+=count;grand.expensesCents+=cents;grand.expenseCount+=count;}
      else{month.incomeCents+=cents;month.incomeCount+=count;grand.incomeCents+=cents;grand.incomeCount+=count;}
      const key=`${kind}:${row.categoryId??"uncategorized"}`,current=categories.get(key);
      if(current){current.cents+=cents;current.count+=count;}
      else categories.set(key,{category:{categoryId:row.categoryId,kind,name:row.name??(row.categoryId===null?"Sem categoria":"Categoria indisponível"),iconKey:row.iconKey,colorKey:row.colorKey},cents,count});
    }
  };
  fold(expenseRows,"expense");if(household.allowIncome)fold(incomeRows,"income");
  return {
    household:{...household},
    period:{startMonth:period.startMonth,endMonth:period.endMonth,months:period.months},
    totals:totals(grand,household.allowIncome),
    categoryDistribution:[...categories.values()].map(value=>({...value.category,totalCents:safe(value.cents),transactionCount:safe(value.count)})).sort((a,b)=>a.kind.localeCompare(b.kind)||b.totalCents-a.totalCents||(a.categoryId??0)-(b.categoryId??0)),
    series:period.monthKeys.map(month=>({month,...totals(monthly.get(month)!,household.allowIncome)})),
  };
}
