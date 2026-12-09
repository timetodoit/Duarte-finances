"use client";

import { useEffect, useRef, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { pt } from "@/lib/i18n/pt";
import { Button } from "@/components/ui";

const t = pt.login;

type Step =
  | { kind: "loading" }
  | { kind: "enroll"; factorId: string; qr: string; secret: string }
  | { kind: "verify"; factorId: string }
  | { kind: "error"; message: string };

/** TOTP is mandatory (CLAUDE.md §5): enrol on first login, verify afterwards. */
export function MfaForm() {
  const [step, setStep] = useState<Step>({ kind: "loading" });
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [wrong, setWrong] = useState(false);
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    (async () => {
      const sb = supabaseBrowser();
      const { data, error } = await sb.auth.mfa.listFactors();
      if (error) return setStep({ kind: "error", message: error.message });
      const verified = data.totp.find((f) => f.status === "verified");
      if (verified) return setStep({ kind: "verify", factorId: verified.id });
      // Drop half-finished enrolments so a fresh QR can be issued.
      for (const f of data.all.filter((f) => f.status === "unverified")) await sb.auth.mfa.unenroll({ factorId: f.id });
      const enrolled = await sb.auth.mfa.enroll({ factorType: "totp", friendlyName: `Finanças ${new Date().toISOString().slice(0, 10)}` });
      if (enrolled.error) return setStep({ kind: "error", message: enrolled.error.message });
      setStep({ kind: "enroll", factorId: enrolled.data.id, qr: enrolled.data.totp.qr_code, secret: enrolled.data.totp.secret });
    })();
  }, []);

  async function verify(value: string) {
    if (step.kind !== "enroll" && step.kind !== "verify") return;
    setBusy(true);
    setWrong(false);
    const { error } = await supabaseBrowser().auth.mfa.challengeAndVerify({ factorId: step.factorId, code: value });
    setBusy(false);
    if (error) {
      setWrong(true);
      setCode("");
      return;
    }
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- full reload so the proxy sees the new aal2 cookies
    window.location.href = "/inicio";
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (code.length === 6) void verify(code);
  }

  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight">{t.mfaTitle}</h1>
      {step.kind === "loading" && <p className="mt-4 text-ink-2">{pt.app.loading}</p>}
      {step.kind === "error" && (
        <p role="alert" className="mt-4 text-sm text-warn">
          {step.message}
        </p>
      )}
      {step.kind === "enroll" && (
        <div className="mt-4 space-y-3">
          <p className="text-ink-2">{t.mfaEnrollIntro}</p>
          {/* eslint-disable-next-line @next/next/no-img-element -- data: URI SVG from Supabase */}
          <img src={step.qr} alt="QR" className="mx-auto h-48 w-48 rounded-xl bg-white p-2" />
          <p className="text-xs text-ink-2">
            {t.mfaSecret} <code className="break-all select-all">{step.secret}</code>
          </p>
        </div>
      )}
      {step.kind === "verify" && <p className="mt-4 text-ink-2">{t.mfaVerifyIntro}</p>}
      {(step.kind === "enroll" || step.kind === "verify") && (
        <form onSubmit={submit} className="mt-6 space-y-3">
          <label htmlFor="code" className="block text-sm font-medium">
            {t.mfaCode}
          </label>
          <input
            id="code"
            className="field tabular text-center text-2xl tracking-[0.4em]"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9]{6}"
            maxLength={6}
            required
            autoFocus
            value={code}
            disabled={busy}
            onChange={(e) => {
              const value = e.target.value.replace(/\D/g, "").slice(0, 6);
              setCode(value);
              // 6th digit (typed, pasted or autofilled by the password manager): confirm straight away.
              if (value.length === 6 && !busy) void verify(value);
            }}
          />
          <Button type="submit" className="w-full" disabled={busy || code.length !== 6}>
            {t.mfaConfirm}
          </Button>
          {wrong && (
            <p role="alert" className="text-sm text-warn">
              {t.mfaWrong}
            </p>
          )}
        </form>
      )}
    </>
  );
}
