"use client";

import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState } from "react";
import Link from "next/link";
import gsap from "gsap";
import { formatMoney } from "@/lib/format";
import type { Area, Category } from "@/lib/types";
import { pt } from "@/lib/i18n/pt";
import { brandLogo } from "@/lib/merchants/brands";

export function prefersReducedMotion() {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function Card({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <section className={`rounded-2xl bg-surface p-4 ${className}`}>{children}</section>;
}

export function SectionTitle({ children, action }: { children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="mb-2 flex items-baseline justify-between gap-2">
      <h2 className="text-sm font-semibold text-ink-2">{children}</h2>
      {action}
    </div>
  );
}

export function PageHeader({ title, back, action }: { title: string; back?: string; action?: React.ReactNode }) {
  return (
    <header className="flex items-center gap-2 px-4 pt-6 pb-3">
      {back && (
        <Link href={back} aria-label={pt.common.back} className="-ml-2 rounded-full p-2 text-ink-2 hover:bg-surface-2">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M15 18l-6-6 6-6" />
          </svg>
        </Link>
      )}
      <h1 className="flex-1 text-2xl font-semibold tracking-tight">{title}</h1>
      {action}
    </header>
  );
}

/** Money with sign conventions: income in green with "+", expenses in ink. */
export function Money({ cents, className = "", noCents }: { cents: number; className?: string; noCents?: boolean }) {
  return (
    <span className={`tabular whitespace-nowrap ${cents > 0 ? "text-pos" : ""} ${className}`}>
      {formatMoney(cents, { signed: cents > 0, noCents })}
    </span>
  );
}

/** Counts up to the value once on mount (GSAP), respecting reduced motion. */
export function AnimatedMoney({ cents, className = "" }: { cents: number; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const last = useRef(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (prefersReducedMotion()) {
      el.textContent = formatMoney(cents);
      last.current = cents;
      return;
    }
    const obj = { v: last.current };
    const tween = gsap.to(obj, {
      v: cents,
      duration: 0.7,
      ease: "power2.out",
      onUpdate: () => {
        el.textContent = formatMoney(Math.round(obj.v));
      },
    });
    last.current = cents;
    return () => {
      tween.kill();
    };
  }, [cents]);
  return (
    <span ref={ref} className={`tabular ${className}`}>
      {formatMoney(cents)}
    </span>
  );
}

export function CategoryIcon({ category, size = "md" }: { category?: Category | null; size?: "sm" | "md" }) {
  const dim = size === "sm" ? "h-7 w-7 text-sm" : "h-10 w-10 text-lg";
  return (
    <span
      aria-hidden
      className={`${dim} grid shrink-0 place-items-center rounded-full`}
      style={{ background: category ? `color-mix(in srgb, ${category.color} 16%, transparent)` : "var(--surface-2)" }}
    >
      {category?.icon ?? "❔"}
    </span>
  );
}

/** Brand logo (when the merchant is a known brand), else the category icon. */
export function MerchantIcon({ merchant, category, size = "md" }: { merchant: string; category?: Category | null; size?: "sm" | "md" }) {
  const logo = brandLogo(merchant);
  if (!logo) return <CategoryIcon category={category} size={size} />;
  const dim = size === "sm" ? "h-7 w-7" : "h-10 w-10";
  const img = size === "sm" ? "h-5 w-5" : "h-7 w-7";
  return (
    <span aria-hidden className={`${dim} grid shrink-0 place-items-center overflow-hidden rounded-full bg-white ring-1 ring-black/5`}>
      {/* eslint-disable-next-line @next/next/no-img-element -- tiny local PNG */}
      <img src={logo} alt="" className={`${img} object-contain`} loading="lazy" />
    </span>
  );
}

export function AreaChip({ area }: { area?: Area | null }) {
  if (!area) return null;
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-surface-2 px-2 py-0.5 text-xs text-ink-2">
      <span className="h-1.5 w-1.5 rounded-full" style={{ background: area.color }} aria-hidden />
      {area.name}
    </span>
  );
}

export function categoryLabel(cat: Category | null | undefined, byId: Map<string, Category>) {
  if (!cat) return pt.common.none;
  const parent = cat.parentId ? byId.get(cat.parentId) : null;
  return parent ? `${parent.name} › ${cat.name}` : cat.name;
}

/** Bottom sheet with a GSAP slide-up. */
export function Sheet({
  open,
  onClose,
  title,
  children,
  footer,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
}) {
  const panel = useRef<HTMLDivElement>(null);
  const backdrop = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    if (!open || prefersReducedMotion()) return;
    const tl = gsap.timeline();
    tl.fromTo(backdrop.current, { opacity: 0 }, { opacity: 1, duration: 0.2 });
    tl.fromTo(panel.current, { yPercent: 100 }, { yPercent: 0, duration: 0.32, ease: "power3.out" }, 0);
    return () => {
      tl.kill();
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center" role="dialog" aria-modal="true" aria-label={title}>
      <div ref={backdrop} className="absolute inset-0 bg-black/40" onClick={onClose} />
      <div ref={panel} className="relative flex max-h-[90dvh] w-full max-w-lg flex-col rounded-t-3xl bg-bg shadow-xl">
        <div className="flex items-center justify-between px-4 pt-3 pb-2">
          <h2 className="text-lg font-semibold">{title}</h2>
          <button onClick={onClose} className="rounded-full p-2 text-ink-2 hover:bg-surface-2" aria-label={pt.common.close}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
              <path d="M18 6L6 18M6 6l12 12" />
            </svg>
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-4 pb-4">{children}</div>
        {footer && <div className="pb-safe border-t border-line px-4 pt-3 pb-3">{footer}</div>}
      </div>
    </div>
  );
}

export function Button({
  children,
  variant = "primary",
  className = "",
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "secondary" | "ghost" | "danger" }) {
  const styles = {
    primary: "bg-accent text-white dark:text-black",
    secondary: "bg-surface-2 text-ink",
    ghost: "text-accent",
    danger: "bg-surface-2 text-red-600 dark:text-red-400",
  }[variant];
  return (
    <button
      {...props}
      className={`rounded-xl px-4 py-2.5 text-sm font-semibold transition active:scale-[0.98] disabled:opacity-50 ${styles} ${className}`}
    >
      {children}
    </button>
  );
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex rounded-xl bg-surface-2 p-1">
      {options.map((o) => (
        <button
          key={o.value}
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={`rounded-lg px-3 py-1.5 text-sm font-medium transition ${
            value === o.value ? "bg-surface font-semibold text-accent shadow-sm ring-1 ring-accent/40" : "text-ink-2"
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/* Toasts */

const ToastCtx = createContext<(msg: string) => void>(() => {});

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [msg, setMsg] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const show = useCallback((m: string) => {
    setMsg(m);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setMsg(null), 2800);
  }, []);
  return (
    <ToastCtx.Provider value={show}>
      {children}
      <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-24 z-[60] flex justify-center px-4">
        {msg && <div className="rounded-full bg-ink px-4 py-2 text-sm font-medium text-bg shadow-lg">{msg}</div>}
      </div>
    </ToastCtx.Provider>
  );
}

export function useToast() {
  return useContext(ToastCtx);
}

export function Loading() {
  return (
    <div className="space-y-3 px-4 pt-6" aria-busy="true" aria-label={pt.app.loading}>
      <div className="h-8 w-40 animate-pulse rounded-lg bg-surface-2" />
      <div className="h-28 animate-pulse rounded-2xl bg-surface-2" />
      <div className="h-48 animate-pulse rounded-2xl bg-surface-2" />
    </div>
  );
}
