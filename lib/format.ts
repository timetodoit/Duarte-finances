import type { ISODate } from "./types";

export const TIME_ZONE = "Europe/Lisbon";

// useGrouping "always": pt-PT would otherwise print 2972,85 € (no separator below 10 000).
const eur = new Intl.NumberFormat("pt-PT", { style: "currency", currency: "EUR", useGrouping: "always" });
const eurNoCents = new Intl.NumberFormat("pt-PT", {
  style: "currency",
  currency: "EUR",
  maximumFractionDigits: 0,
  useGrouping: "always",
});
const pct = new Intl.NumberFormat("pt-PT", { style: "percent", maximumFractionDigits: 0 });

export function formatMoney(cents: number, opts?: { noCents?: boolean; signed?: boolean }) {
  const value = cents / 100;
  const f = opts?.noCents ? eurNoCents : eur;
  const s = f.format(Math.abs(value));
  if (opts?.signed) return (cents < 0 ? "−" : cents > 0 ? "+" : "") + s;
  return cents < 0 ? "−" + s : s;
}

export function formatPercent(ratio: number) {
  return pct.format(ratio);
}

/** Today's accounting date in Lisbon. */
export function todayISO(now = new Date()): ISODate {
  // en-CA formats as YYYY-MM-DD.
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

function parseISO(d: ISODate) {
  const [y, m, day] = d.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, day));
}

export function formatDay(d: ISODate) {
  return new Intl.DateTimeFormat("pt-PT", {
    timeZone: "UTC",
    weekday: "short",
    day: "numeric",
    month: "short",
  }).format(parseISO(d));
}

export function formatShortDate(d: ISODate) {
  return new Intl.DateTimeFormat("pt-PT", {
    timeZone: "UTC",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(parseISO(d));
}

/** 'YYYY-MM' */
export type MonthKey = string;

export function monthKey(d: ISODate): MonthKey {
  return d.slice(0, 7);
}

export function addMonths(key: MonthKey, delta: number): MonthKey {
  const [y, m] = key.split("-").map(Number);
  const idx = y * 12 + (m - 1) + delta;
  const ny = Math.floor(idx / 12);
  const nm = (idx % 12) + 1;
  return `${ny}-${String(nm).padStart(2, "0")}`;
}

export function formatMonth(key: MonthKey, style: "long" | "short" = "long") {
  const s = new Intl.DateTimeFormat("pt-PT", {
    timeZone: "UTC",
    month: style,
    year: style === "long" ? "numeric" : undefined,
  }).format(parseISO(`${key}-01`));
  return s.charAt(0).toUpperCase() + s.slice(1);
}
