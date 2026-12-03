import { normalizeText } from "../import/normalize";

// Known brands → logo in /public/logos/<slug>.png (downloaded once and served
// by the app itself, so the browser never tells a third party where we shop).
// Patterns are regexes over the normalised merchant (uppercase, no accents).
// Order matters: more specific first (Uber Eats before Uber, Aegon before Santander).

const BRANDS: [slug: string, pattern: RegExp][] = [
  ["mcdonalds", /MC ?DONALD/],
  ["burgerking", /BURGER KING/],
  ["kfc", /\bKFC\b/],
  ["pizzahut", /PIZZA HUT/],
  ["ubereats", /UBER ?EATS/],
  ["uber", /\bUBER\b/],
  ["glovo", /GLOVO/],
  ["mercadona", /MERCADONA/],
  ["continente", /CONTINENTE|^CONTIN\b/],
  ["pingodoce", /PINGO DOCE/],
  ["lidl", /\bLIDL\b/],
  ["auchan", /AUCHAN/],
  ["leroymerlin", /LEROY MERLIN/],
  ["decathlon", /DECATHLON/],
  ["ikea", /\bIKEA\b/],
  ["zara", /\bZARA\b/],
  ["fnac", /\bFNAC\b/],
  ["worten", /WORTEN/],
  ["lego", /\bLEGO\b/],
  ["tesla", /TESLA/],
  ["galp", /\bGALP\b/],
  ["repsol", /REPSOL/],
  ["bp", /^BP\b/],
  ["viaverde", /VIA VERDE/],
  ["brisa", /BRISA/],
  ["lusoponte", /LUSOPONTE/],
  ["cp", /^CP\b|CP COMBOIOS/],
  ["vodafone", /VODAFONE/],
  ["meo", /\bMEO\b/],
  ["edp", /\bEDP\b/],
  ["netflix", /NETFLIX/],
  ["spotify", /SPOTIFY/],
  ["apple", /APPLE\.COM|ICLOUD/],
  ["aliexpress", /ALIEXPRESS/],
  ["temu", /\bTEMU\b/],
  ["amazon", /AMAZON|\bAMZN\b/],
  ["paypal", /PAYPAL/],
  ["h3", /^H3\b/],
  ["lusiadas", /LUSIADAS/],
  ["fidelidade", /FIDELIDADE/],
  ["aegon", /AEGON/],
  ["santander", /SANTANDER/],
];

const cache = new Map<string, string | null>();

/** Logo URL for a merchant, or null when it isn't a known brand. */
export function brandLogo(merchant: string): string | null {
  if (cache.has(merchant)) return cache.get(merchant)!;
  const m = normalizeText(merchant);
  const hit = BRANDS.find(([, re]) => re.test(m));
  const url = hit ? `/logos/${hit[0]}.png` : null;
  cache.set(merchant, url);
  return url;
}

export const BRAND_SLUGS = BRANDS.map(([slug]) => slug);
