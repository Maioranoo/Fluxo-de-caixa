import { getD1 } from "../../../../db";
import { requireHousehold, AccessError } from "../../../../db/tenancy";
import { assertSameSite, readJsonObject } from "../../security";
import { readSettlements, settleCommitment, type SettlementDatabase } from "../../../lib/server/commitment-settlements.ts";
import { observabilityForRequest } from "../../../lib/server/observability/runtime.ts";
import { logRouteOutcome } from "../../../lib/server/observability/route-outcome.ts";

// Settlements are append-only here: no update or delete until a safe, auditable reversal exists.
async function handle(request: Request, method: "GET" | "POST") {
  const headers = {"Cache-Control":"private, no-store"}, started=performance.now(), operation=method==="GET"?"settlements.history":"settlements.create";
  const { logger } = observabilityForRequest(request);
  try {
    if (method === "POST") assertSameSite(request);
    const context=await requireHousehold(request,{allowBootstrap:false}), db=getD1() as unknown as SettlementDatabase, url=new URL(request.url);
    if (method === "GET") { const history=await readSettlements(db,context.householdId,url.searchParams); logRouteOutcome(logger,operation,started,{status:200}); return Response.json(history,{headers}); }
    if (url.searchParams.size) throw new AccessError("Parâmetros inválidos.",400);
    const result=await settleCommitment(db,context.householdId,await readJsonObject(request,4096));
    logRouteOutcome(logger,operation,started,{status:result.replayed?200:201,replayed:result.replayed});
    return Response.json(result,{status:result.replayed?200:201,headers});
  } catch (error) {
    if (error instanceof AccessError) { logRouteOutcome(logger,operation,started,{status:error.status}); return Response.json({error:error.message},{status:error.status,headers:{...error.headers,...headers}}); }
    logRouteOutcome(logger,operation,started,{status:500,error});
    // The batch is all-or-nothing, but a failure may also happen after commit (e.g. reading the response).
    // Retrying with the same key either records it once or returns the already recorded settlement.
    return Response.json({error:"Não foi possível confirmar a baixa agora. Repita com a mesma chave: a operação nunca será duplicada."},{status:500,headers});
  }
}
export const GET=(request:Request)=>handle(request,"GET");
export const POST=(request:Request)=>handle(request,"POST");
