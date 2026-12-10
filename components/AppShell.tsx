"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { FinanceProvider, useFinance } from "@/lib/store/store";
import { Loading, ToastProvider } from "./ui";
import { pt } from "@/lib/i18n/pt";

const icon = (d: string) => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d={d} />
  </svg>
);

const NAV = [
  { href: "/inicio", label: pt.nav.inicio, icon: icon("M3 11l9-7 9 7v9a1 1 0 01-1 1h-5v-6H9v6H4a1 1 0 01-1-1z") },
  { href: "/movimentos", label: pt.nav.movimentos, icon: icon("M4 6h16M4 12h16M4 18h10") },
  { href: "/resumo", label: pt.nav.resumo, icon: icon("M5 20V10M12 20V4M19 20v-7") },
  { href: "/orcamentos", label: pt.nav.orcamentos, icon: icon("M12 3a9 9 0 109 9h-9z M15 3.5A9 9 0 0120.5 9H15z") },
  { href: "/mais", label: pt.nav.mais, icon: icon("M5 12h.01M12 12h.01M19 12h.01") },
];

// Routes reached from "Mais" keep the Mais tab highlighted.
const MORE = ["/mais", "/investimentos", "/subscricoes", "/objetivos", "/relatorios", "/definicoes"];

function BottomNav() {
  const path = usePathname();
  return (
    <nav className="pb-safe fixed inset-x-0 bottom-0 z-40 border-t border-line bg-surface/90 backdrop-blur" aria-label="Principal">
      <ul className="mx-auto flex max-w-lg">
        {NAV.map((item) => {
          const active = item.href === "/mais" ? MORE.some((p) => path.startsWith(p)) : path.startsWith(item.href);
          return (
            <li key={item.href} className="flex-1">
              <Link
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={`flex flex-col items-center gap-0.5 py-2 text-[11px] font-medium ${active ? "text-accent" : "text-ink-2"}`}
              >
                {item.icon}
                {item.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

function Gate({ children }: { children: React.ReactNode }) {
  const { ready, loadError, syncError, dismissSyncError } = useFinance();
  if (loadError)
    return (
      <div role="alert" className="m-4 rounded-2xl bg-surface p-4">
        <p className="font-medium">{pt.app.loadError}</p>
        <p className="mt-1 text-xs break-words text-ink-2">{loadError}</p>
        <button className="mt-3 text-sm font-semibold text-accent" onClick={() => window.location.reload()}>
          {pt.app.retry}
        </button>
      </div>
    );
  if (!ready) return <Loading />;
  return (
    <>
      {syncError && (
        <div role="alert" className="sticky top-0 z-40 m-2 flex items-start gap-3 rounded-xl bg-ink p-3 text-sm text-bg">
          <span className="flex-1">{pt.app.syncError}</span>
          <button className="font-semibold" onClick={() => window.location.reload()}>
            {pt.app.retry}
          </button>
          <button aria-label={pt.common.close} onClick={dismissSyncError}>
            ✕
          </button>
        </div>
      )}
      {children}
    </>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <FinanceProvider>
      <ToastProvider>
        <div className="mx-auto min-h-dvh max-w-lg pb-24">
          <Gate>{children}</Gate>
        </div>
        <BottomNav />
      </ToastProvider>
    </FinanceProvider>
  );
}
