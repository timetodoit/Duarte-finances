"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { supabaseBrowser, supabaseEnabled } from "@/lib/supabase/client";
import { supabaseOtpClient } from "@/lib/supabase/otp";
import { pt } from "@/lib/i18n/pt";
import { Button } from "@/components/ui";

const t = pt.login;

// Sign-in by email. The link works in any browser (implicit flow, see
// lib/supabase/otp.ts). The 6-digit code field works once the email
// template shows {{ .Token }} (needs custom SMTP on Supabase).

export function LoginForm() {
  const params = useSearchParams();
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "sent" | "verifying">("idle");
  const [error, setError] = useState<string | null>(
    params.get("expirou") ? t.expired : params.get("erro") === "browser" ? t.otherBrowser : params.get("erro") ? t.callbackError : null,
  );

  async function send(e?: React.FormEvent) {
    e?.preventDefault();
    if (!supabaseEnabled) return;
    setState("sending");
    setError(null);
    const { error } = await supabaseOtpClient().auth.signInWithOtp({
      email: email.trim().toLowerCase(),
      options: { emailRedirectTo: `${window.location.origin}/auth/callback` },
    });
    if (error) {
      setState("idle");
      setError(
        error.status === 429 ? t.rateLimited : error.status === 403 || /autorizado|not allowed/i.test(error.message) ? t.notAllowed : t.error,
      );
      return;
    }
    setState("sent");
  }

  async function verify(e: React.FormEvent) {
    e.preventDefault();
    setState("verifying");
    setError(null);
    const { error } = await supabaseBrowser().auth.verifyOtp({ email: email.trim().toLowerCase(), token: code.trim(), type: "email" });
    if (error) {
      setState("sent");
      setCode("");
      setError(error.status === 429 ? t.rateLimited : t.otpWrong);
      return;
    }
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- full reload so the proxy sees the new session cookies
    window.location.href = "/login/2fa";
  }

  return (
    <>
      <h1 className="text-3xl font-semibold tracking-tight">{pt.app.name}</h1>
      <p className="mt-2 text-ink-2">{state === "sent" || state === "verifying" ? t.sent(email) : t.intro}</p>
      {state === "sent" || state === "verifying" ? (
        <form onSubmit={verify} className="mt-8 space-y-3">
          <label htmlFor="otp" className="block text-sm font-medium">
            {t.otpCode}
          </label>
          <input
            id="otp"
            className="field tabular text-center text-2xl tracking-[0.3em]"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9]{6,10}"
            maxLength={10}
            required
            autoFocus
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
          />
          <Button type="submit" className="w-full" disabled={state === "verifying" || code.length < 6}>
            {t.otpConfirm}
          </Button>
          <div className="flex justify-between text-sm">
            <button type="button" className="font-medium text-accent" onClick={() => send()}>
              {t.otpResend}
            </button>
            <button
              type="button"
              className="text-ink-2"
              onClick={() => {
                setState("idle");
                setCode("");
              }}
            >
              {t.otpOtherEmail}
            </button>
          </div>
        </form>
      ) : (
        <form onSubmit={send} className="mt-8 space-y-3">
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
