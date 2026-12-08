"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { Account, Area, Budget, Category, CategoryRule, ImportBatch, RecurringStatus, Transaction } from "../types";
import type { RecurringCharge } from "../detect/recurring";
import { AREAS, CATEGORIES, SEED_RULES } from "../data/seed";
import { buildMockData } from "../data/mock";
import { applyRules, sortRules, evaluateRules } from "../rules/engine";
import { extractMerchant } from "../import/normalize";
import { hashRows } from "../import/hash";
import type { ParsedRow } from "../import/csv";
import { supabaseBrowser, supabaseEnabled } from "../supabase/client";
import { type Backend, type LoadedData, newId } from "./backend";
import { supabaseBackend } from "./supabaseBackend";

// App state, kept in memory and updated optimistically. Each change is then
// persisted by the backend: Supabase when configured, otherwise this device's
// localStorage with test data (prototype mode).

const STORAGE_KEY = "financas:proto:v1";

type State = LoadedData;

export interface ImportPreviewRow extends ParsedRow {
  hash: string;
  isDuplicate: boolean;
}

export interface FinanceStore extends State {
  ready: boolean;
  mode: Backend["kind"];
  loadError: string | null;
  syncError: string | null;
  categoryById: Map<string, Category>;
  areaById: Map<string, Area>;
  accountById: Map<string, Account>;
  updateTransaction(id: string, patch: { categoryId: string | null; areaId: string | null; note: string }): void;
  /** Count of existing transactions a merchant rule would change. */
  previewMerchantRule(merchant: string, categoryId: string | null, areaId: string | null): number;
  createMerchantRule(merchant: string, categoryId: string | null, areaId: string | null): number;
  deleteRule(id: string): void;
  /** Add a movement paid or received in cash (goes to the "Dinheiro" account). */
  addCashTransaction(input: CashInput): Transaction;
  /** Only movements entered by hand can be deleted; bank ones would come back on the next sync. */
  deleteTransaction(id: string): void;
  previewImport(accountId: string, rows: ParsedRow[]): Promise<ImportPreviewRow[]>;
  commitImport(accountId: string, fileName: string, rows: ImportPreviewRow[], errorCount: number): ImportBatch & { categorised: number };
  addAccount(a: Pick<Account, "name" | "bankName" | "ibanLast4" | "type">): void;
  renameAccount(id: string, name: string): void;
  setRecurringStatus(charge: RecurringCharge, status: RecurringStatus): void;
  /** Create (no id) or update a budget. */
  saveBudget(b: Omit<Budget, "id" | "createdAt"> & { id?: string }): void;
  deleteBudget(id: string): void;
  reset(): Promise<void>;
  signOut(): Promise<void>;
  /** Re-read everything from the backend (after a bank sync). */
  reload(): Promise<void>;
  dismissSyncError(): void;
}

export interface CashInput {
  bookedAt: string;
  /** Negative = money out. */
  amountCents: number;
  description: string;
  categoryId: string | null;
  areaId: string | null;
  note: string;
}

const CASH_ACCOUNT: Omit<Account, "id"> = {
  name: "Dinheiro",
  bankName: "",
  ibanLast4: "",
  type: "cash",
  currency: "EUR",
  balanceCents: 0,
  balanceAt: "",
  provider: "manual",
};

const Ctx = createContext<FinanceStore | null>(null);

async function freshMockState(): Promise<State> {
  const { accounts, transactions } = await buildMockData();
  return { accounts, transactions, rules: SEED_RULES, batches: [], connections: [], recurring: {}, budgets: [], hints: [], categories: CATEGORIES, areas: AREAS, memberName: null };
}

const mockBackend: Backend = {
  kind: "mock",
  async load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) return { categories: CATEGORIES, areas: AREAS, memberName: null, connections: [], recurring: {}, budgets: [], hints: [], ...JSON.parse(raw) };
    } catch {
      // storage blocked or corrupt: fall back to fresh test data
    }
    return freshMockState();
  },
  // The whole state is saved to localStorage by the provider.
  async updateTransaction() {},
  async updateClassification() {},
  async insertRule() {},
  async deleteRule() {},
  async insertTransaction() {},
  async deleteTransaction() {},
  async insertImport() {},
  async upsertAccount() {},
  async renameAccount() {},
  async setRecurring() {},
  async upsertBudget() {},
  async deleteBudget() {},
  async signOut() {},
};

function merchantRule(merchant: string, categoryId: string | null, areaId: string | null): CategoryRule {
  return {
    id: newId(),
    matchField: "merchant",
    matchType: "contains",
    pattern: merchant,
    categoryId,
    areaId,
    priority: 100, // user rules beat starter rules
    source: "user",
    createdAt: new Date().toISOString(),
  };
}

const byDateDesc = (a: Transaction, b: Transaction) => b.bookedAt.localeCompare(a.bookedAt) || a.id.localeCompare(b.id);

export function FinanceProvider({ children }: { children: React.ReactNode }) {
  const backend = useMemo<Backend>(() => (supabaseEnabled ? supabaseBackend(supabaseBrowser()) : mockBackend), []);
  const [state, setState] = useState<State | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);
  const loaded = useRef(false);

  useEffect(() => {
    if (loaded.current) return;
    loaded.current = true;
    backend.load().then(setState, (e: Error) => setLoadError(e.message));
  }, [backend]);

  // Prototype mode: persist the whole snapshot on this device.
  useEffect(() => {
    if (!state || backend.kind !== "mock") return;
    try {
      const { accounts, transactions, rules, batches, recurring, budgets } = state;
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ accounts, transactions, rules, batches, recurring, budgets }));
    } catch {
      // private mode / quota: keep working in memory
    }
  }, [state, backend]);

  const persist = useCallback((p: Promise<void>) => {
    p.catch((e: Error) => setSyncError(e.message));
  }, []);

  const updateTransaction = useCallback<FinanceStore["updateTransaction"]>(
    (id, patch) => {
      if (!state) return;
      const tx = state.transactions.find((t) => t.id === id);
      if (!tx) return;
      const changed = tx.categoryId !== patch.categoryId || tx.areaId !== patch.areaId;
      const next: Transaction = { ...tx, ...patch, categorisedBy: changed ? "user" : tx.categorisedBy };
      setState({ ...state, transactions: state.transactions.map((t) => (t.id === id ? next : t)) });
      persist(backend.updateTransaction(next));
    },
    [state, backend, persist],
  );

  const previewMerchantRule = useCallback<FinanceStore["previewMerchantRule"]>(
    (merchant, categoryId, areaId) => {
      if (!state) return 0;
      const next = applyRules(state.transactions, [...state.rules, merchantRule(merchant, categoryId, areaId)]);
      return next.filter((t, i) => t !== state.transactions[i]).length;
    },
    [state],
  );

  const createMerchantRule = useCallback<FinanceStore["createMerchantRule"]>(
    (merchant, categoryId, areaId) => {
      if (!state) return 0;
      const rule = merchantRule(merchant, categoryId, areaId);
      const rules = [...state.rules, rule];
      const transactions = applyRules(state.transactions, rules);
      const changed = transactions.filter((t, i) => t !== state.transactions[i]);
      setState({ ...state, rules, transactions });
      persist(backend.insertRule(rule).then(() => backend.updateClassification(changed)));
      return changed.length;
    },
    [state, backend, persist],
  );

  const deleteRule = useCallback<FinanceStore["deleteRule"]>(
    (id) => {
      if (!state) return;
      const rules = state.rules.filter((r) => r.id !== id);
      const transactions = applyRules(state.transactions, rules);
      const changed = transactions.filter((t, i) => t !== state.transactions[i]);
      setState({ ...state, rules, transactions });
      persist(backend.deleteRule(id).then(() => backend.updateClassification(changed)));
    },
    [state, backend, persist],
  );

  const addCashTransaction = useCallback<FinanceStore["addCashTransaction"]>(
    (input) => {
      if (!state) throw new Error("not ready");
      // The migration creates the cash account; create it here if it is missing (e.g. old test data).
      const existing = state.accounts.find((a) => a.type === "cash");
      const account = existing ?? { ...CASH_ACCOUNT, id: newId() };
      const accounts = existing ? state.accounts : [...state.accounts, account];
      const id = newId();
      const description = input.description.trim();
      const tx: Transaction = {
        id,
        accountId: account.id,
        bookedAt: input.bookedAt,
        amountCents: input.amountCents,
        descriptionRaw: description,
        merchant: description,
        categoryId: input.categoryId,
        areaId: input.areaId,
        categorisedBy: input.categoryId || input.areaId ? "user" : null,
        externalId: null,
        hash: `manual:${id}`, // unique per entry: two identical cash payments are both real
        importBatchId: null,
        note: input.note.trim(),
      };
      setState({ ...state, accounts, transactions: [tx, ...state.transactions].sort(byDateDesc) });
      persist((existing ? Promise.resolve() : backend.upsertAccount(account)).then(() => backend.insertTransaction(tx)));
      return tx;
    },
    [state, backend, persist],
  );

  const deleteTransaction = useCallback<FinanceStore["deleteTransaction"]>(
    (id) => {
      if (!state) return;
      const tx = state.transactions.find((t) => t.id === id);
      if (!tx || state.accounts.find((a) => a.id === tx.accountId)?.type !== "cash") return;
      setState({ ...state, transactions: state.transactions.filter((t) => t.id !== id) });
      persist(backend.deleteTransaction(id));
    },
    [state, backend, persist],
  );

  const previewImport = useCallback<FinanceStore["previewImport"]>(
    async (accountId, rows) => {
      const hashes = await hashRows(rows.map((r) => ({ ...r, accountId })));
      const existing = new Set(state?.transactions.filter((t) => t.accountId === accountId).map((t) => t.hash));
      return rows.map((r, i) => ({ ...r, hash: hashes[i], isDuplicate: existing.has(hashes[i]) }));
    },
    [state],
  );

  const commitImport = useCallback<FinanceStore["commitImport"]>(
    (accountId, fileName, rows, errorCount) => {
      const batch: ImportBatch = {
        id: newId(),
        accountId,
        source: "csv",
        fileName,
        rowsTotal: rows.length + errorCount,
        rowsNew: 0,
        rowsDup: 0,
        rowsError: errorCount,
        createdAt: new Date().toISOString(),
      };
      if (!state) return { ...batch, categorised: 0 };
      const sorted = sortRules(state.rules);
      const existing = new Set(state.transactions.filter((t) => t.accountId === accountId).map((t) => t.hash));
      const added: Transaction[] = [];
      for (const r of rows) {
        if (existing.has(r.hash)) {
          batch.rowsDup++;
          continue;
        }
        existing.add(r.hash);
        const merchant = extractMerchant(r.descriptionRaw);
        const { categoryId, areaId } = evaluateRules(sorted, { merchant, descriptionRaw: r.descriptionRaw });
        added.push({
          id: newId(),
          accountId,
          bookedAt: r.bookedAt,
          amountCents: r.amountCents,
          descriptionRaw: r.descriptionRaw,
          merchant,
          categoryId,
          areaId,
          categorisedBy: categoryId ? "rule" : null,
          externalId: null,
          hash: r.hash,
          importBatchId: batch.id,
          note: "",
        });
      }
      batch.rowsNew = added.length;
      // Balance: take the latest balance the file reports, if newer than what we have.
      const latest = rows
        .filter((r) => r.balanceCents !== null)
        .sort((a, b) => b.bookedAt.localeCompare(a.bookedAt) || a.line - b.line)[0];
      let updatedAccount: Account | null = null;
      const accounts = state.accounts.map((a) => {
        if (a.id !== accountId || !latest || (a.balanceAt && latest.bookedAt < a.balanceAt)) return a;
        updatedAccount = { ...a, balanceCents: latest.balanceCents!, balanceAt: latest.bookedAt };
        return updatedAccount;
      });
      const transactions = [...added, ...state.transactions].sort(byDateDesc);
      setState({ ...state, accounts, transactions, batches: [batch, ...state.batches] });
      persist(backend.insertImport(batch, added, updatedAccount));
      return { ...batch, categorised: added.filter((t) => t.categoryId).length };
    },
    [state, backend, persist],
  );

  const addAccount = useCallback<FinanceStore["addAccount"]>(
    (a) => {
      if (!state) return;
      const account: Account = { ...a, id: newId(), currency: "EUR", balanceCents: 0, balanceAt: "", provider: "csv" };
      setState({ ...state, accounts: [...state.accounts, account] });
      persist(backend.upsertAccount(account));
    },
    [state, backend, persist],
  );

  const renameAccount = useCallback<FinanceStore["renameAccount"]>(
    (id, name) => {
      if (!state) return;
      const current = state.accounts.find((a) => a.id === id);
      if (!current || !name.trim()) return;
      const updated = { ...current, name: name.trim() };
      setState({ ...state, accounts: state.accounts.map((a) => (a.id === id ? updated : a)) });
      persist(backend.renameAccount(id, updated.name));
    },
    [state, backend, persist],
  );

  const setRecurringStatus = useCallback<FinanceStore["setRecurringStatus"]>(
    (charge, status) => {
      if (!state) return;
      const decision = { status, changedAt: new Date().toISOString() };
      setState({ ...state, recurring: { ...state.recurring, [charge.key]: decision } });
      persist(backend.setRecurring(charge, decision));
    },
    [state, backend, persist],
  );

  const saveBudget = useCallback<FinanceStore["saveBudget"]>(
    (b) => {
      if (!state) return;
      const existing = b.id ? state.budgets.find((x) => x.id === b.id) : undefined;
      const budget: Budget = {
        id: existing?.id ?? newId(),
        createdAt: existing?.createdAt ?? new Date().toISOString(),
        scope: b.scope,
        categoryId: b.scope === "category" ? b.categoryId : null,
        areaId: b.scope === "area" ? b.areaId : null,
        amountCents: b.amountCents,
      };
      const budgets = existing ? state.budgets.map((x) => (x.id === budget.id ? budget : x)) : [...state.budgets, budget];
      setState({ ...state, budgets });
      persist(backend.upsertBudget(budget));
    },
    [state, backend, persist],
  );

  const deleteBudget = useCallback<FinanceStore["deleteBudget"]>(
    (id) => {
      if (!state) return;
      setState({ ...state, budgets: state.budgets.filter((b) => b.id !== id) });
      persist(backend.deleteBudget(id));
    },
    [state, backend, persist],
  );

  const reset = useCallback(async () => {
    if (backend.kind === "mock") setState(await freshMockState());
  }, [backend]);

  const reload = useCallback(async () => {
    setState(await backend.load());
  }, [backend]);

  const signOut = useCallback(async () => {
    await backend.signOut();
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- full reload clears in-memory state
    window.location.href = "/login";
  }, [backend]);

  const value = useMemo<FinanceStore>(() => {
    const s: State = state ?? { accounts: [], transactions: [], rules: [], batches: [], connections: [], recurring: {}, budgets: [], hints: [], categories: [], areas: [], memberName: null };
    return {
      ...s,
      ready: state !== null,
      mode: backend.kind,
      loadError,
      syncError,
      categoryById: new Map(s.categories.map((c) => [c.id, c])),
      areaById: new Map(s.areas.map((a) => [a.id, a])),
      accountById: new Map(s.accounts.map((a) => [a.id, a])),
      updateTransaction,
      previewMerchantRule,
      createMerchantRule,
      deleteRule,
      addCashTransaction,
      deleteTransaction,
      previewImport,
      commitImport,
      addAccount,
      renameAccount,
      setRecurringStatus,
      saveBudget,
      deleteBudget,
      reset,
      signOut,
      reload,
      dismissSyncError: () => setSyncError(null),
    };
  }, [state, backend, loadError, syncError, updateTransaction, previewMerchantRule, createMerchantRule, deleteRule, addCashTransaction, deleteTransaction, previewImport, commitImport, addAccount, renameAccount, setRecurringStatus, saveBudget, deleteBudget, reset, signOut, reload]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useFinance(): FinanceStore {
  const v = useContext(Ctx);
  if (!v) throw new Error("useFinance must be used inside <FinanceProvider>");
  return v;
}
