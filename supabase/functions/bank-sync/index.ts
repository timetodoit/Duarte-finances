// bank-sync — Enable Banking (PSD2, read-only) for Finanças da Casa.
//
// Actions (POST JSON { action, ... }):
//   aspsps    list Portuguese banks                      (signed-in member, aal2)
//   start     begin bank authorisation, returns { url }  (member)
//   complete  finish it with { code, state }, first sync (member)
//   sync      refresh balances + transactions             (member, or daily cron)
//   remove    delete a connection { connectionId }        (member)
//   recategorise  recompute merchant + rules for movements not set by hand (member or cron)
//
// The private key comes from the ENABLE_BANKING_PRIVATE_KEY secret; session
// ids are kept in Vault (bank_store_session / bank_get_session).

import { createClient } from "npm:@supabase/supabase-js@2";
import { extractMerchant, normalizeText } from "../_shared/normalize.ts";
import { hashKey, sha256Hex } from "../_shared/hash.ts";
import { evaluateRules, isLocked, sortRules } from "../_shared/engine.ts";
import type { CategoryRule } from "../_shared/types.ts";

const EB_API = "https://api.enablebanking.com";
const APP_ID = Deno.env.get("ENABLE_BANKING_APP_ID") ?? "3f9ce028-7318-4b8d-9f6e-ec823adabb4d";
const REDIRECT_URL = Deno.env.get("ENABLE_BANKING_REDIRECT_URL") ?? "https://financas-casa-wheat-tau.vercel.app/api/bank/callback";
const ALLOWED_ORIGINS = ["https://financas-casa-wheat-tau.vercel.app", "http://localhost:3000"];
const INITIAL_DAYS = [365, 90]; // first sync: try a year, fall back to 90 days
const OVERLAP_DAYS = 5; // re-read the last days to catch pending -> booked

const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

// ---------- HTTP helpers ----------

function cors(req: Request): Record<string, string> {
  const origin = req.headers.get("origin") ?? "";
  return {
    "Access-Control-Allow-Origin": ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0],
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    Vary: "Origin",
  };
}

function json(req: Request, body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...cors(req), "Content-Type": "application/json" } });
}

class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

// ---------- Enable Banking JWT (RS256) ----------

const b64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const b64urlJson = (o: unknown) => b64url(new TextEncoder().encode(JSON.stringify(o)));

function derLength(n: number): number[] {
  if (n < 0x80) return [n];
  const bytes: number[] = [];
  while (n > 0) {
    bytes.unshift(n & 0xff);
    n >>= 8;
  }
  return [0x80 | bytes.length, ...bytes];
}

/** Wrap a PKCS#1 RSA key ("BEGIN RSA PRIVATE KEY") as PKCS#8 for WebCrypto. */
function pkcs1ToPkcs8(pkcs1: Uint8Array): Uint8Array {
  const algId = [0x30, 0x0d, 0x06, 0x09, 0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x01, 0x01, 0x05, 0x00];
  const version = [0x02, 0x01, 0x00];
  const octet = [0x04, ...derLength(pkcs1.length), ...pkcs1];
  const body = [...version, ...algId, ...octet];
  return new Uint8Array([0x30, ...derLength(body.length), ...body]);
}

let keyPromise: Promise<CryptoKey> | null = null;
function signingKey(): Promise<CryptoKey> {
  keyPromise ??= (async () => {
    const pem = (Deno.env.get("ENABLE_BANKING_PRIVATE_KEY") ?? "").replace(/\\n/g, "\n").trim();
    if (!pem) throw new HttpError(500, "ENABLE_BANKING_PRIVATE_KEY não está configurada");
    const isPkcs1 = pem.includes("BEGIN RSA PRIVATE KEY");
    const b64 = pem.replace(/-----[^-]+-----/g, "").replace(/\s+/g, "");
    const raw = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    const der = new Uint8Array(isPkcs1 ? pkcs1ToPkcs8(raw) : raw);
    return crypto.subtle.importKey("pkcs8", der.buffer, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
  })();
  return keyPromise;
}

async function ebJwt(): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const head = b64urlJson({ typ: "JWT", alg: "RS256", kid: APP_ID });
  const payload = b64urlJson({ iss: "enablebanking.com", aud: "api.enablebanking.com", iat: now, exp: now + 3600 });
  const sig = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", await signingKey(), new TextEncoder().encode(`${head}.${payload}`));
  return `${head}.${payload}.${b64url(new Uint8Array(sig))}`;
}

async function eb<T = any>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(`${EB_API}${path}`, {
    method,
    headers: { Authorization: `Bearer ${await ebJwt()}`, "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  if (!res.ok) throw new HttpError(res.status, `Enable Banking ${method} ${path.split("?")[0]} → ${res.status}: ${text.slice(0, 500)}`);
  return text ? JSON.parse(text) : ({} as T);
}

// ---------- Caller ----------

type Caller = { kind: "cron" } | { kind: "member"; userId: string; householdId: string };

async function identify(req: Request): Promise<Caller> {
  const cronHeader = req.headers.get("x-cron-secret");
  if (cronHeader) {
    const { data } = await admin.rpc("bank_cron_secret");
    if (data && cronHeader === data) return { kind: "cron" };
    throw new HttpError(401, "invalid cron secret");
  }
  const token = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!token) throw new HttpError(401, "missing token");
  const { data, error } = await admin.auth.getUser(token);
  if (error || !data.user) throw new HttpError(401, "invalid session");
  const claims = JSON.parse(atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
  if (claims.aal !== "aal2") throw new HttpError(403, "2FA required");
  const { data: member } = await admin.from("members").select("household_id").eq("user_id", data.user.id).maybeSingle();
  if (!member) throw new HttpError(403, "not a member");
  return { kind: "member", userId: data.user.id, householdId: member.household_id };
}

// ---------- Mapping ----------

function toCents(amount: string | number): number {
  const s = String(amount).trim().replace(/^[+-]/, "");
  const [int, frac = ""] = s.split(".");
  return Number(int) * 100 + Number((frac + "00").slice(0, 2));
}

function isoDate(d: Date) {
  return d.toISOString().slice(0, 10);
}

function daysAgo(n: number, from = new Date()) {
  const d = new Date(from);
  d.setUTCDate(d.getUTCDate() - n);
  return isoDate(d);
}

interface EbTx {
  entry_reference?: string | null;
  transaction_id?: string | null;
  booking_date?: string | null;
  value_date?: string | null;
  transaction_date?: string | null;
  transaction_amount: { amount: string; currency: string };
  credit_debit_indicator?: "CRDT" | "DBIT";
  status?: string;
  remittance_information?: string[] | null;
  creditor?: { name?: string } | null;
  debtor?: { name?: string } | null;
  bank_transaction_code?: { description?: string } | null;
  note?: string | null;
}

function describe(t: EbTx): string {
  const remit = (t.remittance_information ?? []).join(" ").replace(/\s+/g, " ").trim();
  const party = (t.credit_debit_indicator === "CRDT" ? t.debtor?.name : t.creditor?.name)?.trim();
  return remit || party || t.bank_transaction_code?.description?.trim() || t.note?.trim() || "Movimento";
}

// ---------- Sync ----------

interface AccountRow {
  id: string;
  household_id: string;
  external_id: string;
  type: string;
}

async function syncAccount(acc: AccountRow, rules: CategoryRule[]) {
  // Balance
  try {
    const { balances = [] } = await eb<{ balances: any[] }>("GET", `/accounts/${acc.external_id}/balances`);
    const order = ["ITAV", "CLAV", "ITBD", "CLBD", "XPCD", "OTHR"];
    const rank = (b: any) => {
      const i = order.indexOf(b.balance_type);
      return i < 0 ? order.length : i;
    };
    const pick = [...balances].sort((a, b) => rank(a) - rank(b))[0];
    if (pick) {
      const cents = toCents(pick.balance_amount.amount) * (String(pick.balance_amount.amount).trim().startsWith("-") ? -1 : 1);
      await admin
        .from("accounts")
        .update({ balance: (cents / 100).toFixed(2), balance_at: pick.reference_date ?? isoDate(new Date()) })
        .eq("id", acc.id);
    }
  } catch (e) {
    console.error("balances failed", acc.id, (e as Error).message);
  }

  // Window: first time for this account -> a year (or 90 days); then since the last booked day.
  const { data: last } = await admin
    .from("transactions")
    .select("booked_at")
    .eq("account_id", acc.id)
    .order("booked_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  const dateFroms = last ? [daysAgo(OVERLAP_DAYS, new Date(last.booked_at))] : INITIAL_DAYS.map((d) => daysAgo(d));

  let raw: EbTx[] = [];
  let lastError: Error | null = null;
  for (const dateFrom of dateFroms) {
    try {
      raw = [];
      let key: string | undefined;
      do {
        const q = new URLSearchParams({ date_from: dateFrom });
        if (key) q.set("continuation_key", key);
        const page = await eb<{ transactions: EbTx[]; continuation_key?: string }>("GET", `/accounts/${acc.external_id}/transactions?${q}`);
        raw.push(...(page.transactions ?? []));
        key = page.continuation_key ?? undefined;
      } while (key);
      lastError = null;
      break;
    } catch (e) {
      lastError = e as Error;
    }
  }
  if (lastError) throw lastError;

  // Booked only; pending ones come back as booked within the overlap window.
  const booked = raw.filter((t) => !t.status || t.status === "BOOK");
  const rows = booked
    .map((t) => {
      // Cards: booking_date is the statement/sync day; the purchase day is transaction_date.
      const bookedAt = acc.type === "card" ? t.transaction_date ?? t.value_date ?? t.booking_date : t.booking_date ?? t.value_date ?? t.transaction_date;
      if (!bookedAt) return null;
      const cents = toCents(t.transaction_amount.amount);
      const negative = t.credit_debit_indicator ? t.credit_debit_indicator === "DBIT" : String(t.transaction_amount.amount).trim().startsWith("-");
      return {
        bookedAt,
        amountCents: negative ? -cents : cents,
        descriptionRaw: describe(t),
        externalId: t.entry_reference ?? t.transaction_id ?? null,
      };
    })
    .filter((r): r is NonNullable<typeof r> => r !== null);

  // Skip what we already have (by external id, then by hash).
  const ext = rows.map((r) => r.externalId).filter(Boolean) as string[];
  const known = new Set<string>();
  for (let i = 0; i < ext.length; i += 200) {
    const { data } = await admin.from("transactions").select("external_id").eq("account_id", acc.id).in("external_id", ext.slice(i, i + 200));
    (data ?? []).forEach((d) => known.add(d.external_id));
  }
  // Rows without a bank id (e.g. card movements): the same purchase can come
  // back with another date. Per amount+description, only insert how many more
  // the bank shows than we already hold around this window.
  const contentKey = (amountCents: number, desc: string) => `${amountCents}|${normalizeText(desc)}`;
  const holdCount = new Map<string, number>();
  if (rows.some((r) => !r.externalId)) {
    const since = daysAgo(3, new Date(rows.reduce((m, r) => (r.bookedAt < m ? r.bookedAt : m), rows[0]?.bookedAt ?? isoDate(new Date()))));
    const { data: held } = await admin.from("transactions").select("amount, description_raw").eq("account_id", acc.id).is("external_id", null).gte("booked_at", since);
    for (const h of held ?? []) {
      const k = contentKey(Math.round(Number(h.amount) * 100), h.description_raw);
      holdCount.set(k, (holdCount.get(k) ?? 0) + 1);
    }
  }

  const seen = new Map<string, number>();
  const sorted = sortRules(rules);
  const fresh = [];
  for (const r of rows) {
    const base = hashKey({ accountId: acc.id, ...r });
    const n = seen.get(base) ?? 0;
    seen.set(base, n + 1);
    if (r.externalId && known.has(r.externalId)) continue;
    if (!r.externalId) {
      const k = contentKey(r.amountCents, r.descriptionRaw);
      const left = holdCount.get(k) ?? 0;
      if (left > 0) {
        holdCount.set(k, left - 1);
        continue;
      }
    }
    const merchant = extractMerchant(r.descriptionRaw);
    const { categoryId, areaId } = evaluateRules(sorted, { merchant, descriptionRaw: r.descriptionRaw });
    fresh.push({
      household_id: acc.household_id,
      account_id: acc.id,
      booked_at: r.bookedAt,
      amount: (r.amountCents / 100).toFixed(2),
      description_raw: r.descriptionRaw,
      merchant,
      category_id: categoryId,
      area_id: areaId,
      categorised_by: categoryId ? "rule" : null,
      external_id: r.externalId,
      hash: await sha256Hex(hashKey({ accountId: acc.id, ...r }, n)),
      note: "",
    });
  }

  let inserted = 0;
  if (fresh.length) {
    const { data: batch } = await admin
      .from("import_batches")
      .insert({ household_id: acc.household_id, account_id: acc.id, source: "enable_banking", rows_total: rows.length, created_by: null })
      .select("id")
      .single();
    for (let i = 0; i < fresh.length; i += 500) {
      const chunk = fresh.slice(i, i + 500).map((t) => ({ ...t, import_batch_id: batch?.id ?? null }));
      const { data, error } = await admin.from("transactions").upsert(chunk, { onConflict: "account_id,hash", ignoreDuplicates: true }).select("id");
      if (error) throw new Error(`insert failed: ${error.message}`);
      inserted += data?.length ?? 0;
    }
    if (batch) await admin.from("import_batches").update({ rows_new: inserted, rows_dup: rows.length - inserted }).eq("id", batch.id);
  }
  return { fetched: rows.length, inserted };
}

/** Create/refresh the app accounts for the accounts authorised in a session. */
async function ensureAccounts(conn: { id: string; household_id: string; aspsp_name?: string | null }, session?: any) {
  if (!session) {
    const { data: sessionId } = await admin.rpc("bank_get_session", { p_connection: conn.id });
    if (!sessionId) throw new HttpError(500, "sessão do banco não encontrada");
    session = await eb<any>("GET", `/sessions/${sessionId}`);
  }
  const bankName = session.aspsp?.name ?? conn.aspsp_name ?? "Banco";
  for (const a of session.accounts ?? []) {
    const uid: string = typeof a === "string" ? a : a.uid;
    const info = typeof a === "string" || !a.account_id ? await eb<any>("GET", `/accounts/${uid}/details`).catch(() => ({})) : a;
    const iban: string = info.account_id?.iban ?? "";
    const last4 = iban.replace(/\s/g, "").slice(-4);
    // Santander gives the holder's full name; show "Conta <primeiro nome>".
    const holder = String(info.name ?? "").trim();
    const name = info.product || (holder ? `Conta ${holder.split(/\s+/)[0].charAt(0).toUpperCase()}${holder.split(/\s+/)[0].slice(1).toLowerCase()}` : info.details || "Conta");
    const kind = `${info.name ?? ""} ${info.product ?? ""} ${info.cash_account_type ?? ""} ${info.usage ?? ""}`;
    const type = /CARD|CART[AÃ]O|CREDIT/i.test(`${info.cash_account_type ?? ""} ${info.product ?? ""}`) ? "card" : /poupan|saving|SVGS/i.test(kind) ? "savings" : "checking";
    const row = {
      household_id: conn.household_id,
      connection_id: conn.id,
      external_id: uid,
      name,
      bank_name: bankName,
      iban_last4: /^\d{4}$/.test(last4) ? last4 : null,
      type,
      currency: info.currency ?? "EUR",
    };
    // Account uids differ per login/session: recognise the same account by a
    // stable identity (identification_hash, else the IBAN) or its last 4 digits.
    const cleanIban = iban.replace(/\s/g, "").toUpperCase();
    const identity: string | null = info.identification_hash ?? (cleanIban ? `iban:${await sha256Hex(cleanIban)}` : null);
    const find = async (col: string, val: string | null) =>
      val
        ? (await admin.from("accounts").select("id, connection_id, external_id").eq("household_id", conn.household_id).eq(col, val).limit(1).maybeSingle()).data
        : null;
    const target =
      (await find("external_id", uid)) ??
      (await find("bank_identity", identity)) ??
      (row.iban_last4
        ? (await admin.from("accounts").select("id, connection_id, external_id").eq("household_id", conn.household_id).eq("iban_last4", row.iban_last4).eq("type", type).limit(1).maybeSingle()).data
        : // Cards have no IBAN: same product name and type at the same bank.
          (await admin.from("accounts").select("id, connection_id, external_id").eq("household_id", conn.household_id).is("iban_last4", null).eq("type", type).eq("name", name).limit(1).maybeSingle()).data);

    let error;
    if (!target) {
      ({ error } = await admin.from("accounts").insert({ ...row, bank_identity: identity }));
    } else if (target.connection_id && target.connection_id !== conn.id && target.external_id) {
      // Already synced through another login: keep it there, just remember the identity.
      ({ error } = await admin.from("accounts").update({ bank_identity: identity }).eq("id", target.id));
    } else {
      ({ error } = await admin
        .from("accounts")
        .update({ connection_id: conn.id, external_id: uid, bank_name: bankName, bank_identity: identity, ...(target.external_id ? {} : { name, type }) })
        .eq("id", target.id));
    }
    if (error) throw new Error(`accounts: ${error.message}`);
  }
}

async function syncConnection(conn: { id: string; household_id: string; aspsp_name?: string | null }, session?: any) {
  const { count } = await admin.from("accounts").select("id", { count: "exact", head: true }).eq("connection_id", conn.id);
  if (session || !count) await ensureAccounts(conn, session);
  const { data: accounts } = await admin.from("accounts").select("id, household_id, external_id, type").eq("connection_id", conn.id).not("external_id", "is", null);
  const rules = await loadRules(conn.household_id);
  let fetched = 0;
  let inserted = 0;
  try {
    for (const acc of (accounts ?? []) as AccountRow[]) {
      const r = await syncAccount(acc, rules);
      fetched += r.fetched;
      inserted += r.inserted;
    }
    await admin.from("bank_connections").update({ last_synced_at: new Date().toISOString(), last_error: null, status: "active" }).eq("id", conn.id);
  } catch (e) {
    const err = e as HttpError;
    const expired = err.status === 401 || /EXPIRED|expired|REVOKED/.test(err.message);
    await admin.from("bank_connections").update({ last_error: err.message.slice(0, 1000), status: expired ? "expired" : "error" }).eq("id", conn.id);
    throw e;
  }
  return { accounts: accounts?.length ?? 0, fetched, inserted };
}

// ---------- Actions ----------

async function listAspsps() {
  const { aspsps = [] } = await eb<{ aspsps: any[] }>("GET", "/aspsps?country=PT&psu_type=personal");
  return aspsps.map((a) => ({ name: a.name, country: a.country, logo: a.logo ?? null, maxConsentDays: a.maximum_consent_validity ? Math.floor(a.maximum_consent_validity / 86400) : null }));
}

async function start(caller: Extract<Caller, { kind: "member" }>, aspspName: string) {
  const banks = await listAspsps();
  const bank = banks.find((b) => b.name === aspspName);
  if (!bank) throw new HttpError(400, `banco desconhecido: ${aspspName}`);
  const days = Math.min(180, bank.maxConsentDays ?? 90);
  const state = crypto.randomUUID();
  await admin.from("bank_auth_states").delete().lt("created_at", new Date(Date.now() - 3600_000).toISOString());
  const { error } = await admin.from("bank_auth_states").insert({ state, household_id: caller.householdId, user_id: caller.userId, aspsp_name: bank.name, aspsp_country: bank.country });
  if (error) throw new Error(error.message);
  const auth = await eb<{ url: string }>("POST", "/auth", {
    access: { valid_until: new Date(Date.now() + days * 86400_000).toISOString() },
    aspsp: { name: bank.name, country: bank.country },
    state,
    redirect_url: REDIRECT_URL,
    psu_type: "personal",
  });
  return { url: auth.url };
}

async function complete(caller: Extract<Caller, { kind: "member" }>, code: string, state: string) {
  const { data: pending } = await admin.from("bank_auth_states").select("*").eq("state", state).maybeSingle();
  if (!pending || pending.household_id !== caller.householdId) throw new HttpError(400, "pedido de autorização desconhecido ou expirado");
  await admin.from("bank_auth_states").delete().eq("state", state);

  const session = await eb<any>("POST", "/sessions", { code });
  const aspspName = session.aspsp?.name ?? pending.aspsp_name;

  // Each bank login (e.g. Duarte's and Sara's) is its own connection. A new
  // session replaces the connection whose accounts it fully covers (renewal);
  // otherwise it becomes a new connection. Shared accounts move to the newest.
  const newUids = new Set<string>((session.accounts ?? []).map((a: any) => (typeof a === "string" ? a : a.uid)));
  const { data: sameBank } = await admin
    .from("bank_connections")
    .select("id, accounts(external_id)")
    .eq("household_id", caller.householdId)
    .eq("aspsp_name", aspspName)
    .order("created_at", { ascending: false });
  const replaced = (sameBank ?? []).find((c: any) => {
    const ids = (c.accounts ?? []).map((a: any) => a.external_id).filter(Boolean);
    return ids.length > 0 && ids.every((id: string) => newUids.has(id));
  });

  const { data: connId, error } = await admin.rpc("bank_store_session", {
    p_household: caller.householdId,
    p_user: caller.userId,
    p_aspsp: aspspName,
    p_session_id: session.session_id,
    p_valid_until: session.access?.valid_until ?? null,
    p_connection: replaced?.id ?? null,
  });
  if (error) throw new Error(error.message);

  const result = await syncConnection({ id: connId, household_id: caller.householdId, aspsp_name: aspspName }, session);

  // A connection left without accounts (all now covered by this login) is redundant.
  for (const c of sameBank ?? []) {
    if (c.id === connId) continue;
    const { count } = await admin.from("accounts").select("id", { count: "exact", head: true }).eq("connection_id", c.id);
    if (!count) await admin.rpc("bank_delete_connection", { p_connection: c.id });
  }
  return { connectionId: connId, ...result };
}

async function sync(caller: Caller) {
  let q = admin.from("bank_connections").select("id, household_id, aspsp_name").eq("provider", "enable_banking").in("status", ["active", "error"]);
  if (caller.kind === "member") q = q.eq("household_id", caller.householdId);
  const { data: conns } = await q;
  const results = [];
  for (const c of conns ?? []) {
    try {
      results.push({ id: c.id, ok: true, ...(await syncConnection(c)) });
    } catch (e) {
      results.push({ id: c.id, ok: false, error: (e as Error).message });
    }
  }
  return { connections: results };
}

async function loadRules(householdId: string): Promise<CategoryRule[]> {
  const { data } = await admin.from("category_rules").select("*").eq("household_id", householdId);
  return (data ?? []).map((r) => ({
    id: r.id,
    matchField: r.match_field,
    matchType: r.match_type,
    pattern: r.pattern,
    categoryId: r.category_id,
    areaId: r.area_id,
    priority: r.priority,
    source: r.source,
    createdAt: r.created_at,
  }));
}

/** Re-extract merchants and re-apply rules (keeps anything set by hand). */
async function recategorise(caller: Caller) {
  let hq = admin.from("households").select("id");
  if (caller.kind === "member") hq = hq.eq("id", caller.householdId);
  const { data: households } = await hq;
  let changed = 0;
  let total = 0;
  for (const h of households ?? []) {
    const sorted = sortRules(await loadRules(h.id));
    for (let from = 0; ; from += 1000) {
      const { data: txs } = await admin
        .from("transactions")
        .select("id, description_raw, merchant, category_id, area_id, categorised_by")
        .eq("household_id", h.id)
        .order("id")
        .range(from, from + 999);
      for (const t of txs ?? []) {
        total++;
        const merchant = extractMerchant(t.description_raw);
        const locked = isLocked({ categorisedBy: t.categorised_by } as never);
        const next = locked
          ? { category_id: t.category_id, area_id: t.area_id, categorised_by: t.categorised_by }
          : (() => {
              const r = evaluateRules(sorted, { merchant, descriptionRaw: t.description_raw });
              return { category_id: r.categoryId, area_id: r.areaId, categorised_by: r.categoryId ? "rule" : null };
            })();
        if (merchant !== t.merchant || next.category_id !== t.category_id || next.area_id !== t.area_id || next.categorised_by !== t.categorised_by) {
          const { error } = await admin.from("transactions").update({ merchant, ...next }).eq("id", t.id);
          if (error) throw new Error(error.message);
          changed++;
        }
      }
      if (!txs || txs.length < 1000) break;
    }
  }
  return { total, changed };
}

/** Diagnostics (cron secret only): which date/id fields the bank sends, no amounts or texts. */
async function inspect() {
  const { data: accounts } = await admin.from("accounts").select("id, name, type, external_id").not("external_id", "is", null);
  const out = [];
  for (const a of accounts ?? []) {
    try {
      const page = await eb<{ transactions: any[] }>("GET", `/accounts/${a.external_id}/transactions?date_from=${daysAgo(60)}`);
      out.push({
        account: a.name,
        type: a.type,
        count: page.transactions?.length ?? 0,
        sample: (page.transactions ?? []).slice(0, 4).map((t) => ({
          booking_date: t.booking_date ?? null,
          value_date: t.value_date ?? null,
          transaction_date: t.transaction_date ?? null,
          status: t.status ?? null,
          has_entry_reference: Boolean(t.entry_reference),
          has_transaction_id: Boolean(t.transaction_id),
        })),
      });
    } catch (e) {
      out.push({ account: a.name, error: (e as Error).message.slice(0, 200) });
    }
  }
  return { accounts: out };
}

async function remove(caller: Extract<Caller, { kind: "member" }>, connectionId: string) {
  const { data: conn } = await admin.from("bank_connections").select("id, household_id").eq("id", connectionId).maybeSingle();
  if (!conn || conn.household_id !== caller.householdId) throw new HttpError(404, "ligação não encontrada");
  // Revoke the session at the bank side too (best effort).
  const { data: sessionId } = await admin.rpc("bank_get_session", { p_connection: conn.id });
  if (sessionId) await eb("DELETE", `/sessions/${sessionId}`).catch((e) => console.error("revoke failed", (e as Error).message));
  const { error } = await admin.rpc("bank_delete_connection", { p_connection: conn.id });
  if (error) throw new Error(error.message);
  return { removed: conn.id };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors(req) });
  if (req.method !== "POST") return json(req, { error: "method not allowed" }, 405);
  try {
    const caller = await identify(req);
    const body = await req.json().catch(() => ({}));
    const action = body.action as string;
    if (action === "sync") return json(req, await sync(caller));
    if (action === "recategorise") return json(req, await recategorise(caller));
    if (action === "inspect" && caller.kind === "cron") return json(req, await inspect());
    if (caller.kind !== "member") throw new HttpError(403, "forbidden");
    if (action === "aspsps") return json(req, { aspsps: await listAspsps() });
    if (action === "start") return json(req, await start(caller, String(body.aspsp ?? "")));
    if (action === "complete") return json(req, await complete(caller, String(body.code ?? ""), String(body.state ?? "")));
    if (action === "remove") return json(req, await remove(caller, String(body.connectionId ?? "")));
    throw new HttpError(400, `unknown action: ${action}`);
  } catch (e) {
    const err = e as HttpError;
    console.error("bank-sync error", err.message);
    return json(req, { error: err.message }, err.status && err.status >= 400 && err.status < 600 ? err.status : 500);
  }
});
