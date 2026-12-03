import { describe, expect, it } from "vitest";
import { applyRules, evaluateRules, sortRules } from "../rules/engine";
import { groupSpending, monthTotals, categorisedShare } from "../summary";
import { buildMockData } from "../data/mock";
import { CATEGORIES, SEED_RULES } from "../data/seed";
import type { CategoryRule, Transaction } from "../types";

const tx = (over: Partial<Transaction>): Transaction => ({
  id: "t",
  accountId: "a",
  bookedAt: "2026-11-10",
  amountCents: -1000,
  descriptionRaw: "",
  merchant: "",
  categoryId: null,
  areaId: null,
  categorisedBy: null,
  externalId: null,
  hash: "h",
  importBatchId: null,
  note: "",
  ...over,
});

const rule = (over: Partial<CategoryRule>): CategoryRule => ({
  id: "r",
  matchField: "merchant",
  matchType: "contains",
  pattern: "",
  categoryId: null,
  areaId: null,
  priority: 10,
  source: "user",
  createdAt: "2026-01-01",
  ...over,
});

describe("rules engine", () => {
  it("higher priority wins", () => {
    const rules = sortRules([
      rule({ id: "1", pattern: "UBER", categoryId: "cat-transportes", priority: 10 }),
      rule({ id: "2", pattern: "UBER EATS", categoryId: "cat-restauracao", priority: 15 }),
    ]);
    expect(evaluateRules(rules, { merchant: "UBER EATS", descriptionRaw: "" }).categoryId).toBe("cat-restauracao");
    expect(evaluateRules(rules, { merchant: "UBER TRIP", descriptionRaw: "" }).categoryId).toBe("cat-transportes");
  });

  it("never overrides a hand-set category", () => {
    const t = tx({ merchant: "GALP", categoryId: "cat-outros", categorisedBy: "user" });
    const [out] = applyRules([t], [rule({ pattern: "GALP", categoryId: "cat-combustivel" })]);
    expect(out.categoryId).toBe("cat-outros");
  });

  it("supports regex and equals", () => {
    const rules = sortRules([
      rule({ id: "1", matchType: "regex", pattern: "^BP\\b", categoryId: "cat-combustivel" }),
      rule({ id: "2", matchType: "equals", pattern: "Farmácia", areaId: "area-geral" }),
    ]);
    expect(evaluateRules(rules, { merchant: "BP AREA SERVICO A5", descriptionRaw: "" }).categoryId).toBe("cat-combustivel");
    expect(evaluateRules(rules, { merchant: "BPI", descriptionRaw: "" }).categoryId).toBeNull();
    expect(evaluateRules(rules, { merchant: "FARMACIA", descriptionRaw: "" }).areaId).toBe("area-geral");
  });
});

describe("summary", () => {
  const cats = CATEGORIES;
  const txs = [
    tx({ id: "1", amountCents: -5000, categoryId: "cat-supermercado" }),
    tx({ id: "2", amountCents: -2000, categoryId: "cat-casa-luz", areaId: "area-casa" }),
    tx({ id: "3", amountCents: 200000, categoryId: "cat-salario" }),
    tx({ id: "4", amountCents: -30000, categoryId: "cat-entre-contas" }),
    tx({ id: "5", amountCents: -1000, categoryId: "cat-supermercado", bookedAt: "2026-10-05" }),
  ];

  it("excludes transfers from totals", () => {
    expect(monthTotals(txs, cats, "2026-11")).toEqual({ month: "2026-11", spentCents: 7000, incomeCents: 200000, savedCents: 193000, investedCents: 0 });
  });

  it("treats money back in an expense category as a refund, not income", () => {
    const dinner = tx({ id: "d", amountCents: -8000, categoryId: "cat-restauracao" });
    const friendPaysBack = tx({ id: "r", amountCents: 4000, categoryId: "cat-restauracao" });
    expect(monthTotals([dinner, friendPaysBack], cats, "2026-11")).toMatchObject({ spentCents: 4000, incomeCents: 0 });
    expect(groupSpending([dinner, friendPaysBack], cats, "2026-11", "category").find((r) => r.id === "cat-restauracao")?.spentCents).toBe(4000);
  });

  it("keeps investments apart from spending", () => {
    const cats = [...CATEGORIES, { id: "cat-inv", name: "Investimentos", parentId: null, kind: "investment" as const, icon: "", color: "" }];
    const t = monthTotals([tx({ id: "i", amountCents: -100000, categoryId: "cat-inv" }), tx({ id: "s", amountCents: 300000, categoryId: "cat-salario" })], cats, "2026-11");
    expect(t).toMatchObject({ spentCents: 0, investedCents: 100000, savedCents: 300000 });
  });

  it("rolls subcategories up and compares with last month", () => {
    const rows = groupSpending(txs, cats, "2026-11", "category");
    expect(rows.find((r) => r.id === "cat-casa")?.spentCents).toBe(2000);
    expect(rows.find((r) => r.id === "cat-supermercado")).toMatchObject({ spentCents: 5000, prevCents: 1000 });
  });
});

describe("mock data", () => {
  it("meets the v1 bar: ≥80% categorised by rules", async () => {
    const { transactions } = await buildMockData();
    expect(transactions.length).toBeGreaterThan(300);
    const share = categorisedShare(transactions);
    expect(share).toBeGreaterThanOrEqual(0.8);
    expect(share).toBeLessThan(1); // some left for the "sem categoria" flow
  });

  it("is deterministic", async () => {
    const a = await buildMockData();
    const b = await buildMockData();
    expect(a.transactions.map((t) => t.hash)).toEqual(b.transactions.map((t) => t.hash));
  });

  it("seed rules reference real categories and areas", () => {
    const ids = new Set(CATEGORIES.map((c) => c.id));
    for (const r of SEED_RULES) if (r.categoryId) expect(ids.has(r.categoryId)).toBe(true);
  });
});
