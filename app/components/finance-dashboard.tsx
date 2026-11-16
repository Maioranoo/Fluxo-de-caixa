"use client";
import { MobileExpenseFilters } from "./expense-filters";
import { reconcileExpenseFilters } from "../lib/expense-filters";
import { useDraft, useDraftUnload } from "./use-draft";
import { FinanceReports } from "./finance-reports";
import { useReportData } from "./use-report-data";
import { type ReportRange } from "../lib/reports";
import { categoryChartColor } from "../lib/category-appearance";
import { CategoryEditor } from "./category-editor";
import { resolvedCategoryAppearance, type Appearance } from "../lib/category-appearance";
import { CategoryIdentity } from "./category-identity";
import { AdminBackup } from "./admin-backup";

import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AppSidebar, MobileNavigation, MobileWalletContext, PageHeader, type NavigationItem } from "./app-shell";
import { Bars, FinancialSummary, Metric } from "./finance-summary";
import { Icon } from "./icons";
import { BrandMark } from "./brand-mark";
import { ExpenseTable, IncomeTable } from "./transactions";
import { DialogFrame, Empty, IconButton, LoadingSkeleton, Panel, StatusNotice, useMobileEditorFocus, EditorFrame, useResponsiveConfirm } from "./ui";
import { mobileActiveDestination, mobileLaunchTarget, mobileNavigationItems } from "../lib/mobile-navigation";
import { createFinanceClient, type FinancePayload } from "../lib/finance-client";
import { adoptLoadedHousehold, chooseHousehold, formatMoney, groupExpenseCategories, groupTotals, isCardPayment as paymentIsCard, type Category, type CategoryFilter, type CategoryKind, type Expense, type FinanceData, type Household, type HouseholdSelection, type Income, type Member, type Payment } from "../lib/finance-ui";
import { MAX_CATEGORY_LENGTH, MAX_DESCRIPTION_LENGTH, MAX_EMAIL_LENGTH, MAX_INSTALLMENTS, MAX_MEMBERS, MAX_NAME_LENGTH, isValidDateInput, isValidMonthInput, normalizeCategoryName, normalizeDescription, normalizeImportedDescription, normalizeEmail, normalizeName, normalizePaymentName, parseInstallments, parseMoneyInput, validateMembers } from "../lib/validation";
const ImportWorkspace = lazy(() => import("./imports/import-workspace").then(module => ({ default: module.ImportWorkspace })));

type AccessError = { status: number; message: string };

const monthKey = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`; };
const today = () => { const date = new Date(); return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`; };
const monthNames = ["janeiro","fevereiro","março","abril","maio","junho","julho","agosto","setembro","outubro","novembro","dezembro"];
const EXPENSE_PAGE_SIZE = 50;

type InitialFinance = { month: string; payload: FinancePayload } | null;

export function FinanceDashboard({ initialFinance = null }: { initialFinance?: InitialFinance }) {
  const initialData = initialFinance?.payload;
  const [tab, setTab] = useState("resumo");
  const [reportRange, setReportRange] = useState<ReportRange>("month");
  const [expenseReportPeriod, setExpenseReportPeriod] = useState<{months:string[];label:string}|null>(null);
  const reportNavigation = useRef<{token:string; active:boolean; source:"resumo"|"relatorio"; target:"gastos"|"entradas"}>({ token:"", active:false, source:"relatorio", target:"gastos" });
  const [summaryList, setSummaryList] = useState<"gastos"|"entradas"|null>(null);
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
  const [form, setForm, resetForm, formDirty, setFormBaseline] = useDraft({ amount: "", description: "", categoryId: "", paymentMethod: "", installments: "1", person: "", occurredAt: today() });
  const [categoryName, setCategoryName, resetCategoryName, categoryNameDirty] = useDraft("");
  const [categoryKind, setCategoryKind] = useState<CategoryKind>("expense");
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>("all");
  const filterContext = useRef(initialFinance?.payload.household ? `${initialFinance.payload.household.id}:${initialFinance.month}` : "");
  const [expenseCategory, setExpenseCategory] = useState("all");
  const [expensePayment, setExpensePayment] = useState("all");
  const [expensePage, setExpensePage] = useState(1);
  const [incomeCategory, setIncomeCategory] = useState("all");
  const [editingCategoryId, setEditingCategoryId] = useState<number | null>(null);
  const [editingCategoryName, setEditingCategoryName] = useState("");
  const [editingCategoryIcon, setEditingCategoryIcon] = useState<Appearance["icon"]>("categories");
  const [editingCategoryColor, setEditingCategoryColor] = useState<Appearance["tone"]>("sage");
  const [editingCategoryKind, setEditingCategoryKind] = useState<CategoryKind>("expense");
  const [expenseCategoryName, setExpenseCategoryName, resetExpenseCategoryName, expenseCategoryNameDirty] = useDraft("");
  const [showExpenseCategoryForm, setShowExpenseCategoryForm] = useState(false);
  const [incomeCategoryName, setIncomeCategoryName, resetIncomeCategoryName, incomeCategoryNameDirty] = useDraft("");
  const [showIncomeCategoryForm, setShowIncomeCategoryForm] = useState(false);
  const [paymentForm, setPaymentForm, resetPaymentForm, paymentFormDirty] = useDraft({ name: "", isCard: false });
  const [showPaymentForm, setShowPaymentForm] = useState(false);
  const [incomeForm, setIncomeForm, resetIncomeForm, incomeFormDirty, setIncomeFormBaseline] = useDraft({ amount: "", description: "", categoryId: "", person: "", occurredAt: today() });
  const [adminForm, setAdminForm, resetAdminForm, adminFormDirty] = useDraft({ name: "", allowIncome: false, members: [{ name: "", email: "" }] });
  const [expenseEdit, setExpenseEdit, resetExpenseEdit, expenseEditDirty] = useDraft({ id: 0, amount: "", description: "", categoryId: "", paymentMethod: "", person: "", occurredAt: "", referenceMonth: "", imported: false });
  const [incomeEdit, setIncomeEdit, resetIncomeEdit, incomeEditDirty] = useDraft({ id: 0, amount: "", description: "", categoryId: "", person: "", occurredAt: "" });
  const [memberForm, setMemberForm, resetMemberForm, memberFormDirty] = useDraft({ name: "", email: "" });
  const [memberEdit, setMemberEdit, resetMemberEdit, memberEditDirty] = useDraft({ id: 0, name: "", email: "" });
  const [savingExpense, setSavingExpense] = useState(false);
  const [savingIncome, setSavingIncome] = useState(false);
  const [expenseToDelete, setExpenseToDelete] = useState<Expense | null>(null);
  const [deletingExpense, setDeletingExpense] = useState(false);
  const [expenseDeleteError, setExpenseDeleteError] = useState("");
  const [categoryToDelete, setCategoryToDelete] = useState<Category | null>(null);
  const [deletingCategory, setDeletingCategory] = useState(false);
  const [categoryDeleteError, setCategoryDeleteError] = useState("");
  const [showImport, setShowImport] = useState(false);
  const [importDraft, setImportDraft] = useState({ dirty: false, busy: false });
  const [confirmedImport, setConfirmedImport] = useState<{ householdId: string; month: string } | null>(null);
  const [mobileMenu, setMobileMenu] = useState<"launch" | null>(null);
  useEffect(() => {
    const back = (event: PopStateEvent) => {
      const navigation = reportNavigation.current;
      if (!navigation.token) return;
      setMobileMenu(null);
      if (event.state?.financeReportToken === navigation.token) {
        if (navigation.target === "entradas" && !data.household?.allowIncome) return;
        navigation.active=true; setSummaryList(navigation.source === "resumo" ? navigation.target : null); setTab(navigation.target);
      } else if (navigation.active) { navigation.active=false; setSummaryList(null); setTab(navigation.source); }
    };
    window.addEventListener("popstate",back); return()=>window.removeEventListener("popstate",back);
  }, [data.household?.allowIncome]);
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
  const [pendingOperationKeys, setPendingOperationKeys] = useState<string[]>([]);
  const currentScope = useRef({ key: `${selectedHousehold}:${month}`, version: 0 });
  const incomeReload = useRef<{ householdId: number; allowIncome: boolean } | null>(null);
  const isPending = (name: string) => pendingOperationKeys.includes(`${selectedHousehold}:${month}:${name}`);

  const editingCategory = data.categories.find(category => category.id === editingCategoryId);
  const categoryEditDirty = Boolean(editingCategory && (editingCategory.name !== editingCategoryName || editingCategory.kind !== editingCategoryKind || resolvedCategoryAppearance(editingCategory).icon !== editingCategoryIcon || resolvedCategoryAppearance(editingCategory).tone !== editingCategoryColor));
  const editorDirty = Boolean((expenseEdit.id && expenseEditDirty) || (incomeEdit.id && incomeEditDirty) || (memberEdit.id && memberEditDirty));
  const anyDraft = formDirty || incomeFormDirty || adminFormDirty || paymentFormDirty || memberFormDirty || categoryNameDirty || expenseCategoryNameDirty || incomeCategoryNameDirty || categoryEditDirty || editorDirty || importDraft.dirty;
  useDraftUnload(anyDraft);
  const discardPending = useRef(false);
  async function mayDiscard(dirty: boolean) {
    if (pendingOperations.current.size || importDraft.busy || discardPending.current) return false;
    if (!dirty) return true;
    discardPending.current = true;
    try { return await confirmAction("As alterações não salvas serão descartadas.", { discard: true }); }
    finally { discardPending.current = false; }
  }
  function clearContextDrafts() {
    setExpenseEdit(current => ({ ...current, id: 0 })); setIncomeEdit(current => ({ ...current, id: 0 })); setMemberEdit(current => ({ ...current, id: 0 }));
    setShowImport(false);
    resetForm({ amount: "", description: "", categoryId: "", paymentMethod: "", installments: "1", person: "", occurredAt: today() });
    resetIncomeForm({ amount: "", description: "", categoryId: "", person: "", occurredAt: today() });
    resetAdminForm({ name: "", allowIncome: false, members: [{ name: "", email: "" }] });
    resetMemberForm({ name: "", email: "" }); resetPaymentForm({ name: "", isCard: false });
    resetCategoryName(""); resetExpenseCategoryName(""); resetIncomeCategoryName("");
    setEditingCategoryId(null); setEditingCategoryName(""); setShowExpenseCategoryForm(false); setShowIncomeCategoryForm(false); setShowPaymentForm(false);
    setImportDraft({ dirty: false, busy: false });
  }

  function changeScope(key: string) {
    if (currentScope.current.key === key) return;
    currentScope.current = { key, version: currentScope.current.version + 1 };
    financeClient.invalidate();
    setExpenseReportPeriod(null); reportNavigation.current={...reportNavigation.current,token:"",active:false};setSummaryList(null);
    incomeReload.current = null;
    setNoticeState(null); setConfirmedImport(null); setMobileMenu(null);
    setExpenseCategory("all"); setExpensePayment("all"); setExpensePage(1);
    setExpenseEdit(current => ({ ...current, id: 0 })); setIncomeEdit(current => ({ ...current, id: 0 })); setMemberEdit(current => ({ ...current, id: 0 }));
    setExpenseToDelete(null); setCategoryToDelete(null); setShowImport(false);
  }
  async function selectHousehold(id: string) {
    if (!data.isAdmin || id === selectedHousehold) return;
    setMobileMenu(null);
    if (!await mayDiscard(anyDraft)) return;
    clearContextDrafts();
    loadedIdentity.current = "";
    changeScope(`${id}:${month}`);
    setHouseholdSelection(current => chooseHousehold(current, id));
    setTab("resumo");

  }
  const loadedIncome = useRef(Boolean(initialData?.household?.allowIncome));
  const externalIncomeGuard = useRef(async () => true);
  useEffect(() => { externalIncomeGuard.current = async () => {
    if (!await mayDiscard(incomeFormDirty || incomeCategoryNameDirty || Boolean(incomeEdit.id && incomeEditDirty))) return false;
    resetIncomeForm({ amount: "", description: "", categoryId: "", person: data.currentMember, occurredAt: today() });
    resetIncomeCategoryName(""); setIncomeEdit(current => ({ ...current, id: 0 })); return true;
  }; });
  const loadedIdentity = useRef(initialData?.household ? String(initialData.household.id) + ":" + initialData.currentMember : "");
  const externalContextGuard = useRef(async () => true);
  useEffect(() => { externalContextGuard.current = async () => { if (!await mayDiscard(anyDraft)) return false; clearContextDrafts(); return true; }; });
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
    void financeClient.read(month, requestedHousehold).then(async ({ response, payload }) => {
      if (!active) return;
      const valid = response.ok && !payload.error && payload.household && Array.isArray(payload.expenses) && Array.isArray(payload.incomes) && Array.isArray(payload.categories) && Array.isArray(payload.members) && Array.isArray(payload.payments) && Array.isArray(payload.households) && (!requestedHousehold || String(payload.household.id) === requestedHousehold);
      if (!valid || !payload.household) {
        setQueryError(payload.error ?? "Não foi possível acessar os dados agora.");
        if (response.status === 401 || response.status === 403) setAccessError({ status: response.status, message: payload.error ?? "Esta conta ainda não tem acesso a uma carteira." });
        setLoadedQuery(queryKey); return;
      }
      const nextIdentity = String(payload.household.id) + ":" + payload.currentMember;
      if (loadedIdentity.current && loadedIdentity.current !== nextIdentity && !await externalContextGuard.current()) {
        if (!active) return;
        setQueryError("A carteira ou o integrante mudou. Continue editando ou tente novamente para descartar o rascunho e atualizar."); setLoadedQuery(queryKey); return;
      }
      if (loadedIdentity.current === nextIdentity && loadedIncome.current && !payload.household.allowIncome && !await externalIncomeGuard.current()) {
        if (!active) return;
        setQueryError("As permissões de entradas mudaram. Seu rascunho foi preservado; tente novamente para confirmar o descarte."); setLoadedQuery(queryKey); return;
      }
      if (!active) return;
      loadedIncome.current = payload.household.allowIncome;
      loadedIdentity.current = nextIdentity;
      setQueryError(""); setAccessError(null); setData(payload);
      if (currentScope.current.key === `:${month}`) currentScope.current = { key: `${payload.household.id}:${month}`, version: currentScope.current.version + 1 };
      setHouseholdSelection(current => adoptLoadedHousehold(current, String(payload.household!.id)));
      const person = payload.currentMember || payload.members[0]?.name || "";
      setForm(current => ({ ...current, person: current.person || person }));
      setFormBaseline(current => ({ ...current, person: current.person || person }));
      setIncomeForm(current => ({ ...current, person: current.person || person }));
      setIncomeFormBaseline(current => ({ ...current, person: current.person || person }));
      const nextFilterContext = `${payload.household.id}:${month}`;
      const sameFilterContext = filterContext.current === nextFilterContext;
      const validCategories = ["uncategorized", ...payload.categories.filter(c => c.kind === "expense").map(c => String(c.id))];
      const validPayments = [...payload.payments.map(p => p.key), ...payload.expenses.map(e => e.paymentMethod).filter((key): key is string => key !== null)];
      setExpenseCategory(category => reconcileExpenseFilters({ category, payment: "all" }, sameFilterContext, validCategories, validPayments).category);
      setExpensePayment(payment => reconcileExpenseFilters({ category: "all", payment }, sameFilterContext, validCategories, validPayments).payment);
      filterContext.current = nextFilterContext;
      setIncomeCategory("all"); setCategoryFilter(payload.household.allowIncome ? "all" : "expense");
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
  }, [month, requestedHousehold, refreshKey, queryKey, financeClient, setForm, setIncomeForm, setFormBaseline, setIncomeFormBaseline, setIncomeEdit]);
  const writeHeaders = { "Content-Type": "application/json", ...(selectedHousehold ? { "x-household-id": selectedHousehold } : {}) };

  const total = useMemo(() => data.expenses.reduce((sum, item) => sum + item.amountCents, 0), [data]);
  const byCategory = useMemo(() => groupExpenseCategories(data.expenses).map(row => ({...row,color:categoryChartColor(data.categories.find(c=>c.name===row.name&&c.kind==="expense")??{name:row.name})})), [data]);
  const byPayment = useMemo(() => groupTotals(data.expenses, item => paymentIsCard(item.paymentMethod, data.payments) ? "cards" : `payment:${item.paymentMethod ?? ""}`), [data]);
  const cardKeys = new Set([...data.payments.filter(payment => paymentIsCard(payment.key, data.payments)).map(payment => payment.key), ...data.expenses.filter(item => paymentIsCard(item.paymentMethod, data.payments)).map(item => item.paymentMethod!)]);
  const cardTotals = [...cardKeys].map(key => ({ name: paymentName(key), total: data.expenses.filter(item => item.paymentMethod === key).reduce((sum, item) => sum + item.amountCents, 0) }));
  const cardsTotal = cardTotals.reduce((sum, item) => sum + item.total, 0);
  const expensePeriodData = useReportData(financeClient,data,selectedHousehold,month,expenseReportPeriod?.months??[month]);
  const baseExpenses = useMemo(()=>expenseReportPeriod ? expensePeriodData.result?.expenses??[] : data.expenses,[expenseReportPeriod,expensePeriodData.result,data.expenses]);
  const filteredExpenses = useMemo(() => baseExpenses.filter(item => (expenseCategory === "all" || (expenseCategory === "uncategorized" ? item.categoryId===null : String(item.categoryId) === expenseCategory)) && (expensePayment === "all" || item.paymentMethod === expensePayment)), [baseExpenses, expenseCategory, expensePayment]);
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
      setTab("gastos"); setNotice("Salvando gasto…", "info");
      try {
        const response = await financeClient.write("/api/finance", { method: "POST", headers: writeHeaders, body: JSON.stringify({ type: "expense", ...form }) });
        const result = await response.json() as { error?: string; installments?: number; expenses?: Expense[] };
      if (!isCurrent()) return;
        if (!response.ok || !Array.isArray(result.expenses) || !result.expenses.length) { setData(current => ({ ...current, expenses: current.expenses.filter(item => !temporaryIds.has(item.id)) })); return setNotice(result.error ?? "Não foi possível salvar.", "error"); }
        setData(current => ({ ...current, expenses: [...current.expenses.filter(item => !temporaryIds.has(item.id)), ...(result.expenses ?? []).filter(item => expenseInMonth(item, month))].sort((a,b) => expenseDateKey(a).localeCompare(expenseDateKey(b)) || a.id - b.id) }));
        resetForm({ ...form, amount: "", description: "", installments: "1", occurredAt: today() });
        setNotice(result.installments && result.installments > 1 ? `${result.installments} parcelas lançadas nos próximos meses.` : "Gasto salvo com sucesso.", "success");
      } catch { if (!isCurrent()) return; setData(current => ({ ...current, expenses: current.expenses.filter(item => !temporaryIds.has(item.id)) })); setNotice("Falha de conexão. A operação não foi confirmada; confira os registros antes de tentar novamente. Seus dados continuam preenchidos.", "error"); }
      finally { setSavingExpense(false); }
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
      resetCategoryName(""); setNotice(`Categoria de ${categoryKind === "income" ? "entrada" : "gasto"} criada.`, "success");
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
      resetExpenseCategoryName(""); setShowExpenseCategoryForm(false); setNotice("Categoria de gasto criada e selecionada.", "success");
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
      resetIncomeCategoryName(""); setShowIncomeCategoryForm(false); setNotice("Categoria de entrada criada e selecionada.", "success");
    });
  }

  function removeExpense(id: number) {
    const expense = baseExpenses.find(item => item.id === id);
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
        const result = await response.json() as { error?: string; deletedIds?: number[] };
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
      const response = await financeClient.write("/api/finance", { method: "PATCH", headers: writeHeaders, body: JSON.stringify({ type: "category", id: editingCategoryId, name, kind: editingCategoryKind, icon: editingCategoryIcon, color: editingCategoryColor }) });
      const result = await response.json() as { error?: string; category?: Category };
      if (!isCurrent()) return;
      if (!response.ok || !result.category) return setNotice(result.error ?? "Não foi possível editar a categoria.", "error");
      setData(current => ({ ...current, categories: current.categories.map(item => item.id === editingCategoryId ? { ...item, ...result.category! } : item), expenses: current.expenses.map(item => item.categoryId === editingCategoryId ? { ...item, category: name } : item), incomes: current.incomes.map(item => item.categoryId === editingCategoryId ? { ...item, category: name } : item) }));
      setEditingCategoryId(null); setEditingCategoryName(""); setNotice("Categoria atualizada.", "success");
    });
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
        setCategoryToDelete(null); if (editingCategoryId === id) setEditingCategoryId(null); setNotice("Categoria excluída.", "success");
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
      resetPaymentForm({ name: "", isCard: false }); setShowPaymentForm(false); setNotice("Forma de pagamento criada e selecionada.", "success");
    });
  }

  async function createHousehold(event: React.FormEvent) {
    event.preventDefault();
    if (!await mayDiscard(formDirty || incomeFormDirty || memberFormDirty || categoryNameDirty || categoryEditDirty || editorDirty || paymentFormDirty || expenseCategoryNameDirty || incomeCategoryNameDirty || importDraft.dirty)) return;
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
      resetAdminForm({ name: "", allowIncome: false, members: [{ name: "", email: "" }] });
      clearContextDrafts(); loadedIdentity.current = "";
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
      try {
        const response = await financeClient.write("/api/finance", { method: "POST", headers: writeHeaders, body: JSON.stringify({ type: "income", ...incomeForm }) });
        const result = await response.json() as { error?: string; income?: Income };
      if (!isCurrent()) return;
        if (!response.ok || !result.income) { setData(current => ({ ...current, incomes: current.incomes.filter(item => item.id !== temporary.id) })); return setNotice(result.error ?? "Não foi possível salvar a entrada.", "error"); }
        setData(current => ({ ...current, incomes: [...current.incomes.filter(item => item.id !== temporary.id), ...(result.income!.occurredAt.startsWith(month) ? [result.income!] : [])] }));
        resetIncomeForm({ ...incomeForm, amount: "", description: "", occurredAt: today() });
        setNotice("Entrada salva com sucesso.", "success");
      } catch { if (!isCurrent()) return; setData(current => ({ ...current, incomes: current.incomes.filter(item => item.id !== temporary.id) })); setNotice("Falha de conexão. A operação não foi confirmada; confira os registros antes de tentar novamente. Seus dados continuam preenchidos.", "error"); }
      finally { setSavingIncome(false); }
    });
  }

  async function removeIncome(id: number) {
    return runMutation("removeIncome", async isCurrent => {
      if (!await confirmAction("Deseja realmente apagar esta entrada?")) return;
      if (!isCurrent()) return;
      const index = data.incomes.findIndex(item => item.id === id), removed = data.incomes[index];
      if (!removed) return;
      const restore = () => setData(current => {
        if (current.incomes.some(item => item.id === id)) return current;
        const incomes = [...current.incomes]; incomes.splice(Math.min(index, incomes.length), 0, removed);
        return { ...current, incomes };
      });
      setData(current => ({ ...current, incomes: current.incomes.filter(item => item.id !== id) }));
      setNotice("Apagando entrada…", "info");
      try {
        const response = await financeClient.write(`/api/finance?type=income&id=${id}`, { method: "DELETE", headers: selectedHousehold ? { "x-household-id": selectedHousehold } : {} });
        const result = await response.json() as { error?: string };
        if (!isCurrent()) return;
        if (!response.ok || result.error) { restore(); setNotice(result.error ?? "Não foi possível apagar a entrada.", "error"); return; }
        setNotice("Entrada apagada.", "success");
      } catch {
        if (!isCurrent()) return;
        restore(); setNotice("Falha de conexão. A exclusão não foi confirmada; a entrada foi restaurada na tela. Confira os registros antes de tentar novamente.", "error");
      }
    });
  }

  async function setHouseholdIncome(householdId: number, allowIncome: boolean) {
    if (householdId === data.household?.id && !allowIncome && !await mayDiscard(incomeFormDirty || incomeCategoryNameDirty || Boolean(incomeEdit.id && incomeEditDirty))) return;
    return runMutation("setHouseholdIncome", async isCurrent => {
      try {
        const response = await financeClient.write("/api/admin/households", { method: "PATCH", headers: writeHeaders, body: JSON.stringify({ householdId, allowIncome }) });
        const result = await response.json() as { error?: string; household?: Household };
        if (!isCurrent()) return;
        if (!response.ok || !result.household || result.error) return setNotice(result.error ?? "Não foi possível alterar a configuração.", "error");
        if (data.household?.id === householdId) {
          if (!allowIncome) {
            loadedIncome.current = false;
            resetIncomeForm({ amount: "", description: "", categoryId: "", person: data.currentMember, occurredAt: today() });
            resetIncomeCategoryName(""); setIncomeEdit(current => ({ ...current, id: 0 }));
          }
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

  function startExpenseEdit(expense: Expense) {
    setNoticeState(null);
    resetExpenseEdit({ id: expense.id, amount: (expense.amountCents / 100).toFixed(2).replace(".", ","), description: expense.description ?? "", categoryId: expense.categoryId ? String(expense.categoryId) : "", paymentMethod: expense.paymentMethod ?? "", person: expense.person ?? "", occurredAt: expense.occurredAt ?? "", referenceMonth: expense.referenceMonth ?? month, imported: Boolean(expense.importBatchId) });
  }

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
      const result = await response.json() as { error?: string; expense?: Expense };
      if (!isCurrent()) return;
      if (!response.ok || !result.expense) return setNotice(result.error ?? "Não foi possível editar o gasto.", "error");
      setData(current => ({ ...current, expenses: current.expenses.map(item => item.id === result.expense!.id ? result.expense! : item).filter(item => expenseInMonth(item, month)).sort((a,b)=>expenseDateKey(a).localeCompare(expenseDateKey(b))||a.id-b.id) }));
      setExpenseEdit(current => ({ ...current, id: 0 })); setNotice("Gasto atualizado em todo o sistema.", "success");
    });
  }

  function startIncomeEdit(income: Income) {
    setNoticeState(null);
    resetIncomeEdit({ id: income.id, amount: (income.amountCents / 100).toFixed(2).replace(".", ","), description: income.description, categoryId: income.categoryId ? String(income.categoryId) : "", person: income.person, occurredAt: income.occurredAt });
  }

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
      setData(current => ({ ...current, incomes: current.incomes.map(item => item.id === result.income!.id ? result.income! : item).filter(item => item.occurredAt.startsWith(month)).sort((a,b)=>a.occurredAt.localeCompare(b.occurredAt)||a.id-b.id) }));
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
      resetMemberForm({ name: "", email: "" }); setNotice("Integrante adicionado à carteira.", "success");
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
      resetMemberEdit({ id: 0, name: "", email: "" }); setNotice("Integrante atualizado.", "success");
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
      if (memberEdit.id === member.id) resetMemberEdit({ id: 0, name: "", email: "" });
      setNotice("Integrante removido da carteira.", "success");
    });
  }

  function updateAdminMember(index:number, field:"name"|"email", value:string) {
    setAdminForm(current => ({ ...current, members: current.members.map((member, memberIndex) => memberIndex === index ? { ...member, [field]: value } : member) }));
  }

  async function applyMonth() {
    if (!isValidMonthInput(monthDraft)) return setNotice("Selecione um mês válido entre 2000 e 2200.", "error");
    if (monthDraft !== month && (editorDirty || importDraft.dirty)) setShowMonthPicker(false);
    if (monthDraft !== month && !await mayDiscard(editorDirty || importDraft.dirty)) return;
    if (monthDraft !== month) setImportDraft({ dirty: false, busy: false });
    setExpenseReportPeriod(null); reportNavigation.current={...reportNavigation.current,token:"",active:false};setSummaryList(null);
    changeScope(`${selectedHousehold}:${monthDraft}`); setMonth(monthDraft); setShowMonthPicker(false);
  }

  if (accessError) return <main className="access-page"><section className="access-card"><span className="access-code">{accessError.status}</span><div className="access-mark"><BrandMark size={48}/></div><p>FINANÇAS DA FAMÍLIA</p><h1>{accessError.status === 401 ? "Login necessário" : "Acesso não autorizado"}</h1><p>{accessError.message}</p><small>Peça ao administrador para cadastrar nesta carteira o e-mail da conta usada para entrar.</small><button className="primary" type="button" onClick={()=>window.location.reload()}>Tentar novamente</button></section></main>;

  const monthLabelRaw = new Date(`${month}-02T12:00:00`).toLocaleDateString("pt-BR", { month: "long", year: "numeric" });
  const monthLabel = monthLabelRaw.charAt(0).toUpperCase() + monthLabelRaw.slice(1);
  const incomeAvailable = loadedQuery === queryKey && !queryError && !isPending("setHouseholdIncome") && Boolean(data.household?.allowIncome);
  const navigationItems: NavigationItem[] = [{id:"resumo",icon:"home",label:"Resumo"},...(incomeAvailable ? [{id:"lancar",icon:"plus" as const,label:"Lançar"}] : [{id:"novo",icon:"plus" as const,label:"Novo gasto"}]),{id:"gastos",icon:"expenses",label:"Gastos"},...(incomeAvailable ? [{id:"entradas",icon:"income" as const,label:"Entradas"}] : []),{id:"categorias",icon:"categories",label:"Categorias"},{id:"relatorio",icon:"report",label:"Relatório"}];
  const mobilePrimaryItems = mobileNavigationItems;
  const openTab = (id:string) => { if ((id === "entradas" || id === "nova-entrada") && !incomeAvailable) return; setMobileMenu(null); setTab(id); window.scrollTo({ top: 0, behavior: "smooth" }); };
  const showSummaryList = (target:"gastos"|"entradas") => {
    if (target === "entradas" && !incomeAvailable) return;
    if (target === "gastos") { setExpenseCategory("all"); setExpensePayment("all"); setExpensePage(1); setExpenseReportPeriod(null); }
    else setIncomeCategory("all");
    const token=crypto.randomUUID();
    reportNavigation.current={token,active:true,source:"resumo",target};
    window.history.pushState({...window.history.state,financeReportToken:token},"");
    setSummaryList(target); openTab(target);
  };
  const returnToSummary = () => {
    if (reportNavigation.current.active && reportNavigation.current.source === "resumo") window.history.back();
    else { setSummaryList(null); openTab("resumo"); }
  };
  const summaryReturn = <div className="summary-list-return"><button type="button" className="secondary" onClick={returnToSummary}>Voltar ao Resumo</button></div>;
  const openMobileTab = (id:string) => {
    if (id === "lancar") {
      if (mobileLaunchTarget(incomeAvailable) === "novo") return openTab("novo");
      return setMobileMenu("launch");
    }
    openTab(id);
  };
  const sidebarActiveTab = incomeAvailable ? tab === "novo" || tab === "nova-entrada" ? "lancar" : tab : tab;
  const mobileActiveTab = mobileActiveDestination(tab);

  return <div className={`app-shell view-${tab}`}>
    <a className="skip-link" href="#main-content">Ir para o conteúdo principal</a>
    <AppSidebar items={navigationItems} tab={sidebarActiveTab} onNavigate={openMobileTab} isAdmin={data.isAdmin} households={data.households} selectedHousehold={selectedHousehold} householdName={data.household?.name ?? "Sua família"} onHouseholdChange={selectHousehold}/>
    <main id="main-content">
      <MobileWalletContext householdName={data.household?.name ?? "Sua família"} isAdmin={data.isAdmin}/>
      <PageHeader eyebrow="Controle familiar" title={tabTitle(tab)} monthLabel={tab === "gastos" && expenseReportPeriod ? expenseReportPeriod.label : monthLabel} onOpenMonth={()=>{setMonthDraft(month);setShowMonthPicker(true)}}/>
      {confirmation}
      {showImport && <div hidden={tab !== "gastos"}><Suspense fallback={<LoadingSkeleton/>}><ImportWorkspace key={`${selectedHousehold}-${month}`} month={month} data={data} householdId={selectedHousehold} onDraftChange={setImportDraft} onImported={(confirmed)=>{if (confirmed) setConfirmedImport({ householdId: selectedHousehold, month }); financeClient.invalidate();setRefreshKey(value=>value+1);}} onClose={()=>{setShowImport(false);setImportDraft({ dirty: false, busy: false });}}/></Suspense></div>}
      {confirmedImport?.householdId === selectedHousehold && confirmedImport.month === month && <StatusNotice tone="success" message="Importação concluída. Os gastos foram confirmados pelo servidor." onClose={() => setConfirmedImport(null)}/>}
      {notice && <StatusNotice message={notice.message} tone={notice.tone} onClose={() => setNoticeState(null)}/>}
      {isPending("setHouseholdIncome") || loadedQuery !== queryKey ? <LoadingSkeleton/> : queryError ? <div role="alert"><p>{queryError}</p><button className="primary" onClick={()=>{financeClient.invalidate();setRefreshKey(value=>value+1);}}>Tentar novamente</button></div> : <>
        {tab === "resumo" && <section>
          <FinancialSummary allowIncome={Boolean(data.household?.allowIncome)} monthLabel={monthLabel} expensesTotal={total} incomeTotal={incomeTotal} balance={balance} expenseCount={data.expenses.length} incomeCount={data.incomes.length} onShowExpenses={()=>showSummaryList("gastos")} onShowIncomes={()=>showSummaryList("entradas")}/>
          <div className="mobile-summary-actions mobile-only"><button type="button" className="primary" onClick={()=>openTab("novo")}><Icon name="plus"/>Novo gasto</button></div>
          <div className="mini-grid">{cardTotals.map(item => <Metric key={item.name} label={item.name} value={item.total}/>)}{cardTotals.length > 1 && <Metric label="Cartões somados" value={cardsTotal}/>}</div>
          <div className="content-grid"><Panel title="Onde você gastou" action={<button type="button" className="report-link" onClick={()=>openTab("relatorio")}>Ver relatório</button>}><Bars rows={byCategory}/></Panel><Panel title="Por pagamento"><Bars rows={byPayment.map(x => ({...x, name: x.name === "cards" ? "Cartões" : paymentName(x.name.slice("payment:".length) || null)}))}/></Panel></div>
        </section>}
        {tab === "novo" && <section className="narrow"><Panel className="mobile-form-panel" title="Registrar novo gasto" eyebrow="Novo lançamento"><form className="form" onSubmit={addExpense} aria-busy={savingExpense}>
          <label>Valor (R$)<input disabled={isPending("addExpense")} autoFocus inputMode="decimal" maxLength={16} placeholder="0,00" value={form.amount} onChange={e => setForm({...form, amount:e.target.value})} required /></label>
          <label className="wide">Onde foi gasto?<input disabled={isPending("addExpense")} maxLength={MAX_DESCRIPTION_LENGTH} placeholder="Ex.: Mercado Central" value={form.description} onChange={e => setForm({...form, description:e.target.value})} required /></label>
          <label>Categoria<div className="select-with-add"><select disabled={isPending("addExpense")} value={form.categoryId} onChange={e => setForm({...form, categoryId:e.target.value})}><option value="">Sem categoria</option>{expenseCategories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select><button disabled={isPending("addExpense")} className="add-inline" type="button" aria-label="Adicionar categoria de gasto" title="Adicionar categoria de gasto" onClick={()=>setShowExpenseCategoryForm(value=>!value)}>+</button></div></label>
          {showExpenseCategoryForm && <div className="payment-popover wide"><b>Nova categoria de gasto</b><div><input disabled={isPending("addExpense")} autoFocus maxLength={MAX_CATEGORY_LENGTH} placeholder="Ex.: Mercado ou Saúde" value={expenseCategoryName} onChange={e=>setExpenseCategoryName(e.target.value)} required/><button disabled={isPending("addExpense") || isPending("addExpenseCategory")} className="primary" type="button" onClick={event=>void addExpenseCategory(event)}>Adicionar</button><button disabled={isPending("addExpense")} className="secondary" type="button" onClick={()=>{resetExpenseCategoryName("");setShowExpenseCategoryForm(false)}}>Cancelar</button></div></div>}
          <label>Pagamento<div className="select-with-add"><select disabled={isPending("addExpense")} value={form.paymentMethod} onChange={e => setForm({...form, paymentMethod:e.target.value, installments:isCardPayment(e.target.value)?form.installments:"1"})} required><option value="">Selecione um pagamento</option>{payments.map(([v,l]) => <option key={v} value={v}>{l}</option>)}</select><button disabled={isPending("addExpense")} className="add-inline" type="button" aria-label="Adicionar forma de pagamento" title="Adicionar forma de pagamento" onClick={()=>setShowPaymentForm(value=>!value)}>+</button></div></label>
          {showPaymentForm && <div className="payment-popover wide"><b>Nova forma de pagamento</b><div><input disabled={isPending("addExpense")} autoFocus maxLength={MAX_CATEGORY_LENGTH} placeholder="Ex.: Pix ou Cartão João" value={paymentForm.name} onChange={e=>setPaymentForm({...paymentForm,name:e.target.value})} required/><label className="check-label"><input disabled={isPending("addExpense")} type="checkbox" checked={paymentForm.isCard} onChange={e=>setPaymentForm({...paymentForm,isCard:e.target.checked})}/> Permite parcelamento</label><button disabled={isPending("addExpense") || isPending("addPayment")} className="primary" type="button" onClick={event=>void addPayment(event)}>Adicionar</button><button disabled={isPending("addExpense")} className="secondary" type="button" onClick={()=>setShowPaymentForm(false)}>Cancelar</button></div></div>}
          {isCardPayment(form.paymentMethod) && <label>Número de parcelas<input disabled={isPending("addExpense")} type="number" inputMode="numeric" min={1} max={MAX_INSTALLMENTS} step={1} value={form.installments} onChange={e=>setForm({...form,installments:e.target.value})} required/><small className="field-help">O valor total será dividido entre os meses.</small></label>}
          <label>Quem lançou?<select disabled={isPending("addExpense")} value={form.person} onChange={e => setForm({...form, person:e.target.value})}>{data.members.map(member => <option key={member.id}>{member.name}</option>)}</select></label>
          <label>Data<input disabled={isPending("addExpense")} type="date" min="2000-01-01" max="2200-12-31" value={form.occurredAt} onChange={e => setForm({...form, occurredAt:e.target.value})} required /></label>
          <button className="primary wide" type="submit" disabled={savingExpense}>{savingExpense ? "Salvando…" : "Salvar gasto"}</button>
        </form></Panel></section>}
        {tab === "gastos" && <section>{summaryList === "gastos" && summaryReturn}{expenseReportPeriod && <div className="report-drilldown-banner"><span>{expenseReportPeriod.label}</span><button className="secondary" type="button" onClick={()=>{if(reportNavigation.current.active)window.history.back();else openTab("relatorio")}}>Voltar ao relatório</button><button className="secondary" type="button" onClick={()=>{setExpenseReportPeriod(null);reportNavigation.current={...reportNavigation.current,token:"",active:false};setSummaryList(null)}}>Ver somente o mês selecionado</button></div>}{expenseReportPeriod && expensePeriodData.loading ? <LoadingSkeleton/> : expenseReportPeriod && expensePeriodData.error ? <div role="alert"><p>{expensePeriodData.error}</p><button className="secondary" onClick={expensePeriodData.retry}>Tentar novamente</button></div> : <>{showImport ? null : <div className="expense-page-actions"><div><b>Migrou de uma planilha ou recebeu a fatura?</b><span>Importe e confira os gastos antes de salvar.</span></div><button className="primary" type="button" onClick={()=>setShowImport(true)}>Importar arquivo</button></div>}<div className="expense-filter"><MobileExpenseFilters key={`${selectedHousehold}:${month}`} applied={{ category: expenseCategory, payment: expensePayment }} categories={expenseCategories} payments={payments} onApply={filters => { setExpenseCategory(filters.category); setExpensePayment(filters.payment); setExpensePage(1); }}/><div className="expense-filter-fields"><label>Filtrar por categoria<select value={expenseCategory} onChange={e=>{setExpenseCategory(e.target.value);setExpensePage(1)}}><option value="all">Todas as categorias</option><option value="uncategorized">Sem categoria</option>{expenseCategories.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label><label>Filtrar por pagamento<select value={expensePayment} onChange={e=>{setExpensePayment(e.target.value);setExpensePage(1)}}><option value="all">Todos os pagamentos</option>{payments.map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label></div><div className="expense-filter-summary"><span>{filteredExpenses.length} gasto{filteredExpenses.length === 1 ? "" : "s"} no período</span><strong>{formatMoney(filteredTotal)}</strong></div></div><ExpenseTable filteredEmpty={baseExpenses.length > 0 && filteredExpenses.length === 0} expenses={visibleFilteredExpenses} paymentOptions={payments} paymentName={paymentName} onDelete={removeExpense} onEdit={startExpenseEdit}/>{expensePageCount > 1 && <nav className="import-pagination" aria-label="Páginas dos gastos"><button className="secondary" type="button" disabled={safeExpensePage === 1} onClick={()=>setExpensePage(safeExpensePage - 1)}>Anterior</button><span>Página {safeExpensePage} de {expensePageCount}</span><button className="secondary" type="button" disabled={safeExpensePage === expensePageCount} onClick={()=>setExpensePage(safeExpensePage + 1)}>Próxima</button></nav>}</>}</section>}
        {tab === "nova-entrada" && data.household?.allowIncome && <section className="narrow"><Panel className="mobile-form-panel" title="Adicionar entrada" eyebrow="Receita"><form className="income-form" onSubmit={addIncome} aria-busy={savingIncome}><label>Valor (R$)<input disabled={isPending("addIncome")} autoFocus inputMode="decimal" maxLength={16} placeholder="0,00" value={incomeForm.amount} onChange={event=>setIncomeForm({...incomeForm,amount:event.target.value})} required/></label><label>Descrição<input disabled={isPending("addIncome")} maxLength={MAX_DESCRIPTION_LENGTH} placeholder="Ex.: Salário" value={incomeForm.description} onChange={event=>setIncomeForm({...incomeForm,description:event.target.value})} required/></label><label>Categoria<div className="select-with-add"><select disabled={isPending("addIncome")} value={incomeForm.categoryId} onChange={event=>setIncomeForm({...incomeForm,categoryId:event.target.value})} required><option value="">Selecione uma categoria</option>{incomeCategories.map(category=><option key={category.id} value={category.id}>{category.name}</option>)}</select><button disabled={isPending("addIncome")} className="add-inline" type="button" aria-label="Adicionar categoria de entrada" title="Adicionar categoria de entrada" onClick={()=>setShowIncomeCategoryForm(value=>!value)}>+</button></div></label>{showIncomeCategoryForm && <div className="payment-popover"><b>Nova categoria de entrada</b><div><input disabled={isPending("addIncome")} autoFocus maxLength={MAX_CATEGORY_LENGTH} placeholder="Ex.: Salário ou Benefício" value={incomeCategoryName} onChange={event=>setIncomeCategoryName(event.target.value)} required/><button disabled={isPending("addIncome") || isPending("addIncomeCategory")} className="primary" type="button" onClick={event=>void addIncomeCategory(event)}>Adicionar</button><button disabled={isPending("addIncome")} className="secondary" type="button" onClick={()=>{resetIncomeCategoryName("");setShowIncomeCategoryForm(false)}}>Cancelar</button></div></div>}<label>Quem lançou?<select disabled={isPending("addIncome")} value={incomeForm.person || data.currentMember} onChange={event=>setIncomeForm({...incomeForm,person:event.target.value})} required><option value="">Selecione</option>{data.members.map(member=><option key={member.id} value={member.name}>{member.name}</option>)}</select></label><label>Data<input disabled={isPending("addIncome")} type="date" min="2000-01-01" max="2200-12-31" value={incomeForm.occurredAt} onChange={event=>setIncomeForm({...incomeForm,occurredAt:event.target.value})} required/></label><button className="primary" type="submit" disabled={savingIncome}>{savingIncome ? "Salvando…" : "Salvar entrada"}</button></form></Panel></section>}
        {tab === "entradas" && data.household?.allowIncome && <section>{summaryList === "entradas" && summaryReturn}<div className="income-month-head"><div><span>Entradas do mês</span><strong>{formatMoney(incomeTotal)}</strong></div><small>{data.incomes.length} entrada{data.incomes.length === 1 ? "" : "s"} em {monthLabel}</small></div><Panel title="Entradas por categoria"><Bars rows={incomeByCategory} emptyText="Sem entradas neste mês."/></Panel><div className="income-history"><div className="expense-filter"><label>Filtrar entradas por categoria<select value={incomeCategory} onChange={event=>setIncomeCategory(event.target.value)}><option value="all">Todas as categorias</option>{incomeCategories.map(category=><option key={category.id} value={category.id}>{category.name}</option>)}{data.incomes.some(item=>item.categoryId===null)&&<option value="uncategorized">Sem categoria</option>}</select></label><div className="expense-filter-summary"><span>{filteredIncomes.length} entrada{filteredIncomes.length === 1 ? "" : "s"} no mês</span><strong>{formatMoney(filteredIncomeTotal)}</strong></div></div><Panel title={`Entradas de ${monthLabel}`}><IncomeTable incomes={filteredIncomes} busy={isPending("removeIncome")} onDelete={removeIncome} onEdit={startIncomeEdit}/></Panel></div></section>}
        {tab === "categorias" && <section className="narrow"><Panel className="category-manager" title="Categorias" eyebrow="Organização"><nav className="mobile-section-links mobile-only" aria-label="Atalhos de categorias"><a href="#category-list">Ver categorias</a><a href="#category-name">Nova categoria</a></nav><form aria-busy={isPending("addCategory")} className={`category-form${data.household?.allowIncome ? "" : " expense-only"}`} onSubmit={addCategory}><label className="sr-only" htmlFor="category-name">Nome da categoria</label><input disabled={isPending("addCategory")} id="category-name" maxLength={MAX_CATEGORY_LENGTH} placeholder="Nova categoria" value={categoryName} onChange={e=>setCategoryName(e.target.value)} required/>{data.household?.allowIncome && <select disabled={isPending("addCategory")} aria-label="Usar categoria em" value={categoryKind} onChange={event=>setCategoryKind(event.target.value as CategoryKind)}><option value="expense">Saídas</option><option value="income">Entradas</option></select>}<button disabled={isPending("addCategory")} className="primary">Adicionar</button></form>{data.household?.allowIncome && <div className="category-filter"><span>Mostrar categorias</span><div role="group" aria-label="Filtrar categorias"><button type="button" className={categoryFilter === "income" ? "active" : ""} onClick={()=>setCategoryFilter("income")}>Entradas</button><button type="button" className={categoryFilter === "expense" ? "active" : ""} onClick={()=>setCategoryFilter("expense")}>Saídas</button><button type="button" className={categoryFilter === "all" ? "active" : ""} onClick={()=>setCategoryFilter("all")}>Todas</button></div></div>}<div className="category-list" id="category-list" tabIndex={-1}>{(["expense", ...(data.household?.allowIncome ? ["income"] : [])] as CategoryKind[]).map(kind => { const group = visibleCategories.filter(category => category.kind === kind); return group.length ? <section className="category-group" key={kind} aria-labelledby={`category-group-${kind}`}><h3 id={`category-group-${kind}`}>{kind === "income" ? "Entradas" : "Gastos"}<span>{group.length}</span></h3><div className="category-group-list">{group.map(c=><button type="button" className="category-item category-open" key={c.id} onClick={()=>{setNoticeState(null);setEditingCategoryId(c.id);setEditingCategoryName(c.name);setEditingCategoryKind(c.kind);const appearance=resolvedCategoryAppearance(c);setEditingCategoryIcon(appearance.icon);setEditingCategoryColor(appearance.tone)}} aria-label={`Editar categoria ${c.name}`}><CategoryIdentity category={c}/><span className="category-chevron" aria-hidden="true"><Icon name="chevronRight"/></span></button>)}</div></section> : null; })}{!visibleCategories.length&&<Empty text="Nenhuma categoria neste filtro."/>}</div></Panel></section>}
        {tab === "admin" && data.isAdmin && <section className="admin-grid"><nav className="mobile-section-links mobile-only" aria-label="Atalhos administrativos"><a href="#admin-members">Integrantes</a><a href="#admin-features">Permissões</a><a href="#admin-create">Nova família</a><a href="#admin-backup">Backup</a></nav><div className="admin-members-panel" id="admin-backup" tabIndex={-1}><AdminBackup /></div><Panel title="Cadastrar nova família" eyebrow="Nova carteira"><form id="admin-create" aria-busy={isPending("createHousehold")} className="admin-form" onSubmit={createHousehold}><label>Nome da família<input disabled={isPending("createHousehold")} autoFocus maxLength={MAX_NAME_LENGTH} placeholder="Ex.: Família Taty e Rildo" value={adminForm.name} onChange={event=>setAdminForm({...adminForm,name:event.target.value})} required/></label><label className="feature-toggle"><input disabled={isPending("createHousehold")} type="checkbox" checked={adminForm.allowIncome} onChange={event=>setAdminForm({...adminForm,allowIncome:event.target.checked})}/><span><b>Permitir entrada e saída de dinheiro</b><small>Adiciona a aba Entradas e o saldo mensal desta família.</small></span></label><div className="admin-members"><div className="admin-members-head"><b>Integrantes iniciais</b><button type="button" className="secondary" disabled={adminForm.members.length >= MAX_MEMBERS} onClick={()=>setAdminForm(current=>({...current,members:[...current.members,{name:"",email:""}]}))}><Icon name="plus"/> Integrante</button></div>{adminForm.members.map((member,index)=><div className="admin-member" key={index}><input disabled={isPending("createHousehold")} maxLength={MAX_NAME_LENGTH} placeholder="Nome" aria-label={`Nome do integrante ${index+1}`} value={member.name} onChange={event=>updateAdminMember(index,"name",event.target.value)}/><input disabled={isPending("createHousehold")} type="email" maxLength={MAX_EMAIL_LENGTH} placeholder="E-mail de acesso" aria-label={`E-mail do integrante ${index+1}`} value={member.email} onChange={event=>updateAdminMember(index,"email",event.target.value)}/>{adminForm.members.length>1&&<IconButton icon="trash" tone="danger" label={`Remover integrante ${index+1}`} onClick={()=>setAdminForm(current=>({...current,members:current.members.filter((_,memberIndex)=>memberIndex!==index)}))}/>}</div>)}</div><button disabled={isPending("createHousehold")} className="primary" type="submit">Criar carteira da família</button></form></Panel><Panel title="Funcionalidades por família" eyebrow="Permissões"><div className="household-settings" id="admin-features" tabIndex={-1}>{data.households.map(household=><label className="feature-toggle" key={household.id}><input type="checkbox" checked={household.allowIncome} onChange={event=>void setHouseholdIncome(household.id,event.target.checked)}/><span><b>{household.name}</b><small>{household.allowIncome ? "Entradas e saídas habilitadas" : "Somente controle de gastos"}</small></span></label>)}</div></Panel><div className="admin-members-panel" id="admin-members" tabIndex={-1}><Panel title={`Integrantes de ${data.household?.name ?? "carteira"}`} eyebrow="Acessos"><form aria-busy={isPending("saveMember")} className="member-manager-form" onSubmit={saveMember}><input disabled={isPending("saveMember")} maxLength={MAX_NAME_LENGTH} placeholder="Nome" aria-label="Nome do integrante" value={memberForm.name} onChange={event=>setMemberForm({...memberForm,name:event.target.value})} required/><input disabled={isPending("saveMember")} type="email" maxLength={MAX_EMAIL_LENGTH} placeholder="E-mail de acesso" aria-label="E-mail do integrante" value={memberForm.email} onChange={event=>setMemberForm({...memberForm,email:event.target.value})} required/><button disabled={isPending("saveMember")} className="primary" type="submit">Adicionar integrante</button></form><div className="managed-members">{data.members.map(member=><div key={member.id}><div><b>{member.name}</b><small>{member.email}</small></div><div className="category-actions"><IconButton icon="edit" label={`Editar ${member.name}`} onClick={()=>resetMemberEdit({id:member.id,name:member.name,email:member.email})}/><IconButton icon="trash" tone="danger" label={`Remover ${member.name}`} onClick={()=>void removeMember(member)}/></div></div>)}</div><small className="admin-help">Este painel controla quem pertence à carteira selecionada. Pessoas que não estiverem nesta lista recebem a mensagem de acesso inválido.</small></Panel></div></section>}
        {tab === "relatorio" && <FinanceReports client={financeClient} data={data} household={selectedHousehold} month={month} range={reportRange} onRange={setReportRange} paymentName={paymentName} onCategory={(id,months,label)=>{setExpenseCategory(id===null?"uncategorized":String(id));setExpensePayment("all");setExpensePage(1);setExpenseReportPeriod({months,label});const token=crypto.randomUUID();setSummaryList(null);reportNavigation.current={token,active:true,source:"relatorio",target:"gastos"};window.history.pushState({...window.history.state,financeReportToken:token},"");openTab("gastos")}}/>}
      </>}
    </main>
    <MobileNavigation items={mobilePrimaryItems} tab={mobileActiveTab} onNavigate={openMobileTab}/>
    {mobileMenu === "launch"&&<DialogFrame titleId="mobile-launch-title" title="O que deseja lançar?" description="Escolha o tipo de movimentação." onClose={()=>setMobileMenu(null)} className="mobile-action-sheet"><div className="mobile-action-grid"><button type="button" className="mobile-expense-action" onClick={()=>openTab("novo")}>Nova saída</button><button type="button" className="mobile-income-action" onClick={()=>openTab("nova-entrada")}>Nova entrada</button></div><div className="mobile-only"><button type="button" className="secondary mobile-income-history" onClick={()=>openTab("entradas")}><Icon name="income"/>Ver entradas</button></div></DialogFrame>}
    {showMonthPicker&&<DialogFrame titleId="month-modal-title" title="Selecionar mês" description="Escolha o período que deseja consultar." onClose={closeMonthPicker} className="month-modal"><div className="month-modal-fields"><label>Mês<select value={monthDraft.split("-")[1]} onChange={event=>setMonthDraft(`${monthDraft.split("-")[0]}-${event.target.value}`)}>{monthNames.map((name,index)=><option key={name} value={String(index+1).padStart(2,"0")}>{name}</option>)}</select></label><label>Ano<select value={monthDraft.split("-")[0]} onChange={event=>setMonthDraft(`${event.target.value}-${monthDraft.split("-")[1]}`)}>{Array.from({length:201},(_,index)=>2200-index).map(year=><option key={year} value={year}>{year}</option>)}</select></label></div><div className="month-modal-actions"><button type="button" className="month-reset" onClick={()=>setMonthDraft(monthKey())}>Hoje</button><button type="button" className="month-confirm" aria-label="Confirmar mês selecionado" onClick={applyMonth}><span className="desktop-only"><Icon name="check"/></span><span className="mobile-only">Aplicar</span></button></div></DialogFrame>}
    {expenseToDelete&&<DialogFrame titleId="expense-delete-title" title="Excluir gasto?" description={expenseToDelete.installmentGroupId ? "Todas as parcelas desta compra também serão excluídas, inclusive as de outros meses." : "Esta ação não pode ser desfeita."} onClose={closeExpenseDelete} className="delete-confirm-modal" footer={<><button className="secondary" type="button" disabled={deletingExpense} onClick={closeExpenseDelete}>Cancelar</button><button className="danger-button" type="button" disabled={deletingExpense} onClick={()=>void confirmExpenseDeletion()}>{deletingExpense ? "Excluindo…" : "Excluir gasto"}</button></>}><div className="delete-confirm-copy"><span aria-hidden="true"><Icon name="trash"/></span><div><b>{expenseToDelete.description ?? "Gasto sem descrição"}</b><small>{formatMoney(expenseToDelete.amountCents)}</small></div></div>{expenseDeleteError&&<p className="delete-confirm-error" role="alert">{expenseDeleteError}</p>}</DialogFrame>}
    {editingCategoryId !== null && <div hidden={categoryToDelete !== null}><CategoryEditor key={editingCategoryId} name={editingCategoryName} icon={editingCategoryIcon} color={editingCategoryColor} kind={editingCategoryKind} busy={isPending("editCategory") || deletingCategory} error={notice?.tone === "error" ? notice.message : undefined} onName={setEditingCategoryName} onIcon={setEditingCategoryIcon} onColor={setEditingCategoryColor} onSave={editCategory} onDelete={()=>removeCategory(editingCategoryId)} onClose={()=>setEditingCategoryId(null)}/></div>}
    {categoryToDelete&&<DialogFrame titleId="category-delete-title" title="Excluir categoria?" description="Esta ação não pode ser desfeita. Categorias com lançamentos vinculados não podem ser excluídas." onClose={closeCategoryDelete} className="delete-confirm-modal" footer={<><button className="secondary" type="button" disabled={deletingCategory} onClick={closeCategoryDelete}>Cancelar</button><button className="danger-button" type="button" disabled={deletingCategory} onClick={()=>void confirmCategoryDeletion()}>{deletingCategory ? "Excluindo…" : "Excluir categoria"}</button></>}><div className="delete-confirm-copy"><span aria-hidden="true"><Icon name="trash"/></span><div><b>{categoryToDelete.name}</b><small>{categoryToDelete.kind === "income" ? "Categoria de entrada" : "Categoria de saída"}</small></div></div>{categoryDeleteError&&<p className="delete-confirm-error" role="alert">{categoryDeleteError}</p>}</DialogFrame>}    {expenseEdit.id > 0 && <EditorFrame busy={isPending("updateExpense")} error={notice?.tone === "error" ? notice.message : undefined} titleId="expense-edit-title" title="Editar gasto" onClose={() => setExpenseEdit(current => ({ ...current, id: 0 }))}>{close => <form aria-busy={isPending("updateExpense")} className="form" onSubmit={updateExpense}><label>Valor (R$)<input disabled={isPending("updateExpense")} autoFocus inputMode="decimal" maxLength={16} value={expenseEdit.amount} onChange={event=>setExpenseEdit({...expenseEdit,amount:event.target.value})} required/></label><label className="wide">Onde foi gasto?<input disabled={isPending("updateExpense")} maxLength={MAX_DESCRIPTION_LENGTH} value={expenseEdit.description} onChange={event=>setExpenseEdit({...expenseEdit,description:event.target.value})} required={!expenseEdit.imported}/></label><label>Categoria<select disabled={isPending("updateExpense")} value={expenseEdit.categoryId} onChange={event=>setExpenseEdit({...expenseEdit,categoryId:event.target.value})}><option value="">Sem categoria</option>{expenseCategories.map(category=><option key={category.id} value={category.id}>{category.name}</option>)}</select></label><label>Pagamento<select disabled={isPending("updateExpense")} value={expenseEdit.paymentMethod} onChange={event=>setExpenseEdit({...expenseEdit,paymentMethod:event.target.value})} required={!expenseEdit.imported}><option value="">Não informado</option>{payments.map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label><label>Quem lançou?<select disabled={isPending("updateExpense")} value={expenseEdit.person} onChange={event=>setExpenseEdit({...expenseEdit,person:event.target.value})} required={!expenseEdit.imported}><option value="">Não informado</option>{data.members.map(member=><option key={member.id} value={member.name}>{member.name}</option>)}</select></label><label>Data<input disabled={isPending("updateExpense")} type="date" min="2000-01-01" max="2200-12-31" value={expenseEdit.occurredAt} onChange={event=>setExpenseEdit({...expenseEdit,occurredAt:event.target.value})} required={!expenseEdit.imported}/></label>{expenseEdit.imported&&<label>Mês de destino<input disabled={isPending("updateExpense")} type="month" min="2000-01" max="2200-12" value={expenseEdit.referenceMonth} onChange={event=>setExpenseEdit({...expenseEdit,referenceMonth:event.target.value})} required/></label>}<div className="modal-actions wide"><button disabled={isPending("updateExpense")} className="secondary" type="button" onClick={close}>Cancelar</button><button disabled={isPending("updateExpense")} className="primary" type="submit">Salvar gasto</button></div></form>}</EditorFrame>}
    {incomeEdit.id > 0 && <EditorFrame busy={isPending("updateIncome")} error={notice?.tone === "error" ? notice.message : undefined} titleId="income-edit-title" title="Editar entrada" onClose={() => setIncomeEdit(current => ({ ...current, id: 0 }))}>{close => <form aria-busy={isPending("updateIncome")} className="income-form" onSubmit={updateIncome}><label>Valor (R$)<input disabled={isPending("updateIncome")} autoFocus inputMode="decimal" maxLength={16} value={incomeEdit.amount} onChange={event=>setIncomeEdit({...incomeEdit,amount:event.target.value})} required/></label><label>Descrição<input disabled={isPending("updateIncome")} maxLength={MAX_DESCRIPTION_LENGTH} value={incomeEdit.description} onChange={event=>setIncomeEdit({...incomeEdit,description:event.target.value})} required/></label><label>Categoria<select disabled={isPending("updateIncome")} value={incomeEdit.categoryId} onChange={event=>setIncomeEdit({...incomeEdit,categoryId:event.target.value})} required><option value="">Selecione uma categoria</option>{incomeCategories.map(category=><option key={category.id} value={category.id}>{category.name}</option>)}</select></label><label>Quem lançou?<select disabled={isPending("updateIncome")} value={incomeEdit.person} onChange={event=>setIncomeEdit({...incomeEdit,person:event.target.value})} required>{data.members.map(member=><option key={member.id} value={member.name}>{member.name}</option>)}</select></label><label>Data<input disabled={isPending("updateIncome")} type="date" min="2000-01-01" max="2200-12-31" value={incomeEdit.occurredAt} onChange={event=>setIncomeEdit({...incomeEdit,occurredAt:event.target.value})} required/></label><div className="modal-actions"><button disabled={isPending("updateIncome")} className="secondary" type="button" onClick={close}>Cancelar</button><button disabled={isPending("updateIncome")} className="primary" type="submit">Salvar entrada</button></div></form>}</EditorFrame>}
    {memberEdit.id > 0 && <EditorFrame busy={isPending("updateMember")} error={notice?.tone === "error" ? notice.message : undefined} titleId="member-edit-title" title="Editar integrante" onClose={() => setMemberEdit(current => ({ ...current, id: 0 }))}>{close => <form aria-busy={isPending("updateMember")} className="income-form" onSubmit={updateMember}><label>Nome<input disabled={isPending("updateMember")} autoFocus maxLength={MAX_NAME_LENGTH} value={memberEdit.name} onChange={event=>setMemberEdit({...memberEdit,name:event.target.value})} required/></label><label>E-mail de acesso<input disabled={isPending("updateMember")} type="email" maxLength={MAX_EMAIL_LENGTH} value={memberEdit.email} onChange={event=>setMemberEdit({...memberEdit,email:event.target.value})} required/></label><p className="member-edit-help">Ao trocar o e-mail, o acesso anterior é removido e a nova conta precisa entrar usando exatamente este endereço.</p><div className="modal-actions"><button disabled={isPending("updateMember")} className="secondary" type="button" onClick={close}>Cancelar</button><button disabled={isPending("updateMember")} className="primary" type="submit">Salvar integrante</button></div></form>}</EditorFrame>}
  </div>;
}

function tabTitle(tab:string) { return ({resumo:"Visão geral",novo:"Adicionar gasto","nova-entrada":"Adicionar entrada",gastos:"Histórico de gastos",entradas:"Entradas e saldo",categorias:"Suas categorias",relatorio:"Relatórios",admin:"Painel administrativo"} as Record<string,string>)[tab]; }
function addMonths(date:string,offset:number) { const [year,month,day]=date.split("-").map(Number); const first=new Date(Date.UTC(year,month-1+offset,1)); const lastDay=new Date(Date.UTC(first.getUTCFullYear(),first.getUTCMonth()+1,0)).getUTCDate(); return `${first.getUTCFullYear()}-${String(first.getUTCMonth()+1).padStart(2,"0")}-${String(Math.min(day,lastDay)).padStart(2,"0")}`; }
function expenseInMonth(expense: Expense, month: string) { return expense.referenceMonth ? expense.referenceMonth === month : Boolean(expense.occurredAt?.startsWith(month)); }
function expenseDateKey(expense: Expense) { return expense.occurredAt ?? `${expense.referenceMonth ?? "9999-12"}-31`; }
