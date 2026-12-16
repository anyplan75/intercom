import { Suspense } from "react";
import { IntercomApp } from "@/components/IntercomApp";

export default function HomePage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-dvh items-center justify-center text-sm text-ink-muted">
          스마트인터컴 불러오는 중…
        </div>
      }
    >
      <IntercomApp />
    </Suspense>
  );
}
