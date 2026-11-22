# Summary category personalization plan

Scope: feature/finora-mobile-ui only; existing isolated synthetic D1. No commits or remote operations.

- [x] Add failing tests for category ID/type lookup in recent movements, personalized summary bars, legacy/missing defaults, duplicate-name ambiguity, stable totals/widths and unchanged ordinary Bars/report markup.
- [x] Add presentation-only category metadata decoration of existing summary groups. Preserve grouping, totals, ordering and widths; resolve metadata only from transaction IDs/types. Ambiguous groups use neutral fallback.
- [x] Reuse CategoryIcon in mobile recent movements and mobile/desktop summary distribution. Scope CSS to summary, preserving dimensions, financial semantics, payments and other screens. Desktop has no existing recent list; do not add one.
- [x] Validate Aurora/Ipê personalization, refresh, null defaults, isolation, expansion/navigation and financial totals using local-only browser requests. Restore temporary metadata and verify original local business rows.
- [x] Run build, tests, lint and TypeScript comparison; request independent read-only review and leave changes uncommitted for visual approval.

Evidence: build + 161/161 tests passed; lint passed; TypeScript comparison kept eight pre-existing diagnostics with no introduced errors. Browser checks in Aurora/Ipê verified identical summary totals, ordering and bar widths before/after category updates and reload; ID/type icons, financial colors/signs, expansion, edit opening/cancel, statement shortcuts and 320–800px/desktop layouts passed. Report HTML remained identical. No page errors or external requests. Original category metadata restored exactly; business-row verification retained 12 categories, 27 expenses and 6 incomes, integrity/foreign keys OK. Independent read-only review found no concrete regressions. Desktop has no recent-movement list, so none was added. Ambiguous legacy name groups keep existing totals and use neutral identity. No commit, remote operations, schema/API/rule/statement changes.
