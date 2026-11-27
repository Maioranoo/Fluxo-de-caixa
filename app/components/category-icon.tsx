import type {ReactNode} from "react";
import {resolveCategoryAppearance,type CategoryIconKey} from "../lib/category-appearance";
import type {Category,CategoryKind} from "../lib/finance-ui";

const shapes: Record<CategoryIconKey,ReactNode> = {
  categories: <><path d="M4 5h6v6H4zM14 5h6v6h-6zM4 15h6v6H4zM14 15h6v6h-6z"/></>,
  dining: <><path d="M5 3v6a3 3 0 0 0 6 0V3M8 3v18M18 21V3c-3 3-4 7-4 10h4"/></>,
  book: <><path d="M12 5v16M3 4c4-1 7 0 9 1 2-1 5-2 9-1v15c-4-1-7 0-9 2-2-2-5-3-9-2Z"/></>,
  sun: <><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5 19 19M5 19l1.5-1.5M17.5 6.5 19 5"/></>,
  income: <><path d="M12 3v14"/><path d="m7 12 5 5 5-5M5 21h14"/></>,
  users: <><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8"/></>,
  wallet: <><path d="M4 6h14a2 2 0 0 1 2 2v11H4a2 2 0 0 1-2-2V6a3 3 0 0 1 3-3h11"/><path d="M15 11h5v5h-5a2.5 2.5 0 0 1 0-5Z"/></>,
  report: <><path d="M6 3h9l3 3v15H6z"/><path d="M14 3v4h4M9 11h6M9 15h6M9 19h4"/></>,
  home:<><path d="m3 11 9-8 9 8M5 10v11h5v-7h4v7h5V10"/></>,
  food:<><path d="M12 7c-6-5-11 1-8 8 2 5 4 7 8 5 4 2 6 0 8-5 3-7-2-13-8-8ZM12 7c-1-4 2-6 5-5 0 3-2 5-5 5Z"/></>,
  car:<><path d="m4 10 2-6h12l2 6M4 10h16v8H4zM7 14h1m8 0h1M6 18v3m12-3v3"/></>,
  health:<><path d="M12 21 3 12C-2 5 7-1 12 6c5-7 14-1 9 6Z"/><path d="M4 12h4l2-4 3 8 2-4h5"/></>,
  game:<><path d="M7 6h10c4 0 6 13 2 14-2 1-4-5-7-5s-5 6-7 5C1 19 3 6 7 6Z"/><path d="M6 10v4m-2-2h4"/><circle cx="16" cy="10" r=".8"/><circle cx="18" cy="13" r=".8"/></>,
  school:<><path d="m2 8 10-5 10 5-10 5ZM6 10v7c4 3 8 3 12 0v-7M22 8v9"/></>,
  shopping:<><path d="M4 7h16l1 14H3ZM8 8V6a4 4 0 0 1 8 0v2"/></>,
  briefcase:<><rect x="3" y="7" width="18" height="14" rx="2"/><path d="M8 7V3h8v4M3 12c6 4 12 4 18 0M10 13v3h4v-3"/></>,
  laptop:<><rect x="4" y="3" width="16" height="13" rx="1"/><path d="m4 16-2 5h20l-2-5M10 19h4"/></>,
  investment:<><path d="M3 3v18h18M6 16l5-6 4 3 6-8M16 5h5v5"/></>,
  gift:<><path d="M3 8h18v5H3ZM5 13v8h14v-8M12 8v13"/><path d="M12 8C3 8 3 1 7 2c3 0 5 6 5 6Zm0 0c9 0 9-7 5-6-3 0-5 6-5 6Z"/></>,
  paw:<><ellipse cx="5" cy="9" rx="2" ry="3"/><ellipse cx="10" cy="5" rx="2" ry="3"/><ellipse cx="16" cy="5" rx="2" ry="3"/><ellipse cx="21" cy="10" rx="2" ry="3"/><path d="M12 11c3 0 4 3 6 5 4 6-4 5-6 3-2 2-10 3-6-3 2-2 3-5 6-5Z"/></>,
  airplane:<><path d="m2 14 8-4V3c0-3 4-3 4 0v7l8 4v3l-8-2v5l3 2H7l3-2v-5l-8 2Z"/></>,
  tag:<><path d="M3 3h9l10 10-9 9L3 12Z"/><circle cx="8" cy="8" r="1"/></>,
  more:<>{[5,12,19].map(x=><circle key={x} cx={x} cy="12" r="1.5" fill="currentColor" stroke="none"/>)}</>,
};
function luminance(hex: string) {
  const channels=hex.slice(1).match(/../g)!.map(value=>parseInt(value,16)/255).map(value=>value<=.04045?value/12.92:((value+.055)/1.055)**2.4);
  return .2126*channels[0]+.7152*channels[1]+.0722*channels[2];
}
export function categoryIconForeground(color: string) {
  const background=luminance(color),ink=luminance("#17231f");
  return 1.05/(background+.05)>=(Math.max(background,ink)+.05)/(Math.min(background,ink)+.05)?"#ffffff":"#17231f";
}
export function CategoryBadge({appearance,size=40,className}: {appearance?: {iconKey?:string|null;colorKey?:string|null}|null;size?:number|string;className?:string}) {
  const resolved=resolveCategoryAppearance(appearance);
  return <span className={`category-badge${className?` ${className}`:""}`} data-icon-key={resolved.iconKey} data-color-key={resolved.colorKey} style={{backgroundColor:resolved.color,color:categoryIconForeground(resolved.color),width:size,height:size}} aria-hidden="true"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" focusable="false" aria-hidden="true">{shapes[resolved.iconKey]}</svg></span>;
}

/** The map is supplied by the current family's view, never shared across sessions/families. */
export function categoryForMovement(categories:ReadonlyMap<number,Category>,id:number|null,kind:CategoryKind) {
  const category=id===null?undefined:categories.get(id);
  return category?.kind===kind?category:undefined;
}

export function CategoryIcon({category,size}:{category?:Category|null;size?:number}) {
  return <CategoryBadge appearance={category??{iconKey:"tag",colorKey:"neutral"}} size={size??"100%"} className="statement-category-icon"/>;
}
