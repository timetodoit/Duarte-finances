import { describe, expect, it } from "vitest";
import { detectRecurring, recurringKey } from "../detect/recurring";
import { buildMockData } from "../data/mock";
import { CATEGORIES } from "../data/seed";
import type { Transaction } from "../types";

let n = 0;
const tx = (bookedAt: string, amountCents: number, merchant: string, categoryId: string | null = null): Transaction => ({
  id: `t${n++}`,
  accountId: "a",
  bookedAt,
  amountCents,
  descriptionRaw: merchant,
  merchant,
  categoryId,
  areaId: null,
  categorisedBy: null,
  externalId: null,
  hash: `h${n}`,
  importBatchId: null,
  note: "",
});

describe("recurringKey", () => {
  it("drops trailing counters and references", () => {
    expect(recurringKey("COB.REC.31.000316705492096/ 48")).toBe(recurringKey("COB.REC.31.000316705492096/ 49"));
    expect(recurringKey("NETFLIX.COM")).toBe("NETFLIX.COM");
  });
});

describe("detectRecurring", () => {
  it("finds a monthly subscription and its next charge", () => {
    const r = detectRecurring(
      [tx("2026-09-15", -1399, "NETFLIX.COM"), tx("2026-10-15", -1399, "NETFLIX.COM"), tx("2026-11-15", -1399, "NETFLIX.COM")],
      CATEGORIES,
    );
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ interval: "monthly", lastCents: 1399, nextExpected: "2026-12-15", priceIncreased: false });
  });

  it("flags a price increase above 5%", () => {
    const r = detectRecurring(
      [tx("2026-08-21", -1699, "SPOTIFY"), tx("2026-09-21", -1699, "SPOTIFY"), tx("2026-10-21", -1799, "SPOTIFY")],
      CATEGORIES,
    );
    expect(r[0].priceIncreased).toBe(true);
    expect(r[0].priceChange).toBeCloseTo(0.0589, 3);
  });

  it("does not call small month-to-month variation a price increase", () => {
    const r = detectRecurring([tx("2026-09-18", -3600, "EPAL"), tx("2026-10-18", -3300, "EPAL"), tx("2026-11-18", -3630, "EPAL")], CATEGORIES);
    expect(r[0].priceIncreased).toBe(false);
  });

  it("needs 3 regular charges with similar amounts", () => {
    const shop = [tx("2026-09-03", -4500, "MERCADONA"), tx("2026-09-10", -12000, "MERCADONA"), tx("2026-10-20", -3000, "MERCADONA")];
    const twice = [tx("2026-10-01", -999, "HBO"), tx("2026-11-01", -999, "HBO")];
    const irregular = [tx("2026-09-01", -500, "X"), tx("2026-09-05", -500, "X"), tx("2026-11-30", -500, "X")];
    expect(detectRecurring([...shop, ...twice, ...irregular], CATEGORIES)).toHaveLength(0);
  });

  it("detects every-two-weeks charges", () => {
    const r = detectRecurring(["2026-09-07", "2026-09-18", "2026-10-02", "2026-10-16", "2026-10-30"].map((d) => tx(d, -1760, "WELLNESSPATH")), CATEGORIES);
    expect(r[0]).toMatchObject({ interval: "biweekly", variable: false });
  });

  it("detects bills that vary, without price alerts", () => {
    const r = detectRecurring(
      [["2026-09-21", -29493], ["2026-10-19", -35489], ["2026-11-03", -13130], ["2026-12-01", -31000]].map(([d, c]) => ({
        ...tx(d as string, c as number, "ALDRO ENERGIA Y"),
        descriptionRaw: "DEBITO DIRETO-ALDRO ENERGIA Y -C2451",
      })),
      CATEGORIES,
    );
    expect(r[0]).toMatchObject({ interval: "monthly", variable: true, priceIncreased: false });
  });

  it("does not treat a shop visited monthly as a variable bill", () => {
    const r = detectRecurring(
      [tx("2026-09-05", -4500, "MERCADONA"), tx("2026-10-07", -7800, "MERCADONA"), tx("2026-11-05", -3100, "MERCADONA")],
      CATEGORIES,
    );
    expect(r).toHaveLength(0);
  });

  it("keeps the same fee on two accounts apart", () => {
    const fee = (d: string, acc: string, c: number) => ({ ...tx(d, c, "MANUTENCAO DE CONTA PACOTE"), accountId: acc });
    const r = detectRecurring(
      ["2026-09-14", "2026-10-12", "2026-11-16"].flatMap((d) => [fee(d, "a1", -560), fee(d, "a2", -660)]),
      CATEGORIES,
    );
    expect(r).toHaveLength(2);
  });

  it("always shows charges marked as Subscrições, one per price", () => {
    const S = "cat-subscricoes";
    const r = detectRecurring(
      [
        // iCloud monthly, Apple Music only twice so far, one app bought once
        tx("2026-09-06", -299, "APPLE.COM/BILL", S),
        tx("2026-10-06", -299, "APPLE.COM/BILL", S),
        tx("2026-11-06", -299, "APPLE.COM/BILL", S),
        tx("2026-10-20", -1099, "APPLE.COM/BILL", S),
        tx("2026-11-20", -1099, "APPLE.COM/BILL", S),
        tx("2026-11-02", -499, "APPLE.COM/BILL", S),
        // unmarked shop with 2 charges: still needs 3
        tx("2026-10-01", -999, "HBO"),
        tx("2026-11-01", -999, "HBO"),
      ],
      CATEGORIES,
    );
    const apple = r.filter((c) => c.merchant === "APPLE.COM/BILL");
    expect(apple.map((c) => [c.lastCents, c.confirmed, c.interval])).toEqual([
      [1099, true, "monthly"],
      [499, false, "monthly"],
      [299, true, "monthly"],
    ]);
    expect(new Set(apple.map((c) => c.key)).size).toBe(3);
    expect(r.some((c) => c.merchant === "HBO")).toBe(false);
  });

  it("shows a single charge marked as Subscrições as por confirmar", () => {
    const r = detectRecurring([tx("2026-11-06", -299, "APPLE.COM/BILL", "cat-subscricoes")], CATEGORIES);
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ confirmed: false, occurrences: [{ amountCents: 299 }] });
  });

  it("ignores income, transfers and investments", () => {
    const salary = [1, 2, 3].map((m) => tx(`2026-0${m}-25`, 285000, "VENCIMENTO"));
    const transfers = [1, 2, 3].map((m) => tx(`2026-0${m}-26`, -30000, "TRF P/ POUPANCA", "cat-entre-contas"));
    expect(detectRecurring([...salary, ...transfers], CATEGORIES)).toHaveLength(0);
  });

  it("finds the usual subscriptions in the test data", async () => {
    const { transactions } = await buildMockData();
    const keys = detectRecurring(transactions, CATEGORIES).map((r) => r.key);
    const merchants = keys.map((k) => k.split("@")[0]);
    for (const k of ["NETFLIX.COM", "SPOTIFY FAMILY", "MEO SERVICOS COMUNICACOES"]) expect(merchants).toContain(k);
    expect(merchants).not.toContain("LIDL ODIVELAS");
  });
});
