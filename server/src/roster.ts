/**
 * Copyright (c) 2026 Anyplan. All Rights Reserved.
 * 방별 팀 구성 — 총괄은 전원, 감독은 자기 분야 팀원.
 */
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import {
  PERFORMANCE_DEPT_BY_SLOT,
  type IntercomRole,
  type PerformanceDeptSlot,
} from "@intercom/types";
import { normalizePersonName, normalizePhone, upsertAccount } from "./accounts";
import { config } from "./config";

export interface RosterMember {
  id: string;
  name: string;
  phone: string;
  role: IntercomRole;
  /** mid="1"…"4", crew="1.01" */
  branchPath: string;
  deptSlot: PerformanceDeptSlot | 0;
}

interface RosterFile {
  roomId: string;
  members: RosterMember[];
}

const memory = new Map<string, RosterFile>();

function storeDir(): string {
  return config.rosterStoreDir;
}

function filePath(roomId: string): string {
  const safe = roomId.replace(/[^A-Z0-9_-]/gi, "").slice(0, 32);
  return path.join(storeDir(), `${safe}.json`);
}

function ensureDir(): void {
  const dir = storeDir();
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
}

function load(roomId: string): RosterFile {
  const id = roomId.trim().toUpperCase();
  const cached = memory.get(id);
  if (cached) return cached;
  const file = filePath(id);
  if (fs.existsSync(file)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(file, "utf8")) as RosterFile;
      if (parsed?.roomId && Array.isArray(parsed.members)) {
        memory.set(id, parsed);
        return parsed;
      }
    } catch {
      /* 빈 구성으로 시작 */
    }
  }
  const empty = { roomId: id, members: [] };
  memory.set(id, empty);
  return empty;
}

function save(file: RosterFile): void {
  ensureDir();
  memory.set(file.roomId, file);
  fs.writeFileSync(filePath(file.roomId), JSON.stringify(file), { mode: 0o600 });
}

export function listRoster(roomId: string): RosterMember[] {
  return load(roomId).members.map((m) => ({ ...m }));
}

export function findRosterByPhone(
  roomId: string,
  phone: string,
): RosterMember | undefined {
  const norm = normalizePhone(phone);
  if (!norm) return undefined;
  return load(roomId).members.find((m) => m.phone === norm);
}

function nextCrewPath(members: RosterMember[], slot: number): string {
  let max = 0;
  for (const m of members) {
    if (m.role !== "crew") continue;
    const parts = m.branchPath.split(".");
    if (Number(parts[0]) !== slot) continue;
    const n = Number(parts[1]);
    if (Number.isFinite(n) && n > max) max = n;
  }
  return `${slot}.${String(max + 1).padStart(2, "0")}`;
}

export function upsertRosterMember(input: {
  roomId: string;
  actorRole: IntercomRole;
  actorBranchPath: string;
  name: string;
  phone: string;
  password?: string;
  role: IntercomRole;
  deptSlot?: number;
  id?: string;
}): { ok: true; member: RosterMember } | { ok: false; code: string; message: string } {
  const name = normalizePersonName(input.name);
  const phone = normalizePhone(input.phone);
  if (!name) return { ok: false, code: "bad_name", message: "이름을 입력하세요" };
  if (!phone) return { ok: false, code: "bad_phone", message: "전화번호는 숫자 10~11자리여야 합니다" };

  const file = load(input.roomId);
  const existing = input.id
    ? file.members.find((m) => m.id === input.id)
    : file.members.find((m) => m.phone === phone);

  let role = input.role;
  let slot = Number(input.deptSlot) as PerformanceDeptSlot | 0;
  if (input.actorRole === "mid" || input.actorRole === "team") {
    const actorSlot = Number((input.actorBranchPath || "").split(".")[0]);
    if (!Number.isInteger(actorSlot) || actorSlot < 1 || actorSlot > 4) {
      return { ok: false, code: "forbidden", message: "감독 분야를 확인할 수 없습니다" };
    }
    role = "crew";
    slot = actorSlot as PerformanceDeptSlot;
    if (existing && existing.role !== "crew") {
      return { ok: false, code: "forbidden", message: "감독은 자기 분야 팀원만 구성할 수 있습니다" };
    }
    if (existing && Number(existing.branchPath.split(".")[0]) !== actorSlot) {
      return { ok: false, code: "forbidden", message: "다른 팀 구성은 바꿀 수 없습니다" };
    }
  } else if (input.actorRole !== "lead") {
    return { ok: false, code: "forbidden", message: "총괄 또는 감독만 팀을 구성할 수 있습니다" };
  }

  if (role === "lead") {
    return { ok: false, code: "bad_role", message: "총괄은 팀 구성 명단에 넣지 않습니다" };
  }
  if (role !== "mid" && role !== "crew") {
    return { ok: false, code: "bad_role", message: "역할은 감독 또는 팀원만 됩니다" };
  }
  if (role === "mid" || role === "crew") {
    if (slot !== 1 && slot !== 2 && slot !== 3 && slot !== 4) {
      return { ok: false, code: "bad_slot", message: "분야(음향·영상·조명·무대)를 고르세요" };
    }
  }

  if (role === "mid") {
    const taken = file.members.find(
      (m) => m.role === "mid" && m.deptSlot === slot && m.id !== existing?.id,
    );
    if (taken) {
      return { ok: false, code: "slot_taken", message: "그 분야 감독은 이미 있습니다" };
    }
  }

  const password = (input.password || "").trim();
  if (!existing && password.length < 4) {
    return { ok: false, code: "bad_password", message: "새 구성원의 비밀번호는 4자 이상이어야 합니다" };
  }
  if (password) {
    const acc = upsertAccount({
      name,
      phone,
      password,
      replacePassword: true,
    });
    if (!acc.ok) return acc;
  }

  const branchPath =
    role === "mid"
      ? String(slot)
      : existing?.role === "crew" && existing.deptSlot === slot
        ? existing.branchPath
        : nextCrewPath(file.members, slot);

  const member: RosterMember = {
    id: existing?.id || randomUUID(),
    name,
    phone,
    role,
    branchPath,
    deptSlot: slot as PerformanceDeptSlot,
  };
  file.members = [...file.members.filter((m) => m.id !== member.id && m.phone !== phone), member];
  save(file);
  return { ok: true, member };
}

export function removeRosterMember(input: {
  roomId: string;
  actorRole: IntercomRole;
  actorBranchPath: string;
  id: string;
}): { ok: true } | { ok: false; code: string; message: string } {
  const file = load(input.roomId);
  const target = file.members.find((m) => m.id === input.id);
  if (!target) return { ok: false, code: "missing", message: "구성원을 찾을 수 없습니다" };
  if (input.actorRole === "lead") {
    file.members = file.members.filter((m) => m.id !== input.id);
    save(file);
    return { ok: true };
  }
  if (input.actorRole === "mid" || input.actorRole === "team") {
    const actorSlot = Number((input.actorBranchPath || "").split(".")[0]);
    if (target.role !== "crew" || Number(target.branchPath.split(".")[0]) !== actorSlot) {
      return { ok: false, code: "forbidden", message: "감독은 자기 분야 팀원만 뺄 수 있습니다" };
    }
    file.members = file.members.filter((m) => m.id !== input.id);
    save(file);
    return { ok: true };
  }
  return { ok: false, code: "forbidden", message: "총괄 또는 감독만 팀을 구성할 수 있습니다" };
}

export function rosterDeptLabel(slot: number): string {
  if (slot === 1 || slot === 2 || slot === 3 || slot === 4) {
    return PERFORMANCE_DEPT_BY_SLOT[slot].label;
  }
  return "";
}

export function clearRoster(roomId: string): void {
  const id = roomId.trim().toUpperCase();
  memory.delete(id);
  const file = filePath(id);
  if (fs.existsSync(file)) fs.unlinkSync(file);
}
