import { Suspense } from "react";
import { CallbackHandler } from "./CallbackHandler";

export default function AuthCallbackPage() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-sm items-center px-6">
      <Suspense>
        <CallbackHandler />
      </Suspense>
    </main>
  );
}
