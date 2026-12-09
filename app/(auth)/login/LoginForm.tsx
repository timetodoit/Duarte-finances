"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { supabaseBrowser, supabaseEnabled } from "@/lib/supabase/client";
import { supabaseOtpClient } from "@/lib/supabase/otp";
import { setKeepSignedIn } from "@/lib/session";
import { pt } from "@/lib/i18n/pt";
import { Button } from "@/components/ui";

const t = pt.login;
const EMAIL_KEY = "fin_email";

// Main path: email + password, then the authenticator code on /login/2fa —
// everything stays in this browser. The email link is only a fallback.

export function LoginForm() {
  const params = useSearchParams();
  const [mode, setMode] = useState<"password" | "link">("password");
  const [email, setEmail] = useState(""); // the browser's password manager fills it
  const [password, setPassword] = useState("");
  const [keep, setKeep] = useState(true);
  const [state, setState] = useState<"idle" | "busy" | "sent">("idle");
  const [error, setError] = useState<string | null>(
    params.get("expirou") ? t.expired : params.get("erro") === "browser" ? t.otherBrowser : params.get("erro") ? t.callbackError : null,
  );

  // Single household: remember the email on this device so only the password is needed.
  useEffect(() => {
    try {
      const saved = localStorage.getItem(EMAIL_KEY);
      // eslint-disable-next-line react-hooks/set-state-in-effect -- read once from device storage after mount
      if (saved) setEmail((e) => e || saved);
    } catch {
      // storage blocked: type it
    }
  }, []);

  function remember() {
    setKeepSignedIn(keep);
    try {
      localStorage.setItem(EMAIL_KEY, email.trim().toLowerCase());
    } catch {
      // storage blocked: nothing to remember
    }
  }

  async function signInWithPassword(e: React.FormEvent) {
    e.preventDefault();
    if (!supabaseEnabled) return;
    setState("busy");
    setError(null);
    const { error } = await supabaseBrowser().auth.signInWithPassword({ email: email.trim().toLowerCase(), password });
    if (error) {
      setState("idle");
      setError(error.status === 429 ? t.rateLimited : t.wrongPassword);
      return;
    }
    remember();
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- full reload so the proxy sees the new session cookies
    window.location.href = "/login/2fa";
  }

  async function sendLink(e: React.FormEvent) {
    e.preventDefault();
    if (!supabaseEnabled) return;
    setState("busy");
    setError(null);
    const { error } = await supabaseOtpClient().auth.signInWithOtp({
      email: email.trim().toLowerCase(),
      options: { emailRedirectTo: `${window.location.origin}/auth/callback`, shouldCreateUser: false },
    });
    if (error) {
      setState("idle");
      setError(error.status === 429 ? t.rateLimited : error.status === 403 || /autorizado|not allowed|signups/i.test(error.message) ? t.notAllowed : t.error);
      return;
    }
    remember();
    setState("sent");
  }

  return (
    <>
      <h1 className="text-3xl font-semibold tracking-tight">{pt.app.name}</h1>
      <p className="mt-2 text-ink-2">{mode === "password" ? t.intro : state === "sent" ? t.sent(email) : t.linkIntro}</p>

      {state !== "sent" && (
        <form onSubmit={mode === "password" ? signInWithPassword : sendLink} className="mt-8 space-y-3">
          <div>
            <label htmlFor="email" className="mb-1.5 block text-sm font-medium">
              {t.email}
            </label>
            <input id="email" type="email" required autoComplete="username" className="field" value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          {mode === "password" && (
            <div>
              <label htmlFor="password" className="mb-1.5 block text-sm font-medium">
                {t.password}
              </label>
              <input
                id="password"
                type="password"
                required
                autoComplete="current-password"
                autoFocus={!!email}
                className="field"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>
          )}
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" className="h-4 w-4 accent-[var(--accent)]" checked={keep} onChange={(e) => setKeep(e.target.checked)} />
            {t.keepSignedIn}
          </label>
          <Button type="submit" className="w-full" disabled={state === "busy"}>
            {state === "busy" ? (mode === "password" ? t.signingIn : t.sending) : mode === "password" ? t.signIn : t.send}
          </Button>
        </form>
      )}

      {error && (
        <p role="alert" className="mt-4 text-sm text-warn">
          {error}
        </p>
      )}

      <button
        type="button"
        className="mt-8 text-left text-sm text-ink-2 underline-offset-2 hover:underline"
        onClick={() => {
          setMode(mode === "password" ? "link" : "password");
          setState("idle");
          setError(null);
        }}
      >
        {mode === "password" ? t.useEmailLink : t.usePassword}
      </button>
    </>
  );
}
