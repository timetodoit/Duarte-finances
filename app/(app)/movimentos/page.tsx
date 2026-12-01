import { Suspense } from "react";
import { Loading } from "@/components/ui";
import { MovimentosView } from "./MovimentosView";

export default function MovimentosPage() {
  return (
    <Suspense fallback={<Loading />}>
      <MovimentosView />
    </Suspense>
  );
}
