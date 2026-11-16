import test from "node:test";
import assert from "node:assert/strict";
import { reconcileExpenseFilters } from "../app/lib/expense-filters.ts";

test("refresh in the same family/month retains valid filters even without matching expenses", () => {
  assert.deepEqual(reconcileExpenseFilters({ category: "1", payment: "pix" }, true, ["1"], ["pix"]), { category: "1", payment: "pix" });
});
test("new context clears filters and unavailable criteria are independently removed", () => {
  assert.deepEqual(reconcileExpenseFilters({ category: "1", payment: "pix" }, false, ["1"], ["pix"]), { category: "all", payment: "all" });
  assert.deepEqual(reconcileExpenseFilters({ category: "1", payment: "pix" }, true, [], ["pix"]), { category: "all", payment: "pix" });
});
