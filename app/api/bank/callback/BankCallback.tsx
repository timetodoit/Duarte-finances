"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { completeBankAuth } from "@/lib/supabase/bank";
import { pt } from "@/lib/i18n/pt";

const t = pt.banco;

// The bank sends the user back here (Enable Banking redirect URL) with
// ?code=…&state=…; the Edge Function exchanges it and runs the first sync.
export function BankCallback() {
  const params = useSearchParams();
  const started = useRef(false);
  const code = params.get("code");
  const st = params.get("state");
  const bankError = params.get("error");
  const [state, setState] = useState<{ kind: "working" } | { kind: "done"; text: string } | { kind: "error"; text: string }>(() =>
    bankError || !code || !st ? { kind: "error", text: bankError ? `${t.cancelled} (${bankError})` : t.failed } : { kind: "working" },
  );

  useEffect(() => {
    if (started.current || !code || !st || bankError) return;
    started.current = true;
    completeBankAuth(code, st).then(
      (r) => setState({ kind: "done", text: t.done(r.accounts, r.inserted) }),
      (e: Error) => setState({ kind: "error", text: `${t.failed} ${e.message}` }),
    );
  }, [code, st, bankError]);

  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight">{t.connect}</h1>
      {state.kind === "working" && (
        <div className="mt-4" aria-busy="true">
          <p>{t.completing}</p>
          <p className="mt-1 text-sm text-ink-2">{t.completingHint}</p>
        </div>
      )}
      {state.kind === "done" && <p className="mt-4 rounded-2xl bg-surface p-4">✓ {state.text}</p>}
      {state.kind === "error" && (
        <p role="alert" className="mt-4 rounded-2xl bg-surface p-4 text-sm break-words text-warn">
          {state.text}
        </p>
      )}
      {state.kind !== "working" && (
        <Link
          href={state.kind === "done" ? "/movimentos" : "/definicoes"}
          className="mt-6 block rounded-xl bg-accent px-4 py-2.5 text-center text-sm font-semibold text-white dark:text-black"
        >
          {state.kind === "done" ? t.goHome : t.back}
        </Link>
      )}
    </>
  );
}
