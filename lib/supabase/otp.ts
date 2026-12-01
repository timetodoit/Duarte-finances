"use client";

import { createClient } from "@supabase/supabase-js";

/**
 * Client used only to send the sign-in email, with the implicit flow: the
 * link then carries the session itself and opens in any browser. The app's
 * main client (cookies, PKCE) stores the session on /auth/callback.
 */
export function supabaseOtpClient() {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { flowType: "implicit", persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}
