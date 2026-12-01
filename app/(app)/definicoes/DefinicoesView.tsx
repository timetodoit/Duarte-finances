"use client";

import { useFinance } from "@/lib/store/store";
import { formatShortDate } from "@/lib/format";
import { pt } from "@/lib/i18n/pt";
import { AreaChip, Button, Card, CategoryIcon, Money, PageHeader, SectionTitle, categoryLabel, useToast } from "@/components/ui";
import { sortRules } from "@/lib/rules/engine";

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
                  <div className="font-medium">
                    {a.bankName} · {a.name} <span className="text-ink-2">··{a.ibanLast4}</span>
                  </div>
                  <div className="text-xs text-ink-2">
                    {t.via[a.provider]} · {formatShortDate(a.balanceAt)}
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-xs text-ink-2">{t.balance}</div>
                  <Money cents={a.balanceCents} className="font-medium" />
                </div>
              </div>
            ))}
            <div className="flex items-center justify-between py-3 text-ink-2">
              <span>{t.connectBank}</span>
              <span className="rounded-full bg-surface-2 px-2 text-xs leading-5">v3</span>
            </div>
          </div>
        </section>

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

        <section>
          <SectionTitle>{t.members}</SectionTitle>
          <div className="flex items-center justify-between rounded-2xl bg-surface p-3 text-ink-2">
            <span>Duarte · …</span>
            <span className="rounded-full bg-surface-2 px-2 text-xs leading-5">auth</span>
          </div>
        </section>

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
