import type { Category, Transaction } from "./types";
import { normalizeText } from "./import/normalize";

export interface TxFilters {
  q: string;
  accountId: string; // "" = all
  categoryId: string; // "" = all, "none" = uncategorised; a parent includes its children
  areaId: string; // "" = all, "none" = no area
  from: string; // YYYY-MM-DD or ""
  to: string;
  min: string; // euros, absolute value
  max: string;
  kind: string; // "" | "expense" | "income" | "investment" | "transfer"
}

export const EMPTY_FILTERS: TxFilters = { q: "", accountId: "", categoryId: "", areaId: "", from: "", to: "", min: "", max: "", kind: "" };

/** "12,50" / "12.50" → 1250; empty or invalid → null. */
export function euroToCents(s: string): number | null {
  const n = Number(s.replace(",", "."));
  return s.trim() && Number.isFinite(n) ? Math.round(n * 100) : null;
}

export function activeFilterCount(f: TxFilters): number {
  return (["accountId", "categoryId", "areaId", "from", "to", "min", "max", "kind"] as const).filter((k) => f[k]).length;
}

export function filterTransactions(txs: Transaction[], f: TxFilters, categories: Category[]): Transaction[] {
  const q = normalizeText(f.q);
  const min = euroToCents(f.min);
  const max = euroToCents(f.max);
  const catIds =
    f.categoryId && f.categoryId !== "none"
      ? new Set([f.categoryId, ...categories.filter((c) => c.parentId === f.categoryId).map((c) => c.id)])
      : null;
  const catById = new Map(categories.map((c) => [c.id, c]));
  const kindOf = (t: Transaction) =>
    (t.categoryId ? catById.get(t.categoryId)?.kind : undefined) ?? (t.amountCents < 0 ? "expense" : "income");
  return txs.filter((t) => {
    if (f.kind && kindOf(t) !== f.kind) return false;
    if (f.accountId && t.accountId !== f.accountId) return false;
    if (f.categoryId === "none" ? t.categoryId !== null : catIds && !catIds.has(t.categoryId ?? "")) return false;
    if (f.areaId === "none" ? t.areaId !== null : f.areaId && t.areaId !== f.areaId) return false;
    if (f.from && t.bookedAt < f.from) return false;
    if (f.to && t.bookedAt > f.to) return false;
    const abs = Math.abs(t.amountCents);
    if (min !== null && abs < min) return false;
    if (max !== null && abs > max) return false;
    if (q && !normalizeText(`${t.merchant} ${t.descriptionRaw} ${t.note}`).includes(q)) return false;
    return true;
  });
}
