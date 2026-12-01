import { ComingSoon } from "@/components/ComingSoon";
import { pt } from "@/lib/i18n/pt";

export default function SubscricoesPage() {
  return <ComingSoon title={pt.mais.subscricoes} body={pt.placeholder.subscricoes} version="v2" back="/mais" />;
}
