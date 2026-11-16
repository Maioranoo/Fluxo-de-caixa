import type { IconName } from "../components/icons";

export type Appearance = { icon: IconName; tone: "sage" | "blue" | "gold" | "plum" };
const appearances: { names: string[]; appearance: Appearance }[] = [
  { names: ["mercado", "supermercado", "compras"], appearance: { icon: "shopping", tone: "sage" } },
  { names: ["alimentacao", "restaurante", "restaurantes", "delivery"], appearance: { icon: "dining", tone: "gold" } },
  { names: ["transporte", "combustivel", "carro"], appearance: { icon: "car", tone: "blue" } },
  { names: ["saude", "farmacia", "farmacia/perfumaria"], appearance: { icon: "health", tone: "plum" } },
  { names: ["educacao", "estudos", "cursos"], appearance: { icon: "book", tone: "blue" } },
  { names: ["lazer", "viagens", "viagem"], appearance: { icon: "sun", tone: "gold" } },
  { names: ["moradia", "casa", "aluguel"], appearance: { icon: "home", tone: "sage" } },
  { names: ["contas fixas", "contas", "servicos"], appearance: { icon: "report", tone: "blue" } },
  { names: ["salario", "renda", "rendimentos"], appearance: { icon: "income", tone: "sage" } },
  { names: ["familia", "filhos"], appearance: { icon: "users", tone: "plum" } },
  { names: ["cartao", "cartoes"], appearance: { icon: "wallet", tone: "sage" } },
];

export const categoryIcons = ["categories", "home", "shopping", "dining", "car", "health", "book", "sun", "income", "users", "wallet", "report"] as const;
export const categoryColors = ["sage", "blue", "gold", "plum"] as const;
export const categoryIconLabels = ["Genérico", "Casa", "Compras", "Alimentação", "Transporte", "Saúde", "Educação", "Lazer", "Renda", "Família", "Carteira", "Contas"];
export const categoryColorLabels = ["Verde", "Azul", "Dourado", "Lilás"];
export const validCategoryIcon = (value: unknown): value is typeof categoryIcons[number] => typeof value === "string" && (categoryIcons as readonly string[]).includes(value);
export const validCategoryColor = (value: unknown): value is typeof categoryColors[number] => typeof value === "string" && (categoryColors as readonly string[]).includes(value);

/** Presentation only. A familiar name does not establish a category's origin. */
export function categoryAppearance(name: string): Appearance {
  const normalized = name.normalize("NFD").replace(/\p{Diacritic}/gu, "").trim().toLowerCase().replace(/\s+/g, " ");
  return appearances.find(entry => entry.names.includes(normalized))?.appearance ?? { icon: "categories", tone: "sage" };
}

export function resolvedCategoryAppearance(category: { name: string; icon?: string | null; color?: string | null }): Appearance {
  const fallback = categoryAppearance(category.name);
  return { icon: validCategoryIcon(category.icon) ? category.icon : fallback.icon, tone: validCategoryColor(category.color) ? category.color : fallback.tone };
}

export function categoryChartColor(category: { name: string; color?: string | null; icon?: string | null }) {
  return ({sage:"#176a52",blue:"#3e587a",gold:"#795e29",plum:"#715178"})[resolvedCategoryAppearance(category).tone];
}
