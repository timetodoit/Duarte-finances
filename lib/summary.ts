import type { Category, Transaction } from "./types";
import { addMonths, monthKey, type MonthKey } from "./format";

// Monthly summary (CLAUDE.md §8 v1). Transfers between own accounts are
// excluded from all totals. Mirrors v_monthly_by_category / v_monthly_by_area.

export interface MonthTotals {
  month: MonthKey;
  spentCents: number; // positive number
  incomeCents: number;
  investedCents: number; // moved to investments (not spending, but not available either)
  leftCents: number; // income - spent - invested: what stayed available
}

export interface GroupRow {
  id: string; // category/area id, or "none"
  spentCents: number;
  prevCents: number;
  avg6Cents: number; // average over the 6 months before `month`
  count: number;
}

export function kindOf(tx: Transaction, catById: Map<string, Category>) {
  if (!tx.categoryId) return tx.amountCents < 0 ? "expense" : "income";
  return catById.get(tx.categoryId)?.kind ?? "expense";
}

/** Top-level category id (children roll up into their parent). */
export function rootCategoryId(id: string | null, catById: Map<string, Category>): string | null {
  if (!id) return null;
  const cat = catById.get(id);
  return cat?.parentId ?? id;
}

export function monthTotals(txs: Transaction[], categories: Category[], month: MonthKey): MonthTotals {
  const catById = new Map(categories.map((c) => [c.id, c]));
  let spent = 0;
  let income = 0;
  let invested = 0;
  for (const tx of txs) {
    if (monthKey(tx.bookedAt) !== month) continue;
    const kind = kindOf(tx, catById);
    if (kind === "transfer") continue;
    if (kind === "investment") invested -= tx.amountCents; // money out to investments counts positive
    else if (kind === "income") income += tx.amountCents;
    else spent -= tx.amountCents; // refunds in an expense category reduce spending
  }
  return { month, spentCents: spent, incomeCents: income, investedCents: invested, leftCents: income - spent - invested };
}

export function monthlySeries(txs: Transaction[], categories: Category[], endMonth: MonthKey, months: number): MonthTotals[] {
  return Array.from({ length: months }, (_, i) => monthTotals(txs, categories, addMonths(endMonth, i - months + 1)));
}

/** Spending grouped by top-level category or area, with comparisons. */
export function groupSpending(
  txs: Transaction[],
  categories: Category[],
  month: MonthKey,
  by: "category" | "area",
): GroupRow[] {
  const catById = new Map(categories.map((c) => [c.id, c]));
  const prev = addMonths(month, -1);
  const avgMonths = new Set(Array.from({ length: 6 }, (_, i) => addMonths(month, -(i + 1))));
  const rows = new Map<string, GroupRow>();
  const get = (id: string) => {
    let r = rows.get(id);
    if (!r) rows.set(id, (r = { id, spentCents: 0, prevCents: 0, avg6Cents: 0, count: 0 }));
    return r;
  };

  for (const tx of txs) {
    if (kindOf(tx, catById) !== "expense") continue;
    const m = monthKey(tx.bookedAt);
    if (m !== month && m !== prev && !avgMonths.has(m)) continue;
    const id = (by === "category" ? rootCategoryId(tx.categoryId, catById) : tx.areaId) ?? "none";
    const r = get(id);
    const out = -tx.amountCents;
    if (m === month) {
      r.spentCents += out;
      r.count++;
    }
    if (m === prev) r.prevCents += out;
    if (avgMonths.has(m)) r.avg6Cents += out;
  }
  for (const r of rows.values()) r.avg6Cents = Math.round(r.avg6Cents / 6);
  return [...rows.values()]
    .filter((r) => r.spentCents !== 0 || r.prevCents !== 0)
    .sort((a, b) => b.spentCents - a.spentCents);
}

/** Relative change, or null when there's no base to compare with. */
export function change(current: number, base: number): number | null {
  if (base === 0) return null;
  return (current - base) / base;
}

export function categorisedShare(txs: Transaction[]): number {
  if (txs.length === 0) return 1;
  return txs.filter((t) => t.categoryId).length / txs.length;
}

