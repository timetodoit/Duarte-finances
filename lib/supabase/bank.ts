"use client";

import { supabaseBrowser } from "./client";

// Calls the bank-sync Edge Function with the signed-in user's session.

export interface Aspsp {
  name: string;
  country: string;
  logo: string | null;
  maxConsentDays: number | null;
}

export async function invokeBank<T>(action: string, payload: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await supabaseBrowser().functions.invoke("bank-sync", { body: { action, ...payload } });
  if (error) {
    let message = error.message;
    const ctx = (error as { context?: Response }).context;
    if (ctx && typeof ctx.json === "function") {
      try {
        const body = await ctx.json();
        if (body?.error) message = body.error;
      } catch {
        // not JSON
      }
    }
    throw new Error(message);
  }
  return data as T;
}

export const listBanks = () => invokeBank<{ aspsps: Aspsp[] }>("aspsps").then((r) => r.aspsps);
export const startBankAuth = (aspsp: string) => invokeBank<{ url: string }>("start", { aspsp });
export const completeBankAuth = (code: string, state: string) =>
  invokeBank<{ accounts: number; fetched: number; inserted: number }>("complete", { code, state });
export const syncBanks = () =>
  invokeBank<{ connections: { id: string; ok: boolean; inserted?: number; error?: string }[] }>("sync");
export const removeBankConnection = (connectionId: string) => invokeBank<{ removed: string }>("remove", { connectionId });
