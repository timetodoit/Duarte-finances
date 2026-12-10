"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { useFinance } from "@/lib/store/store";
import { formatMoney, formatMonth, formatShortDate, monthKey, todayISO, type MonthKey } from "@/lib/format";
import { investmentSummary, type InvestMonth } from "@/lib/investments";
import { hintFor } from "@/lib/hints";
import { pt } from "@/lib/i18n/pt";
import { AnimatedMoney, Card, MerchantIcon, PageHeader, SectionTitle } from "@/components/ui";

const t = pt.invest;

function lastDay(m: MonthKey) {
  const [y, mo] = m.split("-").map(Number);
  return `${m}-${String(new Date(Date.UTC(y, mo, 0)).getUTCDate()).padStart(2, "0")}`;
}

const movesHref = (from: string, to: string) => `/movimentos?tipo=investment&de=${from}&ate=${to}`;
const monthName = (m: MonthKey) => formatMonth(m).split(" ")[0].toLowerCase();

export function InvestimentosView() {
  const store = useFinance();
  const current = monthKey(todayISO());
  const s = useMemo(() => investmentSummary(store.transactions, store.categories, current), [store.transactions, store.categories, current]);
  const invCategory = store.categories.find((c) => c.kind === "investment") ?? null;

  if (!s.firstDate)
    return (
      <>
        <PageHeader title={t.title} back="/mais" />
        <div className="px-4">
          <Card className="text-center">
            <div className="text-3xl" aria-hidden>
              📈
            </div>
            <h2 className="mt-2 font-semibold">{t.emptyTitle}</h2>
            <p className="mt-1 text-sm text-ink-2">{t.emptyBody}</p>
            <Link href="/movimentos" className="mt-3 inline-block text-sm font-semibold text-accent">
              {t.emptyCta} ›
            </Link>
          </Card>
        </div>
      </>
    );

  const count = s.months.reduce((n, m) => n + m.count, 0);
  const now = s.months[s.months.length - 1];
  const newestFirst = [...s.months].reverse();

  return (
    <>
      <PageHeader title={t.title} back="/mais" />
      <div className="space-y-4 px-4 pb-6">
        <Card>
          <div className="text-xs text-ink-2">{t.total}</div>
          <AnimatedMoney cents={s.totalCents} className="text-3xl font-semibold tracking-tight" />
          <div className="mt-1 text-xs text-ink-2">{t.since(formatMonth(monthKey(s.firstDate)).toLowerCase(), count)}</div>
          <p className="mt-3 border-t border-line pt-3 text-sm">
            <span className="font-medium">{t.thisMonth(monthName(now.month))}</span>{" "}
            {now.inCents > 0 ? t.investedNow(formatMoney(now.inCents)) : t.nothingYet}
            {now.outCents > 0 && <>, {t.withdrew(formatMoney(now.outCents))}</>}.
          </p>
          {s.avgMonthlyCents > 0 && <p className="mt-0.5 text-xs text-ink-2">{t.vsAvg(formatMoney(s.avgMonthlyCents, { noCents: true }))}</p>}
          <p className="mt-2 text-[11px] leading-snug text-ink-2">{t.notMarket}</p>
        </Card>

        <Card>
          <h2 className="mb-2 text-sm font-semibold text-ink-2">{t.chart}</h2>
          <InvestChart months={s.months.slice(-12)} current={current} />
        </Card>

        {s.destinations.length > 0 && (
          <section>
            <SectionTitle>{t.byDestination}</SectionTitle>
            <ul className="divide-y divide-line rounded-2xl bg-surface px-3">
              {s.destinations.map((d) => {
                const hint = hintFor(d.merchant, store.hints);
                return (
                  <li key={d.merchant} className="flex items-center gap-3 py-3">
                    <MerchantIcon merchant={d.merchant} category={invCategory} />
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-medium">{hint?.title ?? d.merchant}</div>
                      <div className="truncate text-xs text-ink-2">{t.destCount(d.count, formatShortDate(d.lastDate))}</div>
                    </div>
                    <span className="tabular font-semibold">{formatMoney(d.netCents)}</span>
                  </li>
                );
              })}
            </ul>
          </section>
        )}

        <section>
          <SectionTitle>{t.monthByMonth}</SectionTitle>
          <ul className="divide-y divide-line rounded-2xl bg-surface px-3">
            {newestFirst.map((m) => (
              <li key={m.month}>
                <MonthRow m={m} />
              </li>
            ))}
          </ul>
        </section>

        <p className="text-center text-xs text-ink-2">{t.howTo}</p>
      </div>
    </>
  );
}

function MonthRow({ m }: { m: InvestMonth }) {
  const body = (
    <>
      <div className="min-w-0 flex-1">
        <div className="font-medium">{formatMonth(m.month)}</div>
        <div className="truncate text-xs text-ink-2">
          {t.monthRow(formatMoney(m.totalCents))}
          {m.outCents > 0 && ` · ${t.withdrawn(formatMoney(m.outCents))}`}
        </div>
      </div>
      {m.count === 0 ? (
        <span className="text-sm text-ink-2">{t.nothing}</span>
      ) : (
        <span className={`tabular font-semibold ${m.netCents > 0 ? "text-pos" : ""}`}>{formatMoney(m.netCents, { signed: true })}</span>
      )}
    </>
  );
  if (m.count === 0) return <div className="flex items-center gap-3 py-3">{body}</div>;
  return (
    <Link href={movesHref(`${m.month}-01`, lastDay(m.month))} className="flex items-center gap-3 py-3">
      {body}
      <span className="text-ink-2" aria-hidden>
        ›
      </span>
    </Link>
  );
}

function InvestChart({ months, current }: { months: InvestMonth[]; current: MonthKey }) {
  const [showTable, setShowTable] = useState(false);
  const rows = months.map((m) => ({ ...m, label: formatMonth(m.month, "short").replace(".", ""), value: m.netCents / 100 }));

  return (
    <div>
      <div className="h-40" role="img" aria-label={t.chart}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={rows} margin={{ top: 8, right: 0, bottom: 0, left: 0 }} barCategoryGap="22%">
            <CartesianGrid vertical={false} stroke="var(--line)" strokeWidth={1} />
            <XAxis dataKey="label" tickLine={false} axisLine={{ stroke: "var(--bar-muted)" }} tick={{ fill: "var(--ink-2)", fontSize: 11 }} />
            <YAxis
              width={44}
              tickLine={false}
              axisLine={false}
              tick={{ fill: "var(--ink-2)", fontSize: 11 }}
              tickFormatter={(v: number) => (Math.abs(v) >= 1000 ? `${(v / 1000).toLocaleString("pt-PT", { maximumFractionDigits: 1 })} mil` : String(v))}
            />
            <Tooltip
              cursor={{ fill: "var(--surface-2)" }}
              content={({ active, payload }) => {
                if (!active || !payload?.length) return null;
                const p = payload[0].payload as (typeof rows)[number];
                return (
                  <div className="rounded-lg border border-line bg-surface px-3 py-2 text-xs shadow-md">
                    <div className="text-ink-2">{formatMonth(p.month)}</div>
                    <div className="tabular font-semibold">{formatMoney(p.netCents, { signed: true })}</div>
                    <div className="tabular text-ink-2">
                      {t.runningTotal} {formatMoney(p.totalCents)}
                    </div>
                  </div>
                );
              }}
            />
            <Bar dataKey="value" radius={[4, 4, 0, 0]}>
              {rows.map((r) => (
                <Cell key={r.month} fill={r.month === current ? "var(--bar)" : "var(--bar-muted)"} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
      <button className="mt-1 text-xs font-medium text-accent" onClick={() => setShowTable((v) => !v)} aria-expanded={showTable}>
        {t.chartTable}
      </button>
      {showTable && (
        <table className="tabular mt-2 w-full text-sm">
          <thead>
            <tr className="text-left text-xs text-ink-2">
              <th className="py-1 font-medium">{t.month}</th>
              <th className="py-1 text-right font-medium">{t.net}</th>
              <th className="py-1 text-right font-medium">{t.runningTotal}</th>
            </tr>
          </thead>
          <tbody>
            {months.map((m) => (
              <tr key={m.month} className="border-t border-line">
                <td className="py-1">{formatMonth(m.month)}</td>
                <td className="py-1 text-right">{formatMoney(m.netCents, { signed: true })}</td>
                <td className="py-1 text-right">{formatMoney(m.totalCents)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
