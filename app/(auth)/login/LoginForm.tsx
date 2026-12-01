"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { supabaseBrowser, supabaseEnabled } from "@/lib/supabase/client";
import { pt } from "@/lib/i18n/pt";
import { Button } from "@/components/ui";

const t = pt.login;

export function LoginForm() {
  const params = useSearchParams();
  const [email, setEmail] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle");
  const [error, setError] = useState<string | null>(
    params.get("expirou") ? t.expired : params.get("erro") ? t.callbackError : null,
  );

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!supabaseEnabled) return;
    setState("sending");
    setError(null);
    const { error } = await supabaseBrowser().auth.signInWithOtp({
      email: email.trim().toLowerCase(),
      options: { emailRedirectTo: `${window.location.origin}/auth/callback` },
    });
    if (error) {
      setState("idle");
      setError(error.status === 403 || /autorizado|not allowed/i.test(error.message) ? t.notAllowed : t.error);
      return;
    }
    setState("sent");
  }

  return (
    <>
      <h1 className="text-3xl font-semibold tracking-tight">{pt.app.name}</h1>
      <p className="mt-2 text-ink-2">{t.intro}</p>
      {state === "sent" ? (
        <p role="status" className="mt-8 rounded-2xl bg-surface p-4">
          {t.sent(email)}
        </p>
      ) : (
        <form onSubmit={submit} className="mt-8 space-y-3">
          <label htmlFor="email" className="block text-sm font-medium">
            {t.email}
          </label>
          <input id="email" type="email" required autoComplete="email" className="field" value={email} onChange={(e) => setEmail(e.target.value)} />
          <Button type="submit" className="w-full" disabled={state === "sending"}>
            {state === "sending" ? t.sending : t.send}
          </Button>
        </form>
      )}
      {error && (
        <p role="alert" className="mt-4 text-sm text-warn">
          {error}
        </p>
      )}
    </>
  );
}
