import {getD1} from "../../../../db";
import {AccessError,requireHousehold} from "../../../../db/tenancy";
import {assertSameSite,readJsonObject} from "../../security";
import {registerBudgetAlerts} from "../../../lib/server/budget-alerts.ts";

export async function POST(request:Request){
  const headers={"Cache-Control":"private, no-store"};
  try{
    assertSameSite(request);
    const context=await requireHousehold(request,{allowBootstrap:false});
    if(new URL(request.url).searchParams.size)throw new AccessError("Parâmetros inválidos.",400);
    const body=await readJsonObject(request,1024);
    if(Object.keys(body).some(key=>key!=="month"))throw new AccessError("Informe somente a competência; valores e família são validados no servidor.",400);
    return Response.json(await registerBudgetAlerts(getD1(),context.householdId,body.month),{headers});
  }catch(error){
    if(error instanceof AccessError)return Response.json({error:error.message},{status:error.status,headers:{...error.headers,...headers}});
    return Response.json({error:"Não foi possível confirmar a verificação de alertas agora."},{status:500,headers});
  }
}
