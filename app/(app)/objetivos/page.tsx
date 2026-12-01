import { ComingSoon } from "@/components/ComingSoon";
import { pt } from "@/lib/i18n/pt";

export default function ObjetivosPage() {
  return <ComingSoon title={pt.mais.objetivos} body={pt.placeholder.objetivos} version="v2" back="/mais" />;
}
