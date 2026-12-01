// GENERATED from lib/import/hash.ts by scripts/sync-edge-shared.mjs — do not edit.
import { normalizeText } from "./normalize.ts";

export interface HashInput {
  accountId: string;
  bookedAt: string;
  amountCents: number;
  descriptionRaw: string;
}

/** Stable key before hashing. Shared by CSV import and bank sync (CLAUDE.md §6). */
export function hashKey(t: HashInput, occurrence = 0): string {
  const base = [t.accountId, t.bookedAt, String(t.amountCents), normalizeText(t.descriptionRaw)].join("|");
  // Two identical purchases on the same day: the 2nd, 3rd… get #1, #2…
  // Re-importing the same file yields the same suffixes, so dedup still works.
  return occurrence > 0 ? `${base}#${occurrence}` : base;
}

export async function sha256Hex(s: string): Promise<string> {
  const buf = await globalThis.crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Hash a batch, numbering identical rows within the batch. */
export async function hashRows(rows: HashInput[]): Promise<string[]> {
  const seen = new Map<string, number>();
  return Promise.all(
    rows.map((row) => {
      const base = hashKey(row);
      const n = seen.get(base) ?? 0;
      seen.set(base, n + 1);
      return sha256Hex(hashKey(row, n));
    }),
  );
}
