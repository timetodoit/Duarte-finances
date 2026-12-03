"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useFinance } from "@/lib/store/store";
import {
  averageSpent,
  budgetStatuses,
  monthElapsed,
  monthRange,
  parseEuros,
  suggestedAmount,
  type BudgetStatus,
  type BudgetTarget,
} from "@/lib/budgets";
import { addMonths, formatMoney, formatMonth, monthKey, todayISO } from "@/lib/format";
import { pt } from "@/lib/i18n/pt";
import { groupSpending } from "@/lib/summary";
import type { Budget, BudgetScope } from "@/lib/types";
import { Button, Card, CategoryIcon, PageHeader, SectionTitle, Segmented, Sheet, useToast } from "@/components/ui";
import { AreaPicker, CategorySelect } from "@/components/transactions";
import { BudgetRow, BudgetTargetIcon, levelText, useBudgetTarget } from "@/components/budgets";

const t = pt.budgets;

type Draft = { id?: string; scope: BudgetScope; categoryId: string; areaId: string; amount: string };

export function OrcamentosView() {
  const store = useFinance();
  const router = useRouter();
  const params = useSearchParams();
  const today = todayISO();
  const current = monthKey(today);
  const [month, setMonth] = useState(current);
  const [draft, setDraft] = useState<Draft | null>(params.get("novo") ? { scope: "category", categoryId: "", areaId: "", amount: "" } : null);

  const statuses = useMemo(
    () => budgetStatuses(store.budgets, store.transactions, store.categories, month),
    [store.budgets, store.transactions, store.categories, month],
  );
  const elapsed = monthElapsed(month, today);
  const byCategory = statuses.filter((s) => s.budget.scope === "category");
  const byArea = statuses.filter((s) => s.budget.scope === "area");
  const counts = { ok: 0, warn: 0, over: 0 };
  for (const s of statuses) counts[s.level]++;

  // Months with data, so the arrows stop where the history does.
  const firstMonth = store.transactions.length ? monthKey(store.transactions[store.transactions.length - 1].bookedAt) : current;
  const [y, m] = month.split("-").map(Number);
  const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();

  const openNew = (target?: BudgetTarget, amountCents?: number) =>
    setDraft({
      scope: target?.scope ?? "category",
      categoryId: target?.categoryId ?? "",
      areaId: target?.areaId ?? "",
      amount: amountCents ? String(amountCents / 100) : "",
    });
  const openEdit = (b: Budget) =>
    setDraft({ id: b.id, scope: b.scope, categoryId: b.categoryId ?? "", areaId: b.areaId ?? "", amount: String(b.amountCents / 100).replace(".", ",") });
  const closeDraft = () => {
    setDraft(null);
    if (params.get("novo")) router.replace("/orcamentos");
  };

  return (
    <>
      <PageHeader
        title={t.title}
        action={
          <Button variant="secondary" className="px-3 py-2" onClick={() => openNew()}>
            + {t.new}
          </Button>
        }
      />
      <div className="space-y-4 px-4 pb-6">
        <div className="flex items-center justify-between">
          <button
            className="rounded-full p-2 text-ink-2 hover:bg-surface-2 disabled:opacity-30"
            onClick={() => setMonth(addMonths(month, -1))}
            disabled={month <= firstMonth}
            aria-label={t.prevMonth}
          >
            ‹
          </button>
          <div className="text-center">
            <div className="font-semibold">{formatMonth(month)}</div>
            <div className="text-xs text-ink-2">{elapsed >= 1 ? t.monthDone : t.dayOf(Number(today.slice(8, 10)), daysInMonth)}</div>
          </div>
          <button
            className="rounded-full p-2 text-ink-2 hover:bg-surface-2 disabled:opacity-30"
            onClick={() => setMonth(addMonths(month, 1))}
            disabled={month >= current}
            aria-label={t.nextMonth}
          >
            ›
          </button>
        </div>

        {statuses.length === 0 ? (
          <EmptyState month={month} onCreate={openNew} />
        ) : (
          <>
            <Card className="grid grid-cols-3 gap-2 text-center">
              {(["ok", "warn", "over"] as const).map((l) => (
                <div key={l}>
                  <div className={`text-2xl font-semibold tabular ${counts[l] && l !== "ok" ? levelText[l] : ""}`}>{counts[l]}</div>
                  <div className="text-xs text-ink-2">{t.statusCount[l]}</div>
                </div>
              ))}
            </Card>
            {byCategory.length > 0 && <BudgetSection title={t.byCategory} items={byCategory} elapsed={elapsed} onOpen={openEdit} />}
            {byArea.length > 0 && <BudgetSection title={t.byArea} items={byArea} elapsed={elapsed} onOpen={openEdit} />}
          </>
        )}
        <p className="text-center text-xs text-ink-2">{t.intro}</p>
      </div>

      {draft && <BudgetSheet key={draft.id ?? "new"} initial={draft} month={month} onClose={closeDraft} />}
    </>
  );
}

function BudgetSection({ title, items, elapsed, onOpen }: { title: string; items: BudgetStatus[]; elapsed: number; onOpen: (b: Budget) => void }) {
  return (
    <section>
      <SectionTitle>{title}</SectionTitle>
      <div className="divide-y divide-line rounded-2xl bg-surface px-3">
        {items.map((s) => (
          <BudgetRow key={s.budget.id} status={s} elapsed={elapsed} onClick={() => onOpen(s.budget)} />
        ))}
      </div>
    </section>
  );
}

/** No budgets yet: the biggest spending categories, with their average, as one-tap starters. */
function EmptyState({ month, onCreate }: { month: string; onCreate: (target: BudgetTarget, amountCents: number) => void }) {
  const store = useFinance();
  const suggestions = useMemo(() => {
    const rows = groupSpending(store.transactions, store.categories, month, "category");
    return rows
      .filter((r) => r.id !== "none" && store.categoryById.get(r.id)?.kind === "expense")
      .map((r) => {
        const target: BudgetTarget = { scope: "category", categoryId: r.id, areaId: null };
        return { target, avg: averageSpent(store.transactions, target, store.categories, month) };
      })
      .filter((s) => s.avg > 0)
      .sort((a, b) => b.avg - a.avg)
      .slice(0, 5);
  }, [store.transactions, store.categories, store.categoryById, month]);

  return (
    <Card>
      <p className="text-sm text-ink-2">{suggestions.length ? t.empty : t.homeEmpty}</p>
      {suggestions.length > 0 && (
        <ul className="mt-2 divide-y divide-line">
          {suggestions.map(({ target, avg }) => {
            const cat = store.categoryById.get(target.categoryId!);
            return (
              <li key={target.categoryId} className="flex items-center gap-3 py-2">
                <CategoryIcon category={cat} size="sm" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{cat?.name}</span>
                  <span className="block text-xs text-ink-2">{t.suggestion(formatMoney(avg, { noCents: true }))}</span>
                </span>
                <button
                  className="rounded-xl bg-accent-soft px-3 py-1.5 text-sm font-semibold text-accent"
                  onClick={() => onCreate(target, suggestedAmount(avg))}
                >
                  {t.create}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}

function BudgetSheet({ initial, month, onClose }: { initial: Draft; month: string; onClose: () => void }) {
  const store = useFinance();
  const toast = useToast();
  const [scope, setScope] = useState<BudgetScope>(initial.scope);
  const [categoryId, setCategoryId] = useState(initial.categoryId);
  const [areaId, setAreaId] = useState(initial.areaId);
  const [amount, setAmount] = useState(initial.amount);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const editing = initial.id ? store.budgets.find((b) => b.id === initial.id) : undefined;

  const target: BudgetTarget = { scope, categoryId: scope === "category" ? categoryId || null : null, areaId: scope === "area" ? areaId || null : null };
  const hasTarget = !!(target.categoryId || target.areaId);
  // Average of the full months before the current one (the current month is still running).
  const refMonth = monthKey(todayISO());
  const avg = hasTarget ? averageSpent(store.transactions, target, store.categories, refMonth) : 0;
  const range = monthRange(month);
  const moviesHref =
    `/movimentos?tipo=expense&de=${range.from}&ate=${range.to}&` +
    (scope === "category" ? `categoria=${target.categoryId}` : `area=${target.areaId}`);

  const save = () => {
    const cents = parseEuros(amount);
    if (!hasTarget) return setError(t.errTarget);
    if (cents === null) return setError(t.errAmount);
    const duplicate = store.budgets.some(
      (b) => b.id !== initial.id && b.scope === scope && (scope === "category" ? b.categoryId === target.categoryId : b.areaId === target.areaId),
    );
    if (duplicate) return setError(t.errDuplicate);
    store.saveBudget({ id: initial.id, ...target, amountCents: cents });
    toast(t.saved);
    onClose();
  };

  return (
    <Sheet
      open
      onClose={onClose}
      title={editing ? t.editTitle : t.newTitle}
      footer={
        confirmDelete ? (
          <div className="flex flex-col gap-2">
            <p className="text-center text-sm">{t.removeConfirm}</p>
            <div className="flex gap-2">
              <Button variant="secondary" className="flex-1" onClick={() => setConfirmDelete(false)}>
                {pt.common.cancel}
              </Button>
              <Button
                variant="danger"
                className="flex-1"
                onClick={() => {
                  store.deleteBudget(editing!.id);
                  toast(t.removed);
                  onClose();
                }}
              >
                {t.remove}
              </Button>
            </div>
          </div>
        ) : (
          <Button className="w-full" onClick={save}>
            {pt.common.save}
          </Button>
        )
      }
    >
      {editing ? (
        <EditingHeader budget={editing} month={month} />
      ) : (
        <>
          <div className="mb-1.5 text-sm font-medium">{t.scope}</div>
          <Segmented
            label={t.scope}
            value={scope}
            onChange={(v) => {
              setScope(v);
              setError(null);
            }}
            options={[
              { value: "category", label: t.scopeCategory },
              { value: "area", label: t.scopeArea },
            ]}
          />
          <div className="mt-4">
            {scope === "category" ? (
              <>
                <label htmlFor="budget-category" className="mb-1.5 block text-sm font-medium">
                  {t.category}
                </label>
                <CategorySelect
                  id="budget-category"
                  value={categoryId}
                  onChange={(v) => {
                    setCategoryId(v);
                    setError(null);
                  }}
                  kinds={["expense"]}
                  noneLabel={t.chooseCategory}
                />
              </>
            ) : (
              <>
                <div className="mb-1.5 text-sm font-medium">{t.area}</div>
                <AreaPicker
                  value={areaId}
                  onChange={(v) => {
                    setAreaId(v);
                    setError(null);
                  }}
                />
              </>
            )}
          </div>
        </>
      )}

      <label htmlFor="budget-amount" className="mt-4 mb-1.5 block text-sm font-medium">
        {t.amount}
      </label>
      <input
        id="budget-amount"
        className="field tabular"
        inputMode="decimal"
        autoComplete="off"
        placeholder="0"
        value={amount}
        onChange={(e) => {
          setAmount(e.target.value);
          setError(null);
        }}
      />
      {hasTarget && (
        <div className="mt-2 flex items-center justify-between gap-2 text-xs text-ink-2">
          <span>{avg > 0 ? t.average(formatMoney(avg, { noCents: true })) : t.noHistory}</span>
          {avg > 0 && (
            <button className="font-semibold text-accent" onClick={() => setAmount(String(suggestedAmount(avg) / 100))}>
              {t.useAverage} {formatMoney(suggestedAmount(avg), { noCents: true })}
            </button>
          )}
        </div>
      )}
      {error && (
        <p role="alert" className="mt-2 text-sm text-neg">
          {error}
        </p>
      )}

      {editing && (
        <div className="mt-5 flex items-center justify-between">
          <Link href={moviesHref} className="text-sm font-semibold text-accent">
            {t.seeMovements} →
          </Link>
          {!confirmDelete && (
            <button className="text-sm font-medium text-neg" onClick={() => setConfirmDelete(true)}>
              {t.remove}
            </button>
          )}
        </div>
      )}
    </Sheet>
  );
}

function EditingHeader({ budget, month }: { budget: Budget; month: string }) {
  const store = useFinance();
  const [status] = budgetStatuses([budget], store.transactions, store.categories, month);
  const { label, category, area } = useBudgetTarget(status);
  return (
    <div className="flex items-center gap-3 rounded-2xl bg-surface p-3">
      <BudgetTargetIcon category={category} area={area} />
      <div className="min-w-0 flex-1">
        <div className="truncate font-medium">{label}</div>
        <div className="text-xs text-ink-2">
          {formatMonth(month)} · {t.of(formatMoney(status.spentCents, { noCents: true }), formatMoney(budget.amountCents, { noCents: true }))}
        </div>
      </div>
      <span className={`text-xs font-medium ${levelText[status.level]}`}>{t.status[status.level]}</span>
    </div>
  );
}
