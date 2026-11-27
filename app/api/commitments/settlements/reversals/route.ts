import { getD1 } from "../../../../../db";
import { requireHousehold, AccessError } from "../../../../../db/tenancy";
import { assertSameSite, readJsonObject } from "../../../security";
import type { SettlementDatabase } from "../../../../lib/server/commitment-settlements.ts";
import { reverseSettlement } from "../../../../lib/server/settlement-reversals.ts";
import { observabilityForRequest } from "../../../../lib/server/observability/runtime.ts";
import { logRouteOutcome } from "../../../../lib/server/observability/route-outcome.ts";

// Append-only: a reversal is recorded once and never edited or deleted. History is read via GET /api/commitments/settlements.
export async function POST(request: Request) {
  const headers = {"Cache-Control":"private, no-store"}, started=performance.now(), operation="reversals.create";
  const { logger } = observabilityForRequest(request);
  try {
    assertSameSite(request);
    const context=await requireHousehold(request,{allowBootstrap:false});
    if (new URL(request.url).searchParams.size) throw new AccessError("Parâmetros inválidos.",400);
    // The author comes from the authenticated identity, never from the request body.
    const result=await reverseSettlement(getD1() as unknown as SettlementDatabase,context.householdId,context.displayName,await readJsonObject(request,4096));
    logRouteOutcome(logger,operation,started,{status:result.replayed?200:201,replayed:result.replayed});
    return Response.json(result,{status:result.replayed?200:201,headers});
  } catch (error) {
    if (error instanceof AccessError) { logRouteOutcome(logger,operation,started,{status:error.status}); return Response.json({error:error.message},{status:error.status,headers:{...error.headers,...headers}}); }
    logRouteOutcome(logger,operation,started,{status:500,error});
    return Response.json({error:"Não foi possível confirmar o estorno agora. Repita com a mesma chave: ele nunca será duplicado."},{status:500,headers});
  }
}
