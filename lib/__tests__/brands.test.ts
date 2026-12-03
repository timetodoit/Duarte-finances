import { describe, expect, it } from "vitest";
import { existsSync } from "node:fs";
import { BRAND_SLUGS, brandLogo } from "../merchants/brands";

describe("brand logos", () => {
  it.each([
    ["MCDONALDS", "mcdonalds"],
    ["MCDONALDS 35100044 EA DE SERV", "mcdonalds"],
    ["CONTIN BOM DIA ALMAD A STO AMARO", "continente"],
    ["LEROY MERLIN MONTIJO DAS PORTAS", "leroymerlin"],
    ["UBER EATS", "ubereats"],
    ["UBER TRIP", "uber"],
    ["AEGON SANTANDER", "aegon"],
    ["SUBSCRICAO SANTANDER AFORROPPR", "santander"],
    ["APPLE.COM/BILL", "apple"],
    ["BP AREA SERVICO A5", "bp"],
  ])("%s -> %s", (merchant, slug) => expect(brandLogo(merchant)).toBe(`/logos/${slug}.png`));

  it("ignores unknown merchants and look-alikes", () => {
    expect(brandLogo("TASCA DA ESQUINA")).toBeNull();
    expect(brandLogo("BPI")).toBeNull();
    expect(brandLogo("ROMEO")).toBeNull();
  });

  it("has a file for every brand", () => {
    for (const slug of BRAND_SLUGS) expect(existsSync(`public/logos/${slug}.png`), slug).toBe(true);
  });
});
