import type {CategoryIconKey,CategoryColorKey} from "./category-appearance";
import type {ReportMonthCount} from "./report-period";

export type ReportExpenseTotals={expensesCents:number;expenseCount:number};
export type ReportIncomeTotals=ReportExpenseTotals&{incomeCents:number;incomeCount:number;balanceCents:number};
export type ReportCategoryAggregate={categoryId:number|null;kind:"expense"|"income";name:string;iconKey:CategoryIconKey|null;colorKey:CategoryColorKey|null;totalCents:number;transactionCount:number};
export type ReportMetricChange={
  currentCents:number;previousCents:number;differenceCents:number;
  /** Signed integer hundredths of a percentage point, serialized exactly; null means zero base. */
  percentageBasisPoints:string|null;
  direction:"increase"|"decrease"|"unchanged";
  outcome:"favorable"|"unfavorable"|"neutral";
};
export type ReportComparison={status:"available";period:{startMonth:string;endMonth:string;months:ReportMonthCount};previousTotals:ReportExpenseTotals|ReportIncomeTotals;changes:{expenses:ReportMetricChange;income?:ReportMetricChange;balance?:ReportMetricChange}}|{status:"unavailable";reason:"period_before_supported_range"};
export type ReportsPayload={
  household:{id:number;name:string;allowIncome:boolean};
  period:{startMonth:string;endMonth:string;months:ReportMonthCount};
  totals:ReportExpenseTotals|ReportIncomeTotals;
  categoryDistribution:ReportCategoryAggregate[];
  series:({month:string}&(ReportExpenseTotals|ReportIncomeTotals))[];
  /** Opt-in compare=previous; absent for existing requests. */
  comparison?:ReportComparison;
};
