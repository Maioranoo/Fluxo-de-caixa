import type {Expense,Income,Household} from "./finance-ui";
import type {StatementQuery} from "./statement-query";
import type {ReportExpenseTotals,ReportIncomeTotals} from "./reports";
export type StatementMovement=({type:"expense";record:Expense}|{type:"income";record:Income})&{competence:string};
export type StatementPayload={household:Household;query:Omit<StatementQuery,"cursor">;rows:StatementMovement[];totals:ReportExpenseTotals|ReportIncomeTotals;count:number;page:{nextCursor:string|null;revision:string}};
