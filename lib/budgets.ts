import type { Budget, Category, Transaction } from "./types";
import { addMonths, monthKey, type MonthKey } from "./format";
import { kindOf } from "./summary";

// Monthly budgets (CLAUDE.md §8 v2). Mirrors v_budget_status: only spending
// counts (refunds in the category reduce it; transfers and investments don't
// count). A category budget includes its subcategories.

export const WARN_RATIO = 0.8;

export type BudgetLevel = "ok" | "warn" | "over";

export interface BudgetStatus {
  budget: Budget;
  spentCents: number;
  remainingCents: number; // negative when over
  ratio: number;
  level: BudgetLevel;
}

export function levelOf(ratio: number): BudgetLevel {
  return ratio >= 1 ? "over" : ratio >= WARN_RATIO ? "warn" : "ok";
}

export type BudgetTarget = Pick<Budget, "scope" | "categoryId" | "areaId">;

/** Does this transaction count towards the budget (ignoring month and kind)? */
export function inBudget(tx: Transaction, target: BudgetTarget, catById: Map<string, Category>): boolean {
  if (target.scope === "area") return !!target.areaId && tx.areaId === target.areaId;
  if (!target.categoryId || !tx.categoryId) return false;
  return tx.categoryId === target.categoryId || catById.get(tx.categoryId)?.parentId === target.categoryId;
}

/** Spending per month for one target, for the months given. */
function spentByMonth(txs: Transaction[], target: BudgetTarget, catById: Map<string, Category>, months: Set<MonthKey>) {
  const out = new Map<MonthKey, number>();
  for (const tx of txs) {
    const m = monthKey(tx.bookedAt);
    if (!months.has(m) || kindOf(tx, catById) !== "expense" || !inBudget(tx, target, catById)) continue;
    out.set(m, (out.get(m) ?? 0) - tx.amountCents);
  }
  return out;
}

export function budgetStatuses(budgets: Budget[], txs: Transaction[], categories: Category[], month: MonthKey): BudgetStatus[] {
  const catById = new Map(categories.map((c) => [c.id, c]));
  const months = new Set([month]);
  return budgets
    .map((budget) => {
      const spentCents = spentByMonth(txs, budget, catById, months).get(month) ?? 0;
      const ratio = budget.amountCents > 0 ? spentCents / budget.amountCents : 0;
      return { budget, spentCents, remainingCents: budget.amountCents - spentCents, ratio, level: levelOf(ratio) };
    })
    .sort((a, b) => b.ratio - a.ratio);
}

/**
 * Average monthly spending over the 6 full months before `month`, counting
 * only months since the first movement (so a short history isn't diluted).
 */
export function averageSpent(txs: Transaction[], target: BudgetTarget, categories: Category[], month: MonthKey): number {
  const catById = new Map(categories.map((c) => [c.id, c]));
  const first = txs.reduce((min, t) => (t.bookedAt < min ? t.bookedAt : min), "9999-12-31");
  const months = Array.from({ length: 6 }, (_, i) => addMonths(month, -(i + 1))).filter((m) => m >= monthKey(first));
  if (months.length === 0) return 0;
  const spent = spentByMonth(txs, target, catById, new Set(months));
  const total = months.reduce((s, m) => s + (spent.get(m) ?? 0), 0);
  return Math.max(0, Math.round(total / months.length));
}

/** A round amount to suggest for a new budget: the average, rounded up to 10 €. */
export function suggestedAmount(avgCents: number): number {
  return avgCents <= 0 ? 0 : Math.ceil(avgCents / 1000) * 1000;
}

/** Share of the month already gone (1 for past months, 0 for future ones). */
export function monthElapsed(month: MonthKey, today: string): number {
  const current = monthKey(today);
  if (month < current) return 1;
  if (month > current) return 0;
  const [y, m] = month.split("-").map(Number);
  const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return Number(today.slice(8, 10)) / days;
}

/** First and last day of a month, for links to Movimentos. */
export function monthRange(month: MonthKey): { from: string; to: string } {
  const [y, m] = month.split("-").map(Number);
  const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { from: `${month}-01`, to: `${month}-${String(days).padStart(2, "0")}` };
}

/** "123,45" / "123.45" / "1 234" → cents, or null. */
export function parseEuros(s: string): number | null {
  const clean = s.replace(/[€\s]/g, "").replace(/\.(?=\d{3}(\D|$))/g, "").replace(",", ".");
  if (!clean) return null;
  const n = Number(clean);
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) : null;
}
