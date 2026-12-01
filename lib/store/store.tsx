"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { Account, Area, Category, CategoryRule, ImportBatch, Transaction } from "../types";
import { AREAS, CATEGORIES, SEED_RULES } from "../data/seed";
import { buildMockData } from "../data/mock";
import { applyRules, sortRules, evaluateRules } from "../rules/engine";
import { extractMerchant } from "../import/normalize";
import { hashRows } from "../import/hash";
import type { ParsedRow } from "../import/csv";

// Prototype data layer: state lives in this device's localStorage, seeded with
// test data. The action surface below is what the Supabase implementation
// will provide (same names, async, behind RLS).

const STORAGE_KEY = "financas:proto:v1";

interface PersistedState {
  accounts: Account[];
  transactions: Transaction[];
  rules: CategoryRule[];
  batches: ImportBatch[];
}

export interface ImportPreviewRow extends ParsedRow {
  hash: string;
  isDuplicate: boolean;
}

export interface FinanceStore extends PersistedState {
  ready: boolean;
  categories: Category[];
  areas: Area[];
  categoryById: Map<string, Category>;
  areaById: Map<string, Area>;
  accountById: Map<string, Account>;
  updateTransaction(id: string, patch: { categoryId: string | null; areaId: string | null; note: string }): void;
  /** Count of existing transactions a merchant rule would change. */
  previewMerchantRule(merchant: string, categoryId: string | null, areaId: string | null): number;
  createMerchantRule(merchant: string, categoryId: string | null, areaId: string | null): number;
  deleteRule(id: string): void;
  previewImport(accountId: string, rows: ParsedRow[]): Promise<ImportPreviewRow[]>;
  commitImport(accountId: string, fileName: string, rows: ImportPreviewRow[], errorCount: number): ImportBatch & { categorised: number };
  reset(): Promise<void>;
}

const Ctx = createContext<FinanceStore | null>(null);

async function freshState(): Promise<PersistedState> {
  const { accounts, transactions } = await buildMockData();
  return { accounts, transactions, rules: SEED_RULES, batches: [] };
}

function uid(prefix: string) {
  return `${prefix}-${globalThis.crypto.randomUUID()}`;
}

function merchantRule(merchant: string, categoryId: string | null, areaId: string | null): CategoryRule {
  return {
    id: uid("rule"),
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

export function FinanceProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<PersistedState | null>(null);
  const loaded = useRef(false);

  useEffect(() => {
    if (loaded.current) return;
    loaded.current = true;
    (async () => {
      try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (raw) {
          setState(JSON.parse(raw));
          return;
        }
      } catch {
        // storage blocked or corrupt: fall back to fresh test data
      }
      setState(await freshState());
    })();
  }, []);

  useEffect(() => {
    if (!state) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // private mode / quota: keep working in memory
    }
  }, [state]);

  const updateTransaction = useCallback<FinanceStore["updateTransaction"]>((id, patch) => {
    setState((s) => {
      if (!s) return s;
      return {
        ...s,
        transactions: s.transactions.map((t) => {
          if (t.id !== id) return t;
          const changed = t.categoryId !== patch.categoryId || t.areaId !== patch.areaId;
          return { ...t, ...patch, categorisedBy: changed ? "user" : t.categorisedBy };
        }),
      };
    });
  }, []);

  const previewMerchantRule = useCallback<FinanceStore["previewMerchantRule"]>(
    (merchant, categoryId, areaId) => {
      if (!state) return 0;
      const rules = [...state.rules, merchantRule(merchant, categoryId, areaId)];
      const next = applyRules(state.transactions, rules);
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
      const changed = transactions.filter((t, i) => t !== state.transactions[i]).length;
      setState({ ...state, rules, transactions });
      return changed;
    },
    [state],
  );

  const deleteRule = useCallback<FinanceStore["deleteRule"]>((id) => {
    setState((s) => {
      if (!s) return s;
      const rules = s.rules.filter((r) => r.id !== id);
      return { ...s, rules, transactions: applyRules(s.transactions, rules) };
    });
  }, []);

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
        id: uid("batch"),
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
          id: `tx-${r.hash.slice(0, 16)}`,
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
      // Balance: take the latest balance the file reports, if any.
      const withBalance = rows.filter((r) => r.balanceCents !== null).sort((a, b) => b.bookedAt.localeCompare(a.bookedAt) || a.line - b.line);
      const latest = withBalance[0];
      const accounts = state.accounts.map((a) =>
        a.id === accountId && latest && latest.bookedAt >= a.balanceAt
          ? { ...a, balanceCents: latest.balanceCents!, balanceAt: latest.bookedAt }
          : a,
      );
      const transactions = [...added, ...state.transactions].sort(
        (a, b) => b.bookedAt.localeCompare(a.bookedAt) || a.id.localeCompare(b.id),
      );
      setState({ ...state, accounts, transactions, batches: [batch, ...state.batches] });
      return { ...batch, categorised: added.filter((t) => t.categoryId).length };
    },
    [state],
  );

  const reset = useCallback(async () => {
    setState(await freshState());
  }, []);

  const value = useMemo<FinanceStore>(() => {
    const s = state ?? { accounts: [], transactions: [], rules: [], batches: [] };
    return {
      ...s,
      ready: state !== null,
      categories: CATEGORIES,
      areas: AREAS,
      categoryById: new Map(CATEGORIES.map((c) => [c.id, c])),
      areaById: new Map(AREAS.map((a) => [a.id, a])),
      accountById: new Map(s.accounts.map((a) => [a.id, a])),
      updateTransaction,
      previewMerchantRule,
      createMerchantRule,
      deleteRule,
      previewImport,
      commitImport,
      reset,
    };
  }, [state, updateTransaction, previewMerchantRule, createMerchantRule, deleteRule, previewImport, commitImport, reset]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useFinance(): FinanceStore {
  const v = useContext(Ctx);
  if (!v) throw new Error("useFinance must be used inside <FinanceProvider>");
  return v;
}
