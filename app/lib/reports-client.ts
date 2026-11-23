import type {ReportsPayload} from "./reports";
import type {ReportMonthCount} from "./report-period";

type Scope={householdId:string;month:string;months:ReportMonthCount;allowIncome:boolean;comparePrevious?:boolean};
class ReportsReadError extends Error {}

/** Uncached and abortable. A response from a different scope must never reach a report. */
export async function readReports(scope:Scope,signal?:AbortSignal,fetcher:typeof fetch=fetch):Promise<ReportsPayload> {
  try {
    const response=await fetcher(`/api/reports?month=${encodeURIComponent(scope.month)}&months=${scope.months}${scope.comparePrevious?"&compare=previous":""}`,{cache:"no-store",headers:{"x-household-id":scope.householdId},signal});
    const body=await response.json() as ReportsPayload&{error?:string};
    if(!response.ok||body.error)throw new ReportsReadError(body.error||"Não foi possível consultar os relatórios.");
    if(String(body.household.id)!==scope.householdId||body.household.allowIncome!==scope.allowIncome||body.period.endMonth!==scope.month||body.period.months!==scope.months)throw new ReportsReadError("A consulta mudou. Atualize o relatório para continuar.");
    if(scope.comparePrevious&&!body.comparison)throw new ReportsReadError("A comparação não foi retornada. Atualize o relatório para continuar.");
    return body;
  } catch(error) {
    if(signal?.aborted||error instanceof ReportsReadError)throw error;
    throw new ReportsReadError("Não foi possível consultar os relatórios. Confira sua conexão e tente novamente.");
  }
}
