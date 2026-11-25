import {getD1} from "../../../../db";
import {AccessError,requireHousehold} from "../../../../db/tenancy";
import {assertSameSite,readJsonObject} from "../../security";
import {registerBudgetAlerts} from "../../../lib/server/budget-alerts.ts";
import { observabilityForRequest } from "../../../lib/server/observability/runtime.ts";
import { logRouteOutcome } from "../../../lib/server/observability/route-outcome.ts";

export async function POST(request:Request){
  const headers={"Cache-Control":"private, no-store"},started=performance.now(),operation="budget_alerts.register";
  const {logger}=observabilityForRequest(request);
  try{
    assertSameSite(request);
    const context=await requireHousehold(request,{allowBootstrap:false});
    if(new URL(request.url).searchParams.size)throw new AccessError("Parâmetros inválidos.",400);
    const body=await readJsonObject(request,1024);
    if(Object.keys(body).some(key=>key!=="month"))throw new AccessError("Informe somente a competência; valores e família são validados no servidor.",400);
    const alerts=await registerBudgetAlerts(getD1(),context.householdId,body.month);
    logRouteOutcome(logger,operation,started,{status:200});
    return Response.json(alerts,{headers});
  }catch(error){
    if(error instanceof AccessError){logRouteOutcome(logger,operation,started,{status:error.status});return Response.json({error:error.message},{status:error.status,headers:{...error.headers,...headers}});}
    logRouteOutcome(logger,operation,started,{status:500,error});
    return Response.json({error:"Não foi possível confirmar a verificação de alertas agora."},{status:500,headers});
  }
}
