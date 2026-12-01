// Copies the pure TS modules shared with the Edge Functions into
// supabase/functions/_shared, rewriting imports for Deno (explicit .ts).
// Run: node scripts/sync-edge-shared.mjs   (CI-free; commit the output)
import { readFileSync, writeFileSync } from "node:fs";

const files = {
  "lib/types.ts": "types.ts",
  "lib/import/normalize.ts": "normalize.ts",
  "lib/import/hash.ts": "hash.ts",
  "lib/rules/engine.ts": "engine.ts",
};
const rewrites = [
  [/from "\.\/normalize"/g, 'from "./normalize.ts"'],
  [/from "\.\.\/import\/normalize"/g, 'from "./normalize.ts"'],
  [/from "\.\.\/types"/g, 'from "./types.ts"'],
];
for (const [src, dst] of Object.entries(files)) {
  let code = readFileSync(src, "utf8");
  for (const [re, to] of rewrites) code = code.replace(re, to);
  writeFileSync(`supabase/functions/_shared/${dst}`, `// GENERATED from ${src} by scripts/sync-edge-shared.mjs — do not edit.\n${code}`);
}
console.log("shared modules synced");
