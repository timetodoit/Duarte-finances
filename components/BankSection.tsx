"use client";

import { useMemo, useState } from "react";
import { useFinance } from "@/lib/store/store";
import { listBanks, removeBankConnection, startBankAuth, syncBanks, type Aspsp } from "@/lib/supabase/bank";
import { formatShortDate } from "@/lib/format";
import { pt } from "@/lib/i18n/pt";
import { normalizeText } from "@/lib/import/normalize";
import { Button, Sheet, useToast } from "./ui";

const t = pt.banco;

function formatDateTime(iso: string) {
  return new Intl.DateTimeFormat("pt-PT", { timeZone: "Europe/Lisbon", dateStyle: "short", timeStyle: "short" }).format(new Date(iso));
}

/** Bank connections (Enable Banking): connect, renew, sync now. */
export function BankSection() {
  const store = useFinance();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [removing, setRemoving] = useState<string | null>(null);

  if (store.mode !== "supabase") return null;

  async function remove(id: string, bank: string) {
    if (!window.confirm(t.removeConfirm(bank))) return;
    setRemoving(id);
    try {
      await removeBankConnection(id);
      await store.reload();
      toast(t.removed);
    } catch (e) {
      toast(`${t.error}: ${(e as Error).message.slice(0, 120)}`);
    } finally {
      setRemoving(null);
    }
  }

  async function syncNow() {
    setSyncing(true);
    try {
      const r = await syncBanks();
      const failed = r.connections.find((c) => !c.ok);
      await store.reload();
      if (failed) toast(`${t.error}: ${failed.error?.slice(0, 120)}`);
      else toast(t.synced(r.connections.reduce((s, c) => s + (c.inserted ?? 0), 0)));
    } catch (e) {
      toast(`${t.error}: ${(e as Error).message.slice(0, 120)}`);
    } finally {
      setSyncing(false);
    }
  }

  return (
    <div className="space-y-2">
      {store.connections.map((c) => (
        <div key={c.id} className="rounded-2xl bg-surface p-3">
          <div className="flex items-center justify-between gap-2">
            <span className="font-medium">{c.aspspName}</span>
            <span
              className={`rounded-full px-2 text-xs leading-5 ${c.status === "active" ? "bg-accent-soft text-accent" : "bg-surface-2 text-warn"}`}
            >
              {t.status[c.status] ?? c.status}
            </span>
          </div>
          {store.accounts.some((a) => a.connectionId === c.id) && (
            <p className="mt-1 text-xs text-ink-2">
              {t.accountsIn(
                store.accounts
                  .filter((a) => a.connectionId === c.id)
                  .map((a) => a.name)
                  .join(", "),
              )}
            </p>
          )}
          <p className="mt-1 text-xs text-ink-2">{c.lastSyncedAt ? t.lastSync(formatDateTime(c.lastSyncedAt)) : t.neverSynced}</p>
          {c.validUntil && <p className="text-xs text-ink-2">{t.validUntil(formatShortDate(c.validUntil.slice(0, 10)))}</p>}
          {c.lastError && <p className="mt-1 text-xs break-words text-warn">{c.lastError.slice(0, 200)}</p>}
          <div className="mt-2 flex gap-4 text-sm">
            {(c.status === "expired" || c.status === "revoked") && (
              <button className="font-semibold text-accent" onClick={() => setOpen(true)}>
                {t.renew}
              </button>
            )}
            <button className="text-ink-2 disabled:opacity-50" disabled={removing === c.id} onClick={() => remove(c.id, c.aspspName)}>
              {t.remove}
            </button>
          </div>
        </div>
      ))}
      <div className="flex gap-2">
        <Button className="flex-1" onClick={() => setOpen(true)}>
          {t.connect}
        </Button>
        {store.connections.length > 0 && (
          <Button variant="secondary" className="flex-1" onClick={syncNow} disabled={syncing}>
            {syncing ? t.syncing : t.syncNow}
          </Button>
        )}
      </div>
      {open && <BankPicker onClose={() => setOpen(false)} />}
    </div>
  );
}

function BankPicker({ onClose }: { onClose: () => void }) {
  const [banks, setBanks] = useState<Aspsp[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState("santander");
  const [busy, setBusy] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  if (!banks && !loading && !error) {
    setLoading(true);
    listBanks().then(
      (b) => {
        setBanks(b);
        setLoading(false);
      },
      (e: Error) => {
        setError(e.message);
        setLoading(false);
      },
    );
  }

  const filtered = useMemo(() => {
    const n = normalizeText(q);
    return (banks ?? []).filter((b) => normalizeText(b.name).includes(n));
  }, [banks, q]);

  async function pick(name: string) {
    setBusy(name);
    setError(null);
    try {
      const { url } = await startBankAuth(name);
      window.location.assign(url);
    } catch (e) {
      setError((e as Error).message);
      setBusy(null);
    }
  }

  return (
    <Sheet open onClose={onClose} title={t.chooseBank}>
      <p className="text-sm text-ink-2">{t.intro}</p>
      <input className="field mt-3" placeholder={t.search} aria-label={t.search} value={q} onChange={(e) => setQ(e.target.value)} />
      {loading && <p className="mt-4 text-sm text-ink-2">{t.loadingBanks}</p>}
      {error && (
        <p role="alert" className="mt-4 text-sm break-words text-warn">
          {error}
        </p>
      )}
      <ul className="mt-3 divide-y divide-line rounded-2xl bg-surface px-3">
        {filtered.map((b) => (
          <li key={b.name}>
            <button className="flex w-full items-center gap-3 py-3 text-left disabled:opacity-50" disabled={busy !== null} onClick={() => pick(b.name)}>
              {b.logo ? (
                // eslint-disable-next-line @next/next/no-img-element -- remote bank logo
                <img src={b.logo} alt="" className="h-8 w-8 rounded-md bg-white object-contain" />
              ) : (
                <span className="grid h-8 w-8 place-items-center rounded-md bg-surface-2">🏦</span>
              )}
              <span className="flex-1 font-medium">{b.name}</span>
              {busy === b.name && <span className="text-xs text-ink-2">{t.redirecting}</span>}
            </button>
          </li>
        ))}
      </ul>
    </Sheet>
  );
}
