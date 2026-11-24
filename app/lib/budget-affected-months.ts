import {isValidDateInput,isValidMonthInput} from "./validation.ts";

export function validBudgetMonths(value:unknown):string[]{
  return Array.isArray(value)?[...new Set(value.filter((month):month is string=>typeof month==="string"&&isValidMonthInput(month)))].sort():[];
}

/** Competence metadata only; no client totals or category-name associations. */
export function affectedBudgetMonths(records:readonly {referenceMonth?:string|null;occurredAt?:string|null}[]):string[]{
  return validBudgetMonths(records.map(record=>record.referenceMonth??(isValidDateInput(record.occurredAt)?record.occurredAt!.slice(0,7):null)));
}
