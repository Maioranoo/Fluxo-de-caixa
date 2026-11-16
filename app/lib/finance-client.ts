import type { FinanceData } from "./finance-ui.ts";

export type MonthData = Pick<FinanceData, "expenses" | "incomes">;
export type FinancePayload = FinanceData & { error?: string; prefetchedMonths?: Record<string, MonthData> };
type Result = { response: { status: number; ok: boolean }; payload: FinancePayload };

const CACHE_TTL_MS = 5 * 60_000;

/** Per-mounted-panel memory only: never persist financial data or share between sessions. */
export function createFinanceClient(fetcher: typeof fetch = fetch, now = Date.now) {
  const cache = new Map<string, { result: Result; expires: number }>();
  const pending = new Map<string, Promise<Result>>();
  const reportCache = new Map<string, {data: Record<string, MonthData>; expires: number}>();
  const reportPending = new Map<string, Promise<Record<string, MonthData>>>();
  let generation = 0;
  const invalidate = () => { generation++; cache.clear(); pending.clear(); reportCache.clear(); reportPending.clear(); };
  function store(month: string, household: string, result: Result) {
    const key = `${household}:${month}`;
    cache.delete(key);
    cache.set(key, { result, expires: now() + CACHE_TTL_MS });
    for (const [prefetchedMonth, monthData] of Object.entries(result.payload.prefetchedMonths ?? {})) {
      const prefetchedKey = `${household}:${prefetchedMonth}`;
      cache.delete(prefetchedKey);
      cache.set(prefetchedKey, {
        result: { response: result.response, payload: { ...result.payload, ...monthData, prefetchedMonths: undefined } },
        expires: now() + CACHE_TTL_MS,
      });
    }
    while (cache.size > 6) cache.delete(cache.keys().next().value!);
  }
  function prime(month: string, household: string, payload: FinancePayload) {
    store(month, household, { response: { status: 200, ok: true }, payload });
  }
  function read(month: string, household: string): Promise<Result> {
    const key = `${household}:${month}`, hit = cache.get(key);
    if (hit && hit.expires > now()) return Promise.resolve(hit.result);
    if (pending.has(key)) return pending.get(key)!;
    const started = generation;
    const months = [month, ...adjacentMonths(month)].sort();
    const promise = fetcher(`/api/finance?month=${encodeURIComponent(month)}&months=${encodeURIComponent(months.join(","))}`, {
      cache: "no-store", headers: household ? { "x-household-id": household } : {},
    }).then(async response => ({ response: { status: response.status, ok: response.ok }, payload: await response.json() as Result["payload"] }))
      .then(result => {
        if (generation !== started) throw new DOMException("Leitura substituída", "AbortError");
        if (result.response.status === 401 || result.response.status === 403) invalidate();
        else if (result.response.ok && !result.payload.error) store(month, household, result);
        return result;
      }).finally(() => { if (pending.get(key) === promise) pending.delete(key); });
    pending.set(key, promise);
    return promise;
  }
  async function write(url: string, init: RequestInit) {
    invalidate();
    try { return await fetcher(url, init); }
    finally { invalidate(); }
  }
  function readReportMonths(months: string[], household: string, expectedIncome?: boolean): Promise<Record<string, MonthData>> {
    const key = household + ":" + months.join(",") + ":" + String(expectedIncome);
    if (reportPending.has(key)) return reportPending.get(key)!;
    const cached = reportCache.get(key);
    if (cached && cached.expires > now()) return Promise.resolve(cached.data);
    const started = generation;
    const promise = (async () => {
      const result: Record<string, MonthData> = {};
      for (let i = 0; i < months.length; i += 3) {
        const group = months.slice(i, i + 3), primary = group[Math.floor((group.length - 1) / 2)];
        const response = await fetcher(`/api/finance?month=${primary}&months=${group.join(",")}`, {cache:"no-store",headers: household ? {"x-household-id":household} : {}});
        const payload = await response.json() as FinancePayload;
        if (started !== generation) throw new DOMException("Leitura substituída", "AbortError");
        if (!response.ok || payload.error || !payload.household || String(payload.household.id) !== household) throw new Error(payload.error ?? "Não foi possível carregar o relatório.");
        if (typeof payload.household.allowIncome !== "boolean" || expectedIncome !== undefined && payload.household.allowIncome !== expectedIncome) throw new Error("A configuração da família mudou. Atualize a página para continuar.");
        for (const month of group) {
          const bucket = month === primary ? payload : payload.prefetchedMonths?.[month];
          if (!bucket || !Array.isArray(bucket.expenses) || !Array.isArray(bucket.incomes)) throw new Error("Dados do período incompletos. Tente novamente.");
          result[month] = {expenses:bucket.expenses,incomes:payload.household.allowIncome ? bucket.incomes : []};
        }
      }
      reportCache.set(key, {data:result,expires:now()+CACHE_TTL_MS});
      while (reportCache.size > 2) reportCache.delete(reportCache.keys().next().value!);
      return result;
    })().finally(() => { if (reportPending.get(key) === promise) reportPending.delete(key); });
    reportPending.set(key, promise); return promise;
  }
  return { read, write, invalidate, prime, readReportMonths };
}

export function adjacentMonths(month: string): string[] {
  const [year, number] = month.split("-").map(Number);
  return [-1, 1].map(offset => new Date(Date.UTC(year, number - 1 + offset, 1)))
    .filter(date => date.getUTCFullYear() >= 2000 && date.getUTCFullYear() <= 2200)
    .map(date => date.toISOString().slice(0, 7));
}
