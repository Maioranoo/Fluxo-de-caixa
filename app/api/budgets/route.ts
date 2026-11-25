import { getD1 } from "../../../db";
import { requireHousehold, AccessError } from "../../../db/tenancy";
import { assertSameSite, readJsonObject } from "../security";
import { createBudget, deleteBudget, readBudgets, updateBudget } from "../../lib/server/budgets.ts";
import { observabilityForRequest } from "../../lib/server/observability/runtime.ts";
import { logRouteOutcome } from "../../lib/server/observability/route-outcome.ts";

async function handle(request: Request, method: "GET" | "POST" | "PATCH" | "DELETE") {
  const headers = {"Cache-Control":"private, no-store"}, started=performance.now(), operation=`budgets.${method.toLowerCase()}`;
  const { logger } = observabilityForRequest(request);
  try {
    if (method !== "GET") assertSameSite(request);
    const context=await requireHousehold(request,{allowBootstrap:false}), db=getD1(), url=new URL(request.url);
    const allowed = method === "GET" ? ["month"] : method === "DELETE" ? ["id"] : [];
    if (Array.from(url.searchParams.keys()).some(k=>!allowed.includes(k) || url.searchParams.getAll(k).length!==1)) throw new AccessError("Parâmetros inválidos.",400);
    const data=method==="GET" ? await readBudgets(db,context.householdId,url.searchParams.get("month"))
      : method==="POST" ? {budget:await createBudget(db,context.householdId,await readJsonObject(request))}
      : method==="PATCH" ? {budget:await updateBudget(db,context.householdId,await readJsonObject(request))}
      : await deleteBudget(db,context.householdId,/^[1-9]\d*$/.test(url.searchParams.get("id")??"") ? Number(url.searchParams.get("id")) : null);
    logRouteOutcome(logger,operation,started,{status:method==="POST"?201:200});
    return Response.json(data,{status:method==="POST"?201:200,headers});
  } catch (error) {
    if (error instanceof AccessError) { logRouteOutcome(logger,operation,started,{status:error.status}); return Response.json({error:error.message},{status:error.status,headers:{...error.headers,...headers}}); }
    logRouteOutcome(logger,operation,started,{status:500,error});
    return Response.json({error:"Não foi possível processar os orçamentos agora."},{status:500,headers});
  }
}
export const GET=(request:Request)=>handle(request,"GET");
export const POST=(request:Request)=>handle(request,"POST");
export const PATCH=(request:Request)=>handle(request,"PATCH");
export const DELETE=(request:Request)=>handle(request,"DELETE");
