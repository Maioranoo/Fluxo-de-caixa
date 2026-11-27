/** Competence month (YYYY-MM) used by the app: the family operates in Brazil (America/Sao_Paulo), not UTC. */
export function saoPauloMonth(now = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit" }).formatToParts(now);
  const part = (type: string) => parts.find(item => item.type === type)!.value;
  return `${part("year")}-${part("month")}`;
}
