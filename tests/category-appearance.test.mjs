import test from "node:test";
import assert from "node:assert/strict";
import { categoryAppearance, resolvedCategoryAppearance, validCategoryColor, validCategoryIcon } from "../app/lib/category-appearance.ts";

test("familiar categories have representative icons with accent/case normalization", () => {
  for (const [name, icon] of [["Mercado", "shopping"], ["  SAÚDE  ", "health"], ["Educação", "book"], ["Contas   Fixas", "report"], ["Transporte", "car"], ["Salário", "income"]]) {
    assert.equal(categoryAppearance(name).icon, icon);
  }
});

test("custom and empty names have a coherent fallback without inferring origin", () => {
  for (const name of ["Projeto da família", "", "Supermercado especial da família"]) {
    assert.deepEqual(categoryAppearance(name), { icon: "categories", tone: "sage" });
    assert.equal("isDefault" in categoryAppearance(name), false);
  }
});


test("category management identity uses decorative SVGs and accurate type labels", async () => {
  const { createRequire } = await import("node:module");
  const { buildSync } = await import("esbuild");
  const require = createRequire(import.meta.url);
  const { createElement } = require("react");
  const { renderToStaticMarkup } = require("react-dom/server");
  const compiled = buildSync({ entryPoints: ["app/components/category-identity.tsx"], bundle: true, write: false, platform: "node", format: "cjs", jsx: "automatic", packages: "external" });
  const fixture = { exports: {} };
  new Function("require", "module", "exports", compiled.outputFiles[0].text)(require, fixture, fixture.exports);
  for (const [name, kind, label] of [["Saúde", "expense", "Gasto"], ["Salário", "income", "Entrada"], ["Categoria da família", "expense", "Gasto"]]) {
    const html = renderToStaticMarkup(createElement(fixture.exports.CategoryIdentity, { category: { id: 1, name, kind } }));
    assert.match(html, /class="category-symbol tone-/);
    assert.match(html, /aria-hidden="true"/);
    assert.ok(html.includes(name));
    assert.ok(html.includes(label));
    assert.doesNotMatch(html, /Padrão|Personalizada/);
  }
});


test("persisted choices override name associations; invalid metadata retains safe fallbacks", () => {
  assert.deepEqual(resolvedCategoryAppearance({name:"Mercado",icon:"book",color:"plum"}),{icon:"book",tone:"plum"});
  assert.deepEqual(resolvedCategoryAppearance({name:"Mercado",icon:null,color:null}),categoryAppearance("Mercado"));
  assert.equal(validCategoryColor("url(private)"),false);
  assert.equal(validCategoryIcon("arbitrary-script"),false);
});
