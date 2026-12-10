"use client";

import { useLayoutEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import gsap from "gsap";
import { useFinance } from "@/lib/store/store";
import { addMonths, formatMoney, formatMonth, formatPercent, monthKey, todayISO, type MonthKey } from "@/lib/format";
import { change, groupSpending, monthTotals, monthlySeries, type GroupRow } from "@/lib/summary";
import { pt } from "@/lib/i18n/pt";
import { AnimatedMoney, Card, CategoryIcon, PageHeader, Segmented, prefersReducedMotion } from "@/components/ui";
import { SpendTrendChart } from "@/components/SpendTrendChart";

const t = pt.resumo;

/** Early in the month the current month is nearly empty: default to the previous one. */
function defaultMonth(): MonthKey {
  const today = todayISO();
  const m = monthKey(today);
  return Number(today.slice(8, 10)) < 8 ? addMonths(m, -1) : m;
}

function lastDay(m: MonthKey) {
  const [y, mo] = m.split("-").map(Number);
  return `${m}-${String(new Date(Date.UTC(y, mo, 0)).getUTCDate()).padStart(2, "0")}`;
}

function Delta({ ratio, label }: { ratio: number | null; label: string }) {
  if (ratio === null) return <span className="text-ink-2">— {label}</span>;
  const flat = Math.abs(ratio) < 0.03;
  // Spending more is the thing to notice: warn colour + arrow (never colour alone).
  const cls = flat ? "text-ink-2" : ratio > 0 ? "text-warn" : "text-pos";
  const arrow = flat ? "≈" : ratio > 0 ? "▲" : "▼";
  return (
    <span className={cls}>
      {arrow} {formatPercent(Math.abs(ratio))} <span className="text-ink-2">{label}</span>
    </span>
  );
}

export function ResumoView() {
  const store = useFinance();
  const [month, setMonth] = useState<MonthKey>(defaultMonth);
  const [by, setBy] = useState<"category" | "area">("category");

  const totals = useMemo(() => monthTotals(store.transactions, store.categories, month), [store.transactions, store.categories, month]);
  const series = useMemo(() => monthlySeries(store.transactions, store.categories, month, 7), [store.transactions, store.categories, month]);
  const rows = useMemo(() => groupSpending(store.transactions, store.categories, month, by), [store.transactions, store.categories, month, by]);
  const prevTotals = series[series.length - 2];
  const max = Math.max(1, ...rows.map((r) => r.spentCents));
  const latestMonth = store.transactions[0] ? monthKey(store.transactions[0].bookedAt) : month;
  const movesHref = (kind: string) => `/movimentos?tipo=${kind}&de=${month}-01&ate=${lastDay(month)}`;

  return (
    <>
      <PageHeader title={t.title} />
      <div className="space-y-4 px-4">
        <div className="flex items-center justify-between">
          <button className="rounded-full p-2 text-ink-2 hover:bg-surface-2" aria-label={t.prevMonth} onClick={() => setMonth((m) => addMonths(m, -1))}>
            ‹
          </button>
          <div className="text-lg font-semibold">{formatMonth(month)}</div>
          <button
            className="rounded-full p-2 text-ink-2 hover:bg-surface-2 disabled:opacity-30"
            aria-label={t.nextMonth}
            disabled={month >= latestMonth}
            onClick={() => setMonth((m) => addMonths(m, 1))}
          >
            ›
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <Tile label={t.spent} href={movesHref("expense")}>
            <AnimatedMoney cents={totals.spentCents} />
          </Tile>
          <Tile label={t.received} href={movesHref("income")}>
            <AnimatedMoney cents={totals.incomeCents} />
          </Tile>
          <Tile label={t.invested} href="/investimentos" hint={t.investedHint}>
            <AnimatedMoney cents={totals.investedCents} />
          </Tile>
          <Tile label={t.left} hint={t.leftHint}>
            <AnimatedMoney cents={totals.leftCents} className={totals.leftCents >= 0 ? "text-pos" : "text-warn"} />
          </Tile>
        </div>
        {prevTotals && (
          <p className="-mt-2 text-xs">
            <Delta ratio={change(totals.spentCents, prevTotals.spentCents)} label={t.vsPrev} />
          </p>
        )}

        <Card>
          <h2 className="mb-2 text-sm font-semibold text-ink-2">{t.trend}</h2>
          <SpendTrendChart data={series} selected={month} onSelect={setMonth} />
        </Card>

        <div className="flex justify-center">
          <Segmented
            label={t.byCategory}
            value={by}
            onChange={setBy}
            options={[
              { value: "category", label: t.byCategory },
              { value: "area", label: t.byArea },
            ]}
          />
        </div>

        {rows.length === 0 ? (
          <p className="py-8 text-center text-ink-2">{t.noData}</p>
        ) : (
          <GroupList rows={rows} by={by} max={max} month={month} />
        )}
        <p className="pb-4 text-center text-xs text-ink-2">{t.transfersNote}</p>
      </div>
    </>
  );
}

function Tile({ label, children, href, hint }: { label: string; children: React.ReactNode; href?: string; hint?: string }) {
  const body = (
    <>
      <div className="flex items-center justify-between text-xs text-ink-2">
        <span>{label}</span>
        {href && <span aria-hidden>›</span>}
      </div>
      <div className="mt-1 text-lg leading-tight font-semibold">{children}</div>
      {hint && <div className="mt-1 text-[10px] leading-tight text-ink-2">{hint}</div>}
    </>
  );
  return href ? (
    <Link href={href} className="block rounded-2xl bg-surface p-3 transition active:scale-[0.98]" aria-label={`${label} · ${t.tapToSee}`}>
      {body}
    </Link>
  ) : (
    <div className="rounded-2xl bg-surface p-3">{body}</div>
  );
}

function GroupList({ rows, by, max, month }: { rows: GroupRow[]; by: "category" | "area"; max: number; month: MonthKey }) {
  const store = useFinance();
  const list = useRef<HTMLUListElement>(null);

  useLayoutEffect(() => {
    if (!list.current || prefersReducedMotion()) return;
    const bars = list.current.querySelectorAll("[data-bar]");
    const tween = gsap.fromTo(bars, { scaleX: 0 }, { scaleX: 1, duration: 0.5, ease: "power2.out", stagger: 0.03, transformOrigin: "left" });
    return () => {
      tween.kill();
    };
  }, [rows]);

  return (
    <ul ref={list} className="divide-y divide-line rounded-2xl bg-surface px-3">
      {rows.map((r) => {
        const cat = by === "category" ? store.categoryById.get(r.id) : null;
        const area = by === "area" ? store.areaById.get(r.id) : null;
        const name = cat?.name ?? area?.name ?? (by === "category" ? pt.common.none : pt.common.noArea);
        const param = by === "category" ? "categoria" : "area";
        const href = `/movimentos?${param}=${r.id}&de=${month}-01&ate=${lastDay(month)}`;
        return (
          <li key={r.id}>
            <Link href={href} className="flex items-center gap-3 py-3">
              {by === "category" ? (
                <CategoryIcon category={cat} />
              ) : (
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-surface-2 text-lg" aria-hidden>
                  {area?.icon ?? "❔"}
                </span>
              )}
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="truncate font-medium">{name}</span>
                  <span className="tabular font-semibold whitespace-nowrap">{formatMoney(r.spentCents)}</span>
                </div>
                <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-surface-2">
                  <div data-bar className="h-full rounded-full bg-[var(--bar)]" style={{ width: `${Math.max(0, (r.spentCents / max) * 100)}%` }} />
                </div>
                <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5 text-xs">
                  <Delta ratio={change(r.spentCents, r.prevCents)} label={t.vsPrev} />
                  <Delta ratio={change(r.spentCents, r.avg6Cents)} label={t.vsAvg} />
                </div>
              </div>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
