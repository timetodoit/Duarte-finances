import { describe, expect, it } from "vitest";
import { hintFor } from "../hints";
import type { MerchantHint } from "../types";

const hint = (pattern: string): MerchantHint => ({ id: pattern, pattern, title: pattern, body: "", categoryId: null, areaId: null, confidence: "high" });

describe("merchant hints", () => {
  const hints = [hint("BRISA AREAS SERVICO"), hint("NYX BRISA"), hint("GAMER2GAMER"), hint("SUMUP")];

  it("matches by substring, ignoring case, accents and references", () => {
    expect(hintFor("45648-380613265 GAMER2GAMER GLO", hints)?.id).toBe("GAMER2GAMER");
    expect(hintFor("SumUp Balão Mágico", hints)?.id).toBe("SUMUP");
  });

  it("prefers the longest pattern", () => {
    expect(hintFor("NYX BRISAAREASDESERVIC", [...hints, hint("NYX")])?.id).toBe("NYX BRISA");
  });

  it("returns null when nothing matches", () => {
    expect(hintFor("CONTINENTE", hints)).toBeNull();
    expect(hintFor("CONTINENTE", [])).toBeNull();
  });
});
