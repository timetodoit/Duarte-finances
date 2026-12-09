"use client";

import { useState } from "react";
import { useFinance } from "@/lib/store/store";
import { formatShortDate } from "@/lib/format";
import { pt } from "@/lib/i18n/pt";
import { AreaChip, Button, Card, CategoryIcon, Money, PageHeader, SectionTitle, categoryLabel, useToast } from "@/components/ui";
import { sortRules } from "@/lib/rules/engine";
import { BankSection } from "@/components/BankSection";
import { supabaseBrowser } from "@/lib/supabase/client";

const t = pt.definicoes;

export function DefinicoesView() {
  const store = useFinance();
  const toast = useToast();
  const rules = sortRules(store.rules);
  const userRules = rules.filter((r) => r.source !== "seed");
  const seedRules = rules.filter((r) => r.source === "seed");

  return (
    <>
      <PageHeader title={t.title} back="/mais" />
      <div className="space-y-6 px-4 pb-6">
        <section>
          <SectionTitle>{t.accounts}</SectionTitle>
          <div className="divide-y divide-line rounded-2xl bg-surface px-3">
            {store.accounts.map((a) => (
              <div key={a.id} className="flex items-center justify-between gap-3 py-3">
                <div className="min-w-0">
                  <AccountName id={a.id} name={a.name} bankName={a.bankName} last4={a.ibanLast4} type={a.type} />
                  <div className="text-xs text-ink-2">
                    {t.via[a.provider]}{a.balanceAt ? ` · ${formatShortDate(a.balanceAt)}` : ""}
                  </div>
                </div>
                {a.type !== "cash" && (
                  <div className="text-right">
                    <div className="text-xs text-ink-2">{t.balance}</div>
                    <Money cents={a.balanceCents} className="font-medium" />
                  </div>
                )}
              </div>
            ))}
            {store.accounts.length === 0 && <p className="py-3 text-sm text-ink-2">{t.noAccounts}</p>}
            <AddAccount />
            {store.mode === "mock" && (
              <div className="flex items-center justify-between py-3 text-ink-2">
                <span>{t.connectBank}</span>
                <span className="rounded-full bg-surface-2 px-2 text-xs leading-5">v3</span>
              </div>
            )}
          </div>
        </section>

        {store.mode === "supabase" && (
          <section>
            <SectionTitle>{t.bankConnections}</SectionTitle>
            <BankSection />
          </section>
        )}

        <section>
          <SectionTitle>
            {t.rules} ({store.rules.length})
          </SectionTitle>
          <RuleList rules={[...userRules, ...seedRules]} onDelete={(id) => store.deleteRule(id)} />
        </section>

        <section>
          <SectionTitle>{t.categories}</SectionTitle>
          <div className="flex flex-wrap gap-2">
            {store.categories.map((c) => (
              <span key={c.id} className="inline-flex items-center gap-1.5 rounded-full bg-surface py-1 pr-3 pl-1 text-sm">
                <CategoryIcon category={c} size="sm" />
                {categoryLabel(c, store.categoryById)}
              </span>
            ))}
          </div>
        </section>

        <section>
          <SectionTitle>{t.areas}</SectionTitle>
          <div className="flex flex-wrap gap-2">
            {store.areas.map((a) => (
              <span key={a.id} className="rounded-full bg-surface px-3 py-1.5 text-sm">
                {a.icon} {a.name}
              </span>
            ))}
          </div>
        </section>

        <section>
          <SectionTitle>{t.notifications}</SectionTitle>
          <div className="flex items-center justify-between rounded-2xl bg-surface p-3 text-ink-2">
            <span>{pt.common.comingSoon}</span>
            <span className="rounded-full bg-surface-2 px-2 text-xs leading-5">v2</span>
          </div>
        </section>

        {store.mode === "supabase" && <PasswordCard />}

        {store.mode === "supabase" ? (
          <Card>
            <p className="text-sm text-ink-2">{t.signedInAs(store.memberName ?? "—")}</p>
            <Button variant="secondary" className="mt-3" onClick={() => store.signOut()}>
              {pt.login.signOut}
            </Button>
          </Card>
        ) : (
        <Card>
          <h2 className="font-semibold">{t.demo}</h2>
          <p className="mt-1 text-sm text-ink-2">{t.demoBody}</p>
          <Button
            variant="danger"
            className="mt-3"
            onClick={async () => {
              if (!window.confirm(t.resetConfirm)) return;
              await store.reset();
              toast(t.resetDone);
            }}
          >
            {t.reset}
          </Button>
        </Card>
        )}
      </div>
    </>
  );
}

function RuleList({ rules, onDelete }: { rules: ReturnType<typeof sortRules>; onDelete: (id: string) => void }) {
  const store = useFinance();
  if (rules.length === 0) return <p className="text-sm text-ink-2">{t.rulesEmpty}</p>;
  return (
    <ul className="divide-y divide-line rounded-2xl bg-surface px-3">
      {rules.map((r) => {
        const cat = r.categoryId ? store.categoryById.get(r.categoryId) : null;
        const area = r.areaId ? store.areaById.get(r.areaId) : null;
        return (
          <li key={r.id} className="flex items-center gap-3 py-2.5">
            <CategoryIcon category={cat} size="sm" />
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm">
                <span className="text-ink-2">{t.matchType[r.matchType]}</span> <span className="font-medium">«{r.pattern}»</span>
              </div>
              <div className="mt-0.5 flex items-center gap-1.5 text-xs text-ink-2">
                <span className="truncate">{cat ? categoryLabel(cat, store.categoryById) : "—"}</span>
                <AreaChip area={area} />
                <span>· {t.ruleSource[r.source]}</span>
              </div>
            </div>
            <button onClick={() => onDelete(r.id)} className="rounded-lg px-2 py-1 text-xs font-medium text-ink-2 hover:bg-surface-2" aria-label={`${pt.common.delete} ${r.pattern}`}>
              {pt.common.delete}
            </button>
          </li>
        );
      })}
    </ul>
  );
}

function AddAccount() {
  const store = useFinance();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [bank, setBank] = useState("Santander");
  const [last4, setLast4] = useState("");
  const [type, setType] = useState<"checking" | "savings">("checking");
  if (!open)
    return (
      <button className="w-full py-3 text-left text-sm font-semibold text-accent" onClick={() => setOpen(true)}>
        + {t.addAccount}
      </button>
    );
  const valid = name.trim() && (!last4 || /^[0-9]{4}$/.test(last4));
  return (
    <form
      className="space-y-3 py-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (!valid) return;
        store.addAccount({ name: name.trim(), bankName: bank.trim(), ibanLast4: last4, type });
        setOpen(false);
        setName("");
        setLast4("");
      }}
    >
      <div>
        <label htmlFor="acc-name" className="mb-1 block text-sm font-medium">{t.accountName}</label>
        <input id="acc-name" className="field" required placeholder={t.accountNamePlaceholder} value={name} onChange={(e) => setName(e.target.value)} />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label htmlFor="acc-bank" className="mb-1 block text-sm font-medium">{t.accountBank}</label>
          <input id="acc-bank" className="field" value={bank} onChange={(e) => setBank(e.target.value)} />
        </div>
        <div>
          <label htmlFor="acc-last4" className="mb-1 block text-sm font-medium">{t.accountLast4}</label>
          <input id="acc-last4" className="field" inputMode="numeric" maxLength={4} value={last4} onChange={(e) => setLast4(e.target.value.replace(/\D/g, ""))} />
        </div>
      </div>
      <div>
        <label htmlFor="acc-type" className="mb-1 block text-sm font-medium">{t.accountType}</label>
        <select id="acc-type" className="field" value={type} onChange={(e) => setType(e.target.value as "checking" | "savings")}>
          <option value="checking">{t.accountTypes.checking}</option>
          <option value="savings">{t.accountTypes.savings}</option>
        </select>
      </div>
      <div className="flex gap-2">
        <Button type="button" variant="secondary" className="flex-1" onClick={() => setOpen(false)}>{pt.common.cancel}</Button>
        <Button type="submit" className="flex-1" disabled={!valid}>{pt.common.save}</Button>
      </div>
    </form>
  );
}

function PasswordCard() {
  const toast = useToast();
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const l = pt.login;
  return (
    <Card>
      <h2 className="font-semibold">{l.setPassword}</h2>
      <p className="mt-1 text-sm text-ink-2">{l.setPasswordIntro}</p>
      <form
        className="mt-3 space-y-3"
        onSubmit={async (e) => {
          e.preventDefault();
          setError(null);
          if (pw.length < 12) return setError(l.passwordTooShort);
          if (pw !== pw2) return setError(l.passwordMismatch);
          setBusy(true);
          const { error } = await supabaseBrowser().auth.updateUser({ password: pw });
          setBusy(false);
          if (error) return setError(error.message);
          setPw("");
          setPw2("");
          toast(l.passwordSaved);
        }}
      >
        <input type="password" autoComplete="new-password" className="field" placeholder={l.newPassword} aria-label={l.newPassword} value={pw} onChange={(e) => setPw(e.target.value)} />
        <input type="password" autoComplete="new-password" className="field" placeholder={l.confirmPassword} aria-label={l.confirmPassword} value={pw2} onChange={(e) => setPw2(e.target.value)} />
        {error && <p role="alert" className="text-sm text-warn">{error}</p>}
        <Button type="submit" disabled={busy || !pw}>{l.savePassword}</Button>
      </form>
    </Card>
  );
}

function AccountName({ id, name, bankName, last4, type }: { id: string; name: string; bankName: string; last4: string; type: string }) {
  const store = useFinance();
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(name);
  if (editing)
    return (
      <form
        className="flex items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          store.renameAccount(id, value);
          setEditing(false);
        }}
      >
        <input className="field py-1.5" autoFocus value={value} onChange={(e) => setValue(e.target.value)} aria-label={t.accountName} />
        <Button type="submit" className="py-1.5">{pt.common.save}</Button>
      </form>
    );
  return (
    <div className="font-medium">
      {bankName ? `${bankName} · ` : ""}
      {name}
      {type === "card" && <span className="text-ink-2"> · {t.accountTypes.card}</span>}
      {last4 && <span className="text-ink-2"> ··{last4}</span>}
      <button
        className="ml-2 text-xs font-normal text-accent"
        onClick={() => {
          setValue(name);
          setEditing(true);
        }}
      >
        {t.rename}
      </button>
    </div>
  );
}
