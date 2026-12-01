import { NextResponse, type NextRequest } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";

// Magic-link landing: exchange the PKCE code for a session, then the proxy
// sends the user on to 2FA.
export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get("code");
  if (code) {
    const supabase = await supabaseServer();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(new URL("/login/2fa", request.url));
  }
  return NextResponse.redirect(new URL("/login?erro=1", request.url));
}
