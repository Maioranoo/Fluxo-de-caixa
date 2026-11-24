import {isValidMonthInput,isValidDateInput} from "./validation.ts";
export type StatementPeriod={mode:"month";month:string}|{mode:"range";from:string;to:string}|{mode:"all"};
export type StatementQuery={period:StatementPeriod;type:"all"|"expense"|"income";category:string;categoryType:"expense"|"income"|null;q:string;payment:string;limit:number;cursor:string|null};
export type StatementCursor={v:1;scope:string;revision:string;after:{month:string;date:string;rank:0|1;id:number}};
export class StatementQueryError extends Error {status:number;constructor(message="Consulta ou cursor do Extrato inválido.",status=400){super(message);this.name="StatementQueryError";this.status=status;}}
const invalid=()=>{throw new StatementQueryError();};
const positive=(s:string)=>/^[1-9]\d*$/.test(s)&&Number.isSafeInteger(Number(s));
export function parseStatementQuery(params:URLSearchParams):StatementQuery {
  for(const key of params.keys())if(!["month","from","to","all","type","category","categoryType","q","payment","limit","cursor"].includes(key)||params.getAll(key).length!==1)invalid();
  const month=params.get("month"),from=params.get("from"),to=params.get("to"),all=params.get("all");
  let period:StatementPeriod;
  if(month!==null&&from===null&&to===null&&all===null&&isValidMonthInput(month))period={mode:"month",month};
  else if(month===null&&all===null&&isValidMonthInput(from)&&isValidMonthInput(to)&&from!<=to!)period={mode:"range",from:from!,to:to!};
  else if(all==="true"&&month===null&&from===null&&to===null)period={mode:"all"};else return invalid();
  const type=params.get("type")??"all",category=params.get("category")??"all",categoryType=params.get("categoryType"),q=(params.get("q")??"").trim(),payment=params.get("payment")??"all",limit=params.get("limit")??"50",cursor=params.get("cursor");
  if(!["all","expense","income"].includes(type)||!(category==="all"||category==="uncategorized"||positive(category))||categoryType!==null&&!["expense","income"].includes(categoryType))invalid();
  if(positive(category)&&!categoryType||category==="all"&&categoryType!==null||categoryType&&type!=="all"&&categoryType!==type)invalid();
  if(q.length>160||/[\u0000-\u001f\u007f]/.test(q)||!payment||payment.length>120||/[\u0000-\u001f\u007f]/.test(payment)||!positive(limit)||Number(limit)>100)invalid();
  if(cursor!==null)decodeStatementCursor(cursor);
  return {period,type:type as StatementQuery["type"],category,categoryType:categoryType as StatementQuery["categoryType"],q,payment,limit:Number(limit),cursor};
}
export function encodeStatementCursor(cursor:StatementCursor){return btoa(JSON.stringify(cursor)).replaceAll("+","-").replaceAll("/","_").replace(/=+$/,"");}
export function decodeStatementCursor(raw:string):StatementCursor {
  if(!raw||raw.length>2048||!/^[\w-]+$/.test(raw))return invalid();
  try{
    const c=JSON.parse(atob(raw.replaceAll("-","+").replaceAll("_","/"))) as StatementCursor;
    if(!c||c.v!==1||!/^[a-f0-9]{64}$/.test(c.scope)||!/^[a-f0-9]{64}$/.test(c.revision)||!c.after||!(c.after.month===""||isValidMonthInput(c.after.month))||!(c.after.date===""||isValidDateInput(c.after.date))||![0,1].includes(c.after.rank)||!Number.isSafeInteger(c.after.id)||c.after.id<=0||Object.keys(c).sort().join()!=="after,revision,scope,v"||Object.keys(c.after).sort().join()!=="date,id,month,rank")return invalid();
    return c;
  }catch{return invalid();}
}
