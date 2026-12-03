import type { Category, ISODate, Transaction } from "../types";
import { normalizeText } from "../import/normalize";

// Subscription / recurring charge detection (CLAUDE.md §8 v2):
// same merchant, amount within ±10%, regular interval, ≥3 occurrences.
// Price increase alert when the last charge is >5% above the previous one.

export type RecurringInterval = "weekly" | "biweekly" | "monthly" | "quarterly" | "yearly";

export interface RecurringCharge {
  key: string; // stable grouping key: merchant + account (stored in `recurring.merchant`)
  merchant: string; // latest merchant name, for display
  interval: RecurringInterval;
  variable: boolean; // amount varies (bills like electricity/water): no price-increase alert
  occurrences: { date: ISODate; amountCents: number; txId: string }[]; // oldest → newest, positive amounts
  avgCents: number;
  lastCents: number;
  prevCents: number | null;
  priceChange: number | null; // (last - prev) / prev
  priceIncreased: boolean; // > 5%
  nextExpected: ISODate;
  categoryId: string | null;
  accountId: string;
  monthlyCents: number; // monthly equivalent, for totals
}

const INTERVALS: { interval: RecurringInterval; min: number; max: number; months: number; perMonth: number }[] = [
  { interval: "weekly", min: 6, max: 8, months: 0, perMonth: 52 / 12 },
  { interval: "biweekly", min: 13, max: 16, months: 0, perMonth: 26 / 12 },
  { interval: "monthly", min: 26, max: 35, months: 1, perMonth: 1 },
  { interval: "quarterly", min: 84, max: 98, months: 3, perMonth: 1 / 3 },
  { interval: "yearly", min: 350, max: 380, months: 12, perMonth: 1 / 12 },
];

/** Same day of the month N months later (clamped to the month's last day). */
function addMonthsKeepDay(d: ISODate, months: number): ISODate {
  const y = +d.slice(0, 4);
  const m = +d.slice(5, 7) - 1 + months;
  const day = +d.slice(8, 10);
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m, Math.min(day, last))).toISOString().slice(0, 10);
}

const DAY = 86_400_000;
const toTime = (d: ISODate) => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10));
const fromTime = (t: number) => new Date(t).toISOString().slice(0, 10);
const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/** Grouping key: merchant without trailing counters/references ("COB.REC.31.0003…/ 48" → "COB.REC"). */
export function recurringKey(merchant: string): string {
  return normalizeText(merchant).replace(/[\d/.\s#-]+$/, "").trim() || normalizeText(merchant);
}

const BILL_DESCRIPTION = /^(DEBITO DIRETO|DD |DEB(ITO)? DIRECTO|PAG(AMENTO)? (DE )?SERV|COB\.REC)/;
const BILL_CATEGORIES = new Set(["Luz", "Água", "Gás", "Internet/TV", "Casa", "Seguros", "Crédito habitação", "Impostos e taxas", "Subscrições"]);

/** Display name without the account suffix. */
export const keyMerchant = (key: string) => key.split("@")[0];

export function detectRecurring(txs: Transaction[], categories: Category[]): RecurringCharge[] {
  const catById = new Map(categories.map((c) => [c.id, c]));
  const groups = new Map<string, Transaction[]>();
  for (const t of txs) {
    if (t.amountCents >= 0) continue; // money out only
    const kind = t.categoryId ? catById.get(t.categoryId)?.kind : "expense";
    if (kind && kind !== "expense") continue; // no transfers / investments
    // Per account: the same fee charged on two accounts is two recurring charges.
    const key = `${recurringKey(t.merchant)}@${t.accountId}`;
    let g = groups.get(key);
    if (!g) groups.set(key, (g = []));
    g.push(t);
  }

  const out: RecurringCharge[] = [];
  for (const [key, all] of groups) {
    if (all.length < 3) continue;
    const sorted = [...all].sort((a, b) => a.bookedAt.localeCompare(b.bookedAt));
    // Fixed charges: within ±10% of the typical amount (drops one-off purchases at
    // the same shop). Bills that vary (electricity, water): 0.4×–2.5× — then the
    // regular cadence below is what makes them recurring.
    const typical = median(sorted.map((t) => -t.amountCents));
    const fixed = sorted.filter((t) => Math.abs(-t.amountCents - typical) <= typical * 0.1);
    const variable = fixed.length < 3;
    // Variable amounts only for bills: direct debits / service payments or bill categories.
    const isBill = sorted.some(
      (t) => BILL_DESCRIPTION.test(normalizeText(t.descriptionRaw)) || BILL_CATEGORIES.has(catById.get(t.categoryId ?? "")?.name ?? ""),
    );
    if (variable && !isBill) continue;
    const cluster = variable ? sorted.filter((t) => -t.amountCents >= typical * 0.4 && -t.amountCents <= typical * 2.5) : fixed;
    if (cluster.length < 3) continue;

    const gaps = cluster.slice(1).map((t, i) => (toTime(t.bookedAt) - toTime(cluster[i].bookedAt)) / DAY);
    const gap = median(gaps);
    let kind = INTERVALS.find((k) => gap >= k.min && gap <= k.max);
    // Regular: at least 3/4 of the gaps fit the interval (one late/early charge is fine).
    const regular = kind ? gaps.filter((g) => g >= kind!.min * 0.8 && g <= kind!.max * 1.2).length >= Math.ceil(gaps.length * 0.75) : false;
    if (!kind || !regular) {
      // Bills don't always come on the same day: one or two charges in each of
      // ≥3 consecutive calendar months also counts as monthly.
      const months = [...new Set(cluster.map((t) => t.bookedAt.slice(0, 7)))].sort();
      const [y0, m0] = months[0].split("-").map(Number);
      const [y1, m1] = months[months.length - 1].split("-").map(Number);
      const span = (y1 - y0) * 12 + (m1 - m0) + 1;
      if (months.length >= 3 && span === months.length && cluster.length <= months.length * 2) kind = INTERVALS.find((k) => k.interval === "monthly");
      else continue;
    }
    if (!kind) continue;
    if (variable && kind.interval !== "monthly" && kind.interval !== "quarterly") continue; // variable bills: monthly/quarterly only

    const occurrences = cluster.map((t) => ({ date: t.bookedAt, amountCents: -t.amountCents, txId: t.id }));
    const last = occurrences[occurrences.length - 1];
    const prev = occurrences.length > 1 ? occurrences[occurrences.length - 2] : null;
    const priceChange = prev ? (last.amountCents - prev.amountCents) / prev.amountCents : null;
    const avgCents = Math.round(occurrences.reduce((s, o) => s + o.amountCents, 0) / occurrences.length);
    const lastTx = cluster[cluster.length - 1];
    out.push({
      key,
      merchant: lastTx.merchant,
      interval: kind.interval,
      variable,
      occurrences,
      avgCents,
      lastCents: last.amountCents,
      prevCents: prev?.amountCents ?? null,
      priceChange,
      // A real price change: the previous charges were stable (±2%) and the last is >5% above.
      priceIncreased:
        !variable &&
        priceChange !== null &&
        priceChange > 0.05 &&
        occurrences.length >= 3 &&
        Math.abs(occurrences[occurrences.length - 3].amountCents - prev!.amountCents) <= prev!.amountCents * 0.02,
      nextExpected: kind.months ? addMonthsKeepDay(last.date, kind.months) : fromTime(toTime(last.date) + 7 * DAY),
      categoryId: lastTx.categoryId,
      accountId: lastTx.accountId,
      monthlyCents: Math.round((variable ? avgCents : last.amountCents) * kind.perMonth),
    });
  }
  return out.sort((a, b) => b.monthlyCents - a.monthlyCents);
}
