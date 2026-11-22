# Statement category icon integration plan

> **For agentic workers:** Use superpowers:executing-plans. Work only in feature/finora-mobile-ui and synthetic local D1. No schema/API/rule change, commit or remote deployment.

- [x] Write failing render tests for ID-only category matching, null/unknown/missing fallback, all icon/color keys, financial signs/classes, and unchanged readonly report/summary renderings.
- [x] Reuse the existing SVG/contrast badge through a shared CategoryIcon and per-render category lookup. Inject icons only into mobile Extrato cards and opt-in desktop interactive expense/income lists. Keep readonly lists unchanged and keep icon sizes/slots stable.
- [x] Validate personalized and legacy categories in Aurora/Ipê, reload/refresh, category changes reflected by ID, filters/actions, small screens and desktop. Preserve original categories/transactions, remove temporary metadata changes/data and verify no remote requests.
- [x] Run build/tests/lint/types and independent read-only review; capture visual previews; leave uncommitted for approval.

Validation: build and 158/158 tests passed; lint passed; focused TypeScript passed; complete TypeScript comparison retained the same eight pre-existing diagnostics, with none introduced. Browser checks cover Aurora/Ipê, personalized and legacy categories, refresh, financial colors/signs, 320–800px slots and desktop tables. ID-only matching and readonly summary/report markup have render regression tests. Independent read-only review found no important regressions. Local data restoration and business-row integrity checks are recorded in ignored outputs artifacts. No API/schema changes or commit/deployment.
