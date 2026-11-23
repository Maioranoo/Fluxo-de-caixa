import type {CategoryIconKey,CategoryColorKey} from "./category-appearance";
import type {ReportMonthCount} from "./report-period";

export type ReportExpenseTotals={expensesCents:number;expenseCount:number};
export type ReportIncomeTotals=ReportExpenseTotals&{incomeCents:number;incomeCount:number;balanceCents:number};
export type ReportCategoryAggregate={categoryId:number|null;kind:"expense"|"income";name:string;iconKey:CategoryIconKey|null;colorKey:CategoryColorKey|null;totalCents:number;transactionCount:number};
export type ReportsPayload={
  household:{id:number;name:string;allowIncome:boolean};
  period:{startMonth:string;endMonth:string;months:ReportMonthCount};
  totals:ReportExpenseTotals|ReportIncomeTotals;
  categoryDistribution:ReportCategoryAggregate[];
  series:({month:string}&(ReportExpenseTotals|ReportIncomeTotals))[];
};
