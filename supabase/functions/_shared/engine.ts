// GENERATED from lib/rules/engine.ts by scripts/sync-edge-shared.mjs — do not edit.
import type { CategoryRule, Transaction } from "./types.ts";
import { normalizeText } from "./normalize.ts";

// Categorisation (CLAUDE.md §7), in this order:
// 1. category set by hand (categorisedBy 'user', or 'claude' once approved) is kept
// 2. rules, by priority (higher first; newer wins ties)
// 3. nothing matches -> stays uncategorised (v_uncategorised)

export function sortRules(rules: CategoryRule[]): CategoryRule[] {
  return [...rules].sort((a, b) => b.priority - a.priority || b.createdAt.localeCompare(a.createdAt));
}

export function ruleMatches(rule: CategoryRule, tx: Pick<Transaction, "merchant" | "descriptionRaw">): boolean {
  const value = normalizeText(rule.matchField === "merchant" ? tx.merchant : tx.descriptionRaw);
  switch (rule.matchType) {
    case "equals":
      return value === normalizeText(rule.pattern);
    case "contains":
      return value.includes(normalizeText(rule.pattern));
    case "regex":
      try {
        return new RegExp(rule.pattern, "i").test(value);
      } catch {
        return false;
      }
  }
}

export interface RuleResult {
  categoryId: string | null;
  areaId: string | null;
}

/** First matching rule with a category sets the category; same for area. */
export function evaluateRules(sortedRules: CategoryRule[], tx: Pick<Transaction, "merchant" | "descriptionRaw">): RuleResult {
  let categoryId: string | null = null;
  let areaId: string | null = null;
  for (const rule of sortedRules) {
    if (categoryId && areaId) break;
    if (!ruleMatches(rule, tx)) continue;
    if (!categoryId && rule.categoryId) categoryId = rule.categoryId;
    if (!areaId && rule.areaId) areaId = rule.areaId;
  }
  return { categoryId, areaId };
}

export function isLocked(tx: Transaction): boolean {
  return tx.categorisedBy === "user" || tx.categorisedBy === "claude";
}

/** Re-run rules on every transaction not set by hand. Returns a new array. */
export function applyRules(transactions: Transaction[], rules: CategoryRule[]): Transaction[] {
  const sorted = sortRules(rules);
  return transactions.map((tx) => {
    if (isLocked(tx)) return tx;
    const { categoryId, areaId } = evaluateRules(sorted, tx);
    const categorisedBy = categoryId ? "rule" : null;
    if (tx.categoryId === categoryId && tx.areaId === areaId && tx.categorisedBy === categorisedBy) return tx;
    return { ...tx, categoryId, areaId, categorisedBy };
  });
}

/** How many transactions a new rule would (re)categorise. */
export function countAffected(transactions: Transaction[], rule: CategoryRule): number {
  return transactions.filter((tx) => !isLocked(tx) && ruleMatches(rule, tx)).length;
}
