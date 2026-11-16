import type { IconName } from "../components/icons";

/** Mobile presentation only; desktop retains its own destinations. */
export const mobileNavigationItems: { id: string; icon: IconName; label: string }[] = [
  { id: "resumo", icon: "home", label: "Resumo" },
  { id: "gastos", icon: "expenses", label: "Gastos" },
  { id: "lancar", icon: "plus", label: "Lançar" },
  { id: "relatorio", icon: "report", label: "Relatórios" },
  { id: "categorias", icon: "categories", label: "Categorias" },
];

export function mobileLaunchTarget(allowIncome: boolean) {
  return allowIncome ? "launch" : "novo";
}

export function mobileActiveDestination(tab: string) {
  if (tab === "novo" || tab === "nova-entrada") return "lancar";
  return tab === "entradas" ? "lancar" : tab;
}
