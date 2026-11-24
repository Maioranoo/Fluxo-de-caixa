import { getD1 } from "../../../db";
import { requireHousehold, AccessError } from "../../../db/tenancy";
import { assertSameSite, readJsonObject } from "../security";
import { createCommitment, deleteCommitment, readCommitments, updateCommitment } from "../../lib/server/commitments.ts";

// Commitments are planned obligations: no route here writes expenses, incomes or settlements.
async function handle(request: Request, method: "GET" | "POST" | "PATCH" | "DELETE") {
  const headers = {"Cache-Control":"private, no-store"};
  try {
    if (method !== "GET") assertSameSite(request);
    const context=await requireHousehold(request,{allowBootstrap:false}), db=getD1(), url=new URL(request.url);
    if (method !== "GET") {
      const allowed = method === "DELETE" ? ["id"] : [];
      if (Array.from(url.searchParams.keys()).some(k=>!allowed.includes(k) || url.searchParams.getAll(k).length!==1)) throw new AccessError("Parâmetros inválidos.",400);
    }
    const data=method==="GET" ? await readCommitments(db,context.householdId,url.searchParams)
      : method==="POST" ? {commitment:await createCommitment(db,context.householdId,await readJsonObject(request,4096))}
      : method==="PATCH" ? {commitment:await updateCommitment(db,context.householdId,await readJsonObject(request,4096))}
      : await deleteCommitment(db,context.householdId,/^[1-9]\d{0,15}$/.test(url.searchParams.get("id")??"") ? Number(url.searchParams.get("id")) : null);
    return Response.json(data,{status:method==="POST"?201:200,headers});
  } catch (error) {
    if (error instanceof AccessError) return Response.json({error:error.message},{status:error.status,headers:{...error.headers,...headers}});
    return Response.json({error:"Não foi possível processar as contas a pagar e receber agora."},{status:500,headers});
  }
}
export const GET=(request:Request)=>handle(request,"GET");
export const POST=(request:Request)=>handle(request,"POST");
export const PATCH=(request:Request)=>handle(request,"PATCH");
export const DELETE=(request:Request)=>handle(request,"DELETE");
