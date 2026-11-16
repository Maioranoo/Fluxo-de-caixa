import test from "node:test";
import assert from "node:assert/strict";
import { draftChanged, preventDraftUnload } from "../app/lib/draft-changes.ts";

test("untouched drafts and restored original values are clean", () => {
  const initial = { amount: "", description: "", person: "Pessoa sintética", installments: "1" };
  const draft = { ...initial, amount: "12,50" };
  assert.equal(draftChanged(initial, initial), false);
  assert.equal(draftChanged(initial, draft), true);
  draft.amount = "";
  assert.equal(draftChanged(initial, draft), false);
});

test("nested administration fields, checkbox changes and reversal are detected", () => {
  const initial = { allowIncome: false, members: [{ name: "", email: "" }] };
  assert.equal(draftChanged(initial, { ...initial, allowIncome: true }), true);
  assert.equal(draftChanged(initial, { ...initial, members: [{ name: "Pessoa sintética", email: "" }] }), true);
  assert.equal(draftChanged(initial, { allowIncome: false, members: [{ name: "", email: "" }] }), false);
});

test("a successful save establishes a new clean baseline without changing retained defaults", () => {
  const saved = { amount: "", description: "", categoryId: "2", person: "Pessoa sintética" };
  assert.equal(draftChanged(saved, { ...saved }), false);
  assert.equal(draftChanged(saved, { ...saved, description: "Novo rascunho" }), true);
});

test("beforeunload requests the browser warning without including draft contents", () => {
  let prevented = false;
  const event = { returnValue: undefined, preventDefault() { prevented = true; } };
  preventDraftUnload(event);
  assert.equal(prevented, true);
  assert.equal(event.returnValue, "");
});

test("import configuration changes use the same reversible comparison", () => {
  const initial = { referenceMonth: "2026-11", mode: "full", defaultPerson: "Pessoa sintética" };
  assert.equal(draftChanged(initial, { ...initial, mode: "minimal" }), true);
  assert.equal(draftChanged(initial, { ...initial }), false);
});
