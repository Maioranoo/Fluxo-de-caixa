"use client";

import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {createPortal} from "react-dom";
import { AppSidebar, MobileMoreOptions, MobileNavigation, MobileWalletContext, PageHeader, type NavigationItem } from "./app-shell";
import { Bars, FinancialSummary, Metric } from "./finance-summary";
import { summaryCategoryRows } from "./summary-category-appearance";
import { MobilePrivacyProvider, usePrivateMoney } from "./mobile-value-privacy";
import { MobileFinanceSummary, MobileSummaryHeader, MobileSummaryLoading } from "./mobile-finance-summary";
import { MobileReportHeader, MobileReportLoading } from "./mobile-finance-report";
import { HistoricalFinanceReport } from "./historical-finance-report";
import { statementFiltersForReportCategory, type ReportCategoryTarget, type ReportStatementLink } from "../lib/report-statement-navigation";
import { MobileStatement, MobileStatementHeader, MobileStatementLoading, type StatementType } from "./mobile-statement";
import { FinancialDateInput, FinancialFormHeader, FinancialFormSupport, FinancialMoneyInput, FinancialSelect } from "./financial-fields";
import { Icon } from "./icons";
import { FeedbackForm } from "./mobile-feedback";
import {MobileHistoryProvider,useMobileHistoryBridge,useMobileNavigationGuard,useMobileHistory} from "./mobile-history";
import {useReportPeriod} from "./use-report-period";
import type {MobileRoute} from "../lib/mobile-history";
import {initialStatementContext} from "./mobile-statement";
import { MobileCategories, MobileCategoriesLoading, type CatalogDraft } from "./mobile-categories";
import { BrandMark } from "./brand-mark";
import { MobileAdministration, MobileAdministrationLoading, AdministrationEditorSupport } from "./mobile-administration";
import { AdminBackup } from "./admin-backup";
import { BudgetWorkspace } from "./budget-workspace";
import { CommitmentWorkspace } from "./commitment-workspace";
import {AutomaticBudgetAlerts,type AutomaticBudgetAlertHandle} from "./automatic-budget-alerts";
import {validBudgetMonths} from "../lib/budget-affected-months";
import { ExpenseTable, IncomeTable } from "./transactions";
import { DialogFrame, Empty, IconButton, LoadingSkeleton, Panel, StatusNotice, useMobileEditorFocus, EditorFrame, useResponsiveConfirm } from "./ui";
import { desktopActiveDestination, desktopNavigationItems, mobileActiveDestination, mobileLaunchTarget, mobileNavigationItems } from "../lib/mobile-navigation";
import { CommitmentShortcut } from "./commitment-shortcut";
import { createFinanceClient, type FinancePayload } from "../lib/finance-client";
import { ENTRY_MESSAGES, entryIntent, sendEntry } from "../lib/entry-idempotency";
import {createStatementClient} from "../lib/statement-client";
import {mergeSavedExpense,mergeSavedIncome} from "../lib/monthly-records";
import { adoptLoadedHousehold, chooseHousehold, formatMoney, groupExpenseCategories, groupTotals, isCardPayment as paymentIsCard, type Category, type CategoryFilter, type CategoryKind, type Expense, type FinanceData, type Household, type HouseholdSelection, type Income, type Member, type Payment } from "../lib/finance-ui";
import { MAX_CATEGORY_LENGTH, MAX_DESCRIPTION_LENGTH, MAX_EMAIL_LENGTH, MAX_INSTALLMENTS, MAX_MEMBERS, MAX_NAME_LENGTH, isValidDateInput, isValidMonthInput, normalizeCategoryName, normalizeDescription, normalizeImportedDescription, normalizeEmail, normalizeName, normalizePaymentName, parseInstallments, parseMoneyInput, validateMembers } from "../lib/validation";
const ImportWorkspace = lazy(() => import("./imports/import-workspace").then(module => ({ default: module.ImportWorkspace })));

type AccessError = { status: number; message: string };

const monthKey = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`; };
const today = () => { const date = new Date(); return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`; };
const monthNames = ["janeiro","fevereiro","março","abril","maio","junho","julho","agosto","setembro","outubro","novembro","dezembro"];
const EXPENSE_PAGE_SIZE = 50;

type InitialFinance = { month: string; payload: FinancePayload } | null;

export function FinanceDashboard(props: { initialFinance?: InitialFinance }) {
  return <MobileHistoryProvider><MobilePrivacyProvider><FinanceDashboardContent {...props}/></MobilePrivacyProvider></MobileHistoryProvider>;
}

function FinanceDashboardContent({ initialFinance = null }: { initialFinance?: InitialFinance }) {
  const {money:consultationMoney}=usePrivateMoney();
  const [reportMonths,setReportMonths]=useReportPeriod();
  const [statementClient]=useState(()=>createStatementClient());
  const [statementReadiness,setStatementReadiness]=useState<{ready:boolean;revision:unknown}|null>(null);
  const [statementNavigation,setStatementNavigation]=useState(0);
  const markStatementReadiness=useCallback((ready:boolean,revision:unknown)=>setStatementReadiness(current=>current?.ready===ready&&current.revision===revision?current:{ready,revision}),[]);
  const reportHistory=useMobileHistory();
  const [reportReadiness,setReportReadiness]=useState<{key:string|null;revision:unknown}|null>(null);
  const markReportReadiness=useCallback((key:string|null,revision:unknown)=>setReportReadiness(current=>current?.key===key&&current.revision===revision?current:{key,revision}),[]);
  const initialData = initialFinance?.payload;
  const [tab, setTab] = useState("resumo");
  const [month, setMonth] = useState(initialFinance?.month ?? monthKey());
  const [monthDraft, setMonthDraft] = useState(initialFinance?.month ?? monthKey());
  const [showMonthPicker, setShowMonthPicker] = useState(false);
  const [data, setData] = useState<FinanceData>(initialData ?? { categories: [], expenses: [], incomes: [], members: [], payments: [], households: [], household: null, currentMember: "", isAdmin: false });
  const initialHouseholdId = initialData?.household ? String(initialData.household.id) : "";
  const [householdSelection, setHouseholdSelection] = useState<HouseholdSelection>({ selectedId: initialHouseholdId, requestedId: "" });
  const selectedHousehold = householdSelection.selectedId;
  const requestedHousehold = householdSelection.requestedId;
  const [financeClient] = useState(() => {
    const client = createFinanceClient();
    if (initialFinance) client.prime(initialFinance.month, "", initialFinance.payload);
    return client;
  });
  const [loadedQuery, setLoadedQuery] = useState(initialFinance ? `:${initialFinance.month}:0` : "");
  const [queryError, setQueryError] = useState("");

  const { confirmAction, confirmation } = useResponsiveConfirm();
  const [notice, setNoticeState] = useState<{ message: string; tone: "success" | "error" | "info" } | null>(null);
  const setNotice = (message: string, tone: "success" | "error" | "info") => setNoticeState({ message, tone });
  const [accessError, setAccessError] = useState<AccessError | null>(null);
  const [form, setForm] = useState({ amount: "", description: "", categoryId: "", paymentMethod: "", installments: "1", person: "", occurredAt: today() });
  const [categoryName, setCategoryName] = useState("");
  const [categoryKind, setCategoryKind] = useState<CategoryKind>("expense");
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>("all");
  const [expenseCategory, setExpenseCategory] = useState("all");
  const [expensePayment, setExpensePayment] = useState("all");
  const [expensePage, setExpensePage] = useState(1);
  const [mobileStatementType, setMobileStatementType] = useState<StatementType>("all");
  const [reportStatementLink,setReportStatementLink] = useState<ReportStatementLink|null>(null);
  const [incomeCategory, setIncomeCategory] = useState("all");
  const [editingCategoryId, setEditingCategoryId] = useState<number | null>(null);
  const [editingCategoryName, setEditingCategoryName] = useState("");
  const [editingCategoryKind, setEditingCategoryKind] = useState<CategoryKind>("expense");
  const [expenseCategoryName, setExpenseCategoryName] = useState("");
  const [showExpenseCategoryForm, setShowExpenseCategoryForm] = useState(false);
  const [incomeCategoryName, setIncomeCategoryName] = useState("");
  const [showIncomeCategoryForm, setShowIncomeCategoryForm] = useState(false);
  const [paymentForm, setPaymentForm] = useState({ name: "", isCard: false });
  const [showPaymentForm, setShowPaymentForm] = useState(false);
  const [incomeForm, setIncomeForm] = useState({ amount: "", description: "", categoryId: "", person: "", occurredAt: today() });
  const [adminForm, setAdminForm] = useState({ name: "", allowIncome: false, members: [{ name: "", email: "" }] });
  const [expenseEdit, setExpenseEdit] = useState({ id: 0, amount: "", description: "", categoryId: "", paymentMethod: "", person: "", occurredAt: "", referenceMonth: "", imported: false });
  const [incomeEdit, setIncomeEdit] = useState({ id: 0, amount: "", description: "", categoryId: "", person: "", occurredAt: "" });
  const [memberForm, setMemberForm] = useState({ name: "", email: "" });
  const [memberEdit, setMemberEdit] = useState({ id: 0, name: "", email: "" });
  const [savingExpense, setSavingExpense] = useState(false);
  const [savingIncome, setSavingIncome] = useState(false);
  const [expenseToDelete, setExpenseToDelete] = useState<Expense | null>(null);
  const [deletingExpense, setDeletingExpense] = useState(false);
  const [expenseDeleteError, setExpenseDeleteError] = useState("");
  const [categoryToDelete, setCategoryToDelete] = useState<Category | null>(null);
  const [deletingCategory, setDeletingCategory] = useState(false);
  const [categoryDeleteError, setCategoryDeleteError] = useState("");
  const [showImport, setShowImport] = useState(false);
  const [confirmedImport, setConfirmedImport] = useState<{ householdId: string; month: string; message?: string; tone?: "success" | "info" } | null>(null);
  const [mobileMenu, setMobileMenu] = useState<"launch" | "more" | null>(null);
  const [historyPending,setHistoryPending]=useState<MobileRoute|null>(null);
  const [navigationPrompt,setNavigationPrompt]=useState<((allowed:boolean)=>void)|null>(null);
  useMobileEditorFocus(expenseEdit.id ? "expense-edit-title" : incomeEdit.id ? "income-edit-title" : memberEdit.id ? "member-edit-title" : null);
  const [refreshKey, setRefreshKey] = useState(0);
  const queryKey = `${requestedHousehold}:${month}:${refreshKey}`;
  const closeMonthPicker = useCallback(() => setShowMonthPicker(false), []);
  const closeExpenseDelete = useCallback(() => {
    if (deletingExpense) return;
    setExpenseToDelete(null);
    setExpenseDeleteError("");
  }, [deletingExpense]);
  const closeCategoryDelete = useCallback(() => {
    if (deletingCategory) return;
    setCategoryToDelete(null);
    setCategoryDeleteError("");
  }, [deletingCategory]);
  const pendingOperations = useRef(new Set<string>());
  const automaticBudgetAlerts=useRef<AutomaticBudgetAlertHandle>(null);
  function verifyCommittedMonths(months:unknown){
    const target=automaticBudgetAlerts.current;
    if(target?.householdId===selectedHousehold)target.afterMutation(validBudgetMonths(months));
  }
  const [pendingOperationKeys, setPendingOperationKeys] = useState<string[]>([]);
  // After a reload, tell the person (once per family) that an earlier entry is still unconfirmed. Saving the same
  // entry again reuses its key and is recognized by the server; nothing is inferred about whether it was recorded.
  const recoveredNotice = useRef("");
  const currentScope = useRef({ key: `${selectedHousehold}:${month}`, version: 0 });
  const incomeReload = useRef<{ householdId: number; allowIncome: boolean } | null>(null);
  const isPending = (name: string) => pendingOperationKeys.includes(`${selectedHousehold}:${month}:${name}`);

  function changeScope(key: string) {
    if (currentScope.current.key === key) return;
    currentScope.current = { key, version: currentScope.current.version + 1 };
    financeClient.invalidate();
    statementClient.invalidate();
    incomeReload.current = null;
    setNoticeState(null); setConfirmedImport(null); setMobileMenu(null); setMobileStatementType("all");
    setExpenseEdit(current => ({ ...current, id: 0 })); setIncomeEdit(current => ({ ...current, id: 0 })); setMemberEdit(current => ({ ...current, id: 0 }));
    setExpenseToDelete(null); setCategoryToDelete(null); setShowImport(false);
  }
  function selectHousehold(id: string) {
    if (!data.isAdmin) return;
    setReportStatementLink(null);
    changeScope(`${id}:${month}`);
    setHouseholdSelection(current => chooseHousehold(current, id));
    setTab("resumo");
    setForm({ amount: "", description: "", categoryId: "", paymentMethod: "", installments: "1", person: "", occurredAt: today() });
    setIncomeForm({ amount: "", description: "", categoryId: "", person: "", occurredAt: today() });
  }
  // Local handler guard: no request retry, transport replacement or shared global client.
  async function runMutation(name: string, work: (isCurrent: () => boolean) => Promise<void>) {
    const scope = currentScope.current;
    const key = `${scope.key}:${name}`;
    if (scope.key !== `${selectedHousehold}:${month}` || pendingOperations.current.has(key) || loadedQuery !== queryKey || queryError) return;
    pendingOperations.current.add(key); setPendingOperationKeys([...pendingOperations.current]);
    const isCurrent = () => currentScope.current.version === scope.version;
    try { await work(isCurrent); }
    catch { if (isCurrent()) setNotice("Falha de conexão. A operação não foi confirmada; confira os registros antes de tentar novamente. Seus dados continuam preenchidos.", "error"); }
    finally {
      pendingOperations.current.delete(key); setPendingOperationKeys([...pendingOperations.current]);
      if (!isCurrent() && currentScope.current.key === scope.key) setRefreshKey(value => value + 1);
    }
  }
  const nextTemporaryId = useRef(-1);
  const payments = useMemo(() => data.payments.map(payment => [payment.key, payment.name]), [data.payments]);
  const isCardPayment = (key: string | null) => paymentIsCard(key, data.payments);
  const paymentName = (key: string | null) => key ? data.payments.find(payment => payment.key === key)?.name ?? key : "Não informado";
  const expenseCategories = useMemo(() => data.categories.filter(category => category.kind === "expense"), [data.categories]);
  const incomeCategories = useMemo(() => data.categories.filter(category => category.kind === "income"), [data.categories]);
  const visibleCategories = useMemo(() => {
    if (!data.household?.allowIncome) return expenseCategories;
    return categoryFilter === "all" ? data.categories : data.categories.filter(category => category.kind === categoryFilter);
  }, [categoryFilter, data.categories, data.household?.allowIncome, expenseCategories]);

  useEffect(() => {
    let active = true;
    void financeClient.read(month, requestedHousehold).then(({ response, payload }) => {
      if (!active) return;
      const valid = response.ok && !payload.error && payload.household && Array.isArray(payload.expenses) && Array.isArray(payload.incomes) && Array.isArray(payload.categories) && Array.isArray(payload.members) && Array.isArray(payload.payments) && Array.isArray(payload.households) && (!requestedHousehold || String(payload.household.id) === requestedHousehold);
      if (!valid || !payload.household) {
        setQueryError(payload.error ?? "Não foi possível acessar os dados agora.");
        if (response.status === 401 || response.status === 403) setAccessError({ status: response.status, message: payload.error ?? "Esta conta ainda não tem acesso a uma carteira." });
        setLoadedQuery(queryKey); return;
      }
      setQueryError(""); setAccessError(null); setData(payload);
      const recoveredScope = `${payload.household.id}:${payload.viewerKey ?? ""}`;
      if (payload.viewerKey && recoveredNotice.current !== recoveredScope) {
        recoveredNotice.current = recoveredScope;
        if ((["expense", "income"] as const).some(operation => entryIntent(String(payload.household!.id), payload.viewerKey, operation).recovered())) setNotice(ENTRY_MESSAGES.recovered, "info");
      }
      if (currentScope.current.key === `:${month}`) currentScope.current = { key: `${payload.household.id}:${month}`, version: currentScope.current.version + 1 };
      setHouseholdSelection(current => adoptLoadedHousehold(current, String(payload.household!.id)));
      const person = payload.currentMember || payload.members[0]?.name || "";
      setForm(current => ({ ...current, person: current.person || person }));
      setIncomeForm(current => ({ ...current, person: current.person || person }));
      setExpenseCategory("all"); setExpensePayment("all"); setIncomeCategory("all"); setCategoryFilter(payload.household.allowIncome ? "all" : "expense");
      if (!payload.household.allowIncome) {
        setCategoryKind("expense"); setEditingCategoryId(null); setIncomeEdit(current => ({ ...current, id: 0 }));
        setTab(current => current === "entradas" || current === "nova-entrada" ? "resumo" : current);
      }
      const reloaded = incomeReload.current;
      if (reloaded?.householdId === payload.household.id) {
        incomeReload.current = null;
        if (reloaded.allowIncome === payload.household.allowIncome) setNotice(payload.household.allowIncome ? "Entradas e saídas habilitadas. Dados financeiros atualizados." : "A família voltou ao controle somente de gastos. Dados atualizados.", "success");
        else setNotice("A configuração mudou durante a atualização. Confira as permissões atuais.", "error");
      }
      setLoadedQuery(queryKey);
    }).catch(error => {
      if (!active) return;
      if (error instanceof DOMException && error.name === "AbortError") { setRefreshKey(value => value + 1); return; }
      setQueryError("Não foi possível acessar os dados agora."); setLoadedQuery(queryKey);
    });
    return () => { active = false; };
  }, [month, requestedHousehold, refreshKey, queryKey, financeClient]);
  useEffect(() => {
    if (!expenseEdit.id && !incomeEdit.id && !memberEdit.id) return;
    const close = (event: KeyboardEvent) => { if (event.key === "Escape" && !pendingOperations.current.size && !window.matchMedia("(max-width: 800px)").matches) { setExpenseEdit(current => ({ ...current, id: 0 })); setIncomeEdit(current => ({ ...current, id: 0 })); setMemberEdit(current => ({ ...current, id: 0 })); } };
    document.addEventListener("keydown", close); return () => document.removeEventListener("keydown", close);
  }, [expenseEdit.id, incomeEdit.id, memberEdit.id]);
  const writeHeaders = { "Content-Type": "application/json", ...(selectedHousehold ? { "x-household-id": selectedHousehold } : {}) };

  const total = useMemo(() => data.expenses.reduce((sum, item) => sum + item.amountCents, 0), [data]);
  const byCategory = useMemo(() => groupExpenseCategories(data.expenses), [data]);
  const summaryCategories = useMemo(() => summaryCategoryRows(byCategory, data.expenses, data.categories), [byCategory, data.expenses, data.categories]);
  const byPayment = useMemo(() => groupTotals(data.expenses, item => paymentIsCard(item.paymentMethod, data.payments) ? "cards" : `payment:${item.paymentMethod ?? ""}`), [data]);
  const cardKeys = new Set([...data.payments.filter(payment => paymentIsCard(payment.key, data.payments)).map(payment => payment.key), ...data.expenses.filter(item => paymentIsCard(item.paymentMethod, data.payments)).map(item => item.paymentMethod!)]);
  const cardTotals = [...cardKeys].map(key => ({ name: paymentName(key), total: data.expenses.filter(item => item.paymentMethod === key).reduce((sum, item) => sum + item.amountCents, 0) }));
  const cardsTotal = cardTotals.reduce((sum, item) => sum + item.total, 0);
  const filteredExpenses = useMemo(() => data.expenses.filter(item => (expenseCategory === "all" || String(item.categoryId) === expenseCategory) && (expensePayment === "all" || item.paymentMethod === expensePayment)), [data.expenses, expenseCategory, expensePayment]);
  const filteredTotal = useMemo(() => filteredExpenses.reduce((sum, item) => sum + item.amountCents, 0), [filteredExpenses]);
  const expensePageCount = Math.max(1, Math.ceil(filteredExpenses.length / EXPENSE_PAGE_SIZE));
  const safeExpensePage = Math.min(expensePage, expensePageCount);
  const visibleFilteredExpenses = useMemo(() => filteredExpenses.slice((safeExpensePage - 1) * EXPENSE_PAGE_SIZE, safeExpensePage * EXPENSE_PAGE_SIZE), [filteredExpenses, safeExpensePage]);
  const filteredIncomes = useMemo(() => incomeCategory === "all" ? data.incomes : data.incomes.filter(item => incomeCategory === "uncategorized" ? item.categoryId === null : String(item.categoryId) === incomeCategory), [data.incomes, incomeCategory]);
  const filteredIncomeTotal = useMemo(() => filteredIncomes.reduce((sum, item) => sum + item.amountCents, 0), [filteredIncomes]);
  const incomeByCategory = useMemo(() => groupTotals(data.incomes, item => item.category ?? "Sem categoria"), [data.incomes]);
  const incomeTotal = useMemo(() => data.incomes.reduce((sum, item) => sum + item.amountCents, 0), [data.incomes]);
  const balance = incomeTotal - total;

  async function addExpense(event: React.FormEvent) {
    event.preventDefault();
    return runMutation("addExpense", async isCurrent => {
      if (savingExpense) return;
      const category = expenseCategories.find(item => String(item.id) === form.categoryId), payment = data.payments.find(item => item.key === form.paymentMethod), amountCents = parseMoneyInput(form.amount), description = normalizeDescription(form.description);
      if (!amountCents) return setNotice("Informe um valor entre R$ 0,01 e R$ 999.999.999,99, com no máximo duas casas decimais.", "error");
      if (!description) return setNotice("A descrição deve ter entre 1 e 160 caracteres.", "error");
      if (form.categoryId && !category) return setNotice("Selecione uma categoria de gasto válida.", "error");
      if (!payment) return setNotice("Selecione uma forma de pagamento válida.", "error");
      if (!data.members.some(member => member.name === form.person)) return setNotice("Selecione um integrante válido.", "error");
      if (!isValidDateInput(form.occurredAt)) return setNotice("Selecione uma data válida entre 2000 e 2200.", "error");
      const installmentCount = payment.isCard ? parseInstallments(form.installments, amountCents) : 1;
      if (!installmentCount) return setNotice("O número de parcelas deve ser um inteiro entre 1 e 60 e não pode superar o valor em centavos.", "error");
      if (!isValidDateInput(addMonths(form.occurredAt, installmentCount - 1))) return setNotice("A última parcela precisa ficar dentro do limite de dezembro de 2200.", "error");
      const baseAmount = Math.floor(amountCents / installmentCount), remainder = amountCents % installmentCount, tempBase = nextTemporaryId.current;
      nextTemporaryId.current -= installmentCount;
      const optimistic = Array.from({ length: installmentCount }, (_, index) => ({ id: tempBase - index, amountCents: baseAmount + (index < remainder ? 1 : 0), description: installmentCount > 1 ? `${description} (${index + 1}/${installmentCount})` : description, categoryId: category?.id ?? null, category: category?.name ?? null, paymentMethod: form.paymentMethod, person: form.person, occurredAt: addMonths(form.occurredAt, index), referenceMonth: null, importBatchId: null }));
      const temporaryIds = new Set(optimistic.map(item => item.id));
      setSavingExpense(true);
      setData(current => ({ ...current, expenses: [...current.expenses, ...optimistic.filter(item => item.occurredAt.startsWith(month))] }));
      setMobileStatementType("expense");
      setTab("gastos"); setNotice("Salvando gasto…", "info");
      // One idempotency key per intent (family + person): retries, double clicks and lost responses never duplicate.
      const intent = entryIntent(selectedHousehold, data.viewerKey, "expense"), attempt = intent.begin();
      try {
        const outcome = await sendEntry<{ error?: string; code?: string; replayed?: boolean; installments?: number; expenses?: Expense[];affectedMonths?:string[] }>(() => financeClient.write("/api/finance", { method: "POST", headers: writeHeaders, body: JSON.stringify({ type: "expense", ...form, idempotencyKey: attempt.key }) }));
        intent.settle(attempt.key, outcome, attempt.wasUncertain);
        const dropTemporary = () => setData(current => ({ ...current, expenses: current.expenses.filter(item => !temporaryIds.has(item.id)) }));
        const saved = outcome.kind === "created" || outcome.kind === "replayed" ? outcome.body : null;
        if (saved && Array.isArray(saved.expenses) && saved.expenses.length) verifyCommittedMonths(saved.affectedMonths);
        if (!isCurrent()) return;
        // The original entry exists: invalidate cached reads so the Extrato shows it, without forcing a reload of this view.
        if (outcome.kind === "conflict") { dropTemporary(); financeClient.invalidate(); statementClient.invalidate(); return setNotice(outcome.message, "error"); }
        if (outcome.kind !== "created" && outcome.kind !== "replayed") { dropTemporary(); return setNotice(outcome.message || "Não foi possível salvar.", "error"); }
        const created = Array.isArray(saved?.expenses) ? saved.expenses : [];
        // Replay of an operation whose entries were deleted afterwards: never show them as active again.
        if (!created.length) { dropTemporary(); return setNotice(outcome.kind === "replayed" ? "Este gasto já tinha sido registrado e depois excluído. Nada foi gravado novamente." : "O servidor não confirmou o resultado. Confira o Extrato.", outcome.kind === "replayed" ? "info" : "error"); }
        const createdIds = new Set(created.map(item => item.id));
        setData(current => ({ ...current, expenses: [...current.expenses.filter(item => !temporaryIds.has(item.id) && !createdIds.has(item.id)), ...created.filter(item => expenseInMonth(item, month))].sort((a,b) => expenseDateKey(a).localeCompare(expenseDateKey(b)) || a.id - b.id) }));
        setForm({ ...form, amount: "", description: "", installments: "1", occurredAt: today() });
        const count = saved?.installments ?? created.length;
        setNotice(outcome.kind === "replayed" ? "Gasto confirmado. O envio repetido foi reconhecido e nada foi duplicado." : count > 1 ? `${count} parcelas lançadas nos próximos meses.` : "Gasto salvo com sucesso.", "success");
      } finally { setSavingExpense(false); }
    });
  }

  async function addCategory(event: React.FormEvent) {
    event.preventDefault();
    return runMutation("addCategory", async isCurrent => {
      const name = normalizeCategoryName(categoryName);
      if (!name) return setNotice("A categoria deve conter letras e ter no máximo 60 caracteres.", "error");
      setNotice("Criando categoria…", "info");
      const response = await financeClient.write("/api/finance", { method: "POST", headers: writeHeaders, body: JSON.stringify({ type: "category", name, kind: categoryKind }) });
      const result = await response.json() as { error?: string; category?: Category };
      if (!isCurrent()) return;
      if (!response.ok || !result.category) return setNotice(result.error ?? "Não foi possível criar.", "error");
      if (result.category) setData(current => ({ ...current, categories: [...current.categories, result.category!].sort((a,b) => a.name.localeCompare(b.name)) }));
      setCategoryName(""); setNotice(`Categoria de ${categoryKind === "income" ? "entrada" : "gasto"} criada.`, "success");
    });
  }

  async function addExpenseCategory(event: React.SyntheticEvent) {
    event.preventDefault();
    return runMutation("addExpenseCategory", async isCurrent => {
      const name = normalizeCategoryName(expenseCategoryName);
      if (!name) return setNotice("A categoria deve conter letras e ter no máximo 60 caracteres.", "error");
      setNotice("Criando categoria…", "info");
      const response = await financeClient.write("/api/finance", { method: "POST", headers: writeHeaders, body: JSON.stringify({ type: "category", name, kind: "expense" }) });
      const result = await response.json() as { error?: string; category?: Category };
      if (!isCurrent()) return;
      if (!response.ok || !result.category) return setNotice(result.error ?? "Não foi possível criar a categoria.", "error");
      setData(current => ({ ...current, categories: [...current.categories, result.category!].sort((a,b) => a.name.localeCompare(b.name)) }));
      setForm(current => ({ ...current, categoryId: String(result.category!.id) }));
      setExpenseCategoryName(""); setShowExpenseCategoryForm(false); setNotice("Categoria de gasto criada e selecionada.", "success");
    });
  }

  async function addIncomeCategory(event: React.SyntheticEvent) {
    event.preventDefault();
    return runMutation("addIncomeCategory", async isCurrent => {
      const name = normalizeCategoryName(incomeCategoryName);
      if (!name) return setNotice("A categoria deve conter letras e ter no máximo 60 caracteres.", "error");
      setNotice("Criando categoria…", "info");
      const response = await financeClient.write("/api/finance", { method: "POST", headers: writeHeaders, body: JSON.stringify({ type: "category", name, kind: "income" }) });
      const result = await response.json() as { error?: string; category?: Category };
      if (!isCurrent()) return;
      if (!response.ok || !result.category) return setNotice(result.error ?? "Não foi possível criar a categoria.", "error");
      setData(current => ({ ...current, categories: [...current.categories, result.category!].sort((a,b) => a.name.localeCompare(b.name)) }));
      setIncomeForm(current => ({ ...current, categoryId: String(result.category!.id) }));
      setIncomeCategoryName(""); setShowIncomeCategoryForm(false); setNotice("Categoria de entrada criada e selecionada.", "success");
    });
  }

  function removeExpense(id: number) {
    const expense = data.expenses.find(item => item.id === id) ?? statementClient.find(selectedHousehold,"expense",id,data);
    if (!expense || id < 1) return;
    setExpenseDeleteError("");
    setExpenseToDelete(expense);
  }

  async function confirmExpenseDeletion() {
    return runMutation("confirmExpenseDeletion", async isCurrent => {
      if (!expenseToDelete || deletingExpense) return;
      const id = expenseToDelete.id;
      setDeletingExpense(true);
      setExpenseDeleteError("");
      try {
        const response = await financeClient.write(`/api/finance?type=expense&id=${id}`, { method: "DELETE", headers: selectedHousehold ? { "x-household-id": selectedHousehold } : {} });
        const result = await response.json() as { error?: string; deletedIds?: number[];affectedMonths?:string[] };
        if(response.ok&&!result.error)verifyCommittedMonths(result.affectedMonths);
      if (!isCurrent()) return;
        if (!response.ok) return setExpenseDeleteError(result.error ?? "Não foi possível apagar o gasto.");
        const deletedIds = new Set(result.deletedIds ?? [id]);
        setData(current => ({ ...current, expenses: current.expenses.filter(item => !deletedIds.has(item.id)) }));
        setNotice(deletedIds.size > 1 ? `Compra apagada com todas as ${deletedIds.size} parcelas restantes.` : "Gasto apagado.", "success");
        setExpenseToDelete(null);
      } catch { if (!isCurrent()) return; setExpenseDeleteError("Não foi possível apagar o gasto. Tente novamente."); }
      finally { setDeletingExpense(false); }
    });
  }

  async function editCategory(event: React.FormEvent) {
    event.preventDefault();
    return runMutation("editCategory", async isCurrent => {
      if (editingCategoryId === null) return;
      const name = normalizeCategoryName(editingCategoryName);
      if (!name) return setNotice("A categoria deve conter letras e ter no máximo 60 caracteres.", "error");
      setNotice("Salvando categoria…", "info");
      const response = await financeClient.write("/api/finance", { method: "PATCH", headers: writeHeaders, body: JSON.stringify({ type: "category", id: editingCategoryId, name, kind: editingCategoryKind }) });
      const result = await response.json() as { error?: string };
      if (!isCurrent()) return;
      if (!response.ok) return setNotice(result.error ?? "Não foi possível editar a categoria.", "error");
      setData(current => ({ ...current, categories: current.categories.map(item => item.id === editingCategoryId ? { ...item, name, kind: editingCategoryKind } : item), expenses: current.expenses.map(item => item.categoryId === editingCategoryId ? { ...item, category: name } : item), incomes: current.incomes.map(item => item.categoryId === editingCategoryId ? { ...item, category: name } : item) }));
      setEditingCategoryId(null); setEditingCategoryName(""); setNotice("Categoria atualizada.", "success");
    });
  }

  async function writeMobileCatalog(entry: CatalogDraft, method: "POST" | "PATCH" | "DELETE"): Promise<string | null> {
    let message: string | null = "A operação não foi confirmada. Confira a família e tente novamente.";
    await runMutation("mobileCatalog", async isCurrent => {
      setNoticeState(null);
      try {
        const response = await financeClient.write(method === "DELETE" ? `/api/finance?type=${entry.type}&id=${entry.id}` : "/api/finance", { method, headers: writeHeaders, ...(method === "DELETE" ? {} : { body: JSON.stringify(entry) }) });
        const result = await response.json() as {error?: string; category?: Category; payment?: Payment};
        if (!isCurrent()) return;
        if (!response.ok || result.error) { message = result.error ?? "Não foi possível concluir a operação."; return; }
        if (entry.type === "category") {
          const saved = result.category;
          if (method !== "DELETE" && !saved) { message = "A categoria não foi confirmada pelo servidor."; return; }
          setData(current => ({ ...current, categories: (method === "DELETE" ? current.categories.filter(item => item.id !== entry.id) : [...current.categories.filter(item => item.id !== saved!.id),saved!]).sort((a,b)=>a.name.localeCompare(b.name)), expenses: saved ? current.expenses.map(item=>item.categoryId === saved.id ? {...item,category:saved.name}:item) : current.expenses, incomes: saved ? current.incomes.map(item=>item.categoryId === saved.id ? {...item,category:saved.name}:item) : current.incomes }));
        } else {
          const saved = result.payment;
          if (method !== "DELETE" && !saved) { message = "O método não foi confirmado pelo servidor."; return; }
          setData(current=>({...current,payments:(method === "DELETE" ? current.payments.filter(item=>item.id !== entry.id):[...current.payments.filter(item=>item.id !== saved!.id),saved!]).sort((a,b)=>a.name.localeCompare(b.name))}));
        }
        message = null; setNotice(entry.type === "category" ? (method === "DELETE" ? "Categoria excluída." : "Categoria salva.") : (method === "DELETE" ? "Método excluído." : "Método salvo."), "success");
      } catch { if (isCurrent()) message = "Falha de conexão. Confira os registros antes de tentar novamente; seus dados continuam preenchidos."; }
    });
    return message;
  }

  function removeCategory(id: number) {
    const category = data.categories.find(item => item.id === id);
    if (!category) return;
    setCategoryDeleteError("");
    setCategoryToDelete(category);
  }

  async function confirmCategoryDeletion() {
    return runMutation("confirmCategoryDeletion", async isCurrent => {
      if (!categoryToDelete || deletingCategory) return;
      const id = categoryToDelete.id;
      setDeletingCategory(true);
      setCategoryDeleteError("");
      try {
        const response = await financeClient.write(`/api/finance?type=category&id=${id}`, { method: "DELETE", headers: selectedHousehold ? { "x-household-id": selectedHousehold } : {} });
        const result = await response.json() as { error?: string };
      if (!isCurrent()) return;
        if (!response.ok) return setCategoryDeleteError(result.error ?? "Não foi possível excluir a categoria.");
        setData(current => ({ ...current, categories: current.categories.filter(item => item.id !== id) }));
        setCategoryToDelete(null); setNotice("Categoria excluída.", "success");
      } catch { if (!isCurrent()) return; setCategoryDeleteError("Não foi possível excluir a categoria. Tente novamente."); }
      finally { setDeletingCategory(false); }
    });
  }

  async function addPayment(event: React.SyntheticEvent) {
    event.preventDefault();
    return runMutation("addPayment", async isCurrent => {
      const name = normalizePaymentName(paymentForm.name);
      if (!name) return setNotice("A forma de pagamento deve conter letras e ter no máximo 60 caracteres.", "error");
      setNotice("Criando forma de pagamento…", "info");
      const response = await financeClient.write("/api/finance", { method: "POST", headers: writeHeaders, body: JSON.stringify({ type: "payment", name, isCard: paymentForm.isCard }) });
      const result = await response.json() as { error?: string; payment?: Payment };
      if (!isCurrent()) return;
      if (!response.ok || !result.payment) return setNotice(result.error ?? "Não foi possível criar a forma de pagamento.", "error");
      if (result.payment) { setData(current => ({ ...current, payments: [...current.payments, result.payment!].sort((a,b) => a.name.localeCompare(b.name)) })); setForm(current => ({ ...current, paymentMethod: result.payment!.key })); }
      setPaymentForm({ name: "", isCard: false }); setShowPaymentForm(false); setNotice("Forma de pagamento criada e selecionada.", "success");
    });
  }

  async function createHousehold(event: React.FormEvent) {
    event.preventDefault();
    return runMutation("createHousehold", async isCurrent => {
      const name = normalizeName(adminForm.name), memberValidation = validateMembers(adminForm.members);
      if (!name) return setNotice("O nome da família deve conter letras e ter no máximo 80 caracteres.", "error");
      if (!memberValidation.ok) return setNotice(memberValidation.error, "error");
      setNotice("Criando família…", "info");
      const response = await financeClient.write("/api/admin/households", { method: "POST", headers: writeHeaders, body: JSON.stringify({ name, members: memberValidation.members, allowIncome: adminForm.allowIncome }) });
      const result = await response.json() as { error?: string; household?: Household };
      if (!isCurrent()) return;
      if (!response.ok || !result.household) return setNotice(result.error ?? "Não foi possível criar a família.", "error");
      setData(current => ({ ...current, households: [...current.households, result.household!].sort((a,b)=>a.name.localeCompare(b.name)) }));
      setAdminForm({ name: "", allowIncome: false, members: [{ name: "", email: "" }] });
      changeScope(`${result.household.id}:${month}`); setNotice(`Carteira “${result.household.name}” criada com sucesso.`, "success"); setHouseholdSelection(current => chooseHousehold(current, String(result.household!.id))); setTab("resumo");
    });
  }

  async function addIncome(event: React.FormEvent) {
    event.preventDefault();
    return runMutation("addIncome", async isCurrent => {
      if (savingIncome) return;
      const amountCents = parseMoneyInput(incomeForm.amount), description = normalizeDescription(incomeForm.description), category = incomeCategories.find(item => String(item.id) === incomeForm.categoryId);
      if (!amountCents) return setNotice("Informe um valor entre R$ 0,01 e R$ 999.999.999,99, com no máximo duas casas decimais.", "error");
      if (!description) return setNotice("A descrição deve ter entre 1 e 160 caracteres.", "error");
      if (!category) return setNotice("Selecione uma categoria de entrada válida.", "error");
      if (!data.members.some(member => member.name === incomeForm.person)) return setNotice("Selecione um integrante válido.", "error");
      if (!isValidDateInput(incomeForm.occurredAt)) return setNotice("Selecione uma data válida entre 2000 e 2200.", "error");
      const temporary: Income = { id: nextTemporaryId.current--, amountCents, description, categoryId: category.id, category: category.name, person: incomeForm.person, occurredAt: incomeForm.occurredAt };
      setSavingIncome(true);
      if (temporary.occurredAt.startsWith(month)) setData(current => ({ ...current, incomes: [...current.incomes, temporary] }));
      setNotice("Salvando entrada…", "info");
      const intent = entryIntent(selectedHousehold, data.viewerKey, "income"), attempt = intent.begin();
      try {
        const outcome = await sendEntry<{ error?: string; code?: string; replayed?: boolean; income?: Income | null }>(() => financeClient.write("/api/finance", { method: "POST", headers: writeHeaders, body: JSON.stringify({ type: "income", ...incomeForm, idempotencyKey: attempt.key }) }));
        intent.settle(attempt.key, outcome, attempt.wasUncertain);
        if (!isCurrent()) return;
        const dropTemporary = () => setData(current => ({ ...current, incomes: current.incomes.filter(item => item.id !== temporary.id) }));
        // The original entry exists: invalidate cached reads so the Extrato shows it, without forcing a reload of this view.
        if (outcome.kind === "conflict") { dropTemporary(); financeClient.invalidate(); statementClient.invalidate(); return setNotice(outcome.message, "error"); }
        if (outcome.kind !== "created" && outcome.kind !== "replayed") { dropTemporary(); return setNotice(outcome.message || "Não foi possível salvar a entrada.", "error"); }
        const income = outcome.body.income;
        if (!income) { dropTemporary(); return setNotice(outcome.kind === "replayed" ? "Esta entrada já tinha sido registrada e depois excluída. Nada foi gravado novamente." : "O servidor não confirmou o resultado. Confira o Extrato.", outcome.kind === "replayed" ? "info" : "error"); }
        setData(current => ({ ...current, incomes: [...current.incomes.filter(item => item.id !== temporary.id && item.id !== income.id), ...(income.occurredAt.startsWith(month) ? [income] : [])] }));
        setIncomeForm(current => ({ ...current, amount: "", description: "", occurredAt: today() }));
        setNotice(outcome.kind === "replayed" ? "Entrada confirmada. O envio repetido foi reconhecido e nada foi duplicado." : "Entrada salva com sucesso.", "success");
      } finally { setSavingIncome(false); }
    });
  }

  async function removeIncome(id: number) {
    return runMutation("removeIncome", async isCurrent => {
      if (!await confirmAction("Deseja realmente apagar esta entrada?", true)) return;
      if (!isCurrent()) return;
      const index = data.incomes.findIndex(item => item.id === id), removed = data.incomes[index] ?? statementClient.find(selectedHousehold,"income",id,data);
      if (!removed) return;
      const restore = () => setData(current => {
        if(index<0)return {...current};
        if (current.incomes.some(item => item.id === id)) return current;
        const incomes = [...current.incomes]; incomes.splice(Math.min(index, incomes.length), 0, removed);
        return { ...current, incomes };
      });
      if(index>=0)setData(current => ({ ...current, incomes: current.incomes.filter(item => item.id !== id) }));
      setNotice("Apagando entrada…", "info");
      try {
        const response = await financeClient.write(`/api/finance?type=income&id=${id}`, { method: "DELETE", headers: selectedHousehold ? { "x-household-id": selectedHousehold } : {} });
        const result = await response.json() as { error?: string };
        if (!isCurrent()) return;
        if (!response.ok || result.error) { restore(); setNotice(result.error ?? "Não foi possível apagar a entrada.", "error"); return; }
        setData(current=>({...current}));
        setNotice("Entrada apagada.", "success");
      } catch {
        if (!isCurrent()) return;
        restore(); setNotice("Falha de conexão. A exclusão não foi confirmada; a entrada foi restaurada na tela. Confira os registros antes de tentar novamente.", "error");
      }
    });
  }

  async function setHouseholdIncome(householdId: number, allowIncome: boolean) {
    return runMutation("setHouseholdIncome", async isCurrent => {
      try {
        const response = await financeClient.write("/api/admin/households", { method: "PATCH", headers: writeHeaders, body: JSON.stringify({ householdId, allowIncome }) });
        const result = await response.json() as { error?: string; household?: Household };
        if (!isCurrent()) return;
        if (!response.ok || !result.household || result.error) return setNotice(result.error ?? "Não foi possível alterar a configuração.", "error");
        if (data.household?.id === householdId) {
          incomeReload.current = { householdId, allowIncome };
          setNotice("Configuração salva. Atualizando os dados financeiros…", "info");
          setRefreshKey(value => value + 1);
        } else {
          setData(current => ({ ...current, households: current.households.map(item => item.id === householdId ? result.household! : item) }));
          setNotice("Configuração da família atualizada.", "success");
        }
      } catch {
        if (!isCurrent()) return;
        setNotice("A configuração não foi confirmada. Recarregando os dados para verificar o estado atual.", "error");
        setRefreshKey(value => value + 1);
      }
    });
  }

  const startExpenseEdit=useCallback((expense: Expense) => {
    setNoticeState(null);
    setExpenseEdit({ id: expense.id, amount: (expense.amountCents / 100).toFixed(2).replace(".", ","), description: expense.description ?? "", categoryId: expense.categoryId ? String(expense.categoryId) : "", paymentMethod: expense.paymentMethod ?? "", person: expense.person ?? "", occurredAt: expense.occurredAt ?? "", referenceMonth: expense.referenceMonth ?? expense.occurredAt?.slice(0,7) ?? month, imported: Boolean(expense.importBatchId) });
  },[month]);

  async function updateExpense(event: React.FormEvent) {
    event.preventDefault();
    return runMutation("updateExpense", async isCurrent => {
      const amountCents = parseMoneyInput(expenseEdit.amount), description = expenseEdit.imported ? normalizeImportedDescription(expenseEdit.description) : normalizeDescription(expenseEdit.description);
      if (expenseEdit.imported && expenseEdit.description.trim() && !description) return setNotice("A descrição deve ter no máximo 160 caracteres e não conter caracteres de controle.", "error");
      if (!amountCents) return setNotice("Informe um valor entre R$ 0,01 e R$ 999.999.999,99, com no máximo duas casas decimais.", "error");
      if (!expenseEdit.imported && !description) return setNotice("A descrição deve ter entre 1 e 160 caracteres.", "error");
      if (expenseEdit.categoryId && !expenseCategories.some(category => String(category.id) === expenseEdit.categoryId)) return setNotice("Selecione uma categoria de gasto válida.", "error");
      if (!expenseEdit.imported && !data.payments.some(payment => payment.key === expenseEdit.paymentMethod)) return setNotice("Selecione uma forma de pagamento válida.", "error");
      if (!expenseEdit.imported && !data.members.some(member => member.name === expenseEdit.person)) return setNotice("Selecione um integrante válido.", "error");
      if (expenseEdit.occurredAt && !isValidDateInput(expenseEdit.occurredAt)) return setNotice("Selecione uma data válida entre 2000 e 2200.", "error");
      if (!expenseEdit.imported && !expenseEdit.occurredAt) return setNotice("Selecione uma data válida entre 2000 e 2200.", "error");
      if (expenseEdit.imported && !isValidMonthInput(expenseEdit.referenceMonth)) return setNotice("Selecione um mês de destino válido.", "error");
      setNotice("Salvando gasto…", "info");
      const response = await financeClient.write("/api/finance", { method: "PATCH", headers: writeHeaders, body: JSON.stringify({ type: "expense", ...expenseEdit, description: description ?? "" }) });
      const result = await response.json() as { error?: string; expense?: Expense;affectedMonths?:string[] };
      if(response.ok&&result.expense)verifyCommittedMonths(result.affectedMonths);
      if (!isCurrent()) return;
      if (!response.ok || !result.expense) return setNotice(result.error ?? "Não foi possível editar o gasto.", "error");
      setData(current => ({ ...current, expenses: mergeSavedExpense(current.expenses,result.expense!,month) }));
      setExpenseEdit(current => ({ ...current, id: 0 })); setNotice("Gasto atualizado em todo o sistema.", "success");
    });
  }

  const startIncomeEdit=useCallback((income: Income) => {
    setNoticeState(null);
    setIncomeEdit({ id: income.id, amount: (income.amountCents / 100).toFixed(2).replace(".", ","), description: income.description, categoryId: income.categoryId ? String(income.categoryId) : "", person: income.person, occurredAt: income.occurredAt });
  },[]);

  async function updateIncome(event: React.FormEvent) {
    event.preventDefault();
    return runMutation("updateIncome", async isCurrent => {
      const amountCents = parseMoneyInput(incomeEdit.amount), description = normalizeDescription(incomeEdit.description);
      if (!amountCents) return setNotice("Informe um valor entre R$ 0,01 e R$ 999.999.999,99, com no máximo duas casas decimais.", "error");
      if (!description) return setNotice("A descrição deve ter entre 1 e 160 caracteres.", "error");
      if (!incomeCategories.some(category => String(category.id) === incomeEdit.categoryId)) return setNotice("Selecione uma categoria de entrada válida.", "error");
      if (!data.members.some(member => member.name === incomeEdit.person)) return setNotice("Selecione um integrante válido.", "error");
      if (!isValidDateInput(incomeEdit.occurredAt)) return setNotice("Selecione uma data válida entre 2000 e 2200.", "error");
      setNotice("Salvando entrada…", "info");
      const response = await financeClient.write("/api/finance", { method: "PATCH", headers: writeHeaders, body: JSON.stringify({ type: "income", ...incomeEdit }) });
      const result = await response.json() as { error?: string; income?: Income };
      if (!isCurrent()) return;
      if (!response.ok || !result.income) return setNotice(result.error ?? "Não foi possível editar a entrada.", "error");
      setData(current => ({ ...current, incomes: mergeSavedIncome(current.incomes,result.income!,month) }));
      setIncomeEdit(current => ({ ...current, id: 0 })); setNotice("Entrada atualizada em todo o sistema.", "success");
    });
  }

  async function saveMember(event: React.FormEvent) {
    event.preventDefault();
    return runMutation("saveMember", async isCurrent => {
      const name = normalizeName(memberForm.name), email = normalizeEmail(memberForm.email);
      if (!name) return setNotice("O nome do integrante deve conter letras e ter no máximo 80 caracteres.", "error");
      if (!email) return setNotice("Informe um email válido com no máximo 254 caracteres.", "error");
      if (data.members.length >= MAX_MEMBERS) return setNotice(`Uma família pode ter no máximo ${MAX_MEMBERS} integrantes.`, "error");
      setNotice("Adicionando integrante…", "info");
      const response = await financeClient.write("/api/admin/households", { method: "POST", headers: writeHeaders, body: JSON.stringify({ type: "member", name, email }) });
      const result = await response.json() as { error?: string; member?: Member };
      if (!isCurrent()) return;
      if (!response.ok || !result.member) return setNotice(result.error ?? "Não foi possível salvar o integrante.", "error");
      setData(current => ({ ...current, members: [...current.members, result.member!].sort((a,b)=>a.name.localeCompare(b.name)) }));
      setMemberForm({ name: "", email: "" }); setNotice("Integrante adicionado à carteira.", "success");
    });
  }

  async function updateMember(event: React.FormEvent) {
    event.preventDefault();
    return runMutation("updateMember", async isCurrent => {
      const name = normalizeName(memberEdit.name), email = normalizeEmail(memberEdit.email);
      if (!name) return setNotice("O nome do integrante deve conter letras e ter no máximo 80 caracteres.", "error");
      if (!email) return setNotice("Informe um email válido com no máximo 254 caracteres.", "error");
      setNotice("Salvando integrante…", "info");
      const response = await financeClient.write("/api/admin/households", { method: "PATCH", headers: writeHeaders, body: JSON.stringify({ type: "member", ...memberEdit, name, email }) });
      const result = await response.json() as { error?: string; member?: Member };
      if (!isCurrent()) return;
      if (!response.ok || !result.member) return setNotice(result.error ?? "Não foi possível atualizar o integrante.", "error");
      setData(current => ({ ...current, members: current.members.map(item => item.id === result.member!.id ? result.member! : item).sort((a,b)=>a.name.localeCompare(b.name)) }));
      setMemberEdit({ id: 0, name: "", email: "" }); setNotice("Integrante atualizado.", "success");
    });
  }

  async function removeMember(member: Member) {
    return runMutation("removeMember", async isCurrent => {
      if (!await confirmAction(`Remover ${member.name} desta carteira? O histórico de lançamentos será mantido.`)) return;
      if (!isCurrent()) return;
      setNotice("Removendo integrante…", "info");
      const response = await financeClient.write(`/api/admin/households?type=member&id=${member.id}`, { method: "DELETE", headers: selectedHousehold ? { "x-household-id": selectedHousehold } : {} });
      const result = await response.json() as { error?: string };
      if (!isCurrent()) return;
      if (!response.ok) return setNotice(result.error ?? "Não foi possível remover o integrante.", "error");
      setData(current => ({ ...current, members: current.members.filter(item => item.id !== member.id) }));
      if (memberEdit.id === member.id) setMemberEdit({ id: 0, name: "", email: "" });
      setNotice("Integrante removido da carteira.", "success");
    });
  }

  function updateAdminMember(index:number, field:"name"|"email", value:string) {
    setAdminForm(current => ({ ...current, members: current.members.map((member, memberIndex) => memberIndex === index ? { ...member, [field]: value } : member) }));
  }

  function applyMonth() {
    if (!isValidMonthInput(monthDraft)) return setNotice("Selecione um mês válido entre 2000 e 2200.", "error");
    changeScope(`${selectedHousehold}:${monthDraft}`); setMonth(monthDraft); setShowMonthPicker(false);
  }

  const mobileRoute:MobileRoute={tab,family:requestedHousehold||selectedHousehold,month,allowIncome:data.household?.allowIncome,type:mobileStatementType,menu:mobileMenu,importing:showImport,monthPicker:showMonthPicker,report:reportStatementLink,
    edit:historyPending?historyPending.edit:expenseEdit.id?{kind:"expense",id:expenseEdit.id}:incomeEdit.id?{kind:"income",id:incomeEdit.id}:memberEdit.id?{kind:"member",id:memberEdit.id}:null,
    deletion:historyPending?historyPending.deletion:expenseToDelete?{kind:"expense",id:expenseToDelete.id}:categoryToDelete?{kind:"category",id:categoryToDelete.id}:null};
  const restoreMobileRoute=(target:MobileRoute)=>{
    if(target.family!==(requestedHousehold||selectedHousehold)||!isValidMonthInput(target.month))return;
    // Pop restores synchronously; pause before its first RAF, not after the report remounts.
    if(target.tab==="relatorio")reportHistory?.setReady(false);
    if(target.tab==="gastos"||target.tab==="entradas"){reportHistory?.setReady(false);setStatementReadiness(null);setStatementNavigation(value=>value+1);}
    if(target.month!==month){changeScope(`${target.family}:${target.month}`);setMonth(target.month);}
    const income=Boolean(data.household?.allowIncome);
    setTab(target.tab==="entradas"?"gastos":target.tab==="nova-entrada"&&!income?"novo":target.tab==="admin"&&!data.isAdmin?"resumo":target.tab);
    setMonthDraft(target.month);setShowMonthPicker(target.monthPicker);setMobileMenu(target.menu);setShowImport(target.importing);
    setMobileStatementType(!income?"expense":target.tab==="entradas"?"income":target.type);
    setReportStatementLink(target.report?.householdId===target.family&&(income||target.report.type!=="income")?target.report:null);
    setExpenseEdit(current=>({...current,id:0}));setIncomeEdit(current=>({...current,id:0}));setMemberEdit(current=>({...current,id:0}));setExpenseToDelete(null);setCategoryToDelete(null);
    setHistoryPending(target.edit||target.deletion?target:null);
  };
  const mobileHistory=useMobileHistoryBridge(mobileRoute,restoreMobileRoute,loadedQuery===queryKey&&!historyPending&&!queryError&&((tab!=="gastos"&&tab!=="entradas")||showImport||(statementReadiness?.ready===true&&statementReadiness.revision===data))&&(tab!=="relatorio"||(reportReadiness?.key===`${selectedHousehold}:${month}:${reportMonths}`&&reportReadiness.revision===data)),()=>new Promise<boolean>(resolve=>setNavigationPrompt(()=>resolve)));
  useMobileNavigationGuard({dirty:false,busy:pendingOperationKeys.length>0||loadedQuery!==queryKey});
  useEffect(()=>{
    if(!navigationPrompt)return;
    const media=window.matchMedia("(max-width: 800px)");
    const close=()=>{if(!media.matches){navigationPrompt(false);setNavigationPrompt(null);}};
    media.addEventListener("change",close);return()=>media.removeEventListener("change",close);
  },[navigationPrompt]);
  useEffect(()=>{
    if(!historyPending||loadedQuery!==queryKey||queryError||historyPending.month!==month||historyPending.family!==selectedHousehold||data.household?.id!==Number(selectedHousehold))return;
    if((historyPending.tab==="gastos"||historyPending.tab==="entradas")&&(!statementReadiness?.ready||statementReadiness.revision!==data))return;
    const frame=requestAnimationFrame(()=>{
    const edit=historyPending.edit;
    if(edit?.kind==="expense"){const record=data.expenses.find(record=>record.id===edit.id)??statementClient.find(selectedHousehold,"expense",edit.id,data);if(record)startExpenseEdit(record);}
    if(edit?.kind==="income"&&data.household?.allowIncome){const record=data.incomes.find(record=>record.id===edit.id)??statementClient.find(selectedHousehold,"income",edit.id,data);if(record)startIncomeEdit(record);}
    if(edit?.kind==="member"&&data.isAdmin){const record=data.members.find(record=>record.id===edit.id);if(record)setMemberEdit({id:record.id,name:record.name,email:record.email??""});}
    const deletion=historyPending.deletion;
    if(deletion?.kind==="expense")setExpenseToDelete(data.expenses.find(record=>record.id===deletion.id)??statementClient.find(selectedHousehold,"expense",deletion.id,data));
    if(deletion?.kind==="category")setCategoryToDelete(data.categories.find(record=>record.id===deletion.id)??null);
    setHistoryPending(null);
    });
    return()=>cancelAnimationFrame(frame);
  },[historyPending,loadedQuery,queryKey,queryError,month,selectedHousehold,data,startExpenseEdit,startIncomeEdit,statementReadiness,statementClient]);

  if (accessError) return <main className="access-page"><section className="access-card"><span className="access-code">{accessError.status}</span><div className="access-mark"><BrandMark size={48}/></div><p>FINANÇAS DA FAMÍLIA</p><h1>{accessError.status === 401 ? "Login necessário" : "Acesso não autorizado"}</h1><p>{accessError.message}</p><small>Peça ao administrador para cadastrar nesta carteira o e-mail da conta usada para entrar.</small><button className="primary" type="button" onClick={()=>window.location.reload()}>Tentar novamente</button></section></main>;

  const monthLabelRaw = new Date(`${month}-02T12:00:00`).toLocaleDateString("pt-BR", { month: "long", year: "numeric" });
  const monthLabel = monthLabelRaw.charAt(0).toUpperCase() + monthLabelRaw.slice(1);
  const incomeAvailable = loadedQuery === queryKey && !queryError && !isPending("setHouseholdIncome") && Boolean(data.household?.allowIncome);
  const navigationItems: NavigationItem[] = desktopNavigationItems(incomeAvailable);
  const mobilePrimaryItems = mobileNavigationItems;
  const navigateMobile=(action:()=>void,views?:Record<string,unknown>)=>{if(mobileHistory?.active)void mobileHistory.navigate(action,views);else action();};
  const commitTab = (id:string) => { if ((id === "entradas" || id === "nova-entrada") && !incomeAvailable) return; if(id !== "gastos"){setReportStatementLink(null);if(mobileHistory?.active)setShowImport(false);} setMobileMenu(null); setTab(id); window.scrollTo({ top: 0, behavior: mobileHistory?.active?"instant":"smooth" }); };
  const openTab = (id:string) => {if(mobileHistory?.active&&id===tab&&!mobileMenu&&!showImport){window.scrollTo({top:0,behavior:"instant"});return;}navigateMobile(()=>commitTab(id));};
  const backMobile=(fallback:()=>void)=>{if(mobileHistory?.active)mobileHistory.back(fallback);else fallback();};
  const openImport=()=>navigateMobile(()=>{setMobileStatementType("expense");commitTab("gastos");setShowImport(true);});
  const openMobileMonth=()=>navigateMobile(()=>{setMonthDraft(month);setShowMonthPicker(true);});
  const editMobileExpense=(record:Expense)=>navigateMobile(()=>startExpenseEdit(record));
  const editMobileIncome=(record:Income)=>navigateMobile(()=>startIncomeEdit(record));
  const selectMobileHousehold=(id:string)=>navigateMobile(()=>{setHistoryPending(null);selectHousehold(id);});
  const openStatement = (type: StatementType) => navigateMobile(()=>{setReportStatementLink(null);setMobileStatementType(type);setShowImport(false);commitTab("gastos");},{statement:initialStatementContext()});
  const openSummaryDestination = (id: string) => { if (id === "gastos" || id === "entradas") return openStatement(id === "entradas" ? "income" : "expense"); openTab(id); };
  const openReportCategory = (target:ReportCategoryTarget,origin:"relatorio"|"resumo"="relatorio") => {
    if(loadedQuery!==queryKey || queryError || String(data.household?.id)!==selectedHousehold)return;
    const filters=statementFiltersForReportCategory(target,incomeAvailable);
    if(!filters)return;
    const from=target.period?.startMonth??month,to=target.period?.endMonth??month;
    if(!isValidMonthInput(from)||!isValidMonthInput(to)||from>to)return;
    navigateMobile(()=>{setReportStatementLink({householdId:selectedHousehold,month,from,to,category:filters.category,type:filters.type,origin});setMobileStatementType(filters.type);setShowImport(false);commitTab("gastos");},{statement:initialStatementContext(filters.category,from===to?{mode:"month",month:from}:{mode:"range",from,to},filters.type)});
  };
  const openSummaryCategory = (categoryId:number|null) => openReportCategory({categoryId,kind:"expense",period:{startMonth:month,endMonth:month,months:1}},"resumo");
  /** Voltar from a filtered Extrato: back to the Relatório or Resumo that opened it, same family and month (report period kept). */
  const returnToReport = () => {
    if(!reportStatementLink || reportStatementLink.householdId!==selectedHousehold)return;
    const origin=reportStatementLink.origin??"relatorio";
    if(mobileHistory?.active){mobileHistory.backTo(route=>route.tab===origin&&route.month===reportStatementLink.month,()=>commitTab(origin));return;}
    if(month!==reportStatementLink.month){changeScope(`${selectedHousehold}:${reportStatementLink.month}`);setMonth(reportStatementLink.month);}
    openTab(origin);
  };
  const openMobileTab = (id:string) => {
    if (id === "gastos") {if(showImport)return navigateMobile(()=>{setShowImport(false);commitTab("gastos");});return openTab("gastos");}
    if (id === "lancar") {
      if (window.matchMedia("(max-width: 800px)").matches) return openTab(tab === "nova-entrada" && incomeAvailable ? "nova-entrada" : "novo");
      if (mobileLaunchTarget(incomeAvailable) === "novo") return openTab("novo");
      return setMobileMenu("launch");
    }
    if (id === "mais") return navigateMobile(()=>setMobileMenu("more"));
    openTab(id);
  };
  const sidebarActiveTab = desktopActiveDestination(tab, incomeAvailable);
  const mobileActiveTab = mobileActiveDestination(tab);
  const statementLink = reportStatementLink?.householdId===selectedHousehold && reportStatementLink.month===month ? reportStatementLink : null;

  return <div className="app-shell" data-budgets-view={tab === "metas" ? "true" : undefined} data-commitments-view={tab === "contas" ? "true" : undefined} data-admin-view={tab === "admin" && data.isAdmin ? "true" : undefined} data-summary-view={tab === "resumo" ? "true" : undefined} data-expenses-view={(tab === "gastos" && !showImport) || (tab === "entradas" && incomeAvailable) ? "true" : undefined} data-financial-form={tab === "novo" || tab === "nova-entrada" ? "true" : undefined} data-categories-view={tab === "categorias" ? "true" : undefined}>
    {(tab === "novo" || tab === "nova-entrada" || expenseEdit.id > 0 || incomeEdit.id > 0) && <FinancialFormSupport scope={`${tab}:${expenseEdit.id}:${incomeEdit.id}`}/>}
    <a className="skip-link" href="#main-content">Ir para o conteúdo principal</a>
    <AppSidebar items={navigationItems} tab={sidebarActiveTab} onNavigate={openMobileTab} isAdmin={data.isAdmin} households={data.households} selectedHousehold={selectedHousehold} householdName={data.household?.name ?? "Sua família"} onHouseholdChange={selectHousehold}/>
    <main id="main-content">
      <MobileWalletContext householdName={data.household?.name ?? "Sua família"} isAdmin={data.isAdmin}/>
      <PageHeader eyebrow="Controle familiar" title={tab==="relatorio"&&reportMonths>1?"Relatórios financeiros":tabTitle(tab)} monthLabel={monthLabel} onOpenMonth={openMobileMonth}/>
      {tab === "resumo" && <MobileSummaryHeader monthLabel={monthLabel} onOpenMonth={openMobileMonth}/>}
      {((tab === "gastos" && !showImport) || (tab === "entradas" && incomeAvailable)) && <MobileStatementHeader allowIncome={incomeAvailable}/>}
      {(tab === "novo" || tab === "nova-entrada") && <FinancialFormHeader income={tab === "nova-entrada"} allowIncome={incomeAvailable} onNavigate={openTab}/>}
      {tab === "relatorio" && <MobileReportHeader monthLabel={monthLabel} onOpenMonth={openMobileMonth} onBack={()=>backMobile(()=>commitTab("resumo"))}/>}
      {confirmation}
      {confirmedImport?.householdId === selectedHousehold && confirmedImport.month === month && <StatusNotice tone={confirmedImport.tone ?? "success"} message={confirmedImport.message ?? "Importação concluída. Os gastos foram confirmados pelo servidor."} onClose={() => setConfirmedImport(null)}/>}
      {notice && <StatusNotice message={notice.message} tone={notice.tone} onClose={() => setNoticeState(null)}/>}
      {/* Outside the loading switch: refreshing the dashboard after a settlement must not unmount open details. */}
      {tab === "contas" && String(data.household?.id ?? "") === selectedHousehold && <CommitmentWorkspace key={`${selectedHousehold}:${data.viewerKey??""}`} householdId={selectedHousehold} viewerKey={data.viewerKey} categories={data.categories} members={data.members} payments={data.payments} currentMember={data.currentMember} onBack={()=>backMobile(()=>setMobileMenu("more"))} onFinancialMutation={months=>{verifyCommittedMonths(months);financeClient.invalidate();statementClient.invalidate();setRefreshKey(value=>value+1);}}/>}
      {isPending("setHouseholdIncome") || loadedQuery !== queryKey ? tab === "resumo" ? <><div className="summary-desktop"><LoadingSkeleton/></div><MobileSummaryLoading allowIncome={Boolean(data.household?.allowIncome)}/></> : (tab === "gastos" && !showImport) || tab === "entradas" ? <><div className="expenses-desktop"><LoadingSkeleton/></div><MobileStatementLoading/></> : tab === "categorias" ? <><div className="categories-desktop"><LoadingSkeleton/></div><MobileCategoriesLoading/></> : tab === "relatorio" ? <><div className="report-desktop-loading"><LoadingSkeleton/></div><MobileReportLoading/></> : tab === "admin" && data.isAdmin ? <><div className="admin-desktop"><LoadingSkeleton/></div><MobileAdministrationLoading/></> : tab === "contas" ? null : <LoadingSkeleton/> : queryError ? <div role="alert" className={(tab === "gastos" && !showImport) || tab === "entradas" ? "finora-expenses-error" : tab === "relatorio" ? "report-query-error" : undefined}><p>{queryError}</p><button className="primary" onClick={()=>{financeClient.invalidate();setRefreshKey(value=>value+1);}}>Tentar novamente</button></div> : <>
        {tab === "metas" && <BudgetWorkspace key={`${selectedHousehold}:${month}`} householdId={selectedHousehold} month={month} monthLabel={monthLabel} categories={data.categories} onOpenMonth={openMobileMonth} onBack={()=>backMobile(()=>setMobileMenu("more"))}/> }
        {tab === "resumo" && <><section className="summary-desktop">
          <FinancialSummary allowIncome={Boolean(data.household?.allowIncome)} monthLabel={monthLabel} expensesTotal={total} incomeTotal={incomeTotal} balance={balance} expenseCount={data.expenses.length} incomeCount={data.incomes.length}/>
          <div className="mobile-summary-actions mobile-only"><button type="button" className="primary" onClick={()=>openTab("novo")}><Icon name="plus"/>Novo gasto</button></div>
          <div className="mini-grid">{cardTotals.map(item => <Metric key={item.name} label={item.name} value={item.total}/>)}{cardTotals.length > 1 && <Metric label="Cartões somados" value={cardsTotal}/>}</div>
          <div className="content-grid"><Panel title="Por categoria"><Bars rows={summaryCategories}/></Panel><Panel title="Por pagamento"><Bars rows={byPayment.map(x => ({...x, name: x.name === "cards" ? "Cartões" : paymentName(x.name.slice("payment:".length) || null)}))}/></Panel></div>
        </section><MobileFinanceSummary key={`${selectedHousehold}:${month}`} idScope={`${selectedHousehold}-${month}`} allowIncome={Boolean(data.household?.allowIncome)} monthLabel={monthLabel} expenses={data.expenses} incomes={data.incomes} expensesTotal={total} incomeTotal={incomeTotal} categories={summaryCategories} categoryCatalog={data.categories} paymentTotals={byPayment.map(x => ({...x, name: x.name === "cards" ? "Cartões" : paymentName(x.name.slice("payment:".length) || null)}))} cardTotals={cardTotals} cardsTotal={cardsTotal} paymentName={paymentName} onNavigate={openSummaryDestination} onEditExpense={editMobileExpense} onEditIncome={editMobileIncome} onOpenCategory={openSummaryCategory} shortcut={<CommitmentShortcut householdId={selectedHousehold} allowIncome={Boolean(data.household?.allowIncome)} refreshKey={data} onOpen={()=>openTab("contas")}/>}/></>}
        {tab === "novo" && <section className="narrow"><Panel className="mobile-form-panel financial-form-surface" title="Registrar novo gasto" eyebrow="Novo lançamento"><FeedbackForm feedback={notice} onNavigationDiscard={()=>{setForm({amount:"",description:"",categoryId:"",paymentMethod:"",installments:"1",person:data.currentMember,occurredAt:today()});setShowExpenseCategoryForm(false);setShowPaymentForm(false);}} className="form" onSubmit={addExpense} aria-busy={savingExpense}>
          <label>Valor (R$)<FinancialMoneyInput disabled={isPending("addExpense")} autoFocus inputMode="decimal" maxLength={16} placeholder="0,00" value={form.amount} onChange={e => setForm({...form, amount:e.target.value})} required /></label>
          <label className="wide">Onde foi gasto?<input disabled={isPending("addExpense")} maxLength={MAX_DESCRIPTION_LENGTH} placeholder="Ex.: Mercado Central" value={form.description} onChange={e => setForm({...form, description:e.target.value})} required /></label>
          <label>Categoria<div className="select-with-add"><FinancialSelect label="Categoria" categoryOptions={{categories:data.categories,kind:"expense"}} disabled={isPending("addExpense")} value={form.categoryId} onChange={e => setForm({...form, categoryId:e.target.value})}><option value="">Sem categoria</option>{expenseCategories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</FinancialSelect><button disabled={isPending("addExpense")} className="add-inline" type="button" aria-label="Adicionar categoria de gasto" title="Adicionar categoria de gasto" onClick={()=>setShowExpenseCategoryForm(value=>!value)}>+</button></div></label>
          {showExpenseCategoryForm && <div className="payment-popover wide"><b>Nova categoria de gasto</b><div><input disabled={isPending("addExpense")} autoFocus maxLength={MAX_CATEGORY_LENGTH} placeholder="Ex.: Mercado ou Saúde" value={expenseCategoryName} onChange={e=>setExpenseCategoryName(e.target.value)} required/><button disabled={isPending("addExpense") || isPending("addExpenseCategory")} className="primary" type="button" onClick={event=>void addExpenseCategory(event)}>Adicionar</button><button disabled={isPending("addExpense")} className="secondary" type="button" onClick={()=>{setExpenseCategoryName("");setShowExpenseCategoryForm(false)}}>Cancelar</button></div></div>}
          <label>Pagamento<div className="select-with-add"><FinancialSelect label="Forma de pagamento" disabled={isPending("addExpense")} value={form.paymentMethod} onChange={e => setForm({...form, paymentMethod:e.target.value, installments:isCardPayment(e.target.value)?form.installments:"1"})} required><option value="">Selecione um pagamento</option>{payments.map(([v,l]) => <option key={v} value={v}>{l}</option>)}</FinancialSelect><button disabled={isPending("addExpense")} className="add-inline" type="button" aria-label="Adicionar forma de pagamento" title="Adicionar forma de pagamento" onClick={()=>setShowPaymentForm(value=>!value)}>+</button></div></label>
          {showPaymentForm && <div className="payment-popover wide"><b>Nova forma de pagamento</b><div><input disabled={isPending("addExpense")} autoFocus maxLength={MAX_CATEGORY_LENGTH} placeholder="Ex.: Pix ou Cartão João" value={paymentForm.name} onChange={e=>setPaymentForm({...paymentForm,name:e.target.value})} required/><label className="check-label"><input disabled={isPending("addExpense")} type="checkbox" checked={paymentForm.isCard} onChange={e=>setPaymentForm({...paymentForm,isCard:e.target.checked})}/> Permite parcelamento</label><button disabled={isPending("addExpense") || isPending("addPayment")} className="primary" type="button" onClick={event=>void addPayment(event)}>Adicionar</button><button disabled={isPending("addExpense")} className="secondary" type="button" onClick={()=>setShowPaymentForm(false)}>Cancelar</button></div></div>}
          {isCardPayment(form.paymentMethod) && <label>Número de parcelas<input disabled={isPending("addExpense")} type="number" inputMode="numeric" min={1} max={MAX_INSTALLMENTS} step={1} value={form.installments} onChange={e=>setForm({...form,installments:e.target.value})} required/><small className="field-help">O valor total será dividido entre os meses.</small></label>}
          <label>Quem lançou?<FinancialSelect label="Integrante" disabled={isPending("addExpense")} value={form.person} onChange={e => setForm({...form, person:e.target.value})}>{data.members.map(member => <option key={member.id}>{member.name}</option>)}</FinancialSelect></label>
          <label>Data<FinancialDateInput disabled={isPending("addExpense")} type="date" min="2000-01-01" max="2200-12-31" value={form.occurredAt} onChange={e => setForm({...form, occurredAt:e.target.value})} required /></label>
          <div className="financial-create-actions wide"><button className="primary wide" type="submit" disabled={savingExpense}>{savingExpense ? "Salvando…" : "Salvar gasto"}</button><button className="financial-create-cancel" type="button" onClick={()=>backMobile(()=>commitTab("gastos"))}>Cancelar</button></div>
        </FeedbackForm></Panel></section>}
        {tab === "gastos" && <><section className={!showImport ? "expenses-desktop" : undefined}>{showImport ? <Suspense fallback={<LoadingSkeleton/>}><ImportWorkspace key={`${selectedHousehold}-${month}`} month={month} data={data} householdId={selectedHousehold} onFinancialMutation={verifyCommittedMonths} onImported={(confirmed)=>{if (confirmed) setConfirmedImport({ householdId: selectedHousehold, month, ...(typeof confirmed === "object" ? confirmed : {}) }); financeClient.invalidate();setRefreshKey(value=>value+1);}} onClose={()=>setShowImport(false)}/></Suspense> : <div className="expense-page-actions"><div><b>Migrou de uma planilha ou recebeu a fatura?</b><span>Importe e confira os gastos antes de salvar.</span></div><button className="primary" type="button" onClick={()=>setShowImport(true)}>Importar arquivo</button></div>}<div className="expense-filter"><div className="expense-filter-fields"><label>Filtrar por categoria<select value={expenseCategory} onChange={e=>{setExpenseCategory(e.target.value);setExpensePage(1)}}><option value="all">Todas as categorias</option>{expenseCategories.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label><label>Filtrar por pagamento<select value={expensePayment} onChange={e=>{setExpensePayment(e.target.value);setExpensePage(1)}}><option value="all">Todos os pagamentos</option>{payments.map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label></div><div className="expense-filter-summary"><span>{filteredExpenses.length} gasto{filteredExpenses.length === 1 ? "" : "s"} no mês</span><strong>{consultationMoney(filteredTotal)}</strong></div></div><ExpenseTable expenses={visibleFilteredExpenses} concealOnMobile={showImport} categories={data.categories} paymentOptions={payments} paymentName={paymentName} onDelete={removeExpense} onEdit={startExpenseEdit}/>{expensePageCount > 1 && <nav className="import-pagination" aria-label="Páginas dos gastos"><button className="secondary" type="button" disabled={safeExpensePage === 1} onClick={()=>setExpensePage(safeExpensePage - 1)}>Anterior</button><span>Página {safeExpensePage} de {expensePageCount}</span><button className="secondary" type="button" disabled={safeExpensePage === expensePageCount} onClick={()=>setExpensePage(safeExpensePage + 1)}>Próxima</button></nav>}</section></>}
        {tab === "nova-entrada" && data.household?.allowIncome && <section className="narrow"><Panel className="mobile-form-panel financial-form-surface" title="Adicionar entrada" eyebrow="Receita"><FeedbackForm feedback={notice} onNavigationDiscard={()=>{setIncomeForm({amount:"",description:"",categoryId:"",person:data.currentMember,occurredAt:today()});setShowIncomeCategoryForm(false);}} className="income-form" onSubmit={addIncome} aria-busy={savingIncome}><label>Valor (R$)<FinancialMoneyInput disabled={isPending("addIncome")} autoFocus inputMode="decimal" maxLength={16} placeholder="0,00" value={incomeForm.amount} onChange={event=>setIncomeForm({...incomeForm,amount:event.target.value})} required/></label><label>Descrição<input disabled={isPending("addIncome")} maxLength={MAX_DESCRIPTION_LENGTH} placeholder="Ex.: Salário" value={incomeForm.description} onChange={event=>setIncomeForm({...incomeForm,description:event.target.value})} required/></label><label>Categoria<div className="select-with-add"><FinancialSelect label="Categoria" categoryOptions={{categories:data.categories,kind:"income"}} disabled={isPending("addIncome")} value={incomeForm.categoryId} onChange={event=>setIncomeForm({...incomeForm,categoryId:event.target.value})} required><option value="">Selecione uma categoria</option>{incomeCategories.map(category=><option key={category.id} value={category.id}>{category.name}</option>)}</FinancialSelect><button disabled={isPending("addIncome")} className="add-inline" type="button" aria-label="Adicionar categoria de entrada" title="Adicionar categoria de entrada" onClick={()=>setShowIncomeCategoryForm(value=>!value)}>+</button></div></label>{showIncomeCategoryForm && <div className="payment-popover"><b>Nova categoria de entrada</b><div><input disabled={isPending("addIncome")} autoFocus maxLength={MAX_CATEGORY_LENGTH} placeholder="Ex.: Salário ou Benefício" value={incomeCategoryName} onChange={event=>setIncomeCategoryName(event.target.value)} required/><button disabled={isPending("addIncome") || isPending("addIncomeCategory")} className="primary" type="button" onClick={event=>void addIncomeCategory(event)}>Adicionar</button><button disabled={isPending("addIncome")} className="secondary" type="button" onClick={()=>{setIncomeCategoryName("");setShowIncomeCategoryForm(false)}}>Cancelar</button></div></div>}<label>Quem lançou?<FinancialSelect label="Integrante" disabled={isPending("addIncome")} value={incomeForm.person || data.currentMember} onChange={event=>setIncomeForm({...incomeForm,person:event.target.value})} required><option value="">Selecione</option>{data.members.map(member=><option key={member.id} value={member.name}>{member.name}</option>)}</FinancialSelect></label><label>Data<FinancialDateInput disabled={isPending("addIncome")} type="date" min="2000-01-01" max="2200-12-31" value={incomeForm.occurredAt} onChange={event=>setIncomeForm({...incomeForm,occurredAt:event.target.value})} required/></label><div className="financial-create-actions wide"><button className="primary" type="submit" disabled={savingIncome}>{savingIncome ? "Salvando…" : "Salvar entrada"}</button><button className="financial-create-cancel" type="button" onClick={()=>backMobile(()=>commitTab("entradas"))}>Cancelar</button></div></FeedbackForm></Panel></section>}
        {((tab === "gastos" && !showImport) || (tab === "entradas" && incomeAvailable)) && <MobileStatement historical={{client:statementClient,month,revision:data,navigation:statementNavigation,onReadiness:markStatementReadiness}} householdId={selectedHousehold} key={`${selectedHousehold}:${month}`} expenses={data.expenses} incomes={data.incomes} allowIncome={incomeAvailable} type={tab === "entradas" ? "income" : mobileStatementType} monthLabel={monthLabel} initialCategory={statementLink?.category} initialPeriod={statementLink?(statementLink.from&&statementLink.to&&statementLink.from!==statementLink.to?{mode:"range",from:statementLink.from,to:statementLink.to}:{mode:"month",month:statementLink.from??statementLink.month}):undefined} initialCategoryType={statementLink?.type} returnLabel={reportStatementLink?.origin==="resumo"?"Resumo":"Relatório"} onReturnToReport={reportStatementLink?.householdId===selectedHousehold ? returnToReport : undefined} categories={data.categories} payments={data.payments} paymentName={paymentName} onTypeChange={value=>{setMobileStatementType(value);if(tab === "entradas")setTab("gastos");}} onOpenMonth={openMobileMonth} onImport={openImport} onNewExpense={()=>openTab("novo")} onEditExpense={editMobileExpense} onDeleteExpense={id=>navigateMobile(()=>removeExpense(id))} onEditIncome={editMobileIncome} onDeleteIncome={removeIncome} deletingIncome={isPending("removeIncome")}/>}
        {tab === "entradas" && data.household?.allowIncome && <section className="income-desktop"><div className="income-month-head"><div><span>Entradas do mês</span><strong>{formatMoney(incomeTotal)}</strong></div><small>{data.incomes.length} entrada{data.incomes.length === 1 ? "" : "s"} em {monthLabel}</small></div><Panel title="Entradas por categoria"><Bars rows={incomeByCategory} emptyText="Sem entradas neste mês."/></Panel><div className="income-history"><div className="expense-filter"><label>Filtrar entradas por categoria<select value={incomeCategory} onChange={event=>setIncomeCategory(event.target.value)}><option value="all">Todas as categorias</option>{incomeCategories.map(category=><option key={category.id} value={category.id}>{category.name}</option>)}{data.incomes.some(item=>item.categoryId===null)&&<option value="uncategorized">Sem categoria</option>}</select></label><div className="expense-filter-summary"><span>{filteredIncomes.length} entrada{filteredIncomes.length === 1 ? "" : "s"} no mês</span><strong>{formatMoney(filteredIncomeTotal)}</strong></div></div><Panel title={`Entradas de ${monthLabel}`}><IncomeTable incomes={filteredIncomes} categories={data.categories} busy={isPending("removeIncome")} onDelete={removeIncome} onEdit={startIncomeEdit}/></Panel></div></section>}
        {tab === "categorias" && <><section className="narrow categories-desktop"><Panel title="Categorias" eyebrow="Organização"><form aria-busy={isPending("addCategory")} className={`category-form${data.household?.allowIncome ? "" : " expense-only"}`} onSubmit={addCategory}><label className="sr-only" htmlFor="category-name">Nome da categoria</label><input disabled={isPending("addCategory")} id="category-name" maxLength={MAX_CATEGORY_LENGTH} placeholder="Nova categoria" value={categoryName} onChange={e=>setCategoryName(e.target.value)} required/>{data.household?.allowIncome && <select disabled={isPending("addCategory")} aria-label="Usar categoria em" value={categoryKind} onChange={event=>setCategoryKind(event.target.value as CategoryKind)}><option value="expense">Saídas</option><option value="income">Entradas</option></select>}<button disabled={isPending("addCategory")} className="primary">Adicionar</button></form>{data.household?.allowIncome && <div className="category-filter"><span>Mostrar categorias</span><div role="group" aria-label="Filtrar categorias"><button type="button" className={categoryFilter === "income" ? "active" : ""} onClick={()=>setCategoryFilter("income")}>Entradas</button><button type="button" className={categoryFilter === "expense" ? "active" : ""} onClick={()=>setCategoryFilter("expense")}>Saídas</button><button type="button" className={categoryFilter === "all" ? "active" : ""} onClick={()=>setCategoryFilter("all")}>Todas</button></div></div>}<div className="category-list">{visibleCategories.map(c=>editingCategoryId === c.id ? <form aria-busy={isPending("editCategory")} className="category-edit" key={c.id} onSubmit={editCategory}><input disabled={isPending("editCategory")} autoFocus maxLength={MAX_CATEGORY_LENGTH} value={editingCategoryName} onChange={e=>setEditingCategoryName(e.target.value)} required aria-label={`Novo nome de ${c.name}`}/>{data.household?.allowIncome && <select disabled={isPending("editCategory")} aria-label={`Uso de ${c.name}`} value={editingCategoryKind} onChange={event=>setEditingCategoryKind(event.target.value as CategoryKind)}><option value="expense">Saídas</option><option value="income">Entradas</option></select>}<button disabled={isPending("editCategory")} className="primary" type="submit">Salvar</button><button disabled={isPending("editCategory")} className="secondary" type="button" onClick={()=>setEditingCategoryId(null)}>Cancelar</button></form> : <div className="category-item" key={c.id}><span>{c.name.slice(0,1).toUpperCase()}</span><div className="category-copy"><b>{c.name}</b>{data.household?.allowIncome && <small>{c.kind === "income" ? "Entrada" : "Saída"}</small>}</div><div className="category-actions"><IconButton icon="edit" label={`Editar ${c.name}`} onClick={()=>{setEditingCategoryId(c.id);setEditingCategoryName(c.name);setEditingCategoryKind(c.kind)}}/><IconButton icon="trash" tone="danger" label={`Excluir ${c.name}`} onClick={()=>removeCategory(c.id)}/></div></div>)}{!visibleCategories.length&&<Empty text="Nenhuma categoria neste filtro."/>}</div></Panel></section><MobileCategories key={`${selectedHousehold}:${month}`} categories={data.categories} payments={data.payments} allowIncome={incomeAvailable} onWrite={writeMobileCatalog}/></>}
        {tab === "admin" && data.isAdmin && <><MobileAdministration data={data} selectedHousehold={selectedHousehold} adminForm={adminForm} memberForm={memberForm} isPending={isPending} onSelectHousehold={id=>{selectHousehold(id);setTab("admin");}} onBack={()=>openTab("resumo")} onAdminFormChange={setAdminForm} onMemberFormChange={setMemberForm} onCreateHousehold={createHousehold} onSaveMember={saveMember} onEditMember={member=>setMemberEdit({id:member.id,name:member.name,email:member.email??""})} onRemoveMember={member=>void removeMember(member)} onSetIncome={(id,enabled)=>void setHouseholdIncome(id,enabled)}/><section className="admin-grid admin-desktop"><div className="admin-members-panel"><AdminBackup /></div><Panel title="Cadastrar nova família" eyebrow="Nova carteira"><form aria-busy={isPending("createHousehold")} className="admin-form" onSubmit={createHousehold}><label>Nome da família<input disabled={isPending("createHousehold")} autoFocus maxLength={MAX_NAME_LENGTH} placeholder="Ex.: Família Taty e Rildo" value={adminForm.name} onChange={event=>setAdminForm({...adminForm,name:event.target.value})} required/></label><label className="feature-toggle"><input disabled={isPending("createHousehold")} type="checkbox" checked={adminForm.allowIncome} onChange={event=>setAdminForm({...adminForm,allowIncome:event.target.checked})}/><span><b>Permitir entrada e saída de dinheiro</b><small>Adiciona a aba Entradas e o saldo mensal desta família.</small></span></label><div className="admin-members"><div className="admin-members-head"><b>Integrantes iniciais</b><button type="button" className="secondary" disabled={adminForm.members.length >= MAX_MEMBERS} onClick={()=>setAdminForm(current=>({...current,members:[...current.members,{name:"",email:""}]}))}><Icon name="plus"/> Integrante</button></div>{adminForm.members.map((member,index)=><div className="admin-member" key={index}><input disabled={isPending("createHousehold")} maxLength={MAX_NAME_LENGTH} placeholder="Nome" aria-label={`Nome do integrante ${index+1}`} value={member.name} onChange={event=>updateAdminMember(index,"name",event.target.value)}/><input disabled={isPending("createHousehold")} type="email" maxLength={MAX_EMAIL_LENGTH} placeholder="E-mail de acesso" aria-label={`E-mail do integrante ${index+1}`} value={member.email} onChange={event=>updateAdminMember(index,"email",event.target.value)}/>{adminForm.members.length>1&&<IconButton icon="trash" tone="danger" label={`Remover integrante ${index+1}`} onClick={()=>setAdminForm(current=>({...current,members:current.members.filter((_,memberIndex)=>memberIndex!==index)}))}/>}</div>)}</div><button disabled={isPending("createHousehold")} className="primary" type="submit">Criar carteira da família</button></form></Panel><Panel title="Funcionalidades por família" eyebrow="Permissões"><div className="household-settings">{data.households.map(household=><label className="feature-toggle" key={household.id}><input type="checkbox" checked={household.allowIncome} onChange={event=>void setHouseholdIncome(household.id,event.target.checked)}/><span><b>{household.name}</b><small>{household.allowIncome ? "Entradas e saídas habilitadas" : "Somente controle de gastos"}</small></span></label>)}</div></Panel><div className="admin-members-panel"><Panel title={`Integrantes de ${data.household?.name ?? "carteira"}`} eyebrow="Acessos"><form aria-busy={isPending("saveMember")} className="member-manager-form" onSubmit={saveMember}><input disabled={isPending("saveMember")} maxLength={MAX_NAME_LENGTH} placeholder="Nome" aria-label="Nome do integrante" value={memberForm.name} onChange={event=>setMemberForm({...memberForm,name:event.target.value})} required/><input disabled={isPending("saveMember")} type="email" maxLength={MAX_EMAIL_LENGTH} placeholder="E-mail de acesso" aria-label="E-mail do integrante" value={memberForm.email} onChange={event=>setMemberForm({...memberForm,email:event.target.value})} required/><button disabled={isPending("saveMember")} className="primary" type="submit">Adicionar integrante</button></form><div className="managed-members">{data.members.map(member=><div key={member.id}><div><b>{member.name}</b><small>{member.email}</small></div><div className="category-actions"><IconButton icon="edit" label={`Editar ${member.name}`} onClick={()=>setMemberEdit({id:member.id,name:member.name,email:member.email??""})}/><IconButton icon="trash" tone="danger" label={`Remover ${member.name}`} onClick={()=>void removeMember(member)}/></div></div>)}</div><small className="admin-help">Este painel controla quem pertence à carteira selecionada. Pessoas que não estiverem nesta lista recebem a mensagem de acesso inválido.</small></Panel></div></section></>}
        {tab === "relatorio" && <HistoricalFinanceReport key={selectedHousehold} months={reportMonths} onMonthsChange={setReportMonths} onReadiness={markReportReadiness} householdId={selectedHousehold} allowIncome={Boolean(data.household?.allowIncome)} month={month} monthLabel={monthLabel} expenses={data.expenses} incomes={data.incomes} categories={data.categories} revision={data} paymentName={paymentName} onOpenCategory={openReportCategory}><section className="print-area legacy-finance-report"><div className="report-head"><div><p>RELATÓRIO MENSAL</p><h2>{monthLabel}</h2></div><button className="primary no-print" onClick={()=>window.print()}>Imprimir / salvar PDF</button></div><div className="report-section"><h3>Gastos</h3><ExpenseTable expenses={data.expenses} paymentOptions={payments} paymentName={paymentName} onDelete={removeExpense} categories={data.categories} showCategoryAppearance readonly/><div className="report-total"><span>Total de gastos</span><strong>{formatMoney(total)}</strong></div></div>{data.household?.allowIncome && <><div className="report-section"><h3>Entradas</h3><IncomeTable incomes={data.incomes} onDelete={removeIncome} readonly categories={data.categories} showCategoryAppearance/><div className="report-total income-total"><span>Total de entradas</span><strong>{formatMoney(incomeTotal)}</strong></div></div><div className={`report-balance ${balance < 0 ? "negative" : "positive"}`}><div><span>Saldo do mês</span><small>Total de entradas menos total de gastos</small></div><strong>{balance < 0 ? "−" : "+"}{formatMoney(Math.abs(balance))}</strong></div></>}</section></HistoricalFinanceReport>}
      </>}
    </main>
    {navigationPrompt&&createPortal(<DialogFrame titleId="mobile-navigation-leave-title" title="Alterações não salvas" description="Descartar as alterações não salvas e sair desta tela?" className="mobile-navigation-leave" onClose={()=>{navigationPrompt(false);setNavigationPrompt(null);}} footer={<><button type="button" className="secondary" onClick={()=>{navigationPrompt(false);setNavigationPrompt(null);}}>Continuar editando</button><button type="button" className="danger-button" onClick={()=>{navigationPrompt(true);setNavigationPrompt(null);}}>Descartar alterações</button></>}>{null}</DialogFrame>,document.body)}
    <MobileNavigation items={mobilePrimaryItems} tab={mobileActiveTab} onNavigate={openMobileTab}/>
    {mobileMenu === "launch"&&<DialogFrame titleId="mobile-launch-title" title="O que deseja lançar?" description="Escolha o tipo de movimentação." onClose={()=>setMobileMenu(null)} className="mobile-action-sheet"><div className="mobile-action-grid"><button type="button" className="mobile-expense-action" onClick={()=>openTab("novo")}>Nova saída</button><button type="button" className="mobile-income-action" onClick={()=>openTab("nova-entrada")}>Nova entrada</button></div></DialogFrame>}
    {mobileMenu === "more"&&<DialogFrame titleId="mobile-more-title" title="Mais opções" description="Acesse as outras áreas da sua carteira." onClose={()=>setMobileMenu(null)} className="mobile-action-sheet more-settings-dialog"><MobileMoreOptions allowIncome={incomeAvailable} isAdmin={data.isAdmin} households={data.households} selectedHousehold={selectedHousehold} householdName={data.household?.name} currentMember={data.currentMember} onNavigate={openTab} onHouseholdChange={selectMobileHousehold} onImport={openImport}/></DialogFrame>}
    {showMonthPicker&&<DialogFrame titleId="month-modal-title" title="Selecionar mês" description="Escolha o período que deseja consultar." onClose={closeMonthPicker} className="month-modal"><div className="month-modal-fields"><label>Mês<select value={monthDraft.split("-")[1]} onChange={event=>setMonthDraft(`${monthDraft.split("-")[0]}-${event.target.value}`)}>{monthNames.map((name,index)=><option key={name} value={String(index+1).padStart(2,"0")}>{name}</option>)}</select></label><label>Ano<select value={monthDraft.split("-")[0]} onChange={event=>setMonthDraft(`${event.target.value}-${monthDraft.split("-")[1]}`)}>{Array.from({length:201},(_,index)=>2200-index).map(year=><option key={year} value={year}>{year}</option>)}</select></label></div><div className="month-modal-actions"><button type="button" className="month-reset" onClick={()=>setMonthDraft(monthKey())}>Hoje</button><button type="button" className="month-confirm" aria-label="Confirmar mês selecionado" onClick={applyMonth}><Icon name="check"/></button></div></DialogFrame>}
    {expenseToDelete&&<DialogFrame mobileBusy={deletingExpense} titleId="expense-delete-title" title="Excluir gasto?" description={expenseToDelete.installmentGroupId ? "Todas as parcelas desta compra também serão excluídas, inclusive as de outros meses." : "Esta ação não pode ser desfeita."} onClose={closeExpenseDelete} className="delete-confirm-modal financial-delete-confirm" footer={<><button className="secondary" type="button" disabled={deletingExpense} onClick={closeExpenseDelete}>Cancelar</button><button className="danger-button" type="button" disabled={deletingExpense} onClick={()=>void confirmExpenseDeletion()}>{deletingExpense ? "Excluindo…" : "Excluir gasto"}</button></>}><div className="delete-confirm-copy"><span aria-hidden="true"><Icon name="trash"/></span><div><b>{expenseToDelete.description ?? "Gasto sem descrição"}</b><small>{consultationMoney(expenseToDelete.amountCents)}</small></div></div>{expenseDeleteError&&<p className="delete-confirm-error" role="alert">{expenseDeleteError}</p>}</DialogFrame>}
    {categoryToDelete&&<DialogFrame mobileBusy={deletingCategory} titleId="category-delete-title" title="Excluir categoria?" description="Esta ação não pode ser desfeita. Categorias com lançamentos vinculados não podem ser excluídas." onClose={closeCategoryDelete} className="delete-confirm-modal" footer={<><button className="secondary" type="button" disabled={deletingCategory} onClick={closeCategoryDelete}>Cancelar</button><button className="danger-button" type="button" disabled={deletingCategory} onClick={()=>void confirmCategoryDeletion()}>{deletingCategory ? "Excluindo…" : "Excluir categoria"}</button></>}><div className="delete-confirm-copy"><span aria-hidden="true"><Icon name="trash"/></span><div><b>{categoryToDelete.name}</b><small>{categoryToDelete.kind === "income" ? "Categoria de entrada" : "Categoria de saída"}</small></div></div>{categoryDeleteError&&<p className="delete-confirm-error" role="alert">{categoryDeleteError}</p>}</DialogFrame>}    {expenseEdit.id > 0 && <EditorFrame financial busy={isPending("updateExpense")} error={notice?.tone === "error" ? notice.message : undefined} titleId="expense-edit-title" title="Editar gasto" onClose={() => setExpenseEdit(current => ({ ...current, id: 0 }))}>{close => <FeedbackForm feedback={notice} aria-busy={isPending("updateExpense")} className="form" onSubmit={updateExpense}><label>Valor (R$)<FinancialMoneyInput disabled={isPending("updateExpense")} autoFocus inputMode="decimal" maxLength={16} value={expenseEdit.amount} onChange={event=>setExpenseEdit({...expenseEdit,amount:event.target.value})} required/></label><label className="wide">Onde foi gasto?<input disabled={isPending("updateExpense")} maxLength={MAX_DESCRIPTION_LENGTH} value={expenseEdit.description} onChange={event=>setExpenseEdit({...expenseEdit,description:event.target.value})} required={!expenseEdit.imported}/></label><label>Categoria<FinancialSelect label="Categoria" categoryOptions={{categories:data.categories,kind:"expense"}} disabled={isPending("updateExpense")} value={expenseEdit.categoryId} onChange={event=>setExpenseEdit({...expenseEdit,categoryId:event.target.value})}><option value="">Sem categoria</option>{expenseCategories.map(category=><option key={category.id} value={category.id}>{category.name}</option>)}</FinancialSelect></label><label>Pagamento<FinancialSelect label="Forma de pagamento" disabled={isPending("updateExpense")} value={expenseEdit.paymentMethod} onChange={event=>setExpenseEdit({...expenseEdit,paymentMethod:event.target.value})} required={!expenseEdit.imported}><option value="">Não informado</option>{payments.map(([value,label])=><option key={value} value={value}>{label}</option>)}</FinancialSelect></label><label>Quem lançou?<FinancialSelect label="Integrante" disabled={isPending("updateExpense")} value={expenseEdit.person} onChange={event=>setExpenseEdit({...expenseEdit,person:event.target.value})} required={!expenseEdit.imported}><option value="">Não informado</option>{data.members.map(member=><option key={member.id} value={member.name}>{member.name}</option>)}</FinancialSelect></label><label>Data<FinancialDateInput disabled={isPending("updateExpense")} type="date" min="2000-01-01" max="2200-12-31" value={expenseEdit.occurredAt} onChange={event=>setExpenseEdit({...expenseEdit,occurredAt:event.target.value})} required={!expenseEdit.imported}/></label>{expenseEdit.imported&&<label>Mês de destino<input disabled={isPending("updateExpense")} type="month" min="2000-01" max="2200-12" value={expenseEdit.referenceMonth} onChange={event=>setExpenseEdit({...expenseEdit,referenceMonth:event.target.value})} required/></label>}<div className="modal-actions wide"><button disabled={isPending("updateExpense")} className="secondary" type="button" onClick={close}>Cancelar</button><button disabled={isPending("updateExpense")} className="primary" type="submit">Salvar gasto</button></div></FeedbackForm>}</EditorFrame>}
    {incomeEdit.id > 0 && <EditorFrame financial busy={isPending("updateIncome")} error={notice?.tone === "error" ? notice.message : undefined} titleId="income-edit-title" title="Editar entrada" onClose={() => setIncomeEdit(current => ({ ...current, id: 0 }))}>{close => <FeedbackForm feedback={notice} aria-busy={isPending("updateIncome")} className="income-form" onSubmit={updateIncome}><label>Valor (R$)<FinancialMoneyInput disabled={isPending("updateIncome")} autoFocus inputMode="decimal" maxLength={16} value={incomeEdit.amount} onChange={event=>setIncomeEdit({...incomeEdit,amount:event.target.value})} required/></label><label>Descrição<input disabled={isPending("updateIncome")} maxLength={MAX_DESCRIPTION_LENGTH} value={incomeEdit.description} onChange={event=>setIncomeEdit({...incomeEdit,description:event.target.value})} required/></label><label>Categoria<FinancialSelect label="Categoria" categoryOptions={{categories:data.categories,kind:"income"}} disabled={isPending("updateIncome")} value={incomeEdit.categoryId} onChange={event=>setIncomeEdit({...incomeEdit,categoryId:event.target.value})} required><option value="">Selecione uma categoria</option>{incomeCategories.map(category=><option key={category.id} value={category.id}>{category.name}</option>)}</FinancialSelect></label><label>Quem lançou?<FinancialSelect label="Integrante" disabled={isPending("updateIncome")} value={incomeEdit.person} onChange={event=>setIncomeEdit({...incomeEdit,person:event.target.value})} required>{data.members.map(member=><option key={member.id} value={member.name}>{member.name}</option>)}</FinancialSelect></label><label>Data<FinancialDateInput disabled={isPending("updateIncome")} type="date" min="2000-01-01" max="2200-12-31" value={incomeEdit.occurredAt} onChange={event=>setIncomeEdit({...incomeEdit,occurredAt:event.target.value})} required/></label><div className="modal-actions"><button disabled={isPending("updateIncome")} className="secondary" type="button" onClick={close}>Cancelar</button><button disabled={isPending("updateIncome")} className="primary" type="submit">Salvar entrada</button></div></FeedbackForm>}</EditorFrame>}
    {memberEdit.id > 0 && <EditorFrame busy={isPending("updateMember")} error={notice?.tone === "error" ? notice.message : undefined} titleId="member-edit-title" title="Editar integrante" onClose={() => setMemberEdit(current => ({ ...current, id: 0 }))}>{close => <><AdministrationEditorSupport/><form aria-busy={isPending("updateMember")} className="income-form" onSubmit={updateMember}><label>Nome<input disabled={isPending("updateMember")} autoFocus maxLength={MAX_NAME_LENGTH} value={memberEdit.name} onChange={event=>setMemberEdit({...memberEdit,name:event.target.value})} required/></label><label>E-mail de acesso<input disabled={isPending("updateMember")} type="email" maxLength={MAX_EMAIL_LENGTH} value={memberEdit.email} onChange={event=>setMemberEdit({...memberEdit,email:event.target.value})} required/></label><p className="member-edit-help">Ao trocar o e-mail, o acesso anterior é removido e a nova conta precisa entrar usando exatamente este endereço.</p><div className="modal-actions"><button disabled={isPending("updateMember")} className="secondary" type="button" onClick={close}>Cancelar</button><button disabled={isPending("updateMember")} className="primary" type="submit">Salvar integrante</button></div></form></>}</EditorFrame>}
    {(requestedHousehold||selectedHousehold)&&<AutomaticBudgetAlerts key={requestedHousehold||selectedHousehold} ref={automaticBudgetAlerts} householdId={requestedHousehold||selectedHousehold}/>}
  </div>;
}

function tabTitle(tab:string) { return ({resumo:"Visão geral",novo:"Adicionar gasto","nova-entrada":"Adicionar entrada",gastos:"Extrato",entradas:"Extrato",categorias:"Suas categorias",relatorio:"Relatório mensal",admin:"Painel administrativo",metas:"Metas e limites",contas:"Contas a pagar e receber"} as Record<string,string>)[tab]; }
function addMonths(date:string,offset:number) { const [year,month,day]=date.split("-").map(Number); const first=new Date(Date.UTC(year,month-1+offset,1)); const lastDay=new Date(Date.UTC(first.getUTCFullYear(),first.getUTCMonth()+1,0)).getUTCDate(); return `${first.getUTCFullYear()}-${String(first.getUTCMonth()+1).padStart(2,"0")}-${String(Math.min(day,lastDay)).padStart(2,"0")}`; }
function expenseInMonth(expense: Expense, month: string) { return expense.referenceMonth ? expense.referenceMonth === month : Boolean(expense.occurredAt?.startsWith(month)); }
function expenseDateKey(expense: Expense) { return expense.occurredAt ?? `${expense.referenceMonth ?? "9999-12"}-31`; }
