import { Suspense } from "react";
import { Loading } from "@/components/ui";
import { OrcamentosView } from "./OrcamentosView";

export default function OrcamentosPage() {
  return (
    <Suspense fallback={<Loading />}>
      <OrcamentosView />
    </Suspense>
  );
}
