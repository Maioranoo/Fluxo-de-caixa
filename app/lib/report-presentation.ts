import type { ReportsPayload } from "./reports";
import type { ReportCategoryTarget } from "./report-statement-navigation";
import type { ReportCategorySlice } from "../components/report-chart-data";
import { resolveCategoryAppearance } from "./category-appearance.ts";

export function reportRangeLabel(period: ReportsPayload["period"]) {
  const label = (month: string) => new Intl.DateTimeFormat("pt-BR", { month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(`${month}-01T12:00:00Z`));
  return period.months === 1 ? label(period.endMonth) : `${label(period.startMonth)} – ${label(period.endMonth)}`;
}

/** Display adapter only: amounts and consolidated totals remain exactly as returned by the API. */
export function reportSlicesFromAggregates(report: ReportsPayload): ReportCategorySlice[] {
  return report.categoryDistribution.filter(row => row.kind === "expense").map(row => {
    const category = row.categoryId === null ? null : { id: row.categoryId, kind: row.kind, name: row.name, iconKey: row.iconKey, colorKey: row.colorKey };
    return { key: row.categoryId === null ? "uncategorized" : `expense:${row.categoryId}`, categoryId: row.categoryId, name: row.name, total: row.totalCents, ratio: report.totals.expensesCents > 0 ? row.totalCents / report.totals.expensesCents : 0, category, color: resolveCategoryAppearance(category ?? { colorKey: "neutral" }).color };
  }).sort((a, b) => b.total - a.total);
}

export function reportCategoryDestination(target: ReportCategoryTarget, report: ReportsPayload) {
  if (target.kind === "income" && !report.household.allowIncome) return null;
  if (!report.categoryDistribution.some(row => row.categoryId === target.categoryId && row.kind === target.kind)) return null;
  return { target, month: report.period.endMonth, months: report.period.months, requiresMonthlyNotice: report.period.months > 1 };
}
