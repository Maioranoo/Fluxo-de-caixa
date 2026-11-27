import {decodeStatementCursor,encodeStatementCursor,StatementQueryError,type StatementQuery} from "../statement-query.ts";
import {ReportPrecisionError} from "./reports-aggregation.ts";
import {effectiveExpenseSql,effectiveIncomeSql} from "./effective-entries.ts";
import type {StatementPayload,StatementMovement} from "../statement";

type Value=string|number|null;
export type StatementDatabase={prepare:(sql:string)=>{bind:(...values:Value[])=>unknown};batch:(statements:unknown[])=>Promise<{results:Record<string,unknown>[]}[]>};
type Raw={kind:"expense"|"income";kindRank:0|1;id:number;amountCents:number;description:string|null;categoryId:number|null;category:string|null;paymentMethod:string|null;person:string|null;occurredAt:string|null;referenceMonth:string|null;importBatchId:number|null;installmentGroupId:string|null;competence:string;sortDate:string};
const hash=async(value:unknown)=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(JSON.stringify(value)))),n=>n.toString(16).padStart(2,"0")).join("");
const safe=(value:unknown)=>{const raw=String(value);if(!/^-?\d+$/.test(raw))throw new ReportPrecisionError();const n=BigInt(raw);if(n>BigInt(Number.MAX_SAFE_INTEGER)||n< -BigInt(Number.MAX_SAFE_INTEGER))throw new ReportPrecisionError();return Number(n);};
const normalized=(value:string)=>value.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLocaleLowerCase("pt-BR");
function foldedSql(value:string){
  for(const [characters,replacement]of [["áàâãäÁÀÂÃÄ","a"],["éèêëÉÈÊË","e"],["íìîïÍÌÎÏ","i"],["óòôõöÓÒÔÕÖ","o"],["úùûüÚÙÛÜ","u"],["çÇ","c"],["ñÑ","n"]])for(const letter of characters)value=`replace(${value},'${letter}','${replacement}')`;
  return `lower(${value})`;
}

/** Bound SQL only; exported for real SQLite tests. All page queries reuse the same filtered CTE. */
export function statementSql(query:StatementQuery,householdId:number):{sql:string;params:Value[]}[] {
  const params:Value[]=[householdId,householdId];
  const where:string[]=[];
  if(query.period.mode==="month"){where.push("competence = ?");params.push(query.period.month);}
  if(query.period.mode==="range"){where.push("competence >= ? AND competence <= ?");params.push(query.period.from,query.period.to);}
  if(query.type!=="all"){where.push("kind = ?");params.push(query.type);}
  if(query.categoryType){where.push("kind = ?");params.push(query.categoryType);}
  if(query.category==="uncategorized")where.push("categoryId IS NULL");
  else if(query.category!=="all"){where.push("categoryId = ?");params.push(Number(query.category));}
  if(query.payment!=="all"){where.push("kind = 'expense' AND paymentMethod = ?");params.push(query.payment);}
  if(query.q){where.push(`${foldedSql("(coalesce(description,'') || ' ' || coalesce(category,'Sem categoria'))")} LIKE ? ESCAPE '\\'`);params.push(`%${normalized(query.q).replace(/[\\%_]/g,"\\$&")}%`);}
  const cte=`WITH source AS (
    SELECT 'expense' kind,1 kindRank,e.id,e.amount_cents amountCents,e.description,e.category_id categoryId,c.name category,e.payment_method paymentMethod,e.person,e.occurred_at occurredAt,e.reference_month referenceMonth,e.import_batch_id importBatchId,e.installment_group_id installmentGroupId,coalesce(e.reference_month,substr(e.occurred_at,1,7),'') competence,coalesce(e.occurred_at,'') sortDate
    FROM expenses e LEFT JOIN categories c ON c.id=e.category_id AND c.household_id=e.household_id AND c.kind='expense' WHERE e.household_id=? AND ${effectiveExpenseSql("e")}
    UNION ALL
    SELECT 'income',0,i.id,i.amount_cents,i.description,i.category_id,c.name,NULL,i.person,i.occurred_at,NULL,NULL,NULL,substr(i.occurred_at,1,7),i.occurred_at
    FROM incomes i JOIN households h ON h.id=i.household_id AND h.allow_income=1 LEFT JOIN categories c ON c.id=i.category_id AND c.household_id=i.household_id AND c.kind='income' WHERE i.household_id=? AND ${effectiveIncomeSql("i")}
  ), filtered AS (SELECT * FROM source ${where.length?`WHERE ${where.join(" AND ")}`:""}) `;
  const cursor=query.cursor?decodeStatementCursor(query.cursor):null;
  const after=cursor?.after;
  const seek=after?"WHERE (competence,sortDate,kindRank,id) < (?,?,?,?)":"";
  return [
    {sql:cte+"SELECT cast(coalesce(sum(CASE WHEN kind='expense' THEN amountCents ELSE 0 END),0) AS TEXT) expensesCents,cast(coalesce(sum(CASE WHEN kind='income' THEN amountCents ELSE 0 END),0) AS TEXT) incomeCents,cast(sum(CASE WHEN kind='expense' THEN 1 ELSE 0 END) AS TEXT) expenseCount,cast(sum(CASE WHEN kind='income' THEN 1 ELSE 0 END) AS TEXT) incomeCount FROM filtered",params},
    // Bounded JSON blocks, not a single unbounded SQLite aggregate row. No records go to the browser here.
    {sql:cte+"SELECT kindRank,cast(id/64 AS INTEGER) block,json_group_array(json_array(kindRank,id,competence,sortDate,amountCents,categoryId,paymentMethod,description,category,person,occurredAt,referenceMonth,importBatchId,installmentGroupId) ORDER BY id) keys FROM filtered GROUP BY kindRank,cast(id/64 AS INTEGER) ORDER BY kindRank,block",params},
    {sql:cte+`SELECT * FROM filtered ${seek} ORDER BY competence DESC,sortDate DESC,kindRank DESC,id DESC LIMIT ?`,params:[...params,...(after?[after.month,after.date,after.rank,after.id]:[]),query.limit+1]},
    ...(after?[{sql:cte+"SELECT count(*) n FROM filtered WHERE competence=? AND sortDate=? AND kindRank=? AND id=?",params:[...params,after.month,after.date,after.rank,after.id]}]:[]),
  ];
}

export async function readStatement(db:StatementDatabase,householdId:number,query:StatementQuery):Promise<StatementPayload> {
  const owned=query.category!=="all"&&query.category!=="uncategorized";
  const metadata={sql:`SELECT h.id,h.name,h.allow_income allowIncome,${owned?"(SELECT count(*) FROM categories c WHERE c.household_id=h.id AND c.id=? AND c.kind=?)":"1"} categoryValid FROM households h WHERE h.id=?`,params:owned?[Number(query.category),query.categoryType,householdId]:[householdId]};
  const queries=statementSql(query,householdId);
  const [families,totalsRows,blocks,page,anchor]=await db.batch([metadata,...queries].map(q=>db.prepare(q.sql).bind(...q.params)));
  const family=families.results[0];if(!family)throw new StatementQueryError("Família não encontrada.",404);
  const household={id:Number(family.id),name:String(family.name),allowIncome:family.allowIncome===1||family.allowIncome===true};
  if(!household.allowIncome&&(query.type==="income"||query.categoryType==="income"))throw new StatementQueryError("Receitas não estão habilitadas para esta família.",403);
  if(Number(family.categoryValid)!==1)throw new StatementQueryError("Selecione uma categoria válida desta família e tipo.");
  const {cursor,...canonical}=query;
  const scope=await hash({householdId,allowIncome:household.allowIncome,...canonical});
  const revision=await hash(await Promise.all(blocks.results.map(async block=>[block.kindRank,block.block,await hash(block.keys)])));
  if(cursor){const previous=decodeStatementCursor(cursor);if(previous.scope!==scope)throw new StatementQueryError("O cursor pertence a outra consulta ou família.");if(previous.revision!==revision)throw new StatementQueryError("O histórico foi alterado. Atualize a lista para continuar.",409);if(Number(anchor?.results[0]?.n)!==1)throw new StatementQueryError("Cursor fora do conjunto consultado.");}
  const raw=totalsRows.results[0],expensesCents=safe(raw.expensesCents),incomeCents=safe(raw.incomeCents),expenseCount=safe(raw.expenseCount??0),incomeCount=safe(raw.incomeCount??0);
  const totals=household.allowIncome?{expensesCents,expenseCount,incomeCents,incomeCount,balanceCents:safe(BigInt(incomeCents)-BigInt(expensesCents))}:{expensesCents,expenseCount};
  const found=page.results as unknown as Raw[],visible=found.slice(0,query.limit),last=visible.at(-1);
  const rows:StatementMovement[]=visible.map(row=>{
    if(!Number.isSafeInteger(row.id)||!Number.isSafeInteger(row.amountCents))throw new ReportPrecisionError();
    const record={id:row.id,amountCents:row.amountCents,description:row.description,categoryId:row.categoryId,category:row.category,person:row.person,occurredAt:row.occurredAt};
    return row.kind==="expense"?{type:"expense",competence:row.competence,record:{...record,paymentMethod:row.paymentMethod,referenceMonth:row.referenceMonth,importBatchId:row.importBatchId,installmentGroupId:row.installmentGroupId}}:{type:"income",competence:row.competence,record:{...record,description:row.description!,person:row.person!,occurredAt:row.occurredAt!}};
  });
  return {household,query:canonical,rows,totals,count:safe(BigInt(expenseCount)+BigInt(household.allowIncome?incomeCount:0)),page:{revision,nextCursor:found.length>query.limit&&last?encodeStatementCursor({v:1,scope,revision,after:{month:last.competence,date:last.sortDate,rank:last.kindRank,id:last.id}}):null}};
}
