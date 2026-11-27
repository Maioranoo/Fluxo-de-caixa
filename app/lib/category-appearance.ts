/** Stable persisted keys, independent of any rendering library. No user-provided SVG/CSS. */
export const CATEGORY_ICONS = [
  {key:"home",label:"Casa"}, {key:"food",label:"Alimentação"}, {key:"car",label:"Transporte"},
  {key:"health",label:"Saúde"}, {key:"game",label:"Lazer"}, {key:"school",label:"Estudo"},
  {key:"shopping",label:"Compras"}, {key:"briefcase",label:"Trabalho"}, {key:"laptop",label:"Computador"},
  {key:"investment",label:"Investimento"}, {key:"gift",label:"Presente"}, {key:"paw",label:"Pet"},
  {key:"airplane",label:"Viagem"}, {key:"tag",label:"Etiqueta"}, {key:"more",label:"Outros"},
  // Persisted by Sites v71. Keep the original keys editable without rewriting existing rows.
  {key:"categories",label:"Genérico (legado)"}, {key:"dining",label:"Alimentação (legado)"},
  {key:"book",label:"Educação (legado)"}, {key:"sun",label:"Lazer (legado)"},
  {key:"income",label:"Renda (legado)"}, {key:"users",label:"Família (legado)"},
  {key:"wallet",label:"Carteira (legado)"}, {key:"report",label:"Contas (legado)"},
] as const;

/** Existing Finanças Família theme values; adding a choice does not recolor the application. */
export const CATEGORY_COLORS = [
  {key:"green",label:"Verde",value:"#176a52"},
  {key:"deep-green",label:"Verde profundo",value:"#112c25"},
  {key:"light-green",label:"Verde claro",value:"#e1f0e8"},
  {key:"red",label:"Vermelho",value:"#a9453b"},
  {key:"light-red",label:"Vermelho claro",value:"#fae9e6"},
  {key:"ink",label:"Escuro",value:"#17231f"},
  {key:"muted",label:"Cinza",value:"#68766f"},
  {key:"neutral",label:"Cinza claro",value:"#dbe3de"},
  {key:"sage",label:"Verde (legado)",value:"#176a52"},
  {key:"blue",label:"Azul (legado)",value:"#3e587a"},
  {key:"gold",label:"Dourado (legado)",value:"#795e29"},
  {key:"plum",label:"Lilás (legado)",value:"#715178"},
] as const;
export type CategoryIconKey = typeof CATEGORY_ICONS[number]["key"];
export type CategoryColorKey = typeof CATEGORY_COLORS[number]["key"];
export type CategoryAppearance = {iconKey?: CategoryIconKey | null; colorKey?: CategoryColorKey | null};
export class InvalidCategoryAppearanceError extends Error {}

export function parseCategoryAppearance(body: Record<string, unknown>, partial = false): CategoryAppearance {
  const result: CategoryAppearance = {};
  for (const field of ["iconKey","colorKey"] as const) {
    if (!Object.hasOwn(body,field)) { if (!partial) result[field] = null; continue; }
    const value = body[field];
    if (value === null) { result[field] = null; continue; }
    if (typeof value !== "string" || !(field === "iconKey" ? CATEGORY_ICONS : CATEGORY_COLORS).some(item => item.key === value)) {
      throw new InvalidCategoryAppearanceError(field === "iconKey" ? "Selecione um ícone de categoria válido." : "Selecione uma cor de categoria válida.");
    }
    if (field === "iconKey") result.iconKey = value as CategoryIconKey;
    else result.colorKey = value as CategoryColorKey;
  }
  return result;
}

export function resolveCategoryAppearance(value?: {iconKey?: string | null; colorKey?: string | null} | null) {
  const icon = CATEGORY_ICONS.find(item => item.key === value?.iconKey) ?? CATEGORY_ICONS.find(item => item.key === "tag")!;
  const color = CATEGORY_COLORS.find(item => item.key === value?.colorKey) ?? CATEGORY_COLORS[0];
  return {iconKey:icon.key,colorKey:color.key,color:color.value};
}
