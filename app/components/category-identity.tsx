import { resolvedCategoryAppearance } from "../lib/category-appearance";
import type { Category } from "../lib/finance-ui";
import { Icon } from "./icons";

/** Used exclusively by category management, never by financial reports or lists. */
export function CategoryIdentity({ category }: { category: Category }) {
  const appearance = resolvedCategoryAppearance(category);
  return <>
    <span className={`category-symbol tone-${appearance.tone}`}><Icon name={appearance.icon} size={24}/></span>
    <div className="category-copy"><b>{category.name}</b><small>{category.kind === "income" ? "Entrada" : "Gasto"}</small></div>
  </>;
}
