import type { MerchantHint } from "./types";
import { normalizeText } from "./import/normalize";

/** The hint for a merchant: the longest pattern contained in its name. */
export function hintFor(merchant: string, hints: MerchantHint[]): MerchantHint | null {
  if (hints.length === 0) return null;
  const name = normalizeText(merchant);
  let best: MerchantHint | null = null;
  for (const h of hints) {
    const p = normalizeText(h.pattern);
    if (p && name.includes(p) && (!best || p.length > normalizeText(best.pattern).length)) best = h;
  }
  return best;
}
