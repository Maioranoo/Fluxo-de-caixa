"use client";
import type { FinanceData } from "../lib/finance-ui";
import { formatMoney } from "../lib/finance-ui";
import type { createFinanceClient } from "../lib/finance-client";
import { expenseDistribution, reportMonths, reportPeriodLabel, type ReportRange } from "../lib/reports";
import { useReportData } from "./use-report-data";
import { CategoryDonut, MonthlyReportBars } from "./report-charts";
import { ExpenseTable, IncomeTable } from "./transactions";
import { LoadingSkeleton, Panel } from "./ui";

export function FinanceReports({ client, data, household, month, range, onRange, onCategory, paymentName }: { client: ReturnType<typeof createFinanceClient>; data: FinanceData; household: string; month: string; range: ReportRange; onRange: (range: ReportRange) => void; onCategory: (id: number | null, months: string[], label: string) => void; paymentName: (key: string | null) => string }) {
  const months = reportMonths(month, range), label = reportPeriodLabel(months);
  const { result, error, loading, retry } = useReportData(client, data, household, month, months);
  const allowIncome = Boolean(data.household?.allowIncome);
  const rows = result ? expenseDistribution(result.expenses, data.categories) : [];
  return <section className="print-area finance-reports">
    <div className="report-toolbar no-print"><div className="report-range" role="group" aria-label="Intervalo do relatório">{([['month','Este mês'],['quarter','Últimos 3 meses'],['year','Ano']] as const).map(([value,title]) => <button key={value} type="button" aria-pressed={range === value} onClick={() => onRange(value)}>{title}</button>)}</div><button className="primary" type="button" disabled={!result} onClick={() => window.print()}>Imprimir / salvar PDF</button></div>
    <p className="report-period-label">{label}</p>
    {loading ? <LoadingSkeleton/> : error ? <div role="alert"><p>{error}</p><button className="secondary" type="button" onClick={retry}>Tentar novamente</button></div> : result && <>
      <div className="report-visual-grid"><Panel title={allowIncome ? "Entradas e gastos por mês" : "Gastos por mês"}><MonthlyReportBars key={`${household}:${months.join()}`} series={result.series} allowIncome={allowIncome} initialMonth={month}/>{months.length === 1 && <p className="report-note">Somente o mês selecionado. Escolha outro intervalo para comparar meses.</p>}</Panel><Panel title="Onde você gastou"><CategoryDonut key={`${household}:${months.join()}`} rows={rows} total={result.expenseTotal} onCategory={id => onCategory(id, months, label)}/></Panel></div>
      <p className="report-note">Valores dos lançamentos cadastrados para cada mês, respeitando o mês de referência de importações e parcelas. Meses futuros podem conter parcelas já registradas.</p>
      <details className="report-transaction-details"><summary>Detalhamento dos lançamentos</summary><div className="report-section"><h3>Gastos</h3><ExpenseTable expenses={result.expenses} paymentName={paymentName} onDelete={()=>{}} readonly/><div className="report-total"><span>Total de gastos</span><strong>{formatMoney(result.expenseTotal)}</strong></div></div>{allowIncome && <div className="report-section"><h3>Entradas</h3><IncomeTable incomes={result.incomes} onDelete={()=>{}} readonly/><div className="report-total income-total"><span>Total de entradas</span><strong>{formatMoney(result.incomeTotal)}</strong></div></div>}</details>
      {allowIncome && <div className={`report-balance ${result.incomeTotal < result.expenseTotal ? "negative" : "positive"}`}><div><span>{range === "month" ? "Saldo do mês" : "Saldo do período"}</span><small>Total de entradas menos total de gastos</small></div><strong>{formatMoney(result.incomeTotal-result.expenseTotal)}</strong></div>}
    </>}
  </section>;
}
