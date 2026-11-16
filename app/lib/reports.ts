import type { Category, Expense, Income } from "./finance-ui";
import { categoryChartColor } from "./category-appearance.ts";

export type ReportRange = "month" | "quarter" | "year";
export type ReportMonth = { expenses: Expense[]; incomes: Income[] };
export type CategoryTotal = { id: number | null; name: string; total: number; color: string; percent: number };

export function reportMonths(anchor: string, range: ReportRange): string[] {
  const [year, month] = anchor.split("-").map(Number);
  if (!/^\d{4}-\d{2}$/.test(anchor) || year < 2000 || year > 2200 || month < 1 || month > 12) throw new Error("Período inválido.");
  const offsets = range === "year" ? Array.from({ length: 12 }, (_, i) => i - month + 1) : range === "quarter" ? [-2, -1, 0] : [0];
  return offsets.map(offset => new Date(Date.UTC(year, month - 1 + offset, 1)).toISOString().slice(0, 7)).filter(value => value >= "2000-01" && value <= "2200-12");
}

export function sumCents(rows: { amountCents: number }[]): number {
  let total = 0;
  for (const row of rows) {
    if (!Number.isSafeInteger(row.amountCents) || row.amountCents < 0 || !Number.isSafeInteger(total + row.amountCents)) throw new Error("Os valores excedem o limite de precisão do relatório.");
    total += row.amountCents;
  }
  return total;
}

export function collectReportRows(months: string[], buckets: Record<string, ReportMonth>, allowIncome: boolean) {
  const expenses: Expense[] = [], incomes: Income[] = [], expenseIds = new Set<number>(), incomeIds = new Set<number>();
  const series = months.map(month => {
    const bucket = buckets[month];
    if (!bucket) throw new Error("Dados do período incompletos. Tente novamente.");
    const monthExpenses = bucket.expenses.filter(row => row.id > 0 && !expenseIds.has(row.id) && (row.referenceMonth ?? row.occurredAt?.slice(0, 7)) === month && Boolean(expenseIds.add(row.id)));
    const monthIncomes = allowIncome ? bucket.incomes.filter(row => row.id > 0 && !incomeIds.has(row.id) && row.occurredAt.slice(0, 7) === month && Boolean(incomeIds.add(row.id))) : [];
    expenses.push(...monthExpenses); incomes.push(...monthIncomes);
    return { month, expenses: sumCents(monthExpenses), incomes: sumCents(monthIncomes) };
  });
  return { expenses, incomes, series, expenseTotal: sumCents(expenses), incomeTotal: sumCents(incomes) };
}

export function expenseDistribution(expenses: Expense[], categories: Category[]): CategoryTotal[] {
  const groups = new Map<number | null, CategoryTotal>();
  const seen = new Set<number>();
  for (const row of expenses) {
    if (row.id <= 0 || seen.has(row.id)) continue;
    seen.add(row.id);
    const category = categories.find(c => c.id === row.categoryId && c.kind === "expense");
    const name = category?.name ?? row.category ?? "Sem categoria";
    const color = categoryChartColor(category ?? { name });
    const entry = groups.get(row.categoryId) ?? { id: row.categoryId, name, total: 0, color, percent: 0 };
    entry.total = sumCents([{ amountCents: entry.total }, row]); groups.set(row.categoryId, entry);
  }
  const result = [...groups.values()].filter(row => row.total > 0).sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));
  const total = sumCents(result.map(row => ({ amountCents: row.total })));
  if (!total) return result;
  // Largest remainder in tenths: displayed percentages add up to exactly 100%.
  const portions = result.map((row, index) => ({ index, units: Number(BigInt(row.total) * 1000n / BigInt(total)), remainder: BigInt(row.total) * 1000n % BigInt(total) }));
  let remaining = 1000 - portions.reduce((sum, row) => sum + row.units, 0);
  for (const portion of [...portions].sort((a, b) => a.remainder === b.remainder ? a.index - b.index : a.remainder > b.remainder ? -1 : 1)) if (remaining-- > 0) portion.units++;
  for (const portion of portions) result[portion.index].percent = portion.units / 10;
  return result;
}

export const monthCaption = (month: string, long = false) => { const label = new Date(`${month}-02T12:00:00`).toLocaleDateString("pt-BR", { month: long ? "long" : "short", ...(long ? { year: "numeric" } : {}) }); return label.charAt(0).toUpperCase()+label.slice(1); };
export function reportPeriodLabel(months: string[]) {
  return months.length === 1 ? monthCaption(months[0], true) : `${monthCaption(months[0], true)} a ${monthCaption(months.at(-1)!, true)}`;
}
