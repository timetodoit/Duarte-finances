"use client";

import { useMemo, useState } from "react";
import type { Account, CategoryKind, MerchantHint, Transaction } from "@/lib/types";
import { useFinance } from "@/lib/store/store";
import { formatDay, formatShortDate, todayISO } from "@/lib/format";
import { euroToCents } from "@/lib/filters";
import { pt } from "@/lib/i18n/pt";
import { hintFor } from "@/lib/hints";
import { AreaChip, Button, CategoryIcon, MerchantIcon, Money, Segmented, Sheet, categoryLabel, useToast } from "./ui";

const t = pt.movimentos;

/** Short account label for lists: "Conta Duarte" -> "Duarte", cards get 💳, cash 💵. */
export function accountShortName(a: Account | undefined): string {
  if (!a) return "";
  const short = a.name.replace(/^conta\s+/i, "").trim() || a.name;
  return a.type === "card" ? `💳 ${short}` : a.type === "cash" ? `💵 ${short}` : short;
}

/** Full account label: "Santander · Conta à ordem ··4821", or just "Dinheiro". */
export function accountLabel(a: Account | undefined): string {
  if (!a) return "—";
  return [a.bankName, a.name].filter(Boolean).join(" · ") + (a.ibanLast4 ? ` ··${a.ibanLast4}` : "");
}

export function TransactionRow({ tx, onClick }: { tx: Transaction; onClick?: () => void }) {
  const { categoryById, areaById, accountById, accounts, hints } = useFinance();
  const hint = tx.categoryId ? null : hintFor(tx.merchant, hints);
  const account = accounts.length > 1 ? accountById.get(tx.accountId) : undefined;
  const cat = tx.categoryId ? categoryById.get(tx.categoryId) : null;
  const area = tx.areaId ? areaById.get(tx.areaId) : null;
  return (
    <button onClick={onClick} className="flex w-full items-center gap-3 py-2.5 text-left">
      <MerchantIcon merchant={tx.merchant} category={cat} />
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium">{tx.merchant}</span>
        <span className="mt-0.5 flex items-center gap-1.5 text-xs text-ink-2">
          <span className={`${hint ? "shrink-0" : "truncate"} ${cat ? "" : "font-medium text-warn"}`}>{categoryLabel(cat, categoryById)}</span>
          {hint && <span className="min-w-0 truncate">· 💡 {hint.title}</span>}
          {tx.amountCents > 0 && cat?.kind === "expense" && (
            <span className="shrink-0 rounded-full bg-surface-2 px-1.5 text-[10px] leading-4 text-ink-2">{t.refund}</span>
          )}
          <AreaChip area={area} />
          {tx.note && <span aria-label={t.edit.note}>📝</span>}
        </span>
      </span>
      <span className="flex shrink-0 flex-col items-end">
        <Money cents={tx.amountCents} className="font-medium" />
        {account && <span className="mt-0.5 max-w-24 truncate text-[10px] leading-tight text-ink-2">{accountShortName(account)}</span>}
      </span>
    </button>
  );
}

/** List grouped by day, with progressive rendering for long lists. */
export function TransactionList({ items, onSelect }: { items: Transaction[]; onSelect: (tx: Transaction) => void }) {
  const [limit, setLimit] = useState(120);
  const groups = useMemo(() => {
    const out: { day: string; items: Transaction[] }[] = [];
    for (const tx of items.slice(0, limit)) {
      const last = out[out.length - 1];
      if (last && last.day === tx.bookedAt) last.items.push(tx);
      else out.push({ day: tx.bookedAt, items: [tx] });
    }
    return out;
  }, [items, limit]);

  return (
    <div className="space-y-4">
      {groups.map((g) => (
        <section key={g.day}>
          <h3 className="sticky top-0 z-10 bg-bg/95 py-1 text-xs font-semibold tracking-wide text-ink-2 uppercase backdrop-blur">
            {formatDay(g.day)}
          </h3>
          <div className="divide-y divide-line rounded-2xl bg-surface px-3">
            {g.items.map((tx) => (
              <TransactionRow key={tx.id} tx={tx} onClick={() => onSelect(tx)} />
            ))}
          </div>
        </section>
      ))}
      {items.length > limit && (
        <Button variant="secondary" className="w-full" onClick={() => setLimit((l) => l + 200)}>
          {pt.common.seeAll} ({items.length - limit})
        </Button>
      )}
    </div>
  );
}

export function CategorySelect({
  value,
  onChange,
  id,
  includeNone = true,
  noneLabel = pt.common.none,
  kinds,
}: {
  value: string;
  onChange: (v: string) => void;
  id?: string;
  includeNone?: boolean;
  noneLabel?: string;
  /** Only show these kinds of category (e.g. expense categories for a refund). */
  kinds?: CategoryKind[];
}) {
  const { categories } = useFinance();
  const groups = (
    [
      { kind: "expense", label: "Despesas" },
      { kind: "income", label: "Receitas" },
      { kind: "investment", label: "Investimentos" },
      { kind: "transfer", label: "Transferências" },
    ] as const
  ).filter((g) => !kinds || kinds.includes(g.kind));
  return (
    <select id={id} className="field" value={value} onChange={(e) => onChange(e.target.value)}>
      {includeNone && <option value="">{noneLabel}</option>}
      {groups.map((g) => (
        <optgroup key={g.kind} label={g.label}>
          {categories
            .filter((c) => c.kind === g.kind && !c.parentId)
            .flatMap((c) => [
              <option key={c.id} value={c.id}>
                {c.icon} {c.name}
              </option>,
              ...categories
                .filter((s) => s.parentId === c.id)
                .map((s) => (
                  <option key={s.id} value={s.id}>
                    {"   "}
                    {s.icon} {c.name} › {s.name}
                  </option>
                )),
            ])}
        </optgroup>
      ))}
    </select>
  );
}

export function AreaPicker({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const { areas } = useFinance();
  const opts = [...areas.map((a) => ({ id: a.id, label: `${a.icon} ${a.name}` })), { id: "", label: pt.common.noArea }];
  return (
    <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={t.edit.area}>
      {opts.map((o) => (
        <button
          key={o.id || "none"}
          type="button"
          role="radio"
          aria-checked={value === o.id}
          onClick={() => onChange(o.id)}
          className={`rounded-full border px-3 py-1.5 text-sm transition ${
            value === o.id ? "border-accent bg-accent-soft font-medium text-accent" : "border-line bg-surface text-ink"
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/**
 * Edit category/area/note. When category or area changes, asks
 * "Aplicar sempre a «MERCHANT»?" and creates a rule (CLAUDE.md §7).
 */
/** Render with key={tx.id} so state resets per transaction. */
export function EditTransactionSheet({ tx, onClose }: { tx: Transaction; onClose: () => void }) {
  const store = useFinance();
  const toast = useToast();
  const [categoryId, setCategoryId] = useState(tx.categoryId ?? "");
  const [areaId, setAreaId] = useState(tx.areaId ?? "");
  const [note, setNote] = useState(tx.note);
  const [step, setStep] = useState<"edit" | "rule">("edit");
  // Money in with an expense category = a refund (reduces that category's spending).
  const refundsId = store.categories.find((c) => c.name === "Devoluções" && c.kind === "expense")?.id;
  const isRefund = tx.amountCents > 0 && store.categoryById.get(categoryId)?.kind === "expense";

  const hint = hintFor(tx.merchant, store.hints);
  const account = store.accountById.get(tx.accountId);
  const isCash = account?.type === "cash";

  const remove = () => {
    if (!window.confirm(t.cash.deleteConfirm)) return;
    store.deleteTransaction(tx.id);
    toast(t.cash.deleted);
    onClose();
  };
  const changed = (tx.categoryId ?? "") !== categoryId || (tx.areaId ?? "") !== areaId;

  const save = () => {
    store.updateTransaction(tx.id, { categoryId: categoryId || null, areaId: areaId || null, note: note.trim() });
    if (changed && (categoryId || areaId)) setStep("rule");
    else {
      toast(t.toast.saved);
      onClose();
    }
  };

  const createRule = () => {
    const n = store.createMerchantRule(tx.merchant, categoryId || null, areaId || null);
    toast(t.toast.ruleCreated(n));
    onClose();
  };

  if (step === "rule") {
    const n = store.previewMerchantRule(tx.merchant, categoryId || null, areaId || null);
    const cat = categoryId ? store.categoryById.get(categoryId) : null;
    const area = areaId ? store.areaById.get(areaId) : null;
    return (
      <Sheet
        open
        onClose={() => {
          toast(t.toast.saved);
          onClose();
        }}
        title={t.applyAlways.title(tx.merchant)}
        footer={
          <div className="flex gap-2">
            <Button
              variant="secondary"
              className="flex-1"
              onClick={() => {
                toast(t.toast.saved);
                onClose();
              }}
            >
              {t.applyAlways.no}
            </Button>
            <Button className="flex-1" onClick={createRule}>
              {t.applyAlways.yes}
            </Button>
          </div>
        }
      >
        <div className="flex items-center gap-3 rounded-2xl bg-surface p-3">
          <CategoryIcon category={cat} />
          <div className="min-w-0">
            <div className="font-medium">{categoryLabel(cat, store.categoryById)}</div>
            <AreaChip area={area} />
          </div>
        </div>
        <p className="mt-3 text-sm text-ink-2">{t.applyAlways.body(n)}</p>
      </Sheet>
    );
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title={t.edit.title}
      footer={
        <div className="flex gap-2">
          {isCash && (
            <Button variant="danger" onClick={remove}>
              {t.cash.delete}
            </Button>
          )}
          <Button className="flex-1" onClick={save}>
            {pt.common.save}
          </Button>
        </div>
      }
    >
      <div className="rounded-2xl bg-surface p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="text-lg font-semibold">{tx.merchant}</div>
            <div className="mt-0.5 text-xs break-words text-ink-2">{tx.descriptionRaw}</div>
          </div>
          <Money cents={tx.amountCents} className="text-lg font-semibold" />
        </div>
        <dl className="mt-3 grid grid-cols-2 gap-y-1 text-xs">
          <dt className="text-ink-2">{t.edit.date}</dt>
          <dd className="text-right">{formatShortDate(tx.bookedAt)}</dd>
          <dt className="text-ink-2">{t.edit.account}</dt>
          <dd className="text-right">{accountLabel(account)}</dd>
          <dt className="text-ink-2">{t.edit.source}</dt>
          <dd className="text-right">{t.edit.sources[tx.categorisedBy ?? "none"]}</dd>
        </dl>
      </div>

      {hint && (
        <HintCard
          hint={hint}
          applied={(!hint.categoryId || hint.categoryId === categoryId) && (!hint.areaId || hint.areaId === areaId)}
          onUse={() => {
            if (hint.categoryId) setCategoryId(hint.categoryId);
            if (hint.areaId) setAreaId(hint.areaId);
          }}
        />
      )}

      {tx.amountCents > 0 && (
        <div className="mt-4">
          <div className="mb-1.5 text-sm font-medium">{t.edit.entryType}</div>
          <Segmented
            label={t.edit.entryType}
            value={isRefund ? "refund" : "income"}
            onChange={(v) => setCategoryId(v === "refund" ? refundsId ?? "" : "")}
            options={[
              { value: "income", label: t.edit.entryIncome },
              { value: "refund", label: t.edit.entryRefund },
            ]}
          />
        </div>
      )}

      <label htmlFor="edit-category" className="mt-4 mb-1.5 block text-sm font-medium">
        {isRefund ? t.edit.refundCategory : t.edit.category}
      </label>
      {isRefund && <p className="mb-2 text-xs text-ink-2">{t.edit.refundHint}</p>}
      <CategorySelect
        id="edit-category"
        value={categoryId}
        onChange={setCategoryId}
        kinds={isRefund ? ["expense"] : undefined}
        includeNone={!isRefund}
      />

      <div className="mt-4 mb-1.5 text-sm font-medium">{t.edit.area}</div>
      <AreaPicker value={areaId} onChange={setAreaId} />

      <label htmlFor="edit-note" className="mt-4 mb-1.5 block text-sm font-medium">
        {t.edit.note}
      </label>
      <textarea
        id="edit-note"
        className="field min-h-20"
        value={note}
        placeholder={t.edit.notePlaceholder}
        onChange={(e) => setNote(e.target.value)}
      />
    </Sheet>
  );
}

/** Add a movement paid or received in cash: it never reaches the bank, so it is entered by hand. */
export function NewCashSheet({ onClose }: { onClose: () => void }) {
  const store = useFinance();
  const toast = useToast();
  const [direction, setDirection] = useState<"out" | "in">("out");
  const [amount, setAmount] = useState("");
  const [bookedAt, setBookedAt] = useState(todayISO);
  const [description, setDescription] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [areaId, setAreaId] = useState("");
  const [note, setNote] = useState("");

  const cents = euroToCents(amount);
  const valid = cents !== null && cents > 0 && description.trim() !== "" && /^\d{4}-\d{2}-\d{2}$/.test(bookedAt);

  const submit = () => {
    if (!valid) return;
    store.addCashTransaction({
      bookedAt,
      amountCents: direction === "out" ? -cents : cents,
      description,
      categoryId: categoryId || null,
      areaId: areaId || null,
      note,
    });
    toast(t.cash.added);
    onClose();
  };

  return (
    <Sheet
      open
      onClose={onClose}
      title={t.cash.title}
      footer={
        <Button className="w-full" onClick={submit} disabled={!valid}>
          {t.cash.add}
        </Button>
      }
    >
      <p className="text-sm text-ink-2">{t.cash.intro}</p>
      <div className="mt-4">
        <Segmented
          label={t.cash.direction}
          value={direction}
          onChange={(v) => {
            setDirection(v);
            setCategoryId(""); // expense and income categories differ
          }}
          options={[
            { value: "out", label: t.cash.out },
            { value: "in", label: t.cash.in },
          ]}
        />
      </div>
      <div className="mt-4 grid grid-cols-2 gap-3">
        <div>
          <label htmlFor="cash-amount" className="mb-1.5 block text-sm font-medium">
            {t.cash.amount}
          </label>
          <input
            id="cash-amount"
            className="field"
            inputMode="decimal"
            autoFocus
            placeholder={t.cash.amountPlaceholder}
            value={amount}
            onChange={(e) => setAmount(e.target.value.replace(/[^\d.,]/g, ""))}
          />
        </div>
        <div>
          <label htmlFor="cash-date" className="mb-1.5 block text-sm font-medium">
            {t.cash.date}
          </label>
          <input id="cash-date" type="date" className="field" value={bookedAt} onChange={(e) => setBookedAt(e.target.value)} />
        </div>
      </div>
      <label htmlFor="cash-description" className="mt-4 mb-1.5 block text-sm font-medium">
        {t.cash.description}
      </label>
      <input
        id="cash-description"
        className="field"
        placeholder={direction === "out" ? t.cash.placeholderOut : t.cash.placeholderIn}
        value={description}
        onChange={(e) => setDescription(e.target.value)}
      />
      <label htmlFor="cash-category" className="mt-4 mb-1.5 block text-sm font-medium">
        {t.edit.category}
      </label>
      <CategorySelect id="cash-category" value={categoryId} onChange={setCategoryId} kinds={direction === "out" ? ["expense"] : ["income"]} />
      <div className="mt-4 mb-1.5 text-sm font-medium">{t.edit.area}</div>
      <AreaPicker value={areaId} onChange={setAreaId} />
      <label htmlFor="cash-note" className="mt-4 mb-1.5 block text-sm font-medium">
        {t.edit.note}
      </label>
      <textarea id="cash-note" className="field min-h-16" value={note} placeholder={t.edit.notePlaceholder} onChange={(e) => setNote(e.target.value)} />
    </Sheet>
  );
}

/** "💡 Possivelmente: Super-Hobby (loja de modelismo)", with a one-tap suggestion. */
function HintCard({ hint, applied, onUse }: { hint: MerchantHint; applied: boolean; onUse: () => void }) {
  const { categoryById, areaById } = useFinance();
  const cat = hint.categoryId ? categoryById.get(hint.categoryId) : null;
  const area = hint.areaId ? areaById.get(hint.areaId) : null;
  const suggestion = [cat ? `${cat.icon} ${categoryLabel(cat, categoryById)}` : null, area ? `${area.icon} ${area.name}` : null]
    .filter(Boolean)
    .join(" · ");
  const conf = t.hint.confidence[hint.confidence];
  return (
    <div className="mt-3 rounded-2xl border border-accent/25 bg-accent-soft/50 p-3">
      <div className="text-xs text-ink-2">
        💡 {t.hint.label}
        {conf && <span> · {conf}</span>}
      </div>
      <div className="mt-0.5 font-semibold">{hint.title}</div>
      {hint.body && <p className="mt-1 text-sm text-ink-2">{hint.body}</p>}
      {suggestion && (
        <div className="mt-2 flex items-center justify-between gap-2">
          <span className="truncate text-sm">{suggestion}</span>
          {applied ? (
            <span className="shrink-0 text-xs font-medium text-pos">✓</span>
          ) : (
            <button type="button" onClick={onUse} className="shrink-0 rounded-xl bg-accent px-3 py-1.5 text-sm font-semibold text-white dark:text-black">
              {t.hint.use}
            </button>
          )}
        </div>
      )}
      <p className="mt-2 text-[11px] text-ink-2">{t.hint.source}</p>
    </div>
  );
}
