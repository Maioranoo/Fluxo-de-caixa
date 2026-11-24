import type { IconName } from "../components/icons";

/** Mobile presentation only; desktop retains its own destinations. */
export const mobileNavigationItems: { id: string; icon: IconName; label: string }[] = [
  { id: "resumo", icon: "home", label: "Resumo" },
  { id: "gastos", icon: "expenses", label: "Extrato" },
  { id: "lancar", icon: "plus", label: "Lançar" },
  { id: "mais", icon: "more", label: "Mais" },
];

export function mobileLaunchTarget(allowIncome: boolean) {
  return allowIncome ? "launch" : "novo";
}

export function mobileActiveDestination(tab: string) {
  if (tab === "entradas") return "gastos";
  if (tab === "novo" || tab === "nova-entrada") return "lancar";
  return ["categorias", "relatorio", "admin", "metas", "contas"].includes(tab) ? "mais" : tab;
}
