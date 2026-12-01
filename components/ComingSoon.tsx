import { PageHeader } from "./ui";
import { pt } from "@/lib/i18n/pt";

export function ComingSoon({ title, body, version, back }: { title: string; body: string; version: string; back?: string }) {
  return (
    <>
      <PageHeader title={title} back={back} />
      <div className="px-4">
        <div className="rounded-2xl border border-dashed border-line p-6 text-center">
          <span className="rounded-full bg-surface-2 px-3 py-1 text-xs font-medium text-ink-2">{pt.common.version(version)}</span>
          <p className="mt-3 text-ink-2">{body}</p>
        </div>
      </div>
    </>
  );
}
