"use client";

/**
 * Copyright (c) 2026 Anyplan. All Rights Reserved.
 * 팀 구성 — 총괄은 전원, 감독은 자기 분야 팀원.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  PERFORMANCE_DEPT_BY_SLOT,
  type IntercomRole,
  type RosterMemberPublic,
} from "@intercom/types";
import { digitsPhone } from "@/lib/loginAccount";
import { rosterUrl } from "@/lib/signalingUrl";

const SLOTS = [1, 2, 3, 4] as const;

function deptName(slot: number): string {
  return PERFORMANCE_DEPT_BY_SLOT[slot as 1 | 2 | 3 | 4]?.label.replace("감독", "") || "기타";
}

function formatPhone(raw: string): string {
  const digits = digitsPhone(raw);
  if (digits.length === 11) return `${digits.slice(0, 3)}-${digits.slice(3, 7)}-${digits.slice(7)}`;
  if (digits.length === 10) return `${digits.slice(0, 3)}-${digits.slice(3, 6)}-${digits.slice(6)}`;
  return raw;
}

function roleLabel(member: RosterMemberPublic): string {
  if (member.role === "mid") {
    return PERFORMANCE_DEPT_BY_SLOT[member.deptSlot as 1 | 2 | 3 | 4]?.label || "감독";
  }
  return `${deptName(member.deptSlot)} 팀원`;
}

export function TeamRosterPanel({
  serverUrl,
  loginToken,
  joinToken,
  role,
  branchPath,
}: {
  serverUrl: string;
  loginToken: string;
  joinToken: string;
  role: IntercomRole;
  branchPath?: string;
}) {
  const canCompose = role === "lead" || role === "mid" || role === "team";
  const ownSlot = Number((branchPath || "").split(".")[0]) || 1;
  const [members, setMembers] = useState<RosterMemberPublic[]>([]);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [memberRole, setMemberRole] = useState<"mid" | "crew">(
    role === "lead" ? "mid" : "crew",
  );
  const [deptSlot, setDeptSlot] = useState(role === "lead" ? 1 : ownSlot);
  const [note, setNote] = useState<string | null>(null);
  const [okNote, setOkNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const headers = useMemo(
    () => ({
      "Content-Type": "application/json",
      "x-login-token": loginToken,
      "x-join-token": joinToken,
    }),
    [loginToken, joinToken],
  );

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
  }, [canCompose, serverUrl, loginToken, joinToken, headers]);

  useEffect(() => {
    void load();
  }, [load]);

  const grouped = useMemo(() => {
    return SLOTS.map((slot) => ({
      slot,
      title: `${deptName(slot)} 팀`,
      rows: members
        .filter((m) => m.deptSlot === slot)
        .sort((a, b) => {
          if (a.role === "mid" && b.role !== "mid") return -1;
          if (a.role !== "mid" && b.role === "mid") return 1;
          return a.name.localeCompare(b.name, "ko");
        }),
    })).filter((group) => role === "lead" || group.slot === ownSlot);
  }, [members, role, ownSlot]);

  if (!canCompose) return null;

  const save = async () => {
    const trimmedName = name.trim();
    const phoneDigits = digitsPhone(phone);
    if (!trimmedName) {
      setNote("이름을 입력하세요");
      return;
    }
    if (phoneDigits.length < 10 || phoneDigits.length > 11) {
      setNote("전화번호는 숫자 10~11자리여야 합니다");
      return;
    }
    const exists = members.some((m) => digitsPhone(m.phone) === phoneDigits);
    if (!exists && password.trim().length < 4) {
      setNote("새 사람은 처음 비밀번호가 4자 이상 필요합니다");
      return;
    }
    setBusy(true);
    setNote(null);
    setOkNote(null);
    try {
      const res = await fetch(rosterUrl(serverUrl), {
        method: "POST",
        headers,
        body: JSON.stringify({
          name: trimmedName,
          phone: phoneDigits,
          password: password.trim() || undefined,
          role: role === "lead" ? memberRole : "crew",
          deptSlot: role === "lead" ? deptSlot : ownSlot,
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
      setOkNote(`${trimmedName} 님을 팀 구성에 넣었습니다`);
    } catch (e) {
      setNote(e instanceof Error ? e.message : "구성원을 저장하지 못했습니다");
    } finally {
      setBusy(false);
    }
  };

  const remove = async (member: RosterMemberPublic) => {
    if (!window.confirm(`${member.name} 님을 팀 구성에서 뺄까요?`)) return;
    setBusy(true);
    setNote(null);
    setOkNote(null);
    try {
      const res = await fetch(`${rosterUrl(serverUrl)}/remove`, {
        method: "POST",
        headers,
        body: JSON.stringify({ id: member.id }),
        signal: AbortSignal.timeout(10000),
      });
      const body = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        members?: RosterMemberPublic[];
        message?: string;
      };
      if (!res.ok) throw new Error(body.message || "구성원을 빼지 못했습니다");
      setMembers(body.members || []);
      setOkNote(`${member.name} 님을 팀 구성에서 뺐습니다`);
    } catch (e) {
      setNote(e instanceof Error ? e.message : "구성원을 빼지 못했습니다");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="rounded-2xl border border-ink-line bg-ink-panel/80 p-3">
      <h2 className="text-sm font-medium">팀 구성</h2>
      <p className="mt-1 text-[11px] leading-5 text-ink-muted">
        {role === "lead"
          ? "로그인할 사람의 이름, 전화번호, 역할을 넣습니다. 총괄은 감독과 팀원 전원을 구성합니다."
          : `${deptName(ownSlot)} 분야 팀원만 넣을 수 있습니다. 이름과 전화번호를 넣으면 그 사람이 로그인할 수 있습니다.`}
      </p>

      <div className="mt-3 space-y-2">
        <label className="block space-y-1">
          <span className="text-[11px] text-ink-muted">이름</span>
          <input
            className="w-full rounded-xl border border-ink-line bg-ink-bg px-3 py-2 text-sm"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="예: 김음향"
            autoComplete="off"
          />
        </label>
        <label className="block space-y-1">
          <span className="text-[11px] text-ink-muted">전화번호</span>
          <input
            className="w-full rounded-xl border border-ink-line bg-ink-bg px-3 py-2 text-sm"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="숫자 10~11자리"
            inputMode="tel"
            autoComplete="off"
          />
        </label>
        {role === "lead" ? (
          <>
            <div className="space-y-1">
              <span className="text-[11px] text-ink-muted">역할</span>
              <div className="flex gap-2">
                {(
                  [
                    ["mid", "감독"],
                    ["crew", "팀원"],
                  ] as const
                ).map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    onClick={() => setMemberRole(value)}
                    className={`flex-1 rounded-xl px-3 py-2 text-sm font-semibold ${
                      memberRole === value
                        ? "bg-ink-accent text-white"
                        : "border border-ink-line bg-ink-bg text-ink-text"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
            <div className="space-y-1">
              <span className="text-[11px] text-ink-muted">분야</span>
              <div className="grid grid-cols-4 gap-1.5">
                {SLOTS.map((slot) => (
                  <button
                    key={slot}
                    type="button"
                    onClick={() => setDeptSlot(slot)}
                    className={`rounded-xl px-2 py-2 text-sm font-semibold ${
                      deptSlot === slot
                        ? "bg-ink-accent text-white"
                        : "border border-ink-line bg-ink-bg text-ink-text"
                    }`}
                  >
                    {deptName(slot)}
                  </button>
                ))}
              </div>
            </div>
          </>
        ) : (
          <p className="rounded-xl border border-ink-line bg-ink-bg px-3 py-2 text-sm">
            역할: {deptName(ownSlot)} 팀원
          </p>
        )}
        <label className="block space-y-1">
          <span className="text-[11px] text-ink-muted">처음 비밀번호</span>
          <input
            className="w-full rounded-xl border border-ink-line bg-ink-bg px-3 py-2 text-sm"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="새 사람은 4자 이상"
            autoComplete="new-password"
          />
        </label>
        <p className="text-[11px] text-ink-muted">
          이미 넣은 전화번호를 다시 저장하면 이름·역할만 바꿉니다. 비밀번호를 비워도 됩니다.
        </p>
        <button
          type="button"
          disabled={busy}
          onClick={() => void save()}
          className="w-full rounded-xl bg-ink-accent px-3 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
        >
          {busy ? "저장 중…" : "구성에 넣기"}
        </button>
      </div>

      <div className="mt-4 space-y-3">
        <h3 className="text-xs font-medium text-ink-muted">현재 명단 {members.length}명</h3>
        {members.length === 0 ? (
          <p className="rounded-xl border border-ink-line bg-ink-bg px-3 py-3 text-sm text-ink-muted">
            아직 넣은 사람이 없습니다. 위에서 이름·전화번호·역할을 넣고 구성에 넣기를 누르세요.
          </p>
        ) : (
          grouped.map((group) => (
            <div key={group.slot} className="space-y-1.5">
              <p className="text-[11px] font-medium text-ink-muted">{group.title}</p>
              {group.rows.length === 0 ? (
                <p className="text-[11px] text-ink-muted">아직 없습니다</p>
              ) : (
                <ul className="space-y-1.5">
                  {group.rows.map((member) => (
                    <li
                      key={member.id}
                      className="flex items-center justify-between gap-2 rounded-xl border border-ink-line bg-ink-bg px-3 py-2"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium">{member.name}</p>
                        <p className="text-[11px] text-ink-muted">
                          {roleLabel(member)} · {formatPhone(member.phone)}
                        </p>
                      </div>
                      <button
                        type="button"
                        className="shrink-0 rounded-lg border border-rose-400/40 px-2 py-1 text-xs text-rose-200"
                        disabled={busy}
                        onClick={() => void remove(member)}
                      >
                        빼기
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ))
        )}
      </div>
      {okNote ? <p className="mt-2 text-xs text-emerald-200">{okNote}</p> : null}
      {note ? <p className="mt-2 text-xs text-rose-200">{note}</p> : null}
    </section>
  );
}
