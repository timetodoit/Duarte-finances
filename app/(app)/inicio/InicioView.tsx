"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useFinance } from "@/lib/store/store";
import { addMonths, formatMoney, formatMonth, formatPercent, formatShortDate, monthKey, todayISO } from "@/lib/format";
import { pt } from "@/lib/i18n/pt";
import { AnimatedMoney, Card, PageHeader, SectionTitle } from "@/components/ui";
import { EditTransactionSheet, TransactionRow, accountShortName } from "@/components/transactions";
import { detectRecurring } from "@/lib/detect/recurring";
import { budgetStatuses, monthElapsed } from "@/lib/budgets";
import { BudgetRow } from "@/components/budgets";
import type { Category, Transaction } from "@/lib/types";

const t = pt.inicio;

/** Spending (no transfers/income) between two dates, inclusive. */
function spentBetween(txs: Transaction[], catById: Map<string, Category>, from: string, to: string) {
  let s = 0;
  for (const tx of txs) {
    if (tx.bookedAt < from || tx.bookedAt > to) continue;
    const kind = tx.categoryId ? catById.get(tx.categoryId)?.kind : tx.amountCents < 0 ? "expense" : "income";
    if (kind === "expense") s -= tx.amountCents;
  }
  return s;
}

export function InicioView() {
  const store = useFinance();
  const [selectedId, setSelectedId] = useState<string | null>(null);

  // "Today" = the latest movement date, so the prototype's fixed data still reads well.
  const today = todayISO();
  const latest = store.transactions[0]?.bookedAt ?? today;
  const ref = latest < today ? latest : today;
  const month = monthKey(ref);
  const day = ref.slice(8, 10);

  const { spent, prevSpent, received } = useMemo(() => {
    const prev = addMonths(month, -1);
    const spent = spentBetween(store.transactions, store.categoryById, `${month}-01`, ref);
    const prevSpent = spentBetween(store.transactions, store.categoryById, `${prev}-01`, `${prev}-${day}`);
    const received = store.transactions
      .filter((x) => monthKey(x.bookedAt) === month && x.categoryId && store.categoryById.get(x.categoryId)?.kind === "income")
      .reduce((s, x) => s + x.amountCents, 0);
    return { spent, prevSpent, received };
  }, [store.transactions, store.categoryById, month, ref, day]);

  const uncategorised = store.transactions.filter((x) => !x.categoryId).length;
  const recent = store.transactions.slice(0, 6);
  const selected = selectedId ? store.transactions.find((x) => x.id === selectedId) ?? null : null;
  const delta = prevSpent ? (spent - prevSpent) / prevSpent : null;

  return (
    <>
      <PageHeader
        title={pt.app.name}
        action={store.mode === "mock" ? <span className="rounded-full bg-surface-2 px-2.5 py-1 text-[11px] text-ink-2">{pt.app.prototypeBadge}</span> : undefined}
      />
      <div className="space-y-4 px-4">
        <Card>
          <div className="text-sm text-ink-2">{t.monthSoFar(formatMonth(month))}</div>
          <div className="mt-1 flex items-end justify-between gap-4">
            <div>
              <div className="text-xs text-ink-2">{t.spent}</div>
              <AnimatedMoney cents={spent} className="text-3xl font-semibold tracking-tight" />
            </div>
            <div className="text-right">
              <div className="text-xs text-ink-2">{t.received}</div>
              <AnimatedMoney cents={received} className="text-lg font-semibold text-pos" />
            </div>
          </div>
          {delta !== null && (
            <p className="mt-2 text-xs text-ink-2">
              {t.vsSameDay(`${delta > 0 ? "▲" : "▼"} ${formatPercent(Math.abs(delta))}`)}
            </p>
          )}
          <Link href="/resumo" className="mt-3 inline-block text-sm font-medium text-accent">
            {pt.nav.resumo} →
          </Link>
        </Card>

        <BudgetsCard month={month} today={ref} />

        <Card className="flex items-center gap-3">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-surface-2 text-lg" aria-hidden>
            {uncategorised ? "❔" : "✓"}
          </span>
          <div className="min-w-0 flex-1">
            <div className="font-medium">{t.uncategorisedTitle}</div>
            <div className="text-sm text-ink-2">{uncategorised ? t.uncategorisedBody(uncategorised) : t.allCategorised}</div>
          </div>
          {uncategorised > 0 && (
            <Link href="/movimentos?categoria=none" className="rounded-xl bg-accent-soft px-3 py-2 text-sm font-semibold text-accent">
              {t.uncategorisedCta}
            </Link>
          )}
        </Card>

        {recent.length > 0 && (
        <section>
          <SectionTitle action={<Link href="/movimentos" className="text-sm font-medium text-accent">{pt.common.seeAll}</Link>}>
            {t.recent}
          </SectionTitle>
          <div className="divide-y divide-line rounded-2xl bg-surface px-3">
            {recent.map((tx) => (
              <TransactionRow key={tx.id} tx={tx} onClick={() => setSelectedId(tx.id)} />
            ))}
          </div>
        </section>
        )}

        <PriceIncreases />

        <BalancesCard />

        <Card className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-sm font-medium">{t.lastImport}</div>
            <div className="truncate text-sm text-ink-2">
              {store.batches[0]
                ? `${store.batches[0].fileName} · ${new Date(store.batches[0].createdAt).toLocaleDateString("pt-PT")}`
                : t.noImport}
            </div>
          </div>
          <Link href="/movimentos/importar" className="shrink-0 rounded-xl bg-surface-2 px-3 py-2 text-sm font-semibold">
            {t.importCta}
          </Link>
        </Card>

        <section className="rounded-2xl border border-dashed border-line p-4">
          <h2 className="text-sm font-semibold text-ink-2">{t.upcomingTitle}</h2>
          <ul className="mt-2 space-y-1.5 text-sm">
            {t.upcoming.map((u) => (
              <li key={u.label} className="flex justify-between gap-2 text-ink-2">
                <span>{u.label}</span>
                <span className="rounded-full bg-surface-2 px-2 text-xs leading-5">{u.version}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>

      {selected && <EditTransactionSheet key={selected.id} tx={selected} onClose={() => setSelectedId(null)} />}
    </>
  );
}

/** This month's budgets, the closest to the limit first (CLAUDE.md §11). */
function BudgetsCard({ month, today }: { month: string; today: string }) {
  const store = useFinance();
  const statuses = useMemo(
    () => budgetStatuses(store.budgets, store.transactions, store.categories, month),
    [store.budgets, store.transactions, store.categories, month],
  );
  const tb = pt.budgets;
  if (statuses.length === 0) {
    return (
      <Card className="flex items-center gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-surface-2 text-lg" aria-hidden>
          🎯
        </span>
        <div className="min-w-0 flex-1">
          <div className="font-medium">{tb.title}</div>
          <div className="text-sm text-ink-2">{tb.homeEmpty}</div>
        </div>
        <Link href="/orcamentos?novo=1" className="shrink-0 rounded-xl bg-accent-soft px-3 py-2 text-sm font-semibold text-accent">
          {tb.homeCta}
        </Link>
      </Card>
    );
  }
  const shown = statuses.slice(0, 4);
  return (
    <section>
      <SectionTitle action={<Link href="/orcamentos" className="text-sm font-medium text-accent">{pt.common.seeAll}</Link>}>
        {tb.homeTitle(formatMonth(month).split(" ")[0].toLowerCase())}
      </SectionTitle>
      <div className="divide-y divide-line rounded-2xl bg-surface px-3">
        {shown.map((s) => (
          <Link key={s.budget.id} href="/orcamentos" className="block">
            <BudgetRow status={s} elapsed={monthElapsed(month, today)} compact />
          </Link>
        ))}
      </div>
      {statuses.length > shown.length && (
        <p className="mt-1 text-right text-xs text-ink-2">{tb.homeMore(statuses.length - shown.length)}</p>
      )}
    </section>
  );
}

/** Small, collapsible list of account balances (not a headline number). */
function BalancesCard() {
  const store = useFinance();
  const [open, setOpen] = useState(true);
  const accounts = store.accounts.filter((a) => a.balanceAt);
  if (accounts.length === 0) return null;
  const latest = accounts.map((a) => a.balanceAt).sort().at(-1)!;
  return (
    <Card className="py-3">
      <button className="flex w-full items-center justify-between text-sm" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        <span className="font-medium text-ink-2">{t.balances}</span>
        <span className="text-xs text-accent">{open ? t.hide : t.show}</span>
      </button>
      {open && (
        <>
          <ul className="mt-2 space-y-1.5 text-sm">
            {accounts.map((a) => (
              <li key={a.id} className="flex items-center justify-between gap-3">
                <span className="truncate text-ink-2">
                  {accountShortName(a)}
                  {a.type === "card" && <span className="text-[11px]"> · {t.cardAvailable}</span>}
                </span>
                <span className={`tabular font-medium ${a.type === "card" ? "text-ink-2" : ""}`}>{formatMoney(a.balanceCents)}</span>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-[11px] text-ink-2">
            {t.balancesAt(formatShortDate(latest))}
          </p>
        </>
      )}
    </Card>
  );
}

/** Subscriptions whose last charge went up >5% (CLAUDE.md §8 v2). */
function PriceIncreases() {
  const store = useFinance();
  const increases = useMemo(
    () =>
      detectRecurring(store.transactions, store.categories).filter(
        (c) => c.priceIncreased && (store.recurring[c.key]?.status ?? "active") === "active",
      ),
    [store.transactions, store.categories, store.recurring],
  );
  if (increases.length === 0) return null;
  return (
    <Link href="/subscricoes" className="block rounded-2xl border border-warn/30 bg-surface p-4">
      <div className="text-sm font-semibold text-warn">{pt.subs.increaseTitle}</div>
      <ul className="mt-1 space-y-0.5 text-sm">
        {increases.slice(0, 3).map((c) => (
          <li key={c.key}>{pt.subs.increaseBody(c.merchant, formatPercent(c.priceChange ?? 0))}</li>
        ))}
      </ul>
    </Link>
  );
}
