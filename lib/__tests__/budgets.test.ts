import { describe, expect, it } from "vitest";
import { averageSpent, budgetStatuses, levelOf, monthElapsed, monthRange, parseEuros, suggestedAmount } from "../budgets";
import { CATEGORIES } from "../data/seed";
import type { Budget, Transaction } from "../types";

const tx = (over: Partial<Transaction>): Transaction => ({
  id: Math.random().toString(36),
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

const budget = (over: Partial<Budget>): Budget => ({
  id: "b",
  scope: "category",
  categoryId: null,
  areaId: null,
  amountCents: 10000,
  createdAt: "2026-11-01",
  ...over,
});

describe("budgets", () => {
  it("levels at 80% and 100%", () => {
    expect(levelOf(0.79)).toBe("ok");
    expect(levelOf(0.8)).toBe("warn");
    expect(levelOf(1)).toBe("over");
  });

  it("counts subcategories, refunds and only the month asked", () => {
    const txs = [
      tx({ amountCents: -6000, categoryId: "cat-casa-luz" }),
      tx({ amountCents: -3000, categoryId: "cat-casa-agua" }),
      tx({ amountCents: 1000, categoryId: "cat-casa-luz" }), // refund
      tx({ amountCents: -5000, categoryId: "cat-casa", bookedAt: "2026-10-03" }), // other month
      tx({ amountCents: -9000, categoryId: "cat-supermercado" }),
    ];
    const [s] = budgetStatuses([budget({ categoryId: "cat-casa" })], txs, CATEGORIES, "2026-11");
    expect(s).toMatchObject({ spentCents: 8000, remainingCents: 2000, level: "warn" });
    const [luz] = budgetStatuses([budget({ categoryId: "cat-casa-luz" })], txs, CATEGORIES, "2026-11");
    expect(luz.spentCents).toBe(5000);
  });

  it("area budgets ignore transfers and income", () => {
    const txs = [
      tx({ amountCents: -12000, categoryId: "cat-combustivel", areaId: "area-carro" }),
      tx({ amountCents: -50000, categoryId: "cat-entre-contas", areaId: "area-carro" }),
      tx({ amountCents: 20000, categoryId: "cat-salario", areaId: "area-carro" }),
    ];
    const [s] = budgetStatuses([budget({ scope: "area", areaId: "area-carro" })], txs, CATEGORIES, "2026-11");
    expect(s).toMatchObject({ spentCents: 12000, remainingCents: -2000, level: "over" });
  });

  it("sorts the closest to the limit first", () => {
    const txs = [tx({ amountCents: -9000, categoryId: "cat-lazer" }), tx({ amountCents: -1000, categoryId: "cat-saude" })];
    const out = budgetStatuses([budget({ id: "s", categoryId: "cat-saude" }), budget({ id: "l", categoryId: "cat-lazer" })], txs, CATEGORIES, "2026-11");
    expect(out.map((s) => s.budget.id)).toEqual(["l", "s"]);
  });

  it("averages only the months with history, and suggests a round amount", () => {
    const txs = [
      tx({ amountCents: -30000, categoryId: "cat-supermercado", bookedAt: "2026-09-05" }),
      tx({ amountCents: -34000, categoryId: "cat-supermercado", bookedAt: "2026-10-05" }),
      tx({ amountCents: -99999, categoryId: "cat-supermercado", bookedAt: "2026-11-05" }), // current month: ignored
    ];
    const avg = averageSpent(txs, { scope: "category", categoryId: "cat-supermercado", areaId: null }, CATEGORIES, "2026-11");
    expect(avg).toBe(32000);
    expect(suggestedAmount(31234)).toBe(32000);
    expect(suggestedAmount(0)).toBe(0);
  });

  it("month helpers", () => {
    expect(monthElapsed("2026-12", "2026-12-03")).toBeCloseTo(3 / 31);
    expect(monthElapsed("2026-11", "2026-12-03")).toBe(1);
    expect(monthRange("2026-02")).toEqual({ from: "2026-02-01", to: "2026-02-28" });
  });

  it("parses euro amounts", () => {
    expect(parseEuros("350")).toBe(35000);
    expect(parseEuros("349,90 €")).toBe(34990);
    expect(parseEuros("1.200,50")).toBe(120050);
    expect(parseEuros("12.5")).toBe(1250);
    expect(parseEuros("0")).toBeNull();
    expect(parseEuros("abc")).toBeNull();
  });
});
