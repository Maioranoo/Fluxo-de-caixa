import { getTableConfig } from "drizzle-orm/sqlite-core";
import * as schema from "../../../db/schema.ts";
import { parseCategoryAppearance } from "../category-appearance.ts";

// Explicit registry: never silently omit a new application table.
const tables = [schema.households, schema.householdMembers, schema.categories, schema.paymentMethods, schema.importBatches, schema.categoryRules, schema.importBatchCategories, schema.expenses, schema.incomes, schema.requestRateLimits, schema.monthlyBudgets, schema.budgetAlertReceipts, schema.commitments, schema.commitmentSettlements, schema.settlementReversals, schema.requestIdempotency];
export const BACKUP_TABLES = tables.map(table => {
  const config = getTableConfig(table);
  return { name: config.name, columns: config.columns.map(c => ({ name: c.name, integer: c.getSQLType() === "integer", required: c.notNull })) };
});
type BackupSchemaVersion = 7 | 8 | 9 | 10 | 11 | 12;
export const BACKUP_SCHEMA_VERSION = 12 as const;
const BACKUP_SCHEMA_VERSIONS: readonly BackupSchemaVersion[] = [7,8,9,10,11,12];
// Additive tables per schema version; older backups simply have no rows for them.
const tablesSince: Record<string, BackupSchemaVersion> = { monthly_budgets: 9, budget_alert_receipts: 9, commitments: 10, commitment_settlements: 10, settlement_reversals: 11, request_idempotency: 12 };
const includesTable = (version: BackupSchemaVersion, name: string) => version >= (tablesSince[name] ?? 7);
type AppearanceLayout = "sites" | "approved";
const appearanceColumn = (name: string, layout: AppearanceLayout) => layout === "approved" ? ({icon:"icon_key",color:"color_key"}[name] ?? name) : name;
const tablesForVersion = (version: BackupSchemaVersion, layout: AppearanceLayout = "sites") => BACKUP_TABLES.filter(table=>includesTable(version,table.name)).map(table => table.name === "categories"
  ? { ...table, columns: table.columns.filter(column => version !== 7 || !["icon","color"].includes(column.name)).map(column=>({...column,name:appearanceColumn(column.name,layout)})) }
  : table);
const snapshotLayout = (snapshot: Snapshot): AppearanceLayout => snapshot.columnOrder?.categories?.includes("icon_key") ? "approved" : "sites";
export const BACKUP_MAX_ROWS = 20_000;
export const BACKUP_MAX_BYTES = 1024 * 1024;
type Cell = string | null;
type Rows = Cell[][];
type Snapshot = { rows: Record<string, Rows>; columnOrder: Record<string, string[]>; definitions: Rows; info: Record<string, Rows>; sequences: Rows; unknown: string[] };
export type Backup = { format: "financas-familia-backup"; version: 1; schemaVersion: BackupSchemaVersion; createdAt: string; snapshot: Snapshot; counts: Record<string, number>; tableHashes: Record<string, string>; schemaHash: string; integrity: string };
export type BackupDatabase = {
  prepare(sql: string): { bind(...values: (string | number | null)[]): { run(): Promise<unknown> }; first<T>(): Promise<T | null> };
  batch(statements: unknown[]): Promise<unknown[]>;
};
export class BackupError extends Error {
  status: number;
  constructor(message: string, status = 422) { super(message); this.status = status; }
}
const quote = (name: string) => `"${name.replaceAll('"', '""')}"`;
const literal = (name: string) => `'${name.replaceAll("'", "''")}'`;
export async function backupHash(value: unknown) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(value)));
  return Array.from(new Uint8Array(digest), n => n.toString(16).padStart(2, "0")).join("");
}

// All counts, schema metadata, sequences and data come from ONE SQLite statement.
// Counts guard row volume before aggregation. No independent paginated reads.
export function backupSnapshotSql(version: BackupSchemaVersion = BACKUP_SCHEMA_VERSION) {
  const snapshotTables = tablesForVersion(version);
  const names = snapshotTables.map(t => literal(t.name)).join(",");
  const counts = snapshotTables.map(t => `(SELECT count(*) FROM ${quote(t.name)})`).join("+");
  // Conservative UTF-8/JSON escaping bound, evaluated before JSON aggregation.
  const bytes = snapshotTables.map(t => `(SELECT coalesce(sum(32+${t.columns.map(c => `6*coalesce(length(CAST(${quote(c.name)} AS BLOB)),4)+4`).join("+")}),0) FROM ${quote(t.name)})`).join("+");
  const rows = snapshotTables.map(t => `${literal(t.name)},json((SELECT coalesce(json_group_array(json_array(${t.columns.map(c => c.integer ? `CAST(${quote(c.name)} AS TEXT)` : quote(c.name)).join(",")})), '[]') FROM (SELECT * FROM ${quote(t.name)} ORDER BY ${t.columns.map(c => quote(c.name)).join(",")})))`).join(",");
  const info = snapshotTables.map(t => `${literal(t.name)},json((SELECT json_group_array(json_array(name,type,CAST("notnull" AS TEXT),dflt_value,CAST(pk AS TEXT))) FROM pragma_table_info(${literal(t.name)})))`).join(",");
  const columnOrder = snapshotTables.map(t => `${literal(t.name)},json_array(${t.columns.map(c => literal(c.name)).join(",")})`).join(",");
  return `WITH volume AS (SELECT ${counts} AS n, ${bytes} AS bytes), snapshot AS (
    SELECT CASE WHEN n <= ${BACKUP_MAX_ROWS} AND bytes <= ${BACKUP_MAX_BYTES - 65536} THEN json_object(
      'rows',json_object(${rows}),
      'columnOrder',json_object(${columnOrder}),
      'definitions',json((SELECT coalesce(json_group_array(json_array(type,name,tbl_name,sql)),'[]') FROM (SELECT type,name,tbl_name,sql FROM sqlite_master WHERE tbl_name IN (${names}) ORDER BY type,name))),
      'info',json_object(${info}),
      'sequences',json((SELECT coalesce(json_group_array(json_array(name,CAST(seq AS TEXT))),'[]') FROM (SELECT name,seq FROM sqlite_sequence WHERE name IN (${names}) ORDER BY name))),
      'unknown',json((SELECT coalesce(json_group_array(name),'[]') FROM sqlite_master WHERE type='table' AND name NOT IN (${names},'d1_migrations','__drizzle_migrations','__appgarden_migrations') AND substr(name,1,7) <> 'sqlite_' AND substr(name,1,4) <> '_cf_'))
    ) ELSE NULL END AS payload FROM volume)
    SELECT CASE WHEN length(CAST(payload AS BLOB)) <= ${BACKUP_MAX_BYTES} THEN payload ELSE NULL END AS payload FROM snapshot`;
}

/** Detect only the known additive versions. The complete snapshot still rejects missing/extra tables and columns. */
export async function liveBackupSchemaVersion(db: BackupDatabase): Promise<BackupSchemaVersion> {
  const row = await db.prepare(`SELECT CASE
    WHEN EXISTS(SELECT 1 FROM sqlite_master WHERE type='table' AND name='request_idempotency') THEN 12
    WHEN EXISTS(SELECT 1 FROM sqlite_master WHERE type='table' AND name='settlement_reversals') THEN 11
    WHEN EXISTS(SELECT 1 FROM sqlite_master WHERE type='table' AND name='commitments') THEN 10
    WHEN EXISTS(SELECT 1 FROM sqlite_master WHERE type='table' AND name='monthly_budgets') THEN 9
    WHEN EXISTS(SELECT 1 FROM pragma_table_info('categories') WHERE name='icon') THEN 8
    ELSE 7 END AS version`).first<{ version: BackupSchemaVersion }>();
  if (!row || !BACKUP_SCHEMA_VERSIONS.includes(row.version)) throw new BackupError("Schema desconhecido.");
  return row.version;
}

async function readSnapshot(db: BackupDatabase, version: BackupSchemaVersion): Promise<Snapshot> {
  const result = await db.prepare(backupSnapshotSql(version)).first<{ payload: string | null }>();
  if (!result?.payload || new TextEncoder().encode(result.payload).byteLength > BACKUP_MAX_BYTES) throw new BackupError("O banco excede o limite seguro deste exportador. Nenhum backup parcial foi gerado.", 413);
  return JSON.parse(result.payload) as Snapshot;
}

function validateSnapshot(snapshot: Snapshot, version: BackupSchemaVersion = BACKUP_SCHEMA_VERSION) {
  if (!snapshot || !Array.isArray(snapshot.unknown) || snapshot.unknown.length || !Array.isArray(snapshot.definitions) || !Array.isArray(snapshot.sequences)) throw new BackupError("Schema desconhecido ou backup incompatível.");
  const layout = snapshotLayout(snapshot), included = tablesForVersion(version,layout);
  if (JSON.stringify(Object.keys(snapshot.rows).sort()) !== JSON.stringify(included.map(t => t.name).sort())) throw new BackupError("Conjunto de tabelas incompleto.");
  let count = 0;
  const indexed = new Map<string, Map<string, Record<string, Cell>>>();
  for (const table of included) {
    if (JSON.stringify(snapshot.columnOrder?.[table.name]) !== JSON.stringify(table.columns.map(c => c.name))) throw new BackupError("Ordem de colunas incompatível.");
    const info = snapshot.info[table.name];
    if (!Array.isArray(info) || info.length !== table.columns.length || table.columns.some(c => !info.some(i => i[0] === c.name && (String(i[1]).toLowerCase() === "integer") === c.integer))) throw new BackupError("Colunas incompatíveis com esta versão.");
    const rows = snapshot.rows[table.name];
    if (!Array.isArray(rows)) throw new BackupError("Tabela inválida.");
    count += rows.length;
    const index = new Map<string, Record<string, Cell>>();
    for (const row of rows) {
      if (!Array.isArray(row) || row.length !== table.columns.length) throw new BackupError("Registro inválido.");
      const record: Record<string, Cell> = {};
      table.columns.forEach((c, n) => {
        const value = row[n];
        if (value !== null && typeof value !== "string" || value === null && c.required) throw new BackupError("Tipo ou nulabilidade inválida.");
        if (c.integer && value !== null && (value.length > 20 || !/^-?(0|[1-9]\d*)$/.test(value) || BigInt(value) < -(2n ** 63n) || BigInt(value) >= 2n ** 63n)) throw new BackupError("Inteiro inválido.");
        record[c.name] = value;
      });
      if (version >= 8 && table.name === "categories") {
        try { parseCategoryAppearance({iconKey:record[appearanceColumn("icon",layout)],colorKey:record[appearanceColumn("color",layout)]}); }
        catch { throw new BackupError("Chave de aparência de categoria inválida."); }
      }
      const key = record.id ?? (table.name === "import_batch_categories" ? `${record.import_batch_id}:${record.category_id}` : record.bucket_key);
      if (key == null || index.has(key)) throw new BackupError("Identificador duplicado ou ausente.");
      index.set(key, record);
    }
    indexed.set(table.name, index);
  }
  if (count > BACKUP_MAX_ROWS) throw new BackupError("Quantidade de registros excedida.");
  const refs: [string, string, string][] = [
    ["household_members", "household_id", "households"], ["categories", "household_id", "households"], ["payment_methods", "household_id", "households"],
    ["import_batches", "household_id", "households"], ["import_batches", "imported_by_member_id", "household_members"],
    ["category_rules", "household_id", "households"], ["category_rules", "category_id", "categories"],
    ["import_batch_categories", "import_batch_id", "import_batches"], ["import_batch_categories", "category_id", "categories"],
    ["expenses", "household_id", "households"], ["expenses", "category_id", "categories"], ["expenses", "import_batch_id", "import_batches"],
    ["incomes", "household_id", "households"], ["incomes", "category_id", "categories"],
    ...(version>=9 ? [["monthly_budgets","household_id","households"],["monthly_budgets","category_id","categories"],["budget_alert_receipts","budget_id","monthly_budgets"]] as [string,string,string][] : []),
    ...(version>=10 ? [["commitments","household_id","households"],["commitments","category_id","categories"],["commitment_settlements","commitment_id","commitments"],["commitment_settlements","household_id","households"],["commitment_settlements","expense_id","expenses"],["commitment_settlements","income_id","incomes"]] as [string,string,string][] : []),
    ...(version>=11 ? [["settlement_reversals","settlement_id","commitment_settlements"],["settlement_reversals","household_id","households"]] as [string,string,string][] : []),
    ...(version>=12 ? [["request_idempotency","household_id","households"],["request_idempotency","import_batch_id","import_batches"],["request_idempotency","expense_id","expenses"],["request_idempotency","income_id","incomes"]] as [string,string,string][] : []),
  ];
  for (const [table, column, parent] of refs) for (const record of indexed.get(table)!.values()) {
    if (record[column] === null) continue;
    const target = indexed.get(parent)!.get(record[column]!);
    if (!target) throw new BackupError("Relacionamento ausente.");
    if (record.household_id != null && target.household_id != null && record.household_id !== target.household_id) throw new BackupError("Relacionamento entre famílias incompatível.");
  }
  for (const pair of indexed.get("import_batch_categories")!.values()) {
    if (indexed.get("import_batches")!.get(pair.import_batch_id!)!.household_id !== indexed.get("categories")!.get(pair.category_id!)!.household_id) throw new BackupError("Relacionamento entre famílias incompatível.");
  }
  if (version>=9) {
    const scopes=new Set<string>(), receipts=new Set<string>();
    for (const b of indexed.get("monthly_budgets")!.values()) {
      const scope=`${b.household_id}:${b.month}:${b.category_id ?? "general"}`;
      if (!/^(20\d{2}|21\d{2}|2200)-(0[1-9]|1[0-2])$/.test(b.month??"") || BigInt(b.limit_cents!)<1n || BigInt(b.limit_cents!)>99999999999n || scopes.has(scope)) throw new BackupError("Orçamento inválido ou duplicado.");
      if (b.category_id!==null && indexed.get("categories")!.get(b.category_id!)!.kind!=="expense") throw new BackupError("Orçamento exige categoria de despesa.");
      scopes.add(scope);
    }
    for (const receipt of indexed.get("budget_alert_receipts")!.values()) {
      const key=`${receipt.budget_id}:${receipt.threshold}`;
      if (!["80","90","100"].includes(receipt.threshold!) || receipts.has(key)) throw new BackupError("Controle de alerta inválido ou duplicado.");
      receipts.add(key);
    }
  }
  if (version>=10) validateCommitments(indexed, version);
  if (version>=12) validateIdempotency(indexed);
  const sequences = new Set<string>();
  for (const pair of snapshot.sequences) {
    if (pair.length !== 2 || !BACKUP_TABLES.some(t => t.name === pair[0]) || sequences.has(pair[0]!) || !/^\d+$/.test(pair[1] ?? "") || BigInt(pair[1]!) >= 2n ** 63n) throw new BackupError("Sequência inválida.");
    sequences.add(pair[0]!);
  }
}

const DATE = /^(20\d{2}|21\d{2}|2200)-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const validDate = (value: Cell) => value !== null && DATE.test(value) && new Date(`${value}T00:00:00Z`).toISOString().slice(0,10) === value;
const validCents = (value: Cell) => value !== null && BigInt(value) >= 1n && BigInt(value) <= 99999999999n;
// Same rules as drizzle/0010_commitments.sql, re-checked because hashes alone can be recomputed.
function validateCommitments(indexed: Map<string, Map<string, Record<string, Cell>>>, version: BackupSchemaVersion) {
  // Schema 11: reversed settlements stay in the history but no longer count toward the commitment amount.
  const reversals = version >= 11 ? indexed.get("settlement_reversals")! : new Map<string, Record<string, Cell>>();
  const reversedSettlements = new Set<string>(), reversalKeys = new Set<string>();
  for (const r of reversals.values()) {
    const s = indexed.get("commitment_settlements")!.get(r.settlement_id!)!;
    if (s.household_id !== r.household_id) throw new BackupError("Estorno incompatível com a baixa.");
    if (!r.reason?.trim() || r.reason.trim().length < 3 || r.reason.trim().length > 300 || !r.reversed_by?.trim() || r.reversed_by.trim().length > 80 || !validDate(r.reversed_on) || !/^[0-9A-Za-z_-]{16,64}$/.test(r.idempotency_key ?? "")) throw new BackupError("Estorno inválido.");
    const key = `${r.household_id}:${r.idempotency_key}`;
    if (reversedSettlements.has(r.settlement_id!) || reversalKeys.has(key)) throw new BackupError("Estorno duplicado.");
    reversedSettlements.add(r.settlement_id!); reversalKeys.add(key);
  }
  const categories = indexed.get("categories")!, commitments = indexed.get("commitments")!;
  for (const c of commitments.values()) {
    if (!["payable","receivable"].includes(c.kind!) || !c.description?.trim() || c.description.trim().length > 160 || !validCents(c.amount_cents) || !validDate(c.due_date)) throw new BackupError("Compromisso inválido.");
    if (c.category_id !== null && categories.get(c.category_id!)!.kind !== (c.kind === "payable" ? "expense" : "income")) throw new BackupError("Compromisso exige categoria compatível com o tipo.");
  }
  const keys = new Set<string>(), entries = new Set<string>(), settled = new Map<string, bigint>();
  for (const s of indexed.get("commitment_settlements")!.values()) {
    const parent = commitments.get(s.commitment_id!)!;
    if (parent.household_id !== s.household_id || parent.kind !== s.kind) throw new BackupError("Baixa incompatível com o compromisso.");
    const entry = s.kind === "payable" ? s.expense_id : s.income_id, other = s.kind === "payable" ? s.income_id : s.expense_id;
    if (entry === null || other !== null || !validCents(s.amount_cents) || !validDate(s.settled_on) || !/^[0-9A-Za-z_-]{16,64}$/.test(s.idempotency_key ?? "")) throw new BackupError("Baixa inválida.");
    // Settlement and its entry are written together and the entry is read-only afterwards.
    const posted = indexed.get(s.kind === "payable" ? "expenses" : "incomes")!.get(entry)!;
    if (posted.amount_cents !== s.amount_cents || posted.occurred_at !== s.settled_on) throw new BackupError("Baixa diverge do lançamento gerado.");
    const key = `${s.household_id}:${s.idempotency_key}`, link = `${s.kind}:${entry}`;
    if (keys.has(key) || entries.has(link)) throw new BackupError("Baixa duplicada.");
    keys.add(key); entries.add(link);
    if (reversedSettlements.has(s.id!)) continue;
    const total = (settled.get(s.commitment_id!) ?? 0n) + BigInt(s.amount_cents!);
    if (total > BigInt(parent.amount_cents!)) throw new BackupError("Baixas excedem o valor do compromisso.");
    settled.set(s.commitment_id!, total);
  }
}

// Same rules as drizzle/0012_request_idempotency.sql.
function validateIdempotency(indexed: Map<string, Map<string, Record<string, Cell>>>) {
  const keys = new Set<string>();
  for (const r of indexed.get("request_idempotency")!.values()) {
    if (!/^[0-9A-Za-z_-]{16,64}$/.test(r.idempotency_key ?? "") || !/^[0-9a-f]{64}$/.test(r.request_hash ?? "")) throw new BackupError("Chave de idempotência inválida.");
    const shape = r.operation === "import.commit" ? r.expense_id === null && r.income_id === null && r.installment_group_id === null
      : r.operation === "expense.create" ? r.import_batch_id === null && r.income_id === null
      : r.operation === "income.create" ? r.import_batch_id === null && r.expense_id === null && r.installment_group_id === null : false;
    if (!shape) throw new BackupError("Chave de idempotência inválida.");
    const key = `${r.household_id}:${r.idempotency_key}`;
    if (keys.has(key)) throw new BackupError("Chave de idempotência duplicada.");
    keys.add(key);
  }
}

export async function createBackup(db: BackupDatabase): Promise<Backup> {
  const schemaVersion = await liveBackupSchemaVersion(db);
  const snapshot = await readSnapshot(db, schemaVersion);
  validateSnapshot(snapshot, schemaVersion);
  const included = tablesForVersion(schemaVersion);
  const counts = Object.fromEntries(included.map(t => [t.name, snapshot.rows[t.name].length]));
  const tableHashes = Object.fromEntries(await Promise.all(included.map(async t => [t.name, await backupHash(snapshot.rows[t.name])])));
  const body = { format: "financas-familia-backup" as const, version: 1 as const, schemaVersion, createdAt: new Date().toISOString(), snapshot, counts, tableHashes, schemaHash: await backupHash([snapshot.definitions, snapshot.info]) };
  const backup = { ...body, integrity: await backupHash(body) };
  if (new TextEncoder().encode(JSON.stringify(backup)).byteLength > BACKUP_MAX_BYTES) throw new BackupError("Backup excede o limite seguro.", 413);
  return backup;
}

export async function validateBackup(text: string): Promise<Backup> {
  if (new TextEncoder().encode(text).byteLength > BACKUP_MAX_BYTES) throw new BackupError("Arquivo excede o limite seguro.");
  let backup: Backup;
  try { backup = JSON.parse(text); } catch { throw new BackupError("Formato de backup inválido."); }
  if (!backup || backup.format !== "financas-familia-backup" || backup.version !== 1 || !BACKUP_SCHEMA_VERSIONS.includes(backup.schemaVersion) || typeof backup.createdAt !== "string" || !/^\d{4}-\d\d-\d\dT.*Z$/.test(backup.createdAt) || !Number.isFinite(Date.parse(backup.createdAt))) throw new BackupError("Versão ou manifesto incompatível.");
  const { integrity, ...body } = backup;
  if (integrity !== await backupHash(body)) throw new BackupError("Integridade do arquivo inválida.");
  validateSnapshot(backup.snapshot,backup.schemaVersion);
  if (backup.schemaHash !== await backupHash([backup.snapshot.definitions, backup.snapshot.info])) throw new BackupError("Integridade do schema inválida.");
  for (const table of tablesForVersion(backup.schemaVersion)) if (backup.counts[table.name] !== backup.snapshot.rows[table.name].length || backup.tableHashes[table.name] !== await backupHash(backup.snapshot.rows[table.name])) throw new BackupError("Contagem ou hash de tabela inválido.");
  return backup;
}

/** Project the trusted destination's additive migrations back to an older schema (7, 8 or 9).
 * Nothing in backup.snapshot.definitions is executed. Extra indexes/triggers still mismatch.
 */
async function compatibleDestinationHash(target: Snapshot, version: BackupSchemaVersion, layout: AppearanceLayout) {
  const definitions = target.definitions.filter(row=>includesTable(version,row[2]!)).map(row => {
    if (row[0] !== "table" || row[1] !== "categories") return row;
    const sql = row[3] ?? "";
    if (version === 7) {
      const withoutIcon = sql.replace(/,\s*icon\s+text(?=\s*[,\)])/i, "");
      const withoutColor = withoutIcon.replace(/,\s*color\s+text(?=\s*[,\)])/i, "");
      // A schema-7 destination already has neither column.
      if (target.columnOrder.categories.includes("icon") && (withoutIcon === sql || withoutColor === withoutIcon)) throw new BackupError("Schema do destino incompatível.");
      return [...row.slice(0,3),withoutColor];
    }
    return layout === "approved" ? [...row.slice(0,3),sql.replace(/, icon text, color text(?=\))/,", `icon_key` text, `color_key` text")] : row;
  });
  const info = Object.fromEntries(Object.entries(target.info).filter(([name])=>includesTable(version,name)));
  info.categories=info.categories.filter(column=>version!==7 || !["icon","color"].includes(column[0]!)).map(column=>[appearanceColumn(column[0]!,layout),...column.slice(1)]);
  return backupHash([definitions,info]);
}

// LOCAL TOOL ONLY. No production route imports this operation.
// Target must be freshly initialized and exclusively owned by the local tool.
export async function restoreIntoEmptyLocalDatabase(db: BackupDatabase, text: string) {
  const backup = await validateBackup(text);
  const targetVersion = await liveBackupSchemaVersion(db);
  // Older backups restore into a newer schema (additive tables stay empty); never the other way around.
  if (backup.schemaVersion > targetVersion) throw new BackupError("Backup mais novo que o banco de destino. Aplique as migrations pendentes no destino local antes de restaurar.");
  const target = await readSnapshot(db, targetVersion);
  validateSnapshot(target, targetVersion);
  const targetTables = tablesForVersion(targetVersion);
  if (Object.values(target.rows).some(rows => rows.length)) throw new BackupError("Restauração exige banco local vazio; mesclagem não é permitida.");
  const layout = snapshotLayout(backup.snapshot);
  const expectedSchemaHash = await compatibleDestinationHash(target,backup.schemaVersion,layout);
  if (backup.schemaHash !== expectedSchemaHash) throw new BackupError("Schema do destino incompatível.");
  const restoredRows = Object.fromEntries(targetTables.map(table => {
    const sourceColumns = backup.snapshot.columnOrder[table.name] ?? [];
    return [table.name,(backup.snapshot.rows[table.name] ?? []).map(row=>table.columns.map(column=>{
      const index = sourceColumns.indexOf(table.name === "categories" ? appearanceColumn(column.name,layout) : column.name);
      return index < 0 ? null : row[index];
    }))];
  }));
  const statements = [];
  // Bounded JSON payloads avoid a statement per row and D1 bind-variable limits.
  for (const table of targetTables) {
    const rows = restoredRows[table.name];
    for (let start = 0; start < rows.length; start += 50) {
      const expressions = table.columns.map((c, i) => c.integer ? `CAST(json_extract(value,'$[${i}]') AS INTEGER)` : `json_extract(value,'$[${i}]')`);
      statements.push(db.prepare(`INSERT INTO ${quote(table.name)} (${table.columns.map(c => quote(c.name)).join(",")}) SELECT ${expressions.join(",")} FROM json_each(?)`).bind(JSON.stringify(rows.slice(start, start + 50))));
    }
  }
  statements.push(db.prepare(`DELETE FROM sqlite_sequence WHERE name IN (${BACKUP_TABLES.map(t => literal(t.name)).join(",")})`).bind());
  for (const [name, seq] of backup.snapshot.sequences) statements.push(db.prepare("INSERT INTO sqlite_sequence(name,seq) VALUES (?,CAST(? AS INTEGER))").bind(name, seq));
  await db.batch(statements); // One atomic D1 transaction; no chunked commits.
  const restored = await createBackup(db);
  const expected = {...target,rows:restoredRows,sequences:backup.snapshot.sequences};
  if (JSON.stringify(restored.snapshot) !== JSON.stringify(expected)) throw new BackupError("Verificação do banco restaurado falhou; descarte o destino local.");
  return { counts: restored.counts, verified: true };
}
