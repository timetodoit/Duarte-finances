// GENERATED from lib/import/normalize.ts by scripts/sync-edge-shared.mjs — do not edit.
/** Uppercase, strip accents, collapse whitespace. Used for hashing and matching. */
export function normalizeText(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toUpperCase()
    .replace(/\s+/g, " ")
    .trim();
}

// Bank-side prefixes that are not part of the merchant name.
const PREFIXES = [
  /^COMPRA( ELEC| INTERNACIONAL| ESTRANG(EIRO)?| TPA| MBW)? \d{4} /,
  /^DEBITO DIRETO-/,
  /^CARREG(AMENTO)? \w+ \d{4} /,
  /^COMPRA /,
  /^PAG(AMENTO)? (SERV(ICOS)?|SERVICO) \d* ?/,
  /^PAG(AMENTO)? /,
  /^DD /,
  /^DEB(ITO)? DIRECTO /,
  /^LEV(ANTAMENTO)? \d{4} /,
  /^TRF (MB WAY )?/,
  /^TRANSF(ERENCIA)? /,
];

// Trailing location tokens that make the same shop look like different merchants.
const LOCATIONS = new Set([
  "LISBOA", "PORTO", "AMADORA", "OEIRAS", "CASCAIS", "SINTRA", "ALFRAGIDE",
  "ODIVELAS", "LOURES", "ALMADA", "SETUBAL", "BRAGA", "COIMBRA", "CARCAVELOS",
  "PAREDE", "ESTORIL", "BENFICA", "TELHEIRAS", "PT", "PRT", "PORTUGAL",
]);

/**
 * Best-effort merchant name from a raw bank description.
 * "COMPRA 4821 CONTINENTE BOM DIA LISBOA" -> "CONTINENTE BOM DIA"
 * Keeps transfer descriptions (TRF P/ ...) intact so rules can match them.
 */
export function extractMerchant(descriptionRaw: string): string {
  let s = normalizeText(descriptionRaw)
    .replace(/^TRF\.?\s?IMED\.? /, "TRF ") // Santander: "TRF.IMED. P/ NOME"
    .replace(/^TRF MBWAY /, "MB WAY ");
  if (/^TRF (P\/|DE) /.test(s)) return s;
  if (/^MB WAY /.test(s)) return s.replace(/^MB WAY (P\/ |DE )?/, "MB WAY ");
  for (const p of PREFIXES) {
    if (p.test(s)) {
      s = s.replace(p, "");
      break;
    }
  }
  // Drop trailing dates like 12/11 or 12-11-2026 and trailing references.
  s = s.replace(/\s+\d{2}[/-]\d{2}([/-]\d{2,4})?$/, "");
  s = s.replace(/\s+(REF\.?|N\.?º?)\s*\S+$/, "");
  // Direct-debit / transfer references: "VODAFONE PORTUGA-07192787635", "ATIV EXTRA-E39324183"
  s = s.replace(/\s*-\s*[A-Z]?\d[\d-]*$/, "");
  // Company suffixes and stray punctuation: "WELLNESSPATH, LD", "LUSOPONTE S.A."
  s = s.replace(/[,\s]+(LDA?|S\.?A|UNIP(ESSOAL)?)\.?$/, "").replace(/[,.\s]+$/, "");
  // Terminal / store numbers: "MCDONALDS 35100144"
  s = s.replace(/\s+\d{4,}$/, "");
  const words = s.split(" ");
  while (words.length > 1 && LOCATIONS.has(words[words.length - 1])) words.pop();
  // Suffixes can also sit before the location: "ALTICE PAY, S.A LISBOA"
  const out = words.join(" ").replace(/[,\s]+(LDA?|S\.?A|UNIP(ESSOAL)?)\.?$/, "").replace(/[,.\s]+$/, "").trim();
  return out || normalizeText(descriptionRaw);
}
