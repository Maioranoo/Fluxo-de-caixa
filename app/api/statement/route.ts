import {getD1} from "../../../db";
import {AccessError,requireHousehold} from "../../../db/tenancy";
import {parseStatementQuery,StatementQueryError} from "../../lib/statement-query.ts";
import {readStatement,type StatementDatabase} from "../../lib/server/statement-data.ts";
import {ReportPrecisionError} from "../../lib/server/reports-aggregation.ts";
export async function GET(request:Request){
  const headers={"Cache-Control":"private, no-store"};
  try{const context=await requireHousehold(request,{allowBootstrap:false});const query=parseStatementQuery(new URL(request.url).searchParams);return Response.json(await readStatement(getD1() as unknown as StatementDatabase,context.householdId,query),{headers});}
  catch(error){if(error instanceof AccessError)return Response.json({error:error.message},{status:error.status,headers:{...error.headers,...headers}});if(error instanceof StatementQueryError||error instanceof ReportPrecisionError)return Response.json({error:error.message},{status:error instanceof StatementQueryError?error.status:422,headers});return Response.json({error:"Não foi possível consultar o Extrato agora."},{status:500,headers});}
}
