"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useFinance, type ImportPreviewRow } from "@/lib/store/store";
import { decodeBytes, parseStatementCsv, type RowError } from "@/lib/import/csv";
import { formatShortDate } from "@/lib/format";
import { pt } from "@/lib/i18n/pt";
import { Button, Card, Money, PageHeader } from "@/components/ui";
import { accountLabel } from "@/components/transactions";

const t = pt.importar;

type Phase =
  | { kind: "pick" }
  | { kind: "preview"; fileName: string; encoding: string; delimiter: string; rows: ImportPreviewRow[]; errors: RowError[] }
  | { kind: "fatal"; fileName: string; message: string }
  | { kind: "done"; rowsNew: number; rowsDup: number; rowsError: number; categorised: number; errors: RowError[] };

export function ImportView() {
  const store = useFinance();
  // Cash is entered by hand, never imported.
  const accounts = store.accounts.filter((a) => a.type !== "cash");
  const [accountId, setAccountId] = useState(accounts[0]?.id ?? "");
  const [phase, setPhase] = useState<Phase>({ kind: "pick" });
  const [busy, setBusy] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  async function handleBytes(fileName: string, buf: ArrayBuffer) {
    setBusy(true);
    try {
      const { text, encoding } = decodeBytes(buf);
      const parsed = parseStatementCsv(text);
      if (parsed.headerLine === null) {
        setPhase({ kind: "fatal", fileName, message: t.errors.header_not_found });
        return;
      }
      const rows = await store.previewImport(accountId, parsed.rows);
      setPhase({
        kind: "preview",
        fileName,
        encoding: encoding === "utf-8" ? "UTF-8" : "Latin-1",
        delimiter: parsed.delimiter === "\t" ? "Tab" : parsed.delimiter,
        rows,
        errors: parsed.errors,
      });
    } finally {
      setBusy(false);
    }
  }

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (file) await handleBytes(file.name, await file.arrayBuffer());
    e.target.value = "";
  }

  async function useSample() {
    const res = await fetch("/exemplo-netbanco.csv");
    await handleBytes("exemplo-netbanco.csv", await res.arrayBuffer());
  }

  function confirm() {
    if (phase.kind !== "preview") return;
    const r = store.commitImport(accountId, phase.fileName, phase.rows, phase.errors.length);
    setPhase({ kind: "done", rowsNew: r.rowsNew, rowsDup: r.rowsDup, rowsError: r.rowsError, categorised: r.categorised, errors: phase.errors });
  }

  return (
    <>
      <PageHeader title={t.title} back="/movimentos" />
      <div className="space-y-4 px-4">
        {accounts.length === 0 ? (
          <Card>
            <p className="text-sm">{t.noAccounts}</p>
            <Link href="/definicoes" className="mt-3 inline-block text-sm font-semibold text-accent">
              {t.goToSettings} →
            </Link>
          </Card>
        ) : phase.kind === "pick" || phase.kind === "fatal" ? (
          <Card className="space-y-4">
            <p className="text-sm text-ink-2">{t.intro}</p>
            <div>
              <label htmlFor="imp-account" className="mb-1.5 block text-sm font-medium">
                {t.account}
              </label>
              <select id="imp-account" className="field" value={accountId} onChange={(e) => setAccountId(e.target.value)}>
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {accountLabel(a)}
                  </option>
                ))}
              </select>
            </div>
            <input ref={fileInput} type="file" accept=".csv,text/csv,text/plain" className="hidden" onChange={onFile} />
            <Button className="w-full" disabled={busy} onClick={() => fileInput.current?.click()}>
              {busy ? pt.app.loading : t.choose}
            </Button>
            {store.mode === "mock" && (
              <button className="w-full text-center text-sm font-medium text-accent" onClick={useSample} disabled={busy}>
                {t.sample}
              </button>
            )}
            {phase.kind === "fatal" && (
              <p role="alert" className="rounded-xl bg-surface-2 p-3 text-sm">
                <strong>{phase.fileName}</strong>: {phase.message}
              </p>
            )}
          </Card>
        ) : null}

        {phase.kind === "preview" && <Preview phase={phase} onCancel={() => setPhase({ kind: "pick" })} onConfirm={confirm} />}

        {phase.kind === "done" && (
          <>
            <Card>
              <h2 className="text-lg font-semibold">✓ {t.done}</h2>
              <dl className="mt-4 grid grid-cols-3 gap-2 text-center">
                <Stat label={t.summaryNew} value={phase.rowsNew} />
                <Stat label={t.summaryDup} value={phase.rowsDup} />
                <Stat label={t.summaryErr} value={phase.rowsError} />
              </dl>
              {phase.rowsNew > 0 && <p className="mt-4 text-sm text-ink-2">{t.categorised(phase.categorised, phase.rowsNew)}</p>}
            </Card>
            <ErrorList errors={phase.errors} />
            <div className="flex gap-2">
              <Button variant="secondary" className="flex-1" onClick={() => setPhase({ kind: "pick" })}>
                {t.another}
              </Button>
              <Link href="/movimentos" className="flex-1 rounded-xl bg-accent px-4 py-2.5 text-center text-sm font-semibold text-white dark:text-black">
                {t.seeMovements}
              </Link>
            </div>
          </>
        )}
      </div>
    </>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-xl bg-surface-2 py-3">
      <dd className="tabular text-2xl font-semibold">{value}</dd>
      <dt className="text-xs text-ink-2">{label}</dt>
    </div>
  );
}

function ErrorList({ errors }: { errors: RowError[] }) {
  if (errors.length === 0) return null;
  return (
    <Card>
      <h3 className="mb-2 text-sm font-semibold">{t.errorsTitle}</h3>
      <ul className="space-y-2 text-sm">
        {errors.map((e) => (
          <li key={e.line}>
            <span className="font-medium">{t.line(e.line)}</span> · {t.errors[e.message] ?? e.message}
            <div className="truncate font-mono text-xs text-ink-2">{e.raw}</div>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function Preview({
  phase,
  onCancel,
  onConfirm,
}: {
  phase: Extract<Phase, { kind: "preview" }>;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const nNew = phase.rows.filter((r) => !r.isDuplicate).length;
  const nDup = phase.rows.length - nNew;
  return (
    <>
      <Card>
        <h2 className="font-semibold">{phase.fileName}</h2>
        <p className="mt-0.5 text-xs text-ink-2">{t.detected(phase.encoding, phase.delimiter)}</p>
        <div className="mt-3 flex flex-wrap gap-2 text-sm">
          <span className="rounded-full bg-accent-soft px-3 py-1 font-medium text-accent">{t.willBeNew(nNew)}</span>
          <span className="rounded-full bg-surface-2 px-3 py-1">{t.willBeDup(nDup)}</span>
          {phase.errors.length > 0 && <span className="rounded-full bg-surface-2 px-3 py-1 text-warn">{t.withErrors(phase.errors.length)}</span>}
        </div>
      </Card>

      <Card className="px-3 py-1">
        <ul className="divide-y divide-line">
          {phase.rows.map((r) => (
            <li key={r.line} className={`flex items-center gap-3 py-2.5 ${r.isDuplicate ? "opacity-50" : ""}`}>
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-medium">{r.descriptionRaw}</div>
                <div className="text-xs text-ink-2">
                  {formatShortDate(r.bookedAt)} · {r.isDuplicate ? t.status.dup : t.status.new}
                </div>
              </div>
              <Money cents={r.amountCents} className="text-sm font-medium" />
            </li>
          ))}
        </ul>
      </Card>

      <ErrorList errors={phase.errors} />

      <div className="flex gap-2">
        <Button variant="secondary" className="flex-1" onClick={onCancel}>
          {pt.common.cancel}
        </Button>
        <Button className="flex-1" onClick={onConfirm} disabled={phase.rows.length === 0}>
          {t.confirm} {nNew > 0 ? `(${nNew})` : ""}
        </Button>
      </div>
    </>
  );
}
