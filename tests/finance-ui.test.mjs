import assert from "node:assert/strict";
import test from "node:test";
import * as financeUi from "../app/lib/finance-ui.ts";

const { formatDate, formatMoney, groupExpenseCategories, groupTotals } = financeUi;

test("formata valores, datas e totais para o painel", () => {
  assert.equal(formatDate("2026-09-23"), "23/09/2026");
  assert.match(formatMoney(123456), /1\.234,56/);
  assert.deepEqual(
    groupTotals([{ amountCents: 100, kind: "A" }, { amountCents: 250, kind: "A" }], item => item.kind),
    [{ name: "A", total: 350 }],
  );
});

test("gastos importados aceitam campos vazios na apresentação", () => {
  assert.equal(formatDate(null), "Não informado");
  assert.deepEqual(groupExpenseCategories([{ amountCents: 1000, category: null }, { amountCents: 250, category: "Mercado" }]), [
    { name: "Sem categoria", total: 1000 },
    { name: "Mercado", total: 250 },
  ]);
});

test("a família inicial preenche a interface sem disparar outra busca", () => {
  assert.deepEqual(
    financeUi.adoptLoadedHousehold({ selectedId: "", requestedId: "" }, "7"),
    { selectedId: "7", requestedId: "" },
  );
  assert.deepEqual(
    financeUi.chooseHousehold({ selectedId: "7", requestedId: "" }, "9"),
    { selectedId: "9", requestedId: "9" },
  );
});


test("card classification honors explicit metadata and legacy fallback consistently", () => {
  const payments = [{ id: 1, key: "pagamento_novo", name: "Crédito", isCard: true }, { id: 2, key: "cartao_debito", name: "Débito", isCard: false }];
  assert.equal(typeof financeUi.isCardPayment, "function");
  assert.equal(financeUi.isCardPayment("pagamento_novo", payments), true);
  assert.equal(financeUi.isCardPayment("cartao_debito", payments), false);
  assert.equal(financeUi.isCardPayment("cartao_legado", payments), true);
  assert.equal(financeUi.isCardPayment("cartao", payments), true);
  assert.equal(financeUi.isCardPayment("cartaoonovo", payments), false);
  assert.equal(financeUi.isCardPayment("pix", payments), false);
  assert.equal(financeUi.isCardPayment(null, payments), false);
});
