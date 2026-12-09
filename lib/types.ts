// Domain types. Mirror the Supabase schema (CLAUDE.md §4).
// Money is kept as integer cents on the client (never float); the database
// stores numeric(12,2). Dates are 'YYYY-MM-DD' (accounting day, Europe/Lisbon).

export type ISODate = string;

export type CategoryKind = "expense" | "income" | "transfer" | "investment";
export type CategorisedBy = "rule" | "user" | "claude";
export type MatchField = "merchant" | "description_raw";
export type MatchType = "contains" | "regex" | "equals";
export type RuleSource = "user" | "claude_approved" | "seed";

export interface Account {
  id: string;
  name: string;
  bankName: string;
  ibanLast4: string;
  /** "cash": notes and coins, entered by hand; no balance is tracked. */
  type: "checking" | "savings" | "card" | "cash";
  currency: "EUR";
  balanceCents: number;
  balanceAt: ISODate;
  provider: "csv" | "enable_banking" | "manual";
  connectionId?: string | null;
}

export interface Category {
  id: string;
  name: string;
  parentId: string | null;
  kind: CategoryKind;
  icon: string;
  color: string;
}

export interface Area {
  id: string;
  name: string;
  icon: string;
  color: string;
  sort: number;
}

export interface Transaction {
  id: string;
  accountId: string;
  bookedAt: ISODate;
  /** Negative = money out. */
  amountCents: number;
  descriptionRaw: string;
  merchant: string;
  categoryId: string | null;
  areaId: string | null;
  categorisedBy: CategorisedBy | null;
  externalId: string | null;
  hash: string;
  importBatchId: string | null;
  note: string;
}

export interface CategoryRule {
  id: string;
  matchField: MatchField;
  matchType: MatchType;
  pattern: string;
  categoryId: string | null;
  areaId: string | null;
  /** Higher wins. */
  priority: number;
  source: RuleSource;
  createdAt: string;
}

export interface ImportBatch {
  id: string;
  accountId: string;
  source: "csv";
  fileName: string;
  rowsTotal: number;
  rowsNew: number;
  rowsDup: number;
  rowsError: number;
  createdAt: string;
}

export interface BankConnection {
  id: string;
  aspspName: string;
  status: "active" | "expiring" | "expired" | "revoked" | "error";
  validUntil: string | null;
  lastSyncedAt: string | null;
  lastError: string | null;
}

export type RecurringStatus = "active" | "cancelled" | "ignored";

/** What the user decided about a detected recurring charge (keyed by detection key). */
export interface RecurringDecision {
  status: RecurringStatus;
  changedAt: string;
}

export type BudgetScope = "category" | "area";

/** Monthly spending limit for a category (its subcategories included) or an area. */
export interface Budget {
  id: string;
  scope: BudgetScope;
  categoryId: string | null;
  areaId: string | null;
  amountCents: number;
  createdAt: string;
}

/** Who an unclear bank name most likely is (written by Claude, never applied automatically). */
export interface MerchantHint {
  id: string;
  /** Substring of the normalised merchant (uppercase, no accents). */
  pattern: string;
  title: string;
  body: string;
  categoryId: string | null;
  areaId: string | null;
  confidence: "high" | "medium" | "low";
}
