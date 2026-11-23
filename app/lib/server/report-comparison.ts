import type {ReportsPayload,ReportMetricChange,ReportComparison} from "../reports";
import {parseReportPeriod,previousReportPeriod} from "../report-period.ts";
import {ReportPrecisionError} from "./reports-aggregation.ts";

/** Integer cents throughout. Half-away-from-zero percentage rounding is deterministic. */
export function compareReportMetric(current:number,previous:number,kind:"expense"|"income"|"balance"):ReportMetricChange {
  if(!Number.isSafeInteger(current)||!Number.isSafeInteger(previous))throw new ReportPrecisionError();
  const difference=BigInt(current)-BigInt(previous),max=BigInt(Number.MAX_SAFE_INTEGER);
  if(difference>max||difference< -max)throw new ReportPrecisionError();
  const direction=difference>0?"increase":difference<0?"decrease":"unchanged";
  const outcome=difference===BigInt(0)?"neutral":(kind==="expense"?difference<BigInt(0):difference>BigInt(0))?"favorable":"unfavorable";
  let percentageBasisPoints:string|null=null;
  if(previous!==0){
    const denominator=BigInt(previous<0?-previous:previous);
    const numerator=(difference<BigInt(0)?-difference:difference)*BigInt(10000);
    const rounded=numerator/denominator+((numerator%denominator)*BigInt(2)>=denominator?BigInt(1):BigInt(0));
    percentageBasisPoints=(difference<BigInt(0)?-rounded:rounded).toString();
  }
  return {currentCents:current,previousCents:previous,differenceCents:Number(difference),percentageBasisPoints,direction,outcome};
}

export function buildReportComparison(current:ReportsPayload,previous:ReportsPayload):Extract<ReportComparison,{status:"available"}> {
  const expected=previousReportPeriod(parseReportPeriod(new URLSearchParams({month:current.period.endMonth,months:String(current.period.months)})));
  if(current.household.id!==previous.household.id||current.household.allowIncome!==previous.household.allowIncome||!expected||expected.startMonth!==previous.period.startMonth||expected.endMonth!==previous.period.endMonth||expected.months!==previous.period.months)throw new Error("Contexto de comparação incompatível.");
  const expenses=compareReportMetric(current.totals.expensesCents,previous.totals.expensesCents,"expense");
  const base={status:"available" as const,period:{...previous.period},previousTotals:{expensesCents:previous.totals.expensesCents,expenseCount:previous.totals.expenseCount},changes:{expenses}};
  if(!current.household.allowIncome)return base;
  if(!("incomeCents" in current.totals)||!("incomeCents" in previous.totals))throw new Error("Totais de comparação incompletos.");
  return {...base,previousTotals:{...base.previousTotals,incomeCents:previous.totals.incomeCents,incomeCount:previous.totals.incomeCount,balanceCents:previous.totals.balanceCents},changes:{expenses,income:compareReportMetric(current.totals.incomeCents,previous.totals.incomeCents,"income"),balance:compareReportMetric(current.totals.balanceCents,previous.totals.balanceCents,"balance")}};
}
