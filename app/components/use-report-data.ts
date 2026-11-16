"use client";
import { useEffect, useMemo, useState } from "react";
import type { createFinanceClient } from "../lib/finance-client";
import type { FinanceData } from "../lib/finance-ui";
import { collectReportRows, type ReportMonth } from "../lib/reports";

export function useReportData(client: ReturnType<typeof createFinanceClient>, data: FinanceData, household: string, anchor: string, months: string[]) {
  const monthsKey = months.join(","), key = `${household}:${monthsKey}`;
  const monthly = monthsKey === anchor;
  const [state, setState] = useState<{ key: string; source: FinanceData; buckets?: Record<string, ReportMonth>; error?: string } | null>(null);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    if (monthly) return;
    let active = true;
    void client.readReportMonths(monthsKey.split(","), household, Boolean(data.household?.allowIncome)).then(buckets => { if (active) setState({key,source:data,buckets}); }).catch(() => { if (active) setState({key,source:data,error:"Não foi possível carregar todos os meses. Tente novamente."}); });
    return () => { active = false; };
  }, [monthly, monthsKey, household, key, client, data, retry]);
  const current = state?.key === key && state.source === data;
  const monthlyBuckets = useMemo(()=>({[anchor]:{expenses:data.expenses,incomes:data.incomes}}),[anchor,data.expenses,data.incomes]);
  const buckets = monthly ? monthlyBuckets : current ? state.buckets : undefined;
  const allowIncome = Boolean(data.household?.allowIncome);
  const calculation = useMemo(()=>{
    try { return {result: buckets ? collectReportRows(monthsKey.split(","),buckets,allowIncome) : undefined}; }
    catch(reason) { return {error: reason instanceof Error ? reason.message : "Dados incompatíveis com o relatório."}; }
  },[buckets,monthsKey,allowIncome]);
  const error = calculation.error ?? (current ? state.error : undefined);
  return { result:calculation.result, error, loading: !calculation.result && !error, retry: () => { client.invalidate(); setState(null); setRetry(value => value + 1); } };
}
