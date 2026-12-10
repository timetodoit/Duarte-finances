import type { Category, ISODate, Transaction } from "./types";
import { addMonths, monthKey, type MonthKey } from "./format";
import { kindOf } from "./summary";

// Investments (category kind "investment"): money moved to an investment
// account (Giro, Aforro, broker…). Money out = invested; money back in =
// withdrawn. The total is what was put in, not the market value: we can't
// see the investment accounts.

export interface InvestMonth {
  month: MonthKey;
  inCents: number; // put in (positive)
  outCents: number; // taken back (positive)
  netCents: number; // in - out
  totalCents: number; // running total up to the end of this month
  count: number;
}

export interface InvestDestination {
  merchant: string;
  netCents: number;
  count: number;
  lastDate: ISODate;
}

export interface InvestmentSummary {
  totalCents: number;
  firstDate: ISODate | null;
  /** Oldest first, every month from the first investment to `untilMonth` (empty months included). */
  months: InvestMonth[];
  destinations: InvestDestination[];
  /** Average net per month over the months with history (at most the last 6 before `untilMonth`). */
  avgMonthlyCents: number;
}

export function investmentSummary(txs: Transaction[], categories: Category[], untilMonth: MonthKey): InvestmentSummary {
  const catById = new Map(categories.map((c) => [c.id, c]));
  const inv = txs.filter((t) => kindOf(t, catById) === "investment" && monthKey(t.bookedAt) <= untilMonth);
  if (inv.length === 0) return { totalCents: 0, firstDate: null, months: [], destinations: [], avgMonthlyCents: 0 };

  const firstDate = inv.reduce((min, t) => (t.bookedAt < min ? t.bookedAt : min), inv[0].bookedAt);
  const byMonth = new Map<MonthKey, InvestMonth>();
  for (let m = monthKey(firstDate); m <= untilMonth; m = addMonths(m, 1))
    byMonth.set(m, { month: m, inCents: 0, outCents: 0, netCents: 0, totalCents: 0, count: 0 });

  const dest = new Map<string, InvestDestination>();
  for (const t of inv) {
    const row = byMonth.get(monthKey(t.bookedAt))!;
    if (t.amountCents < 0) row.inCents -= t.amountCents;
    else row.outCents += t.amountCents;
    row.count++;

    const key = t.merchant || t.descriptionRaw;
    const d = dest.get(key) ?? { merchant: key, netCents: 0, count: 0, lastDate: t.bookedAt };
    d.netCents -= t.amountCents;
    d.count++;
    if (t.bookedAt > d.lastDate) d.lastDate = t.bookedAt;
    dest.set(key, d);
  }

  let total = 0;
  const months = [...byMonth.values()];
  for (const m of months) {
    m.netCents = m.inCents - m.outCents;
    total += m.netCents;
    m.totalCents = total;
  }

  const past = months.filter((m) => m.month < untilMonth).slice(-6);
  const avgMonthlyCents = past.length ? Math.round(past.reduce((s, m) => s + m.netCents, 0) / past.length) : 0;

  return {
    totalCents: total,
    firstDate,
    months,
    destinations: [...dest.values()].sort((a, b) => b.netCents - a.netCents),
    avgMonthlyCents,
  };
}
