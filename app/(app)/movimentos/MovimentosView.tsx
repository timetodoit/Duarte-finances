"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useFinance } from "@/lib/store/store";
import { EMPTY_FILTERS, activeFilterCount, filterTransactions, type TxFilters } from "@/lib/filters";
import { pt } from "@/lib/i18n/pt";
import { formatShortDate } from "@/lib/format";
import { Button, Money, PageHeader, Sheet } from "@/components/ui";
import { AreaPicker, CategorySelect, EditTransactionSheet, NewCashSheet, TransactionList, accountLabel } from "@/components/transactions";
import type { Transaction } from "@/lib/types";

const t = pt.movimentos;

function initialFilters(params: URLSearchParams): TxFilters {
  return {
    ...EMPTY_FILTERS,
    q: params.get("q") ?? "",
    categoryId: params.get("categoria") ?? "",
    areaId: params.get("area") ?? "",
    from: params.get("de") ?? "",
    to: params.get("ate") ?? "",
    kind: params.get("tipo") ?? "",
  };
}

export function MovimentosView() {
  const store = useFinance();
  const params = useSearchParams();
  const [filters, setFilters] = useState<TxFilters>(() => initialFilters(params));
  const [draft, setDraft] = useState<TxFilters>(filters);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);

  const items = useMemo(
    () => filterTransactions(store.transactions, filters, store.categories),
    [store.transactions, filters, store.categories],
  );
  const total = useMemo(() => items.reduce((s, x) => s + x.amountCents, 0), [items]);
  const selected = selectedId ? store.transactions.find((x) => x.id === selectedId) ?? null : null;
  const nActive = activeFilterCount(filters);

  const openFilters = () => {
    setDraft(filters);
    setFiltersOpen(true);
  };
  const set = (k: keyof TxFilters) => (v: string) => setDraft((d) => ({ ...d, [k]: v }));

  return (
    <>
      <PageHeader
        title={t.title}
        action={
          <div className="flex gap-2">
            <button onClick={() => setAdding(true)} className="rounded-xl bg-accent-soft px-3 py-2 text-sm font-semibold text-accent">
              {t.add}
            </button>
            <Link href="/movimentos/importar" className="rounded-xl bg-accent-soft px-3 py-2 text-sm font-semibold text-accent">
              {t.import}
            </Link>
          </div>
        }
      />

      <div className="sticky top-0 z-20 bg-bg px-4 pb-3">
        <div className="flex gap-2">
          <input
            type="search"
            className="field"
            placeholder={t.search}
            aria-label={t.search}
            value={filters.q}
            onChange={(e) => setFilters((f) => ({ ...f, q: e.target.value }))}
          />
          <button
            onClick={openFilters}
            className={`relative shrink-0 rounded-xl border px-3 text-sm font-medium ${nActive ? "border-accent bg-accent-soft text-accent" : "border-line bg-surface"}`}
          >
            {t.filters}
            {nActive > 0 && (
              <span className="ml-1.5 inline-grid h-5 min-w-5 place-items-center rounded-full bg-accent px-1 text-xs text-white dark:text-black">
                {nActive}
              </span>
            )}
          </button>
        </div>
        <div className="mt-2 flex items-center justify-between text-xs text-ink-2">
          <span>{t.count(items.length)}</span>
          <span>
            {t.total}: <Money cents={total} className="font-medium" />
          </span>
        </div>
        {filters.kind && (
          <div className="mt-2 flex items-center justify-between rounded-xl bg-accent-soft px-3 py-2 text-sm text-accent">
            <span>
              {t.filter.kinds[filters.kind] ?? filters.kind}
              {filters.from && filters.to ? ` · ${formatShortDate(filters.from)} – ${formatShortDate(filters.to)}` : ""}
            </span>
            <button className="font-semibold" onClick={() => setFilters((f) => ({ ...f, kind: "", from: "", to: "" }))}>
              {pt.common.clear}
            </button>
          </div>
        )}
        {filters.categoryId === "none" && (
          <div className="mt-2 flex items-center justify-between rounded-xl bg-accent-soft px-3 py-2 text-sm text-accent">
            <span>{t.filter.onlyUncategorised}</span>
            <button className="font-semibold" onClick={() => setFilters((f) => ({ ...f, categoryId: "" }))}>
              {pt.common.clear}
            </button>
          </div>
        )}
      </div>

      <div className="px-4">
        {items.length === 0 ? (
          <p className="py-16 text-center text-ink-2">{store.transactions.length === 0 ? t.emptyAll : t.empty}</p>
        ) : (
          <TransactionList items={items} onSelect={(tx: Transaction) => setSelectedId(tx.id)} />
        )}
      </div>

      {selected && <EditTransactionSheet key={selected.id} tx={selected} onClose={() => setSelectedId(null)} />}
      {adding && <NewCashSheet onClose={() => setAdding(false)} />}

      <Sheet
        open={filtersOpen}
        onClose={() => setFiltersOpen(false)}
        title={t.filters}
        footer={
          <div className="flex gap-2">
            <Button variant="secondary" className="flex-1" onClick={() => setDraft({ ...EMPTY_FILTERS, q: filters.q })}>
              {t.filter.reset}
            </Button>
            <Button
              className="flex-1"
              onClick={() => {
                setFilters(draft);
                setFiltersOpen(false);
              }}
            >
              {t.filter.apply}
            </Button>
          </div>
        }
      >
        <div className="space-y-4">
          <div>
            <label htmlFor="f-kind" className="mb-1.5 block text-sm font-medium">
              {t.filter.kind}
            </label>
            <select id="f-kind" className="field" value={draft.kind} onChange={(e) => set("kind")(e.target.value)}>
              {Object.entries(t.filter.kinds).map(([k, label]) => (
                <option key={k || "all"} value={k}>
                  {label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="f-account" className="mb-1.5 block text-sm font-medium">
              {t.filter.account}
            </label>
            <select id="f-account" className="field" value={draft.accountId} onChange={(e) => set("accountId")(e.target.value)}>
              <option value="">{pt.common.all}</option>
              {store.accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {accountLabel(a)}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="f-category" className="mb-1.5 block text-sm font-medium">
              {t.filter.category}
            </label>
            <div className="space-y-2">
              <CategorySelect id="f-category" value={draft.categoryId === "none" ? "" : draft.categoryId} onChange={set("categoryId")} noneLabel={pt.common.all} />
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  className="h-4 w-4 accent-[var(--accent)]"
                  checked={draft.categoryId === "none"}
                  onChange={(e) => set("categoryId")(e.target.checked ? "none" : "")}
                />
                {t.filter.onlyUncategorised}
              </label>
            </div>
          </div>
          <div>
            <div className="mb-1.5 text-sm font-medium">{t.filter.area}</div>
            <AreaPickerWithAll value={draft.areaId} onChange={set("areaId")} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="f-from" className="mb-1.5 block text-sm font-medium">
                {t.filter.from}
              </label>
              <input id="f-from" type="date" className="field" value={draft.from} onChange={(e) => set("from")(e.target.value)} />
            </div>
            <div>
              <label htmlFor="f-to" className="mb-1.5 block text-sm font-medium">
                {t.filter.to}
              </label>
              <input id="f-to" type="date" className="field" value={draft.to} onChange={(e) => set("to")(e.target.value)} />
            </div>
            <div>
              <label htmlFor="f-min" className="mb-1.5 block text-sm font-medium">
                {t.filter.minAmount}
              </label>
              <input id="f-min" inputMode="decimal" className="field" value={draft.min} onChange={(e) => set("min")(e.target.value)} />
            </div>
            <div>
              <label htmlFor="f-max" className="mb-1.5 block text-sm font-medium">
                {t.filter.maxAmount}
              </label>
              <input id="f-max" inputMode="decimal" className="field" value={draft.max} onChange={(e) => set("max")(e.target.value)} />
            </div>
          </div>
        </div>
      </Sheet>
    </>
  );
}

/** Area filter: "Todas" + areas + "Sem área" (mapped to "none"). */
function AreaPickerWithAll({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <div className="space-y-2">
      <button
        type="button"
        onClick={() => onChange("")}
        aria-pressed={value === ""}
        className={`rounded-full border px-3 py-1.5 text-sm ${value === "" ? "border-accent bg-accent-soft font-medium text-accent" : "border-line bg-surface"}`}
      >
        {pt.common.all}
      </button>
      <AreaPicker value={value === "none" ? "" : value === "" ? "__all" : value} onChange={(v) => onChange(v === "" ? "none" : v)} />
    </div>
  );
}
