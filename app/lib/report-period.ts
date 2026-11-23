import {isValidMonthInput} from "./validation.ts";

export type ReportMonthCount=1|3|12;
export type ReportPeriod={startMonth:string;endMonth:string;months:ReportMonthCount;monthKeys:string[];startDate:string;endDateExclusive:string};
export class InvalidReportPeriodError extends Error {
  constructor(){super("Selecione um mês válido e um período de 1, 3 ou 12 meses, inteiramente entre 2000 e 2200.");this.name="InvalidReportPeriodError";}
}
function monthAt(index:number){return `${String(Math.floor(index/12)).padStart(4,"0")}-${String(index%12+1).padStart(2,"0")}`;}

export function parseReportPeriod(params:URLSearchParams):ReportPeriod {
  for(const key of params.keys())if(!["month","months"].includes(key)||params.getAll(key).length!==1)throw new InvalidReportPeriodError();
  const endMonth=params.get("month"),count=params.get("months")??"1";
  if(!isValidMonthInput(endMonth)||!["1","3","12"].includes(count))throw new InvalidReportPeriodError();
  const [year,month]=endMonth!.split("-").map(Number),last=year*12+month-1,months=Number(count) as ReportMonthCount,first=last-months+1;
  if(first<2000*12)throw new InvalidReportPeriodError();
  const monthKeys=Array.from({length:months},(_,index)=>monthAt(first+index));
  return {startMonth:monthKeys[0],endMonth:endMonth!,months,monthKeys,startDate:`${monthKeys[0]}-01`,endDateExclusive:`${monthAt(last+1)}-01`};
}
