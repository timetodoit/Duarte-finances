import { describe, expect, it } from "vitest";
import { decodeBytes, parseAmountCents, parseDate, parseStatementCsv } from "../import/csv";
import { extractMerchant, normalizeText } from "../import/normalize";
import { hashRows } from "../import/hash";

describe("parseAmountCents", () => {
  it.each([
    ["-1.234,56 €", -123456],
    ["1234,5", 123450],
    ["+12,00", 1200],
    ["0,99", 99],
    ["12,30-", -1230],
    ["(45,00)", -4500],
    ["−7,10", -710],
    ["1 234,56 EUR", 123456],
  ])("%s -> %i", (raw, cents) => expect(parseAmountCents(raw, ",")).toBe(cents));

  it("handles dot decimals", () => expect(parseAmountCents("-1,234.56", ".")).toBe(-123456));
  it("rejects junk", () => {
    expect(parseAmountCents("abc", ",")).toBeNull();
    expect(parseAmountCents("", ",")).toBeNull();
    expect(parseAmountCents("1,234", ",")).toBeNull();
  });
});

describe("parseDate", () => {
  it("parses dd-mm-yyyy and variants", () => {
    expect(parseDate("03-11-2026", "dmy")).toBe("2026-11-03");
    expect(parseDate("3/11/26", "dmy")).toBe("2026-11-03");
    expect(parseDate("2026-11-03", "dmy")).toBe("2026-11-03");
  });
  it("rejects impossible dates", () => {
    expect(parseDate("31-02-2026", "dmy")).toBeNull();
    expect(parseDate("Saldo", "dmy")).toBeNull();
  });
});

describe("parseStatementCsv", () => {
  const csv = [
    "Consultar saldos e movimentos à ordem",
    "Conta;PT50 0018 ... 4821",
    "",
    "Data Operação;Data valor;Descrição;Montante( EUR );Saldo Contabilístico( EUR )",
    "02-11-2026;02-11-2026;PRESTACAO EMPRESTIMO HAB 0123456789;-742,18;3.120,40",
    '05-11-2026;05-11-2026;"COMPRA 4821 PINGO DOCE; LISBOA";-23,45;3.096,95',
    "06-11-2026;06-11-2026;COMPRA 4821 ZARA;abc;0",
    "99-99-2026;;X;1,00;",
    "Saldo final;;;;3.096,95",
  ].join("\n");

  it("finds header below preamble and parses rows", () => {
    const r = parseStatementCsv(csv);
    expect(r.headerLine).toBe(3);
    expect(r.rows).toHaveLength(2);
    expect(r.rows[0]).toMatchObject({ bookedAt: "2026-11-02", amountCents: -74218, balanceCents: 312040 });
    expect(r.rows[1].descriptionRaw).toBe("COMPRA 4821 PINGO DOCE; LISBOA");
    expect(r.errors.map((e) => e.message)).toEqual(["invalid_amount", "invalid_date"]);
  });

  it("supports separate debit/credit columns", () => {
    const r = parseStatementCsv("Data;Descrição;Débito;Crédito\n01/12/2026;MB WAY;10,00;\n01/12/2026;VENCIMENTO;;2.000,00");
    expect(r.rows.map((x) => x.amountCents)).toEqual([-1000, 200000]);
  });

  it("reports a missing header", () => {
    expect(parseStatementCsv("a;b;c\n1;2;3").errors[0].message).toBe("header_not_found");
  });
});

describe("decodeBytes", () => {
  it("falls back to windows-1252", () => {
    const latin1 = new Uint8Array([0x44, 0x65, 0x73, 0x63, 0x72, 0x69, 0xe7, 0xe3, 0x6f]); // "Descrição"
    expect(decodeBytes(latin1.buffer)).toEqual({ text: "Descrição", encoding: "windows-1252" });
  });
});

describe("merchant", () => {
  it("normalises", () => expect(normalizeText("  Água  e  Luz ")).toBe("AGUA E LUZ"));
  it.each([
    ["COMPRA 4821 CONTINENTE BOM DIA TELHEIRAS", "CONTINENTE BOM DIA"],
    ["DD EDP COMERCIAL", "EDP COMERCIAL"],
    ["TRF P/ POUPANCA 9032", "TRF P/ POUPANCA 9032"],
    ["PAG SERV AT AUTORIDADE TRIBUTARIA IUC", "AT AUTORIDADE TRIBUTARIA IUC"],
    ["COMPRA 4821 PINGO DOCE LISBOA", "PINGO DOCE"],
    // Santander (Enable Banking) formats
    ["COMPRA 7572 Tesla Inc", "TESLA INC"],
    ["COMPRA ESTRANG 7572 APPLE.COM/BILL", "APPLE.COM/BILL"],
    ["COMPRA 7572 McDonalds 35100144", "MCDONALDS"],
    ["DEBITO DIRETO-VODAFONE PORTUGA-07192787635", "VODAFONE PORTUGA"],
    ["DEBITO DIRETO-WELLNESSPATH, LD-00280625444", "WELLNESSPATH"],
    ["DEBITO DIRETO-ALDRO ENERGIA Y -C24519803283020", "ALDRO ENERGIA Y"],
    ["DEBITO DIRETO-APRIL PORTUGAL, -00717041266-0141737", "APRIL"],
    ["TRF.IMED. P/ Quinta Alegre Jardim Inf Unip Ld-E3", "TRF P/ QUINTA ALEGRE JARDIM INF UNIP LD-E3"],
    ["TRF MBWAY P/XXXXX0668", "MB WAY P/XXXXX0668"],
    ["COMPRA 7572 LUSOPONTE S.A.", "LUSOPONTE"],
    // Santander credit card
    ["COMPRA TPA 0099 PRIMARK ALMADA NTRO COMERC", "PRIMARK ALMADA NTRO COMERC"],
    ["COMPRA MBW 0099 ALTICE PAY, S.A LISBOA", "ALTICE PAY"],
    ["Ativ Extra Out Beatriz Pire-E39324183", "ATIV EXTRA OUT BEATRIZ PIRE"],
  ])("%s -> %s", (raw, m) => expect(extractMerchant(raw)).toBe(m));
});

describe("hashRows", () => {
  const row = { accountId: "a", bookedAt: "2026-11-02", amountCents: -500, descriptionRaw: "Café  central" };
  it("is stable and ignores case/spacing", async () => {
    const [h1] = await hashRows([row]);
    const [h2] = await hashRows([{ ...row, descriptionRaw: "CAFE CENTRAL" }]);
    expect(h1).toBe(h2);
    expect(h1).toMatch(/^[0-9a-f]{64}$/);
  });
  it("keeps identical same-day rows apart, reproducibly", async () => {
    const a = await hashRows([row, row]);
    const b = await hashRows([row, row]);
    expect(a[0]).not.toBe(a[1]);
    expect(a).toEqual(b);
  });
});
