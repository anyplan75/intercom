"use client";

import { useMemo } from "react";
import { useSearchParams } from "next/navigation";
import { useIntercomSession } from "@/hooks/useIntercomSession";
import { JoinForm } from "./JoinForm";
import { IntercomRoom } from "./IntercomRoom";

export function IntercomApp() {
  const search = useSearchParams();
  const initialRoom = useMemo(() => (search.get("room") || "").trim().toUpperCase(), [search]);
  const initialOpsToken = useMemo(() => (search.get("ops") || "").trim(), [search]);
  const initialInviteSecret = useMemo(
    () => (search.get("k") || search.get("invite") || "").trim(),
    [search],
  );
  const session = useIntercomSession();

  if (!session.joined) {
    return (
      <JoinForm
        initialRoom={initialRoom}
        initialOpsToken={initialOpsToken || undefined}
        initialInviteSecret={initialInviteSecret || undefined}
        joining={session.joining}
        error={session.error}
        overlapRooms={session.overlapRooms}
        onJoin={(values) => {
          void session.join(values);
        }}
      />
    );
  }

  return <IntercomRoom session={session} />;
}
