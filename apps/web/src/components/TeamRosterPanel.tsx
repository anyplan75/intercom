"use client";

/**
 * Copyright (c) 2026 Anyplan. All Rights Reserved.
 * 팀 구성 — 총괄은 전원, 감독은 자기 분야 팀원.
 */
import { useCallback, useEffect, useState } from "react";
import {
  PERFORMANCE_DEPT_BY_SLOT,
  type IntercomRole,
  type RosterMemberPublic,
} from "@intercom/types";
import { digitsPhone } from "@/lib/loginAccount";
import { rosterUrl } from "@/lib/signalingUrl";

const SLOTS = [1, 2, 3, 4] as const;

export function TeamRosterPanel({
  serverUrl,
  loginToken,
  joinToken,
  role,
}: {
  serverUrl: string;
  loginToken: string;
  joinToken: string;
  role: IntercomRole;
}) {
  const canCompose = role === "lead" || role === "mid" || role === "team";
  const [members, setMembers] = useState<RosterMemberPublic[]>([]);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [memberRole, setMemberRole] = useState<"mid" | "crew">(
    role === "lead" ? "mid" : "crew",
  );
  const [deptSlot, setDeptSlot] = useState(1);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const headers = {
    "Content-Type": "application/json",
    "x-login-token": loginToken,
    "x-join-token": joinToken,
  };

  const load = useCallback(async () => {
    if (!canCompose || !serverUrl || !loginToken || !joinToken) return;
    const res = await fetch(rosterUrl(serverUrl), { headers, signal: AbortSignal.timeout(10000) });
    const body = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      members?: RosterMemberPublic[];
      message?: string;
    };
    if (!res.ok) {
      setNote(body.message || "팀 구성을 불러오지 못했습니다");
      return;
    }
    setMembers(body.members || []);
    setNote(null);
  }, [canCompose, serverUrl, loginToken, joinToken]);

  useEffect(() => {
    void load();
  }, [load]);

  if (!canCompose) return null;

  const save = async () => {
    setBusy(true);
    setNote(null);
    try {
      const res = await fetch(rosterUrl(serverUrl), {
        method: "POST",
        headers,
        body: JSON.stringify({
          name: name.trim(),
          phone: digitsPhone(phone),
          password: password.trim() || undefined,
          role: role === "lead" ? memberRole : "crew",
          deptSlot,
        }),
        signal: AbortSignal.timeout(10000),
      });
      const body = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        members?: RosterMemberPublic[];
        message?: string;
      };
      if (!res.ok) throw new Error(body.message || "구성원을 저장하지 못했습니다");
      setMembers(body.members || []);
      setName("");
      setPhone("");
      setPassword("");
    } catch (e) {
      setNote(e instanceof Error ? e.message : "구성원을 저장하지 못했습니다");
    } finally {
      setBusy(false);
    }
  };

  const remove = async (id: string) => {
    setBusy(true);
    try {
      const res = await fetch(`${rosterUrl(serverUrl)}/remove`, {
        method: "POST",
        headers,
        body: JSON.stringify({ id }),
        signal: AbortSignal.timeout(10000),
      });
      const body = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        members?: RosterMemberPublic[];
        message?: string;
      };
      if (!res.ok) throw new Error(body.message || "구성원을 빼지 못했습니다");
      setMembers(body.members || []);
    } catch (e) {
      setNote(e instanceof Error ? e.message : "구성원을 빼지 못했습니다");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="rounded-2xl border border-ink-line bg-ink-panel/80 p-3">
      <h2 className="mb-2 text-sm font-medium">팀 구성</h2>
      <p className="mb-2 text-[11px] text-ink-muted">
        {role === "lead"
          ? "총괄은 감독과 팀원 전원을 미리 넣을 수 있습니다."
          : "감독은 자기 분야 팀원만 넣을 수 있습니다."}{" "}
        새 사람은 이름·전화번호·처음 비밀번호가 필요합니다.
      </p>
      <div className="space-y-2">
        <input
          className="w-full rounded-xl border border-ink-line bg-ink-bg px-3 py-2 text-sm"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="이름"
        />
        <input
          className="w-full rounded-xl border border-ink-line bg-ink-bg px-3 py-2 text-sm"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          placeholder="전화번호"
          inputMode="tel"
        />
        <input
          className="w-full rounded-xl border border-ink-line bg-ink-bg px-3 py-2 text-sm"
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="처음 비밀번호 (4자 이상)"
        />
        {role === "lead" ? (
          <div className="flex gap-2">
            <select
              className="flex-1 rounded-xl border border-ink-line bg-ink-bg px-3 py-2 text-sm"
              value={memberRole}
              onChange={(e) => setMemberRole(e.target.value === "crew" ? "crew" : "mid")}
            >
              <option value="mid">감독</option>
              <option value="crew">팀원</option>
            </select>
            <select
              className="flex-1 rounded-xl border border-ink-line bg-ink-bg px-3 py-2 text-sm"
              value={deptSlot}
              onChange={(e) => setDeptSlot(Number(e.target.value))}
            >
              {SLOTS.map((slot) => (
                <option key={slot} value={slot}>
                  {PERFORMANCE_DEPT_BY_SLOT[slot].label.replace("감독", "")}
                </option>
              ))}
            </select>
          </div>
        ) : null}
        <button
          type="button"
          disabled={busy || !name.trim() || digitsPhone(phone).length < 10}
          onClick={() => void save()}
          className="w-full rounded-xl bg-ink-accent px-3 py-2 text-sm font-semibold text-white disabled:opacity-50"
        >
          구성에 넣기
        </button>
      </div>
      <ul className="mt-3 space-y-1.5">
        {members.map((m) => (
          <li
            key={m.id}
            className="flex items-center justify-between rounded-xl border border-ink-line bg-ink-bg px-3 py-2 text-sm"
          >
            <span>
              {m.name} · {m.role === "mid" ? PERFORMANCE_DEPT_BY_SLOT[m.deptSlot as 1 | 2 | 3 | 4]?.label : "팀원"} ·{" "}
              {m.phone}
            </span>
            <button
              type="button"
              className="text-xs text-rose-200"
              disabled={busy}
              onClick={() => void remove(m.id)}
            >
              빼기
            </button>
          </li>
        ))}
      </ul>
      {note ? <p className="mt-2 text-xs text-rose-200">{note}</p> : null}
    </section>
  );
}
