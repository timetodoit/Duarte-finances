import type { Account, Transaction } from "../types";
import { extractMerchant } from "../import/normalize";
import { hashRows } from "../import/hash";
import { applyRules } from "../rules/engine";
import { ACCOUNTS, SEED_RULES } from "./seed";

// Fictional but realistic test data: May → 1 Dec 2026, deterministic
// (seeded PRNG) so hashes are stable and the sample CSV dedups against it.

export const MOCK_START = "2026-05-01";
export const MOCK_END = "2026-12-01";

function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Draft = { accountId: string; bookedAt: string; amountCents: number; descriptionRaw: string };

export function generateDrafts(): Draft[] {
  const rnd = mulberry32(20260501);
  const int = (min: number, max: number) => Math.floor(rnd() * (max - min + 1)) + min;
  const money = (min: number, max: number) => -int(min * 100, max * 100);
  const pick = <T,>(arr: T[]) => arr[int(0, arr.length - 1)];
  const drafts: Draft[] = [];
  const SAN = "acc-santander";
  const POU = "acc-poupanca";

  const months = ["2026-05", "2026-06", "2026-07", "2026-08", "2026-09", "2026-10", "2026-11", "2026-12"];
  for (const m of months) {
    const [y, mo] = m.split("-").map(Number);
    const daysInMonth = new Date(Date.UTC(y, mo, 0)).getUTCDate();
    const add = (accountId: string, day: number, amountCents: number, descriptionRaw: string) => {
      const d = Math.min(day, daysInMonth);
      const bookedAt = `${m}-${String(d).padStart(2, "0")}`;
      if (bookedAt > MOCK_END) return;
      drafts.push({ accountId, bookedAt, amountCents, descriptionRaw });
    };
    const anyDay = () => int(1, daysInMonth);

    // Fixed monthly items
    add(SAN, 2, -74218, "PRESTACAO EMPRESTIMO HAB 0123456789");
    add(SAN, 3, -38500, "TRF P/ COLEGIO SAO TOMAS");
    add(SAN, 5, -3240, "DD FIDELIDADE SEGUROS CASA");
    add(SAN, 6, -299, "COMPRA 4821 APPLE.COM/BILL ICLOUD");
    add(SAN, 8, -6499, "DD MEO SERVICOS COMUNICACOES");
    add(SAN, 10, -4875, "DD TRANQUILIDADE SEGUROS AUTO");
    add(SAN, 12, money(62, 118), "DD EDP COMERCIAL");
    add(SAN, 18, money(26, 41), "DD EPAL");
    add(SAN, 20, money(22, 58), "DD GOLDENERGY GAS");
    add(SAN, 15, -1399, "COMPRA 4821 NETFLIX.COM");
    add(SAN, 21, mo >= 9 ? -1799 : -1699, "COMPRA 4821 SPOTIFY FAMILY");
    add(SAN, 23, 192000, "TRF VENCIMENTO CLINICA SAO JOAO");
    add(SAN, 25, 285000, "TRF VENCIMENTO DUALL STUDIO LDA");
    add(SAN, 26, -30000, "TRF P/ POUPANCA 9032");
    add(POU, 26, 30000, "TRF DE CONTA ORDEM 4821");
    add(SAN, 27, mo % 2 ? -50000 : -40000, "TRF P/ CONTA GIRO DE 7710");

    // Groceries
    for (let i = 0, n = int(6, 9); i < n; i++) {
      const shop = pick([
        "COMPRA 4821 CONTINENTE BOM DIA TELHEIRAS",
        "COMPRA 4821 PINGO DOCE LISBOA",
        "COMPRA 4821 LIDL ODIVELAS",
        "COMPRA 4821 MERCADONA ALFRAGIDE",
        "COMPRA 4821 CONTINENTE COLOMBO LISBOA",
      ]);
      add(SAN, anyDay(), money(18, 165), shop);
    }
    // Fuel & tolls
    for (let i = 0, n = int(3, 4); i < n; i++)
      add(SAN, anyDay(), money(48, 78), pick(["COMPRA 4821 GALP 2ª CIRCULAR", "COMPRA 4821 REPSOL CALCADA CARRICHE", "COMPRA 4821 BP AREA SERVICO A5"]));
    for (let i = 0, n = int(2, 4); i < n; i++) add(SAN, anyDay(), money(4, 24), "DD VIA VERDE PORTUGAL");
    // Eating out
    for (let i = 0, n = int(4, 7); i < n; i++)
      add(SAN, anyDay(), money(9, 68), pick([
        "COMPRA 4821 UBER EATS",
        "COMPRA 4821 GLOVO",
        "COMPRA 4821 TELEPIZZA BENFICA",
        "COMPRA 4821 TASCA DA ESQUINA LISBOA",
        "COMPRA 4821 PASTELARIA VERSAILLES",
        "COMPRA 4821 O MANJAR DO PRIOR",
      ]));
    // Health
    for (let i = 0, n = int(1, 3); i < n; i++) add(SAN, anyDay(), money(7, 46), "COMPRA 4821 FARMACIA ESTACAO");
    if (rnd() < 0.4) add(SAN, anyDay(), money(55, 120), "COMPRA 4821 CUF DESCOBERTAS");
    // Clothes, kids, leisure, misc
    for (let i = 0, n = int(0, 2); i < n; i++) add(SAN, anyDay(), money(19, 89), pick(["COMPRA 4821 ZARA COLOMBO", "COMPRA 4821 PRIMARK AMADORA"]));
    if (rnd() < 0.6) add(SAN, anyDay(), money(15, 70), "COMPRA 4821 CHICCO COLOMBO");
    if (rnd() < 0.5) add(SAN, anyDay(), money(12, 34), "COMPRA 4821 CINEMAS NOS VASCO DA GAMA");
    if (rnd() < 0.5) add(SAN, anyDay(), money(20, 140), "COMPRA 4821 FNAC CHIADO");
    if (rnd() < 0.4) add(SAN, anyDay(), -int(2, 6) * 1000, "LEV 4821 MULTIBANCO");
    if (rnd() < 0.5) add(SAN, anyDay(), money(5, 30), "MB WAY P/ JOAO MARTINS");
    add(SAN, anyDay(), money(2, 9), "COMPRA 4821 UBER TRIP");

    // One-offs
    if (m === "2026-06") add(SAN, 14, -14200, "PAG SERV AT AUTORIDADE TRIBUTARIA IUC");
    if (m === "2026-07") add(SAN, 8, -62480, "COMPRA 4821 TAP AIR PORTUGAL");
    if (m === "2026-07") add(SAN, 21, 61210, "TRF AT REEMBOLSO IRS");
    if (m === "2026-08") add(SAN, 4, -48900, "COMPRA 4821 BOOKING.COM");
    if (m === "2026-09") add(SAN, 7, -21450, "COMPRA 4821 WOOK LIVROS ESCOLARES");
    if (m === "2026-10") add(SAN, 17, -18990, "COMPRA 4821 IKEA ALFRAGIDE");
    if (m === "2026-11") add(SAN, 28, -9800, "COMPRA 4821 DECATHLON AMADORA");
    if (m === "2026-08") add(SAN, 9, -20000, "TRF P/ SANTANDER AFORRO");
    if (m === "2026-10") add(SAN, 13, 15000, "RESGATE SANTANDER AFORRO");
  }

  // Fixed rows that the sample CSV (public/exemplo-netbanco.csv) also contains.
  drafts.push({ accountId: SAN, bookedAt: "2026-11-14", amountCents: -4567, descriptionRaw: "COMPRA 4821 CONTINENTE COLOMBO LISBOA" });

  return drafts.sort((a, b) => a.bookedAt.localeCompare(b.bookedAt));
}

const OPENING_BALANCE: Record<string, number> = { "acc-santander": 420000, "acc-poupanca": 1200000 };

export async function buildMockData(): Promise<{ accounts: Account[]; transactions: Transaction[] }> {
  const drafts = generateDrafts();
  const transactions: Transaction[] = [];
  for (const acc of ACCOUNTS) {
    const own = drafts.filter((d) => d.accountId === acc.id);
    const hashes = await hashRows(own);
    own.forEach((d, i) =>
      transactions.push({
        ...d,
        id: `tx-${hashes[i].slice(0, 16)}`,
        merchant: extractMerchant(d.descriptionRaw),
        categoryId: null,
        areaId: null,
        categorisedBy: null,
        externalId: null,
        hash: hashes[i],
        importBatchId: null,
        note: "",
      }),
    );
  }
  const categorised = applyRules(transactions, SEED_RULES).sort(
    (a, b) => b.bookedAt.localeCompare(a.bookedAt) || a.id.localeCompare(b.id),
  );
  // Cash has no balance: it is entered by hand.
  const accounts = ACCOUNTS.map((a) =>
    a.type === "cash"
      ? a
      : {
          ...a,
          balanceCents: OPENING_BALANCE[a.id] + categorised.filter((t) => t.accountId === a.id).reduce((s, t) => s + t.amountCents, 0),
          balanceAt: MOCK_END,
        },
  );
  return { accounts, transactions: categorised };
}
