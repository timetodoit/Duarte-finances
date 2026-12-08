"use client";

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Account, Area, BankConnection, Budget, Category, CategoryRule, ImportBatch, MerchantHint, RecurringDecision, Transaction } from "../types";
import type { Backend, LoadedData } from "./backend";

// Row <-> domain mapping. Money: numeric(12,2) in the DB, integer cents here.

const toCents = (v: number | string | null) => (v === null ? 0 : Math.round(Number(v) * 100));
const toNumeric = (cents: number) => (cents / 100).toFixed(2);

type Row = Record<string, unknown>;

const mapAccount = (r: Row): Account => ({
  id: r.id as string,
  name: r.name as string,
  bankName: (r.bank_name as string) ?? "",
  ibanLast4: (r.iban_last4 as string) ?? "",
  type: (r.type as Account["type"]) ?? "checking",
  currency: "EUR",
  balanceCents: toCents(r.balance as number | null),
  balanceAt: (r.balance_at as string) ?? "",
  provider: r.connection_id ? "enable_banking" : r.type === "cash" ? "manual" : "csv",
  connectionId: (r.connection_id as string) ?? null,
});

const mapCategory = (r: Row): Category => ({
  id: r.id as string,
  name: r.name as string,
  parentId: (r.parent_id as string) ?? null,
  kind: r.kind as Category["kind"],
  icon: (r.icon as string) ?? "",
  color: (r.color as string) ?? "#9c9c9c",
});

const mapArea = (r: Row): Area => ({
  id: r.id as string,
  name: r.name as string,
  icon: (r.icon as string) ?? "",
  color: (r.color as string) ?? "#9c9c9c",
  sort: (r.sort as number) ?? 0,
});

const mapRule = (r: Row): CategoryRule => ({
  id: r.id as string,
  matchField: r.match_field as CategoryRule["matchField"],
  matchType: r.match_type as CategoryRule["matchType"],
  pattern: r.pattern as string,
  categoryId: (r.category_id as string) ?? null,
  areaId: (r.area_id as string) ?? null,
  priority: r.priority as number,
  source: r.source as CategoryRule["source"],
  createdAt: r.created_at as string,
});

const mapTx = (r: Row): Transaction => ({
  id: r.id as string,
  accountId: r.account_id as string,
  bookedAt: r.booked_at as string,
  amountCents: toCents(r.amount as number),
  descriptionRaw: r.description_raw as string,
  merchant: r.merchant as string,
  categoryId: (r.category_id as string) ?? null,
  areaId: (r.area_id as string) ?? null,
  categorisedBy: (r.categorised_by as Transaction["categorisedBy"]) ?? null,
  externalId: (r.external_id as string) ?? null,
  hash: r.hash as string,
  importBatchId: (r.import_batch_id as string) ?? null,
  note: (r.note as string) ?? "",
});

const mapConnection = (r: Row): BankConnection => ({
  id: r.id as string,
  aspspName: (r.aspsp_name as string) ?? "",
  status: r.status as BankConnection["status"],
  validUntil: (r.valid_until as string) ?? null,
  lastSyncedAt: (r.last_synced_at as string) ?? null,
  lastError: (r.last_error as string) ?? null,
});

const mapBudget = (r: Row): Budget => ({
  id: r.id as string,
  scope: r.scope as Budget["scope"],
  categoryId: (r.category_id as string) ?? null,
  areaId: (r.area_id as string) ?? null,
  amountCents: toCents(r.amount as number),
  createdAt: r.created_at as string,
});

const mapHint = (r: Row): MerchantHint => ({
  id: r.id as string,
  pattern: r.pattern as string,
  title: r.title as string,
  body: (r.body as string) ?? "",
  categoryId: (r.category_id as string) ?? null,
  areaId: (r.area_id as string) ?? null,
  confidence: (r.confidence as MerchantHint["confidence"]) ?? "medium",
});

const mapBatch = (r: Row): ImportBatch => ({
  id: r.id as string,
  accountId: r.account_id as string,
  source: "csv",
  fileName: (r.file_name as string) ?? "",
  rowsTotal: r.rows_total as number,
  rowsNew: r.rows_new as number,
  rowsDup: r.rows_dup as number,
  rowsError: r.rows_error as number,
  createdAt: r.created_at as string,
});

function check<T extends { error: { message: string } | null }>(res: T): T {
  if (res.error) throw new Error(res.error.message);
  return res;
}

const PAGE = 1000; // PostgREST max rows per request

export function supabaseBackend(sb: SupabaseClient): Backend {
  let householdId: string | null = null;

  async function allTransactions(): Promise<Transaction[]> {
    const out: Transaction[] = [];
    for (let from = 0; ; from += PAGE) {
      const { data } = check(
        await sb.from("transactions").select("*").order("booked_at", { ascending: false }).order("id").range(from, from + PAGE - 1),
      );
      out.push(...(data ?? []).map(mapTx));
      if (!data || data.length < PAGE) return out;
    }
  }

  return {
    kind: "supabase",

    async load(): Promise<LoadedData> {
      const { data: auth } = await sb.auth.getUser();
      const member = check(await sb.from("members").select("household_id, display_name").eq("user_id", auth.user?.id ?? "").maybeSingle());
      householdId = (member.data?.household_id as string) ?? null;
      const [accounts, categories, areas, rules, batches, connections, recurring, budgets, hints, transactions] = await Promise.all([
        sb.from("accounts").select("*").order("created_at").then(check),
        sb.from("categories").select("*").order("created_at").then(check),
        sb.from("areas").select("*").order("sort").then(check),
        sb.from("category_rules").select("*").then(check),
        sb.from("import_batches").select("*").order("created_at", { ascending: false }).limit(20).then(check),
        sb.from("bank_connections").select("id, aspsp_name, status, valid_until, last_synced_at, last_error").order("created_at").then(check),
        sb.from("recurring").select("merchant, status, updated_at").then(check),
        sb.from("budgets").select("id, scope, category_id, area_id, amount, created_at").order("created_at").then(check),
        sb.from("merchant_hints").select("id, pattern, title, body, category_id, area_id, confidence").then(check),
        allTransactions(),
      ]);
      return {
        accounts: (accounts.data ?? []).map(mapAccount),
        categories: (categories.data ?? []).map(mapCategory),
        areas: (areas.data ?? []).map(mapArea),
        rules: (rules.data ?? []).map(mapRule),
        batches: (batches.data ?? []).map(mapBatch),
        connections: (connections.data ?? []).map(mapConnection),
        recurring: Object.fromEntries(
          (recurring.data ?? []).map((r: Row) => [r.merchant as string, { status: r.status as RecurringDecision["status"], changedAt: r.updated_at as string }]),
        ),
        budgets: (budgets.data ?? []).map(mapBudget),
        hints: (hints.data ?? []).map(mapHint),
        transactions,
        memberName: (member.data?.display_name as string) ?? null,
      };
    },

    async updateTransaction(tx) {
      check(
        await sb
          .from("transactions")
          .update({ category_id: tx.categoryId, area_id: tx.areaId, categorised_by: tx.categorisedBy, note: tx.note })
          .eq("id", tx.id),
      );
    },

    async updateClassification(txs) {
      // One UPDATE per distinct (category, area, categorisedBy) instead of one per row.
      const groups = new Map<string, { patch: Row; ids: string[] }>();
      for (const t of txs) {
        const key = `${t.categoryId}|${t.areaId}|${t.categorisedBy}`;
        let g = groups.get(key);
        if (!g) groups.set(key, (g = { patch: { category_id: t.categoryId, area_id: t.areaId, categorised_by: t.categorisedBy }, ids: [] }));
        g.ids.push(t.id);
      }
      for (const { patch, ids } of groups.values()) {
        for (let i = 0; i < ids.length; i += 200) {
          check(await sb.from("transactions").update(patch).in("id", ids.slice(i, i + 200)));
        }
      }
    },

    async insertRule(rule) {
      check(
        await sb.from("category_rules").insert({
          id: rule.id,
          household_id: householdId,
          match_field: rule.matchField,
          match_type: rule.matchType,
          pattern: rule.pattern,
          category_id: rule.categoryId,
          area_id: rule.areaId,
          priority: rule.priority,
          source: rule.source === "seed" ? "user" : rule.source,
        }),
      );
    },

    async deleteRule(id) {
      check(await sb.from("category_rules").delete().eq("id", id));
    },

    async insertTransaction(t) {
      check(
        await sb.from("transactions").insert({
          id: t.id,
          household_id: householdId,
          account_id: t.accountId,
          booked_at: t.bookedAt,
          amount: toNumeric(t.amountCents),
          description_raw: t.descriptionRaw,
          merchant: t.merchant,
          category_id: t.categoryId,
          area_id: t.areaId,
          categorised_by: t.categorisedBy,
          hash: t.hash,
          note: t.note,
        }),
      );
    },

    async deleteTransaction(id) {
      check(await sb.from("transactions").delete().eq("id", id));
    },

    async insertImport(batch, txs, account) {
      check(
        await sb.from("import_batches").insert({
          id: batch.id,
          household_id: householdId,
          account_id: batch.accountId,
          source: "csv",
          file_name: batch.fileName,
          rows_total: batch.rowsTotal,
          rows_new: batch.rowsNew,
          rows_dup: batch.rowsDup,
          rows_error: batch.rowsError,
        }),
      );
      for (let i = 0; i < txs.length; i += 500) {
        const rows = txs.slice(i, i + 500).map((t) => ({
          id: t.id,
          household_id: householdId,
          account_id: t.accountId,
          booked_at: t.bookedAt,
          amount: toNumeric(t.amountCents),
          description_raw: t.descriptionRaw,
          merchant: t.merchant,
          category_id: t.categoryId,
          area_id: t.areaId,
          categorised_by: t.categorisedBy,
          hash: t.hash,
          import_batch_id: batch.id,
          note: t.note,
        }));
        // Another device may have imported the same rows meanwhile: skip them.
        check(await sb.from("transactions").upsert(rows, { onConflict: "account_id,hash", ignoreDuplicates: true }));
      }
      if (account) {
        check(
          await sb
            .from("accounts")
            .update({ balance: toNumeric(account.balanceCents), balance_at: account.balanceAt || null })
            .eq("id", account.id),
        );
      }
    },

    async upsertAccount(a) {
      check(
        await sb.from("accounts").upsert({
          id: a.id,
          household_id: householdId,
          name: a.name,
          bank_name: a.bankName || null,
          iban_last4: a.ibanLast4 || null,
          type: a.type,
          currency: "EUR",
        }),
      );
    },

    async renameAccount(id, name) {
      check(await sb.from("accounts").update({ name }).eq("id", id));
    },

    async setRecurring(charge, decision) {
      check(
        await sb.from("recurring").upsert(
          {
            household_id: householdId,
            merchant: charge.key,
            status: decision.status,
            interval: charge.interval,
            avg_amount: toNumeric(charge.avgCents),
            last_amount: toNumeric(charge.lastCents),
            next_expected: charge.nextExpected,
          },
          { onConflict: "household_id,merchant" },
        ),
      );
    },

    async upsertBudget(b) {
      check(
        await sb.from("budgets").upsert({
          id: b.id,
          household_id: householdId,
          scope: b.scope,
          category_id: b.scope === "category" ? b.categoryId : null,
          area_id: b.scope === "area" ? b.areaId : null,
          amount: toNumeric(b.amountCents),
          period: "month",
        }),
      );
    },

    async deleteBudget(id) {
      check(await sb.from("budgets").delete().eq("id", id));
    },

    async signOut() {
      await sb.auth.signOut();
    },
  };
}
