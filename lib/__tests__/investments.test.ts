import { describe, expect, it } from "vitest";
import { investmentSummary } from "../investments";
import { CATEGORIES } from "../data/seed";
import type { Transaction } from "../types";

const tx = (over: Partial<Transaction>): Transaction => ({
  id: Math.random().toString(36),
  accountId: "a",
  bookedAt: "2026-11-10",
  amountCents: -1000,
  descriptionRaw: "",
  merchant: "",
  categoryId: "cat-investimentos",
  areaId: null,
  categorisedBy: null,
  externalId: null,
  hash: "h",
  importBatchId: null,
  note: "",
  ...over,
});

describe("investmentSummary", () => {
  it("is empty without investment movements", () => {
    const s = investmentSummary([tx({ categoryId: "cat-supermercado" })], CATEGORIES, "2026-12");
    expect(s).toMatchObject({ totalCents: 0, firstDate: null, months: [] });
  });

  it("keeps a running total, fills empty months and nets withdrawals", () => {
    const s = investmentSummary(
      [
        tx({ bookedAt: "2026-09-27", amountCents: -50000, merchant: "GIRO" }),
        tx({ bookedAt: "2026-11-27", amountCents: -40000, merchant: "GIRO" }),
        tx({ bookedAt: "2026-11-13", amountCents: 15000, merchant: "AFORRO" }),
        tx({ bookedAt: "2026-11-02", amountCents: -20000, merchant: "AFORRO" }),
        tx({ bookedAt: "2026-11-05", amountCents: -9999, categoryId: "cat-supermercado" }),
      ],
      CATEGORIES,
      "2026-12",
    );
    expect(s.totalCents).toBe(95000);
    expect(s.firstDate).toBe("2026-09-27");
    expect(s.months.map((m) => [m.month, m.netCents, m.totalCents])).toEqual([
      ["2026-09", 50000, 50000],
      ["2026-10", 0, 50000],
      ["2026-11", 45000, 95000],
      ["2026-12", 0, 95000],
    ]);
    expect(s.months[2]).toMatchObject({ inCents: 60000, outCents: 15000, count: 3 });
    expect(s.destinations.map((d) => [d.merchant, d.netCents])).toEqual([
      ["GIRO", 90000],
      ["AFORRO", 5000],
    ]);
    // average of the 3 months before December
    expect(s.avgMonthlyCents).toBe(31667);
  });

  it("ignores movements after the given month", () => {
    const s = investmentSummary([tx({ bookedAt: "2026-12-01", amountCents: -1000 })], CATEGORIES, "2026-11");
    expect(s.totalCents).toBe(0);
  });
});
