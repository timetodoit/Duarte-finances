import Link from "next/link";
import { PageHeader } from "@/components/ui";
import { pt } from "@/lib/i18n/pt";

const ITEMS = [
  { href: "/investimentos", label: pt.mais.investimentos, icon: "📈", version: null },
  { href: "/subscricoes", label: pt.mais.subscricoes, icon: "🔁", version: null },
  { href: "/objetivos", label: pt.mais.objetivos, icon: "🎯", version: "v2" },
  { href: "/relatorios", label: pt.mais.relatorios, icon: "📰", version: "v3" },
  { href: "/definicoes", label: pt.mais.definicoes, icon: "⚙️", version: null },
];

export default function MaisPage() {
  return (
    <>
      <PageHeader title={pt.mais.title} />
      <ul className="mx-4 divide-y divide-line rounded-2xl bg-surface px-3">
        {ITEMS.map((i) => (
          <li key={i.href}>
            <Link href={i.href} className="flex items-center gap-3 py-3.5">
              <span className="text-xl" aria-hidden>
                {i.icon}
              </span>
              <span className="flex-1 font-medium">{i.label}</span>
              {i.version && <span className="rounded-full bg-surface-2 px-2 text-xs leading-5 text-ink-2">{i.version}</span>}
              <span className="text-ink-2" aria-hidden>
                ›
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}
