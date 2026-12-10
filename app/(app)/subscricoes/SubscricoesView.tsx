"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useFinance } from "@/lib/store/store";
import { detectRecurring, type RecurringCharge } from "@/lib/detect/recurring";
import { formatMoney, formatPercent, formatShortDate } from "@/lib/format";
import { pt } from "@/lib/i18n/pt";
import { AnimatedMoney, Button, Card, MerchantIcon, PageHeader, SectionTitle, Sheet, useToast } from "@/components/ui";
import { accountShortName } from "@/components/transactions";
import type { RecurringStatus } from "@/lib/types";

const t = pt.subs;

const shortDate = (d: string) => formatShortDate(d).slice(0, 5); // dd/mm

export function SubscricoesView() {
  const store = useFinance();
  const [openKey, setOpenKey] = useState<string | null>(null);

  const charges = useMemo(() => detectRecurring(store.transactions, store.categories), [store.transactions, store.categories]);
  const statusOf = (c: RecurringCharge): RecurringStatus => store.recurring[c.key]?.status ?? "active";
  const active = charges.filter((c) => c.confirmed && statusOf(c) === "active");
  const pending = charges.filter((c) => !c.confirmed && statusOf(c) === "active");
  const cancelled = charges.filter((c) => statusOf(c) === "cancelled");
  const ignored = charges.filter((c) => statusOf(c) === "ignored");
  const monthly = active.reduce((s, c) => s + c.monthlyCents, 0);
  const increases = active.filter((c) => c.priceIncreased);
  const open = openKey ? charges.find((c) => c.key === openKey) ?? null : null;

  return (
    <>
      <PageHeader title={t.title} back="/mais" />
      <div className="space-y-4 px-4 pb-6">
        <Card>
          <div className="text-xs text-ink-2">{t.perMonth}</div>
          <AnimatedMoney cents={monthly} className="text-3xl font-semibold tracking-tight" />
          <div className="mt-1 text-xs text-ink-2">{t.activeCount(active.length)}</div>
        </Card>

        {increases.length > 0 && (
          <Card className="border border-warn/30">
            <h2 className="text-sm font-semibold text-warn">{t.increaseTitle}</h2>
            <ul className="mt-1 space-y-1 text-sm">
              {increases.map((c) => (
                <li key={c.key}>{t.increaseBody(c.merchant, formatPercent(c.priceChange ?? 0))}</li>
              ))}
            </ul>
          </Card>
        )}

        {charges.length === 0 ? (
          <p className="py-8 text-center text-sm text-ink-2">{t.empty}</p>
        ) : (
          <ChargeList charges={active} onOpen={setOpenKey} />
        )}

        {pending.length > 0 && (
          <section>
            <SectionTitle>{t.pending}</SectionTitle>
            <ChargeList charges={pending} onOpen={setOpenKey} />
            <p className="mt-1 px-1 text-xs text-ink-2">{t.pendingIntro}</p>
          </section>
        )}

        {cancelled.length > 0 && (
          <section>
            <SectionTitle>{t.cancelled}</SectionTitle>
            <ChargeList charges={cancelled} onOpen={setOpenKey} muted />
          </section>
        )}
        {ignored.length > 0 && (
          <section>
            <SectionTitle>{t.ignored}</SectionTitle>
            <ChargeList charges={ignored} onOpen={setOpenKey} muted />
          </section>
        )}
        <p className="text-center text-xs text-ink-2">{t.intro}</p>
      </div>

      {open && <ChargeSheet charge={open} status={statusOf(open)} onClose={() => setOpenKey(null)} />}
    </>
  );
}

function ChargeList({ charges, onOpen, muted }: { charges: RecurringCharge[]; onOpen: (key: string) => void; muted?: boolean }) {
  const store = useFinance();
  return (
    <ul className={`divide-y divide-line rounded-2xl bg-surface px-3 ${muted ? "opacity-70" : ""}`}>
      {charges.map((c) => {
        const decision = store.recurring[c.key];
        const chargedAgain = decision?.status === "cancelled" && c.occurrences.at(-1)!.date > decision.changedAt.slice(0, 10);
        return (
          <li key={c.key}>
            <button className="flex w-full items-center gap-3 py-2.5 text-left" onClick={() => onOpen(c.key)}>
              <MerchantIcon merchant={c.merchant} category={c.categoryId ? store.categoryById.get(c.categoryId) : null} />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{c.merchant}</span>
                <span className="mt-0.5 block truncate text-xs text-ink-2">
                  {c.confirmed ? (
                    <>
                      {t.intervals[c.interval]}
                      {c.variable ? ` · ${t.variable}` : ""} · {t.next(shortDate(c.nextExpected))}
                    </>
                  ) : (
                    t.pendingCount(c.occurrences.length)
                  )}
                </span>
                {chargedAgain && <span className="mt-0.5 block text-xs font-medium text-warn">{t.chargedAgain}</span>}
              </span>
              <span className="flex shrink-0 flex-col items-end">
                <span className="tabular font-medium">{formatMoney(c.lastCents)}</span>
                {c.priceIncreased ? (
                  <span className="text-[11px] font-medium text-warn">{t.increase(formatPercent(c.priceChange ?? 0))}</span>
                ) : (
                  <span className="max-w-24 truncate text-[10px] text-ink-2">{accountShortName(store.accountById.get(c.accountId))}</span>
                )}
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

function ChargeSheet({ charge, status, onClose }: { charge: RecurringCharge; status: RecurringStatus; onClose: () => void }) {
  const store = useFinance();
  const toast = useToast();
  const set = (s: RecurringStatus, msg: string) => {
    store.setRecurringStatus(charge, s);
    toast(msg);
    onClose();
  };
  const first = charge.occurrences[0].date;
  return (
    <Sheet
      open
      onClose={onClose}
      title={charge.merchant}
      footer={
        <div className="flex flex-col gap-2">
          {status === "active" ? (
            <div className="flex gap-2">
              <Button variant="secondary" className="flex-1" onClick={() => set("ignored", t.savedIgnored)}>
                {t.ignore}
              </Button>
              <Button className="flex-1" onClick={() => set("cancelled", t.savedCancelled)}>
                {t.markCancelled}
              </Button>
            </div>
          ) : (
            <Button onClick={() => set("active", t.savedActive)}>{t.reactivate}</Button>
          )}
        </div>
      }
    >
      <div className="grid grid-cols-3 gap-2 text-center">
        <div className="rounded-xl bg-surface p-2">
          <div className="text-[11px] text-ink-2">{charge.confirmed ? t.intervals[charge.interval] : t.pending}</div>
          <div className="tabular font-semibold">{charge.confirmed ? formatMoney(charge.monthlyCents) : "—"}</div>
          <div className="text-[10px] text-ink-2">{t.perMonth.toLowerCase()}</div>
        </div>
        <div className="rounded-xl bg-surface p-2">
          <div className="text-[11px] text-ink-2">{t.last}</div>
          <div className="tabular font-semibold">{formatMoney(charge.lastCents)}</div>
          {charge.priceIncreased && <div className="text-[10px] text-warn">{t.increase(formatPercent(charge.priceChange ?? 0))}</div>}
        </div>
        <div className="rounded-xl bg-surface p-2">
          <div className="text-[11px] text-ink-2">{t.average}</div>
          <div className="tabular font-semibold">{formatMoney(charge.avgCents)}</div>
        </div>
      </div>
      <p className="mt-3 text-sm text-ink-2">
        {charge.confirmed ? t.next(formatShortDate(charge.nextExpected)) : t.pendingCount(charge.occurrences.length)}
      </p>

      <h3 className="mt-4 mb-1 text-sm font-semibold text-ink-2">{t.history}</h3>
      <ul className="divide-y divide-line rounded-2xl bg-surface px-3 text-sm">
        {[...charge.occurrences].reverse().map((o) => (
          <li key={o.txId} className="flex justify-between py-2">
            <span>{formatShortDate(o.date)}</span>
            <span className="tabular">{formatMoney(o.amountCents)}</span>
          </li>
        ))}
      </ul>
      <Link
        href={`/movimentos?q=${encodeURIComponent(charge.key.split("@")[0])}&de=${first}`}
        className="mt-3 inline-block text-sm font-semibold text-accent"
      >
        {t.seeMovements} →
      </Link>
    </Sheet>
  );
}
