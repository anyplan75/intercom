"use client";

import { useMemo } from "react";
import { useSearchParams } from "next/navigation";
import { useIntercomSession } from "@/hooks/useIntercomSession";
import { JoinForm } from "./JoinForm";
import { IntercomRoom } from "./IntercomRoom";

export function IntercomApp() {
  const search = useSearchParams();
  const initialRoom = useMemo(() => (search.get("room") || "").trim().toUpperCase(), [search]);
  const session = useIntercomSession();

  if (!session.joined) {
    return (
      <JoinForm
        initialRoom={initialRoom}
        joining={session.joining}
        error={session.error}
        onJoin={(values) => {
          void session.join(values);
        }}
      />
    );
  }

  return <IntercomRoom session={session} />;
}
