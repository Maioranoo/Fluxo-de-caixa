import type { IconName } from "../components/icons";

type Appearance = { icon: IconName; tone: "sage" | "blue" | "gold" | "plum" };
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

/** Presentation only. A familiar name does not establish a category's origin. */
export function categoryAppearance(name: string): Appearance {
  const normalized = name.normalize("NFD").replace(/\p{Diacritic}/gu, "").trim().toLowerCase().replace(/\s+/g, " ");
  return appearances.find(entry => entry.names.includes(normalized))?.appearance ?? { icon: "categories", tone: "sage" };
}
