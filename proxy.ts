import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";

// Auth gate (CLAUDE.md §5): signed-in + 2FA (aal2) for every app route,
// session cookies refreshed here, logout after 30 days without use unless
// "Manter sessão iniciada" was ticked at login.

const PUBLIC_PATHS = ["/login", "/auth/"];
const MFA_PATH = "/login/2fa";
const LAST_SEEN = "fin_last_seen";
const KEEP = "fin_keep"; // "Manter sessão iniciada" (lib/session.ts)
const MAX_IDLE_MS = 30 * 24 * 60 * 60 * 1000;
const LONG_COOKIE_S = 60 * 60 * 24 * 400; // browsers' maximum

/**
 * Re-issue the session cookies from the server with a long lifetime. Safari
 * caps cookies written by JavaScript (the Supabase browser client) at 7 days;
 * cookies set in an HTTP response keep their max-age. Skips cookies this
 * response already sets (a refresh just happened).
 */
function extendSessionCookies(request: NextRequest, response: NextResponse) {
  for (const c of request.cookies.getAll()) {
    const isSession = c.name.startsWith("sb-") && c.name.includes("-auth-token");
    if ((!isSession && c.name !== KEEP) || response.cookies.get(c.name)) continue;
    response.cookies.set(c.name, c.value, { path: "/", sameSite: "lax", secure: true, maxAge: LONG_COOKIE_S });
  }
}

export async function proxy(request: NextRequest) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return NextResponse.next(); // prototype mode: local test data

  let response = NextResponse.next({ request });
  const supabase = createServerClient(url, key, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (list) => {
        list.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        list.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });

  const path = request.nextUrl.pathname;
  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims;

  const redirect = (to: string) => {
    const r = NextResponse.redirect(new URL(to, request.url));
    response.cookies.getAll().forEach((c) => r.cookies.set(c));
    return r;
  };

  if (claims) {
    const lastSeen = Number(request.cookies.get(LAST_SEEN)?.value ?? Date.now());
    const keep = request.cookies.get(KEEP)?.value === "1";
    if (!keep && Date.now() - lastSeen > MAX_IDLE_MS) {
      await supabase.auth.signOut();
      const r = redirect("/login?expirou=1");
      r.cookies.delete(LAST_SEEN);
      return r;
    }
    response.cookies.set(LAST_SEEN, String(Date.now()), { httpOnly: true, secure: true, sameSite: "lax", maxAge: 60 * 60 * 24 * 60, path: "/" });
    if (keep) extendSessionCookies(request, response);
  }

  const isPublic = PUBLIC_PATHS.some((p) => path.startsWith(p));
  if (!claims) return isPublic ? response : redirect("/login");

  const aal2 = claims.aal === "aal2";
  if (!aal2 && path !== MFA_PATH && !path.startsWith("/auth/")) return redirect(MFA_PATH);
  if (aal2 && path.startsWith("/login")) return redirect("/inicio");
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|manifest.webmanifest|sw.js|.*\\.(?:png|svg|ico|csv|webp)$).*)"],
};
