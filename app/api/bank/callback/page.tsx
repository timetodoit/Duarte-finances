import { Suspense } from "react";
import { BankCallback } from "./BankCallback";

export default function BankCallbackPage() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center px-6">
      <Suspense>
        <BankCallback />
      </Suspense>
    </main>
  );
}
