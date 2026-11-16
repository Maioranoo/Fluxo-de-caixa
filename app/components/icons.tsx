import type { SVGProps } from "react";

export type IconName = "home" | "plus" | "expenses" | "income" | "categories" | "report" | "settings" | "more" | "calendar" | "edit" | "trash" | "close" | "check" | "wallet" | "arrowUp" | "arrowDown" | "retry" | "users" | "lock" | "filter" | "shopping" | "dining" | "car" | "health" | "book" | "sun" | "chevronRight";

const paths: Record<IconName, React.ReactNode> = {
  shopping: <><path d="M3 4h2l2 12h11l3-9H6"/><circle cx="9" cy="20" r="1"/><circle cx="18" cy="20" r="1"/></>,
  dining: <><path d="M5 3v6a3 3 0 0 0 6 0V3M8 3v18M18 21V3c-3 3-4 7-4 10h4"/></>,
  car: <><path d="m5 9 2-5h10l2 5M4 9h16v9H4zM6 18v3M18 18v3M7 13h1M16 13h1"/></>,
  health: <><path d="M12 21 3.8 13a5.4 5.4 0 0 1 8.2-7 5.4 5.4 0 0 1 8.2 7Z"/><path d="M8 11h3l1-3 2 7 1-4h2"/></>,
  book: <><path d="M12 5v16M3 4c4-1 7 0 9 1 2-1 5-2 9-1v15c-4-1-7 0-9 2-2-2-5-3-9-2Z"/></>,
  sun: <><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5 19 19M5 19l1.5-1.5M17.5 6.5 19 5"/></>,
  chevronRight: <path d="m9 5 7 7-7 7"/>,
  home: <><path d="m3 11 9-7 9 7"/><path d="M5 10v10h14V10M9 20v-6h6v6"/></>,
  plus: <><path d="M12 5v14M5 12h14"/></>,
  expenses: <><path d="M4 7h16M4 12h16M4 17h10"/><path d="m17 15 3 3m0-3-3 3"/></>,
  income: <><path d="M12 3v14"/><path d="m7 12 5 5 5-5M5 21h14"/></>,
  categories: <><path d="M4 5h6v6H4zM14 5h6v6h-6zM4 15h6v6H4zM14 15h6v6h-6z"/></>,
  report: <><path d="M6 3h9l3 3v15H6z"/><path d="M14 3v4h4M9 11h6M9 15h6M9 19h4"/></>,
  settings: <><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1-2.8 2.8-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.6v.2h-4V21a1.7 1.7 0 0 0-1-1.6 1.7 1.7 0 0 0-1.9.3l-.1.1L4.2 17l.1-.1a1.7 1.7 0 0 0 .3-1.9A1.7 1.7 0 0 0 3 14H2.8v-4H3a1.7 1.7 0 0 0 1.6-1 1.7 1.7 0 0 0-.3-1.9L4.2 7 7 4.2l.1.1A1.7 1.7 0 0 0 9 4.6a1.7 1.7 0 0 0 1-1.6v-.2h4V3a1.7 1.7 0 0 0 1 1.6 1.7 1.7 0 0 0 1.9-.3l.1-.1L19.8 7l-.1.1a1.7 1.7 0 0 0-.3 1.9 1.7 1.7 0 0 0 1.6 1h.2v4H21a1.7 1.7 0 0 0-1.6 1Z"/></>,
  more: <><circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/></>,
  calendar: <><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/></>,
  edit: <><path d="m4 20 4.2-1 10.5-10.5a2.1 2.1 0 0 0-3-3L5.2 16Z"/><path d="m14.5 6.5 3 3"/></>,
  trash: <><path d="M4 7h16M9 7V4h6v3M7 7l1 14h8l1-14M10 11v6M14 11v6"/></>,
  close: <><path d="m6 6 12 12M18 6 6 18"/></>,
  check: <><path d="m5 12 4 4L19 6"/></>,
  wallet: <><path d="M4 6h14a2 2 0 0 1 2 2v11H4a2 2 0 0 1-2-2V6a3 3 0 0 1 3-3h11"/><path d="M15 11h5v5h-5a2.5 2.5 0 0 1 0-5Z"/></>,
  arrowUp: <><path d="M12 19V5M7 10l5-5 5 5"/></>,
  arrowDown: <><path d="M12 5v14M7 14l5 5 5-5"/></>,
  retry: <><path d="M20 7v5h-5"/><path d="M18.5 16a8 8 0 1 1 .8-7.5L20 12"/></>,
  users: <><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8"/></>,
  lock: <><rect x="4" y="10" width="16" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></>,
  filter: <><path d="M4 5h16l-6 7v6l-4 2v-8Z"/></>,
};

export function Icon({ name, size = 20, decorative = true, ...props }: { name: IconName; size?: number; decorative?: boolean } & SVGProps<SVGSVGElement>) {
  return <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden={decorative ? "true" : undefined} focusable="false" {...props}>{paths[name]}</svg>;
}
