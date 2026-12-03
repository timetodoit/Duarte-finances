"use client";

import type { BudgetLevel, BudgetStatus } from "@/lib/budgets";
import type { Area, Category } from "@/lib/types";
import { formatMoney } from "@/lib/format";
import { pt } from "@/lib/i18n/pt";
import { useFinance } from "@/lib/store/store";
import { CategoryIcon, categoryLabel } from "./ui";

const t = pt.budgets;

export const levelText: Record<BudgetLevel, string> = { ok: "text-ink-2", warn: "text-warn", over: "text-neg" };
const levelBar: Record<BudgetLevel, string> = { ok: "bg-accent", warn: "bg-warn", over: "bg-neg" };

/** Progress bar; `elapsed` (0–1) draws a thin "today" marker for the current month. */
export function BudgetBar({ ratio, level, elapsed }: { ratio: number; level: BudgetLevel; elapsed?: number }) {
  return (
    <div className="relative h-2">
      <div className="h-full overflow-hidden rounded-full bg-surface-2">
        <div
          className={`h-full rounded-full transition-[width] duration-700 ease-out ${levelBar[level]}`}
          style={{ width: `${Math.min(Math.max(ratio, 0), 1) * 100}%` }}
        />
      </div>
      {elapsed !== undefined && elapsed > 0 && elapsed < 1 && (
        <span
          aria-hidden
          title={t.today}
          className="absolute -top-0.5 h-3 w-0.5 rounded-full bg-ink/50"
          style={{ left: `calc(${elapsed * 100}% - 1px)` }}
        />
      )}
    </div>
  );
}

/** Name and icon of what the budget is for. */
export function useBudgetTarget(s: Pick<BudgetStatus, "budget">): { label: string; category: Category | null; area: Area | null } {
  const { categoryById, areaById } = useFinance();
  const { budget } = s;
  if (budget.scope === "area") {
    const area = budget.areaId ? areaById.get(budget.areaId) ?? null : null;
    return { label: area?.name ?? "—", category: null, area };
  }
  const category = budget.categoryId ? categoryById.get(budget.categoryId) ?? null : null;
  return { label: categoryLabel(category, categoryById), category, area: null };
}

export function BudgetTargetIcon({ category, area, size = "md" }: { category: Category | null; area: Area | null; size?: "sm" | "md" }) {
  if (area) {
    const dim = size === "sm" ? "h-7 w-7 text-sm" : "h-10 w-10 text-lg";
    return (
      <span
        aria-hidden
        className={`${dim} grid shrink-0 place-items-center rounded-full`}
        style={{ background: `color-mix(in srgb, ${area.color} 16%, transparent)` }}
      >
        {area.icon}
      </span>
    );
  }
  return <CategoryIcon category={category} size={size} />;
}

/** One budget: name, amounts and bar. */
export function BudgetRow({ status, elapsed, onClick, compact }: { status: BudgetStatus; elapsed?: number; onClick?: () => void; compact?: boolean }) {
  const { label, category, area } = useBudgetTarget(status);
  const { spentCents, remainingCents, ratio, level, budget } = status;
  const Tag = onClick ? "button" : "div";
  return (
    <Tag onClick={onClick} className={`flex w-full items-center gap-3 text-left ${compact ? "py-2" : "py-3"}`}>
      <BudgetTargetIcon category={category} area={area} size={compact ? "sm" : "md"} />
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline justify-between gap-2">
          <span className="truncate font-medium">{label}</span>
          <span className={`shrink-0 text-xs font-medium ${levelText[level]}`}>
            {remainingCents >= 0 ? t.left(formatMoney(remainingCents, { noCents: true })) : t.over(formatMoney(-remainingCents, { noCents: true }))}
          </span>
        </span>
        <span className="mt-1.5 block">
          <BudgetBar ratio={ratio} level={level} elapsed={elapsed} />
        </span>
        {!compact && (
          <span className="mt-1 flex justify-between text-xs text-ink-2">
            <span className="tabular">{t.of(formatMoney(spentCents, { noCents: true }), formatMoney(budget.amountCents, { noCents: true }))}</span>
            <span className={`tabular ${level === "ok" ? "" : levelText[level]}`}>{Math.round(ratio * 100)}%</span>
          </span>
        )}
      </span>
    </Tag>
  );
}
