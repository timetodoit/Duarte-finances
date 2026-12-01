"use client";

import { useState } from "react";
import { Bar, BarChart, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis, CartesianGrid } from "recharts";
import type { MonthTotals } from "@/lib/summary";
import { formatMoney, formatMonth, type MonthKey } from "@/lib/format";
import { pt } from "@/lib/i18n/pt";

// Single series (spending per month): one hue, selected month at full
// strength, the others muted. Hover tooltip per bar; table view for a11y.

export function SpendTrendChart({
  data,
  selected,
  onSelect,
}: {
  data: MonthTotals[];
  selected: MonthKey;
  onSelect: (m: MonthKey) => void;
}) {
  const [showTable, setShowTable] = useState(false);
  const rows = data.map((d) => ({ month: d.month, label: formatMonth(d.month, "short").replace(".", ""), value: d.spentCents / 100 }));

  return (
    <div>
      <div className="h-40" role="img" aria-label={pt.resumo.trend}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={rows} margin={{ top: 8, right: 0, bottom: 0, left: 0 }} barCategoryGap="22%">
            <CartesianGrid vertical={false} stroke="var(--line)" strokeWidth={1} />
            <XAxis dataKey="label" tickLine={false} axisLine={{ stroke: "var(--bar-muted)" }} tick={{ fill: "var(--ink-2)", fontSize: 11 }} />
            <YAxis
              width={44}
              tickLine={false}
              axisLine={false}
              tick={{ fill: "var(--ink-2)", fontSize: 11 }}
              tickFormatter={(v: number) => (v >= 1000 ? `${(v / 1000).toLocaleString("pt-PT", { maximumFractionDigits: 1 })} mil` : String(v))}
            />
            <Tooltip
              cursor={{ fill: "var(--surface-2)" }}
              content={({ active, payload }) => {
                if (!active || !payload?.length) return null;
                const p = payload[0].payload as (typeof rows)[number];
                return (
                  <div className="rounded-lg border border-line bg-surface px-3 py-2 text-xs shadow-md">
                    <div className="text-ink-2">{formatMonth(p.month)}</div>
                    <div className="tabular font-semibold">{formatMoney(Math.round(p.value * 100))}</div>
                  </div>
                );
              }}
            />
            <Bar dataKey="value" radius={[4, 4, 0, 0]} onClick={(d) => onSelect((d.payload as (typeof rows)[number]).month)} className="cursor-pointer">
              {rows.map((r) => (
                <Cell key={r.month} fill={r.month === selected ? "var(--bar)" : "var(--bar-muted)"} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
      <button className="mt-1 text-xs font-medium text-accent" onClick={() => setShowTable((s) => !s)} aria-expanded={showTable}>
        {pt.resumo.trendTable}
      </button>
      {showTable && (
        <table className="tabular mt-2 w-full text-sm">
          <thead>
            <tr className="text-left text-xs text-ink-2">
              <th className="py-1 font-medium">{pt.resumo.month}</th>
              <th className="py-1 text-right font-medium">{pt.resumo.spent}</th>
              <th className="py-1 text-right font-medium">{pt.resumo.received}</th>
            </tr>
          </thead>
          <tbody>
            {data.map((d) => (
              <tr key={d.month} className="border-t border-line">
                <td className="py-1">{formatMonth(d.month)}</td>
                <td className="py-1 text-right">{formatMoney(d.spentCents)}</td>
                <td className="py-1 text-right">{formatMoney(d.incomeCents)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
