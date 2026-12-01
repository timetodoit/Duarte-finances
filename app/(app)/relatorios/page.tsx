import { ComingSoon } from "@/components/ComingSoon";
import { pt } from "@/lib/i18n/pt";

export default function RelatoriosPage() {
  return <ComingSoon title={pt.mais.relatorios} body={pt.placeholder.relatorios} version="v3" back="/mais" />;
}
