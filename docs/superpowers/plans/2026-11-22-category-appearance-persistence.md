# Category appearance persistence implementation plan

> **For agentic workers:** Use superpowers:executing-plans task-by-task. No commit, remote access, production database operation or frontend change is authorized.

Goal: optional icon_key/color_key persisted per existing category and family; unchanged financial rules and old clients.

- [x] Capture schema-7 backup and exact category/expense/income rows of the guarded synthetic Aurora/Ipê database before any migration. Keep artifacts only in ignored outputs.
- [x] Write failing catalog/API/migration tests. Add controlled semantic icon/color catalogs, nullable Drizzle columns and versioned 0008 additive migration. Read/write contracts expose nullable keys; omitted PATCH keys preserve saved values, explicit null clears; invalid keys fail before mutation.
- [x] Write failing old/new backup restoration tests. New exports use schema 8. Validate schema-7 hashes and original metadata before conversion. Restore old rows into trusted schema-8 empty disposable databases with null appearance columns; keep schema mismatch, foreign-key, atomicity and tampering checks. Never execute schema SQL supplied by a backup.
- [x] Apply only migration 0008 to the existing guarded local state; do not reseed it or touch .wrangler/state. Compare all pre-existing rows/IDs/links/values exactly. Verify both families, catalog validation, omitted/null updates and denied foreign-family/allowIncome writes.
- [x] Run full suite, offline D1 integration tests, backup/restore tests and local application checks. Confirm no frontend diff, no generated data/secrets staged and no Git commit. Present evidence and limitations for review.

## Review and reproduction

- API uses `iconKey` / `colorKey`; SQL uses `icon_key` / `color_key`. Existing name/kind requirements are unchanged. Create omission stores null; PATCH omission preserves the column; explicit null clears it. Arbitrary CSS/URLs/SVG are not accepted.
- Migration already applied exclusively to the marked local state. `node --experimental-strip-types tooling/finora-local/migrate-category-appearance.mjs verify` compares all original business rows against the pre-migration snapshot. `apply` refuses an already migrated database and never reseeds it.
- `npm test`: build and 150 tests. `node scripts/test-backup-local.mjs`: 16 disposable offline D1 tests, including schema-7 restoration and schema-8 encrypted round trips. `node --experimental-strip-types --test --test-concurrency=1 tests/integration/category-appearance-api.integration.mjs`: 4 guarded API tests against the running `npm run finora:dev`; temporary categories are cleaned up.
- Actual before-v7 and after-v8 backups were independently restored into empty, disposable schema-8 databases. Artifacts and preservation reports are ignored under `outputs/finora-category-persistence/`.
- Exact migration preservation: 12 categories, 27 expenses, 6 incomes, existing IDs, relationships, values and migration-time sequences unchanged. Foreign keys and SQLite integrity pass. Frontend components/styles are untouched.
- Focused TypeScript checks pass. Full-project diagnostics compared to HEAD: 9 before, 8 after, no introduced diagnostics; existing Cloudflare/type-environment issues remain outside this task.
