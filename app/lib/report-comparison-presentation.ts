import type {ReportMetricChange} from "./reports";

/** Formatting only; the server already calculated and rounded the percentage. */
export function formatReportVariation(change:ReportMetricChange):string {
  if(change.percentageBasisPoints===null)return "Sem base de comparação";
  const units=BigInt(change.percentageBasisPoints),absolute=units<BigInt(0)?-units:units;
  const sign=change.direction==="increase"?"+":change.direction==="decrease"?"−":"";
  if(absolute===BigInt(0)&&change.direction!=="unchanged")return `${sign} <0,01%`;
  const integer=new Intl.NumberFormat("pt-BR").format(absolute/BigInt(100));
  const fraction=(absolute%BigInt(100)).toString().padStart(2,"0");
  return `${sign}${integer},${fraction}%`;
}
