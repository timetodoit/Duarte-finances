"use client";

import { useEffect, useRef } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { pt } from "@/lib/i18n/pt";

// Email link landing. The link is sent with the implicit flow, so the
// session arrives in the URL fragment and works in any browser (the PKCE
// flow needed the same browser that asked for it). A ?code= link (PKCE)
// is still accepted.

function go(path: string) {
  window.location.replace(path);
}

export function CallbackHandler() {
  const done = useRef(false);

  useEffect(() => {
    if (done.current) return;
    done.current = true;
    (async () => {
      const sb = supabaseBrowser();
      const hash = new URLSearchParams(window.location.hash.slice(1));
      const query = new URLSearchParams(window.location.search);
      if (hash.get("error") || query.get("error")) return go("/login?erro=1");

      const access_token = hash.get("access_token");
      const refresh_token = hash.get("refresh_token");
      if (access_token && refresh_token) {
        const { error } = await sb.auth.setSession({ access_token, refresh_token });
        return go(error ? "/login?erro=1" : "/login/2fa");
      }

      const code = query.get("code");
      if (code) {
        const { error } = await sb.auth.exchangeCodeForSession(code);
        if (!error) return go("/login/2fa");
        return go(error.name === "AuthPKCECodeVerifierMissingError" ? "/login?erro=browser" : "/login?erro=1");
      }
      go("/login?erro=1");
    })();
  }, []);

  return <p className="text-ink-2">{pt.app.loading}</p>;
}
