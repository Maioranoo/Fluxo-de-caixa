import type { IconName } from "../components/icons";

/** Mobile bottom navigation: exactly five destinations. Metas lives here, so the "Mais" menu does not repeat it. */
export const mobileNavigationItems: { id: string; icon: IconName; label: string }[] = [
  { id: "resumo", icon: "home", label: "Resumo" },
  { id: "gastos", icon: "expenses", label: "Extrato" },
  { id: "lancar", icon: "plus", label: "Lançar" },
  { id: "metas", icon: "wallet", label: "Metas" },
  { id: "mais", icon: "more", label: "Mais" },
];

export function mobileLaunchTarget(allowIncome: boolean) {
  return allowIncome ? "launch" : "novo";
}

export function mobileActiveDestination(tab: string) {
  if (tab === "entradas") return "gastos";
  if (tab === "novo" || tab === "nova-entrada") return "lancar";
  if (tab === "metas") return "metas";
  return ["categorias", "relatorio", "admin", "contas"].includes(tab) ? "mais" : tab;
}

/** Desktop sidebar: one Extrato for every movement (as on mobile); Lançar keeps the allowIncome rule. */
export function desktopNavigationItems(allowIncome: boolean): { id: string; icon: IconName; label: string }[] {
  return [
    { id: "resumo", icon: "home", label: "Resumo" },
    { id: allowIncome ? "lancar" : "novo", icon: "plus", label: "Lançar" },
    { id: "gastos", icon: "expenses", label: "Extrato" },
    { id: "categorias", icon: "categories", label: "Categorias" },
    { id: "relatorio", icon: "report", label: "Relatório" },
    { id: "metas", icon: "wallet", label: "Metas e Limites" },
    { id: "contas", icon: "bills", label: "Contas a pagar e receber" },
  ];
}

/** Sidebar highlight: Entradas belong to Extrato; the new-entry forms belong to Lançar. */
export function desktopActiveDestination(tab: string, allowIncome: boolean) {
  if (tab === "entradas") return "gastos";
  if (tab === "novo" || tab === "nova-entrada") return allowIncome ? "lancar" : "novo";
  return tab;
}
