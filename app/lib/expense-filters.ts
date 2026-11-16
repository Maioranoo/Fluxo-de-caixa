export type ExpenseFilters = { category: string; payment: string };
export function reconcileExpenseFilters(filters: ExpenseFilters, sameContext: boolean, categoryIds: string[], paymentKeys: string[]): ExpenseFilters {
  return {
    category: sameContext && (filters.category === "all" || categoryIds.includes(filters.category)) ? filters.category : "all",
    payment: sameContext && (filters.payment === "all" || paymentKeys.includes(filters.payment)) ? filters.payment : "all",
  };
}
