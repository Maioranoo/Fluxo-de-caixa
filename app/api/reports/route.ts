import { AccessError } from "../../../db/tenancy";
import { InvalidReportPeriodError } from "../../lib/report-period.ts";
import { ReportPrecisionError } from "../../lib/server/reports-aggregation.ts";
import { loadReportsData } from "../../lib/server/reports-data.ts";

export async function GET(request: Request) {
  const headers = { "Cache-Control": "private, no-store" };
  try {
    return Response.json(await loadReportsData(request), { headers });
  } catch (error) {
    if (error instanceof AccessError) return Response.json({ error: error.message }, { status: error.status, headers: { ...error.headers, ...headers } });
    if (error instanceof InvalidReportPeriodError || error instanceof ReportPrecisionError) return Response.json({ error: error.message }, { status: error instanceof InvalidReportPeriodError ? 400 : 422, headers });
    return Response.json({ error: "Não foi possível consultar os relatórios agora." }, { status: 500, headers });
  }
}
