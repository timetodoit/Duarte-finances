// "Manter sessão iniciada": when set, the proxy skips the 30-day idle logout.
export const KEEP_COOKIE = "fin_keep";

export function setKeepSignedIn(keep: boolean) {
  const secure = location.protocol === "https:" ? "; secure" : "";
  document.cookie = keep
    ? `${KEEP_COOKIE}=1; path=/; max-age=${60 * 60 * 24 * 400}; samesite=lax${secure}`
    : `${KEEP_COOKIE}=; path=/; max-age=0; samesite=lax${secure}`;
}
