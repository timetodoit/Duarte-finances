import type { Account, Area, BankConnection, Budget, Category, CategoryRule, ImportBatch, MerchantHint, RecurringDecision, Transaction } from "../types";
import type { RecurringCharge } from "../detect/recurring";

// Where the data lives. The provider keeps state in memory and updates it
// optimistically; a backend loads it and persists each change.
// - mock: test data in this device's localStorage (no Supabase keys)
// - supabase: the real database, behind RLS + 2FA

export interface LoadedData {
  accounts: Account[];
  categories: Category[];
  areas: Area[];
  rules: CategoryRule[];
  transactions: Transaction[];
  batches: ImportBatch[];
  connections: BankConnection[];
  recurring: Record<string, RecurringDecision>;
  budgets: Budget[];
  hints: MerchantHint[];
  memberName: string | null;
}

export interface Backend {
  kind: "mock" | "supabase";
  load(): Promise<LoadedData>;
  updateTransaction(tx: Transaction): Promise<void>;
  /** Persist category/area/categorisedBy for transactions changed by rules. */
  updateClassification(txs: Transaction[]): Promise<void>;
  insertRule(rule: CategoryRule): Promise<void>;
  deleteRule(id: string): Promise<void>;
  /** A movement entered by hand (cash). */
  insertTransaction(tx: Transaction): Promise<void>;
  deleteTransaction(id: string): Promise<void>;
  insertImport(batch: ImportBatch, txs: Transaction[], account: Account | null): Promise<void>;
  upsertAccount(account: Account): Promise<void>;
  renameAccount(id: string, name: string): Promise<void>;
  setRecurring(charge: RecurringCharge, decision: RecurringDecision): Promise<void>;
  upsertBudget(budget: Budget): Promise<void>;
  deleteBudget(id: string): Promise<void>;
  signOut(): Promise<void>;
}

export function newId(): string {
  return globalThis.crypto.randomUUID();
}
