import { and, asc, eq, getTableColumns, sql } from "drizzle-orm";
import { getDb } from "../../../db";
import { AccessError, requireHousehold } from "../../../db/tenancy";
import { categories, categoryRules, commitmentSettlements, commitments, expenses, householdMembers, households, importBatches, incomes, paymentMethods, monthlyBudgets, requestIdempotency } from "../../../db/schema";
import { isCategoryKind, isValidDateInput, isValidMonthInput, normalizeCategoryName, normalizeDescription, normalizeImportedDescription, normalizePaymentName, parseInstallments, parseMoneyInput, parsePositiveSafeInteger } from "../../lib/validation";
import { assertSameSite, readJsonObject } from "../security";
import { normalizeMerchant } from "../../lib/imports/fingerprint.ts";
import { expenseDeletionFilter } from "../../lib/server/expense-deletion.ts";
import { importBatchTotalsValues } from "../../lib/server/import-batch-totals.ts";
import { chunkD1InsertValues } from "../../lib/server/d1-insert-batching.ts";
import { InvalidFinanceMonthsError, loadFinanceData } from "../../lib/server/finance-data.ts";
import { measureOperation, markErrorObserved } from "../../lib/server/observability/measure.ts";
import { observabilityForRequest } from "../../lib/server/observability/runtime.ts";
import { InvalidCategoryAppearanceError, parseCategoryAppearance } from "../../lib/category-appearance.ts";
import {affectedBudgetMonths} from "../../lib/budget-affected-months.ts";
import { saoPauloMonth } from "../../lib/server/sao-paulo-calendar.ts";
import { IDEMPOTENCY_CODES, IDEMPOTENCY_CONFLICT, IDEMPOTENCY_KEY_ERROR, IDEMPOTENCY_UNAVAILABLE, isMissingIdempotencyTable, parseIdempotencyKey, requestHash, sameRequest, type IdempotencyRecord } from "../../lib/server/request-idempotency.ts";

export async function GET(request: Request) {
  const { logger } = observabilityForRequest(request);
  try {
    const started = performance.now();
    const url = new URL(request.url);
    const month = url.searchParams.get("month") ?? saoPauloMonth(); // same competence as the initial page render
    const payload = await measureOperation(logger, { operation: "finance.fetch", kind: "application", completedEvent: "finance_fetch_completed" }, () => loadFinanceData(request, month, url.searchParams.get("months")));
    return Response.json(payload, { headers: { "Cache-Control": "private, no-store", "Server-Timing": `total;dur=${(performance.now() - started).toFixed(1)}` } });
  } catch (error) {
    if (error instanceof InvalidFinanceMonthsError) return Response.json({ error: error.message }, { status: 400 });
    return accessResponse(error);
  }
}

export async function POST(request: Request) {
  const { logger } = observabilityForRequest(request), started = performance.now();
  try {
    assertSameSite(request);
    const context = await requireHousehold(request), body = await readJsonObject(request), db = getDb();
    // Optional idempotency key (expense and income creation). Without it the legacy behavior is unchanged.
    const idempotency = (body.type === "expense" || body.type === "income") ? parseIdempotencyKey(body) : { ok: true as const, key: null };
    if (!idempotency.ok) return invalid(IDEMPOTENCY_KEY_ERROR);
    const key = idempotency.key;
    if (body.type === "income") {
      const [household] = await db.select({ allowIncome: households.allowIncome }).from(households).where(eq(households.id, context.householdId)).limit(1);
      if (!household?.allowIncome) return Response.json({ error: "Entradas não estão habilitadas para esta família." }, { status: 403 });
      const amountCents = parseMoneyInput(body.amount), categoryId = parsePositiveSafeInteger(body.categoryId), description = normalizeDescription(body.description);
      // Normalized content only, computed before database validations so a retry is recognized even if they changed.
      const hash = key ? await requestHash("income.create", { amountCents, description, categoryId, person: body.person ?? null, occurredAt: body.occurredAt ?? null }) : null;
      if (key && hash) { const previous = await findIdempotency(db, context.householdId, key); if (previous) return replayIncome(db, context.householdId, previous, hash, logger, started); }
      const [ownedCategory] = categoryId ? await db.select({ id: categories.id, name: categories.name }).from(categories).where(and(eq(categories.id, categoryId), eq(categories.householdId, context.householdId), eq(categories.kind, "income"))).limit(1) : [];
      const allowedPeople = await db.select({ name: householdMembers.displayName }).from(householdMembers).where(eq(householdMembers.householdId, context.householdId));
      if (!amountCents) return invalid("Informe um valor entre R$ 0,01 e R$ 999.999.999,99, com no máximo dois centavos.");
      if (!description) return invalid("A descrição deve ter entre 1 e 160 caracteres.");
      if (!ownedCategory) return invalid("Selecione uma categoria de entrada válida.");
      if (!isValidDateInput(body.occurredAt)) return invalid("Selecione uma data válida entre 2000 e 2200.");
      if (typeof body.person !== "string" || !allowedPeople.some(person => person.name === body.person)) return invalid("Selecione um integrante válido.");
      const insertIncome = db.insert(incomes).values({ householdId: context.householdId, amountCents, description, categoryId, person: body.person, occurredAt: body.occurredAt as string }).returning(incomeColumns);
      let income: { id: number; amountCents: number; description: string; categoryId: number | null; person: string; occurredAt: string };
      if (key && hash) {
        // ONE atomic batch: the income and its key are committed together or not at all.
        try { [[income]] = await db.batch([insertIncome, db.insert(requestIdempotency).values({ householdId: context.householdId, idempotencyKey: key, operation: "income.create", requestHash: hash, incomeId: sql`last_insert_rowid()` })]); }
        catch (error) { const previous = await findIdempotency(db, context.householdId, key); if (previous) return replayIncome(db, context.householdId, previous, hash, logger, started); throw error; }
      } else [income] = await insertIncome;
      logger.info("income_created", { operation: "income.create", outcome: "success", durationMs: performance.now() - started });
      return Response.json({ income: { ...income, category: ownedCategory.name }, ...(key ? { replayed: false } : {}) }, { status: 201 });
    }
    if (body.type === "category") {
      const appearance = parseCategoryAppearance(body);
      const name = normalizeCategoryName(body.name), kind = body.kind;
      if (!name) return invalid("A categoria deve conter letras e ter no máximo 60 caracteres.");
      if (!isCategoryKind(kind)) return invalid("Selecione onde a categoria será usada.");
      const [household] = await db.select({ allowIncome: households.allowIncome }).from(households).where(eq(households.id, context.householdId)).limit(1);
      if (kind === "income" && !household?.allowIncome) return Response.json({ error: "Categorias de entrada não estão disponíveis para esta carteira." }, { status: 403 });
      try {
        const [category] = await db.insert(categories).values({ householdId: context.householdId, name, kind, ...appearance }).returning({ id: categories.id, name: categories.name, kind: categories.kind, iconKey: categories.iconKey, colorKey: categories.colorKey });
        logger.info("category_created", { operation: "category.create", outcome: "success", durationMs: performance.now() - started });
        return Response.json({ category }, { status: 201 });
      } catch { return Response.json({ error: "Essa categoria já existe nesta família." }, { status: 409 }); }
    }
    if (body.type === "payment") {
      const name = normalizePaymentName(body.name);
      if (!name) return invalid("A forma de pagamento deve conter letras e ter no máximo 60 caracteres.");
      if (typeof body.isCard !== "boolean") return invalid("Informe se a forma de pagamento permite parcelamento.");
      const isCard = body.isCard;
      try {
        const [payment] = await db.insert(paymentMethods).values({ householdId: context.householdId, key: `pagamento_${crypto.randomUUID()}`, name, isCard }).returning();
        logger.info("payment_created", { operation: "payment.create", outcome: "success", durationMs: performance.now() - started });
        return Response.json({ payment }, { status: 201 });
      } catch { return Response.json({ error: "Essa forma de pagamento já existe nesta família." }, { status: 409 }); }
    }
    if (body.type !== "expense") return invalid("Tipo de lançamento inválido.");
    const amountCents = parseMoneyInput(body.amount), categoryId = parsePositiveSafeInteger(body.categoryId), description = normalizeDescription(body.description);
    const hash = key ? await requestHash("expense.create", { amountCents, description, categoryId, paymentMethod: body.paymentMethod ?? null, person: body.person ?? null, occurredAt: body.occurredAt ?? null, installments: String(body.installments ?? "1") }) : null;
    if (key && hash) { const previous = await findIdempotency(db, context.householdId, key); if (previous) return replayExpense(db, context.householdId, previous, hash, logger, started); }
    const [[ownedPayment], [ownedCategory], allowedPeople] = await db.batch([
      db.select().from(paymentMethods).where(and(eq(paymentMethods.key, typeof body.paymentMethod === "string" ? body.paymentMethod : ""), eq(paymentMethods.householdId, context.householdId))).limit(1),
      db.select({ id: categories.id, name: categories.name }).from(categories).where(and(eq(categories.id, categoryId ?? -1), eq(categories.householdId, context.householdId), eq(categories.kind, "expense"))).limit(1),
      db.select({ name: householdMembers.displayName }).from(householdMembers).where(eq(householdMembers.householdId, context.householdId)),
    ]);
    const installmentCount = amountCents ? (ownedPayment?.isCard ? parseInstallments(body.installments ?? "1", amountCents) : 1) : null;
    if (!amountCents) return invalid("Informe um valor entre R$ 0,01 e R$ 999.999.999,99, com no máximo dois centavos.");
    if (!description) return invalid("A descrição deve ter entre 1 e 160 caracteres.");
    if (body.categoryId != null && body.categoryId !== "" && !categoryId) return invalid("Selecione uma categoria de gasto válida.");
    if (categoryId && !ownedCategory) return invalid("Selecione uma categoria de gasto válida.");
    if (!ownedPayment) return invalid("Selecione uma forma de pagamento válida.");
    if (!installmentCount) return invalid("O número de parcelas deve ser um inteiro entre 1 e 60 e não pode superar o valor em centavos.");
    if (!isValidDateInput(body.occurredAt)) return invalid("Selecione uma data válida entre 2000 e 2200.");
    if (typeof body.person !== "string" || !allowedPeople.some(person => person.name === body.person)) return invalid("Selecione um integrante válido.");
    if (!isValidDateInput(addMonths(body.occurredAt as string, installmentCount - 1))) return invalid("A última parcela precisa ficar dentro do limite de dezembro de 2200.");
    const baseAmount = Math.floor(amountCents / installmentCount), remainder = amountCents % installmentCount;
    const installmentGroupId = installmentCount > 1 ? crypto.randomUUID() : null;
    const rows = Array.from({ length: installmentCount }, (_, index) => ({ householdId: context.householdId, installmentGroupId, amountCents: baseAmount + (index < remainder ? 1 : 0), description: installmentCount > 1 ? `${description} (${index + 1}/${installmentCount})` : description, categoryId: ownedCategory?.id ?? null, paymentMethod: body.paymentMethod as string, person: body.person as string, occurredAt: addMonths(body.occurredAt as string, index) }));
    const insertStatements = chunkD1InsertValues(rows, 8).map(chunk => db.insert(expenses).values(chunk).returning());
    // With a key, the key row joins the SAME batch: every installment and the key commit together or none does.
    // A single expense is referenced by id; an installment set by its group id.
    const keyStatement = key && hash ? [db.insert(requestIdempotency).values({ householdId: context.householdId, idempotencyKey: key, operation: "expense.create", requestHash: hash, expenseId: installmentGroupId ? null : sql`last_insert_rowid()`, installmentGroupId })] : [];
    let created: (typeof expenses.$inferSelect)[];
    try { created = (await db.batch([...insertStatements, ...keyStatement] as unknown as Parameters<typeof db.batch>[0])).slice(0, insertStatements.length).flat() as (typeof expenses.$inferSelect)[]; }
    catch (error) { if (key && hash) { const previous = await findIdempotency(db, context.householdId, key); if (previous) return replayExpense(db, context.householdId, previous, hash, logger, started); } throw error; }
    logger.info("expense_created", { operation: "expense.create", outcome: "success", durationMs: performance.now() - started, count: created.length });
    return Response.json({ expenses: created.map(item => ({ ...item, category: ownedCategory?.name ?? null })), installments: installmentCount, affectedMonths:affectedBudgetMonths(created), ...(key ? { replayed: false } : {}) }, { status: 201 });
  } catch (error) {
    if (isMissingIdempotencyTable(error)) return Response.json({ error: IDEMPOTENCY_UNAVAILABLE, code: IDEMPOTENCY_CODES.unavailable }, { status: 503 });
    return accessResponse(error, logger, started);
  }
}

export async function PATCH(request: Request) {
  const { logger } = observabilityForRequest(request), started = performance.now();
  try {
    assertSameSite(request);
    const context = await requireHousehold(request), body = await readJsonObject(request), db = getDb();
    if (body.type === "expense") {
      const id = parsePositiveSafeInteger(body.id), amountCents = parseMoneyInput(body.amount), categoryId = parsePositiveSafeInteger(body.categoryId), description = normalizeDescription(body.description);
      const [[currentExpense], [ownedCategory], [ownedPayment], allowedPeople] = await db.batch([
        db.select({ amountCents: expenses.amountCents, importBatchId: expenses.importBatchId, referenceMonth: expenses.referenceMonth }).from(expenses).where(and(eq(expenses.id, id ?? -1), eq(expenses.householdId, context.householdId))).limit(1),
        db.select({ id: categories.id, name: categories.name }).from(categories).where(and(eq(categories.id, categoryId ?? -1), eq(categories.householdId, context.householdId), eq(categories.kind, "expense"))).limit(1),
        db.select({ key: paymentMethods.key }).from(paymentMethods).where(and(eq(paymentMethods.key, typeof body.paymentMethod === "string" ? body.paymentMethod : ""), eq(paymentMethods.householdId, context.householdId))).limit(1),
        db.select({ name: householdMembers.displayName }).from(householdMembers).where(eq(householdMembers.householdId, context.householdId)),
      ]);
      const imported = Boolean(currentExpense?.importBatchId);
      const importedDescription = imported ? normalizeImportedDescription(body.description) : description;
      if (imported && body.description != null && body.description !== "" && !importedDescription) return invalid("Descrição inválida.");
      if (imported && body.referenceMonth != null && !isValidMonthInput(body.referenceMonth)) return invalid("Mês de referência inválido.");
      if (!id || !currentExpense) return invalid("Gasto inválido.");
      if (await settlementLinked(db, "expense", id, context.householdId)) return Response.json({ error: SETTLED_ENTRY }, { status: 409 });
      if (body.categoryId != null && body.categoryId !== "" && (!categoryId || !ownedCategory)) return invalid("Categoria inválida.");
      if (imported && body.paymentMethod != null && body.paymentMethod !== "" && !ownedPayment) return invalid("Pagamento inválido.");
      if (body.occurredAt != null && body.occurredAt !== "" && !isValidDateInput(body.occurredAt)) return invalid("Data inválida.");
      if (body.person != null && body.person !== "" && (typeof body.person !== "string" || !allowedPeople.some(person => person.name === body.person))) return invalid("Integrante inválido.");
      if (!amountCents) return invalid("Informe um valor entre R$ 0,01 e R$ 999.999.999,99, com no máximo dois centavos.");
      if (!importedDescription && !imported) return invalid("A descrição deve ter entre 1 e 160 caracteres.");
      if (!ownedPayment && !imported) return invalid("Selecione um pagamento válido.");
      if (body.occurredAt && !isValidDateInput(body.occurredAt)) return invalid("Selecione uma data válida entre 2000 e 2200.");
      if (!body.occurredAt && !imported) return invalid("Selecione uma data válida entre 2000 e 2200.");
      if (body.person && (typeof body.person !== "string" || !allowedPeople.some(person => person.name === body.person))) return invalid("Selecione um integrante válido.");
      if (!body.person && !imported) return invalid("Selecione um integrante válido.");
      const referenceMonth = imported ? (isValidMonthInput(body.referenceMonth) ? body.referenceMonth as string : currentExpense.referenceMonth) : null;
      const expenseUpdate = db.update(expenses).set({ amountCents, description: importedDescription, categoryId: ownedCategory?.id ?? null, paymentMethod: ownedPayment?.key ?? null, person: typeof body.person === "string" && body.person ? body.person : null, occurredAt: typeof body.occurredAt === "string" && body.occurredAt ? body.occurredAt : null, referenceMonth }).where(and(eq(expenses.id, id), eq(expenses.householdId, context.householdId), sql`NOT EXISTS (SELECT 1 FROM commitment_settlements WHERE expense_id=${id})`)).returning();
      const previousCompetence=db.select({referenceMonth:expenses.referenceMonth,occurredAt:expenses.occurredAt}).from(expenses).where(and(eq(expenses.id,id),eq(expenses.householdId,context.householdId))).limit(1);
      const [beforeUpdate,updated]=currentExpense.importBatchId
        ? await db.batch([previousCompetence,expenseUpdate,db.update(importBatches).set(importBatchTotalsValues(currentExpense.importBatchId,context.householdId)).where(and(eq(importBatches.id,currentExpense.importBatchId),eq(importBatches.householdId,context.householdId)))])
        : await db.batch([previousCompetence,expenseUpdate]);
      const expense=updated[0];
      const pattern = normalizeMerchant(importedDescription);
      if (expense && imported && ownedCategory && pattern) await db.insert(categoryRules).values({ householdId: context.householdId, categoryId: ownedCategory.id, pattern, source: "learned" }).onConflictDoUpdate({ target: [categoryRules.householdId, categoryRules.pattern], set: { categoryId: ownedCategory.id, updatedAt: sql`CURRENT_TIMESTAMP` } });
      if (expense) logger.info("expense_updated", { operation: "expense.update", outcome: "success", durationMs: performance.now() - started });
      return expense ? Response.json({ expense: { ...expense, category: ownedCategory?.name ?? null },affectedMonths:affectedBudgetMonths([...beforeUpdate,expense]) }) : Response.json({ error: "Gasto não encontrado." }, { status: 404 });
    }
    if (body.type === "income") {
      const id = parsePositiveSafeInteger(body.id), amountCents = parseMoneyInput(body.amount), categoryId = parsePositiveSafeInteger(body.categoryId), description = normalizeDescription(body.description);
      const [household] = await db.select({ allowIncome: households.allowIncome }).from(households).where(eq(households.id, context.householdId)).limit(1);
      const allowedPeople = await db.select({ name: householdMembers.displayName }).from(householdMembers).where(eq(householdMembers.householdId, context.householdId));
      const [ownedCategory] = categoryId ? await db.select({ id: categories.id, name: categories.name }).from(categories).where(and(eq(categories.id, categoryId), eq(categories.householdId, context.householdId), eq(categories.kind, "income"))).limit(1) : [];
      if (!household?.allowIncome) return Response.json({ error: "Entradas não estão habilitadas para esta família." }, { status: 403 });
      if (!id) return invalid("Entrada inválida.");
      // Ownership first: an id from another family must answer exactly like a missing one.
      if (!await ownedIncome(db, id, context.householdId)) return Response.json({ error: "Entrada não encontrada." }, { status: 404 });
      if (await settlementLinked(db, "income", id, context.householdId)) return Response.json({ error: SETTLED_ENTRY }, { status: 409 });
      if (!amountCents) return invalid("Informe um valor entre R$ 0,01 e R$ 999.999.999,99, com no máximo dois centavos.");
      if (!description) return invalid("A descrição deve ter entre 1 e 160 caracteres.");
      if (!ownedCategory) return invalid("Selecione uma categoria de entrada válida.");
      if (!isValidDateInput(body.occurredAt)) return invalid("Selecione uma data válida entre 2000 e 2200.");
      if (typeof body.person !== "string" || !allowedPeople.some(person => person.name === body.person)) return invalid("Selecione um integrante válido.");
      const [income] = await db.update(incomes).set({ amountCents, description, categoryId, person: body.person, occurredAt: body.occurredAt as string }).where(and(eq(incomes.id, id), eq(incomes.householdId, context.householdId), sql`NOT EXISTS (SELECT 1 FROM commitment_settlements WHERE income_id=${id})`)).returning({ id: incomes.id, amountCents: incomes.amountCents, description: incomes.description, categoryId: incomes.categoryId, person: incomes.person, occurredAt: incomes.occurredAt });
      return income ? Response.json({ income: { ...income, category: ownedCategory.name } }) : Response.json({ error: "Entrada não encontrada." }, { status: 404 });
    }
    const id = parsePositiveSafeInteger(body.id);
    if ((body.type !== "category" && body.type !== "payment") || !id) return invalid("Solicitação inválida.");
    const appearance = body.type === "category" ? parseCategoryAppearance(body,true) : {};
    try {
      if (body.type === "payment") {
        const name = normalizePaymentName(body.name);
        if (!name) return invalid("A forma de pagamento deve conter letras e ter no máximo 60 caracteres.");
        if (typeof body.isCard !== "boolean") return invalid("Informe se a forma de pagamento permite parcelamento.");
        const [payment] = await db.update(paymentMethods).set({ name, isCard: body.isCard }).where(and(eq(paymentMethods.id, id), eq(paymentMethods.householdId, context.householdId))).returning();
        return payment ? Response.json({ payment }) : Response.json({ error: "Forma de pagamento não encontrada." }, { status: 404 });
      }
      const kind = body.kind, name = normalizeCategoryName(body.name);
      if (!name) return invalid("A categoria deve conter letras e ter no máximo 60 caracteres.");
      if (!isCategoryKind(kind)) return invalid("Selecione onde a categoria será usada.");
      const [household] = await db.select({ allowIncome: households.allowIncome }).from(households).where(eq(households.id, context.householdId)).limit(1);
      if (kind === "income" && !household?.allowIncome) return Response.json({ error: "Categorias de entrada não estão disponíveis para esta carteira." }, { status: 403 });
      const [currentCategory] = await db.select({ kind: categories.kind }).from(categories).where(and(eq(categories.id, id), eq(categories.householdId, context.householdId))).limit(1);
      if (!currentCategory) return Response.json({ error: "Categoria não encontrada." }, { status: 404 });
      if (currentCategory.kind !== kind) {
        const budgets = await db.select({id:monthlyBudgets.id}).from(monthlyBudgets).where(and(eq(monthlyBudgets.householdId,context.householdId),eq(monthlyBudgets.categoryId,id))).limit(1);
        if (budgets.length) return Response.json({error:"Essa categoria possui limites mensais e não pode mudar de tipo."},{status:409});
        const linkedCommitments = await db.select({id:commitments.id}).from(commitments).where(and(eq(commitments.householdId,context.householdId),eq(commitments.categoryId,id))).limit(1);
        if (linkedCommitments.length) return Response.json({error:"Essa categoria possui contas a pagar ou receber e não pode mudar de tipo."},{status:409});
        const linked = currentCategory.kind === "income"
          ? await db.select({ id: incomes.id }).from(incomes).where(and(eq(incomes.householdId, context.householdId), eq(incomes.categoryId, id))).limit(1)
          : await db.select({ id: expenses.id }).from(expenses).where(and(eq(expenses.householdId, context.householdId), eq(expenses.categoryId, id))).limit(1);
        if (linked.length) return Response.json({ error: "Essa categoria já possui lançamentos e não pode mudar de tipo." }, { status: 409 });
      }
      const [category] = await db.update(categories).set({ name, kind, ...appearance }).where(and(eq(categories.id, id), eq(categories.householdId, context.householdId), kind === "income" ? sql`NOT EXISTS (SELECT 1 FROM monthly_budgets WHERE category_id=${id} AND household_id=${context.householdId})` : sql`1`, sql`(${categories.kind}=${kind} OR NOT EXISTS (SELECT 1 FROM commitments WHERE category_id=${id} AND household_id=${context.householdId}))`)).returning({ id: categories.id, name: categories.name, kind: categories.kind, iconKey: categories.iconKey, colorKey: categories.colorKey });
      return category ? Response.json({ category }) : Response.json({ error: "Categoria não encontrada." }, { status: 404 });
    } catch { return Response.json({ error: "Já existe uma categoria com esse nome." }, { status: 409 }); }
  } catch (error) { return accessResponse(error, logger, started); }
}

export async function DELETE(request: Request) {
  const { logger } = observabilityForRequest(request), started = performance.now();
  try {
    assertSameSite(request);
    const context = await requireHousehold(request), url = new URL(request.url), id = parsePositiveSafeInteger(url.searchParams.get("id")), type = url.searchParams.get("type"), db = getDb();
    if (!id || !["expense", "income", "category", "payment"].includes(type ?? "")) return Response.json({ error: "Solicitação inválida." }, { status: 400 });
    if (type === "expense") {
      const [current] = await db.select({ amountCents: expenses.amountCents, importBatchId: expenses.importBatchId, installmentGroupId: expenses.installmentGroupId }).from(expenses).where(and(eq(expenses.id, id), eq(expenses.householdId, context.householdId))).limit(1);
      if (!current) return Response.json({ error: "Gasto não encontrado." }, { status: 404 });
      if (await settlementLinked(db, "expense", id, context.householdId)) return Response.json({ error: SETTLED_ENTRY }, { status: 409 });
      const removeExpense = db.delete(expenses).where(and(expenseDeletionFilter(id, context.householdId, current.importBatchId ? null : current.installmentGroupId), sql`NOT EXISTS (SELECT 1 FROM commitment_settlements s WHERE s.expense_id=${expenses.id})`)).returning({ id: expenses.id,referenceMonth:expenses.referenceMonth,occurredAt:expenses.occurredAt });
      let deleted: { id: number;referenceMonth:string|null;occurredAt:string|null }[];
      if (current.importBatchId) {
        const updateBatch = db.update(importBatches).set(importBatchTotalsValues(current.importBatchId, context.householdId)).where(and(eq(importBatches.id, current.importBatchId), eq(importBatches.householdId, context.householdId)));
        [deleted] = await db.batch([removeExpense, updateBatch]);
      } else [deleted] = await db.batch([removeExpense]);
      if (deleted.length) logger.info("expense_deleted", { operation: "expense.delete", outcome: "success", durationMs: performance.now() - started, deletedCount: deleted.length });
      return deleted.length ? Response.json({ ok: true, deletedIds: deleted.map(item => item.id),affectedMonths:affectedBudgetMonths(deleted) }) : Response.json({ error: "Gasto não encontrado." }, { status: 404 });
    }
    if (type === "income") {
      // Same rules as PATCH: income must be enabled, and ownership is checked before any linked-entry lookup.
      const [household] = await db.select({ allowIncome: households.allowIncome }).from(households).where(eq(households.id, context.householdId)).limit(1);
      if (!household?.allowIncome) return Response.json({ error: "Entradas não estão habilitadas para esta família." }, { status: 403 });
      if (!await ownedIncome(db, id, context.householdId)) return Response.json({ error: "Entrada não encontrada." }, { status: 404 });
      if (await settlementLinked(db, "income", id, context.householdId)) return Response.json({ error: SETTLED_ENTRY }, { status: 409 });
      const deleted = await db.delete(incomes).where(and(eq(incomes.id, id), eq(incomes.householdId, context.householdId), sql`NOT EXISTS (SELECT 1 FROM commitment_settlements s WHERE s.income_id=${incomes.id})`)).returning({ id: incomes.id });
      return deleted.length ? Response.json({ ok: true }) : Response.json({ error: "Entrada não encontrada." }, { status: 404 });
    }
    if (type === "payment") {
      const [payment] = await db.select({ key: paymentMethods.key }).from(paymentMethods).where(and(eq(paymentMethods.id, id), eq(paymentMethods.householdId, context.householdId))).limit(1);
      if (!payment) return Response.json({ error: "Forma de pagamento não encontrada." }, { status: 404 });
      const linked = await db.select({ id: expenses.id }).from(expenses).where(and(eq(expenses.householdId, context.householdId), eq(expenses.paymentMethod, payment.key))).limit(1);
      if (linked.length) return Response.json({ error: "Essa forma de pagamento possui gastos e não pode ser excluída." }, { status: 409 });
      await db.delete(paymentMethods).where(and(eq(paymentMethods.id, id), eq(paymentMethods.householdId, context.householdId)));
      return Response.json({ ok: true });
    }
    const [linkedExpenses, linkedIncomes, linkedBudgets, linkedCommitments] = await Promise.all([
      db.select({ id: expenses.id }).from(expenses).where(and(eq(expenses.householdId, context.householdId), eq(expenses.categoryId, id))).limit(1),
      db.select({ id: incomes.id }).from(incomes).where(and(eq(incomes.householdId, context.householdId), eq(incomes.categoryId, id))).limit(1),
      db.select({id:monthlyBudgets.id}).from(monthlyBudgets).where(and(eq(monthlyBudgets.householdId,context.householdId),eq(monthlyBudgets.categoryId,id))).limit(1),
      db.select({id:commitments.id}).from(commitments).where(and(eq(commitments.householdId,context.householdId),eq(commitments.categoryId,id))).limit(1),
    ]);
    if (linkedBudgets.length) return Response.json({error:"Essa categoria possui limites mensais. Exclua-os antes de apagar a categoria."},{status:409});
    if (linkedCommitments.length) return Response.json({error:"Essa categoria possui contas a pagar ou receber. Exclua-as ou troque a categoria antes de apagá-la."},{status:409});
    if (linkedExpenses.length || linkedIncomes.length) return Response.json({ error: "Essa categoria possui lançamentos. Exclua-os antes de apagar a categoria." }, { status: 409 });
    const results = await db.batch([
      db.delete(categoryRules).where(and(eq(categoryRules.householdId, context.householdId), eq(categoryRules.categoryId, id))),
      db.delete(categories).where(and(eq(categories.id, id), eq(categories.householdId, context.householdId))).returning({ id: categories.id }),
    ]);
    const deleted = results[1] as { id: number }[];
    return deleted.length ? Response.json({ ok: true }) : Response.json({ error: "Categoria não encontrada." }, { status: 404 });
  } catch (error) { return accessResponse(error, logger, started); }
}

function accessResponse(error: unknown, logger?: ReturnType<typeof observabilityForRequest>["logger"], started = performance.now()) { if (error instanceof InvalidCategoryAppearanceError) return invalid(error.message); if (error instanceof AccessError) return Response.json({ error: error.message }, { status: error.status, headers: error.headers }); if (logger && markErrorObserved(error)) logger.error("unexpected_error", { operation: "finance.request", status: 500, durationMs: performance.now() - started, ...(error instanceof Error ? { errorName: error.name, errorMessage: error.message, errorStack: error.stack } : {}) }); return Response.json({ error: "Não foi possível acessar os dados agora." }, { status: 500 }); }
function invalid(error: string) { return Response.json({ error }, { status: 400 }); }
const incomeColumns = { id: incomes.id, amountCents: incomes.amountCents, description: incomes.description, categoryId: incomes.categoryId, person: incomes.person, occurredAt: incomes.occurredAt };
type Logger = ReturnType<typeof observabilityForRequest>["logger"];
// Only reached when the request carries an idempotency key; always scoped to the caller's family.
async function findIdempotency(db: ReturnType<typeof getDb>, householdId: number, key: string): Promise<IdempotencyRecord | null> {
  const [record] = await db.select({ operation: requestIdempotency.operation, requestHash: requestIdempotency.requestHash, importBatchId: requestIdempotency.importBatchId, expenseId: requestIdempotency.expenseId, incomeId: requestIdempotency.incomeId, installmentGroupId: requestIdempotency.installmentGroupId })
    .from(requestIdempotency).where(and(eq(requestIdempotency.householdId, householdId), eq(requestIdempotency.idempotencyKey, key))).limit(1);
  return record ?? null;
}
/** Original result of an already committed income; nothing is written. Deleted later → `income: null`, never recreated. */
async function replayIncome(db: ReturnType<typeof getDb>, householdId: number, record: IdempotencyRecord, hash: string, logger: Logger, started: number) {
  if (!sameRequest(record, "income.create", hash)) return Response.json({ error: IDEMPOTENCY_CONFLICT, code: IDEMPOTENCY_CODES.conflict }, { status: 409 });
  const [income] = record.incomeId ? await db.select({ ...incomeColumns, category: categories.name }).from(incomes).leftJoin(categories, and(eq(incomes.categoryId, categories.id), eq(categories.householdId, householdId))).where(and(eq(incomes.id, record.incomeId), eq(incomes.householdId, householdId))).limit(1) : [];
  logger.info("income_created", { operation: "income.create", outcome: "replayed", durationMs: performance.now() - started });
  return Response.json({ income: income ?? null, replayed: true }, { status: 200 });
}
/** Original result of an already committed expense or installment set; nothing is written. */
async function replayExpense(db: ReturnType<typeof getDb>, householdId: number, record: IdempotencyRecord, hash: string, logger: Logger, started: number) {
  if (!sameRequest(record, "expense.create", hash)) return Response.json({ error: IDEMPOTENCY_CONFLICT, code: IDEMPOTENCY_CODES.conflict }, { status: 409 });
  const scope = record.installmentGroupId ? eq(expenses.installmentGroupId, record.installmentGroupId) : record.expenseId ? eq(expenses.id, record.expenseId) : null;
  const rows = scope ? await db.select({ ...getTableColumns(expenses), category: categories.name }).from(expenses).leftJoin(categories, and(eq(expenses.categoryId, categories.id), eq(categories.householdId, householdId))).where(and(eq(expenses.householdId, householdId), scope)).orderBy(asc(expenses.occurredAt), asc(expenses.id)) : [];
  logger.info("expense_created", { operation: "expense.create", outcome: "replayed", durationMs: performance.now() - started, count: rows.length });
  return Response.json({ expenses: rows, installments: rows.length, affectedMonths: affectedBudgetMonths(rows), replayed: true }, { status: 200 });
}
// Entries created by a commitment settlement are read-only here: editing or deleting them would
// desynchronize the paid/received balance. Corrections require a future auditable reversal.
const SETTLED_ENTRY = "Este lançamento foi gerado pela baixa de uma conta a pagar ou receber e não pode ser alterado nem excluído por aqui.";
// Always scoped to the caller's family, so it can never reveal another family's settlements.
async function settlementLinked(db: ReturnType<typeof getDb>, type: "expense" | "income", id: number, householdId: number) {
  const column = type === "expense" ? commitmentSettlements.expenseId : commitmentSettlements.incomeId;
  return (await db.select({ id: commitmentSettlements.id }).from(commitmentSettlements).where(and(eq(column, id), eq(commitmentSettlements.householdId, householdId))).limit(1)).length > 0;
}
async function ownedIncome(db: ReturnType<typeof getDb>, id: number, householdId: number) {
  return (await db.select({ id: incomes.id }).from(incomes).where(and(eq(incomes.id, id), eq(incomes.householdId, householdId))).limit(1)).length > 0;
}
function addMonths(date: string, offset: number) { const [year, month, day] = date.split("-").map(Number); const first = new Date(Date.UTC(year, month - 1 + offset, 1)); const lastDay = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate(); return `${first.getUTCFullYear()}-${String(first.getUTCMonth() + 1).padStart(2, "0")}-${String(Math.min(day, lastDay)).padStart(2, "0")}`; }
