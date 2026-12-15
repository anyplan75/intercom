/**
 * Copyright (c) 2026 Anyplan. All Rights Reserved.
 * 상용구·역할 표시 라벨 — 서버 권위 원본 (클라이언트는 API로만 받음).
 */
import {
  CHANNEL_LABELS,
  MACRO_BY_ROLE,
  MACRO_LABELS,
  ROLE_LABELS,
  performanceJoinOptions,
  type ChannelId,
  type IntercomRole,
  type MacroId,
} from "@intercom/types";
import { config } from "./config";

export interface MacroPresetItem {
  id: MacroId;
  label: string;
}

export interface MacrosPresetResponse {
  ok: true;
  role: IntercomRole;
  macros: MacroPresetItem[];
}

export interface RolesPresetResponse {
  ok: true;
  roles: { id: IntercomRole; label: string }[];
  channels: { id: ChannelId; label: string }[];
  /** UI 힌트 — 정원 숫자는 서버 rooms.ts 가 강제 */
  tier: typeof config.features.tier;
  profile: typeof config.features.profile;
  roleTree: boolean;
  situationRoom: boolean;
  joinOptions: ReturnType<typeof performanceJoinOptions>;
}

const ROLE_IDS = Object.keys(ROLE_LABELS) as IntercomRole[];
const CHANNEL_IDS = Object.keys(CHANNEL_LABELS) as ChannelId[];

export function macrosForRolePreset(role: IntercomRole): MacrosPresetResponse {
  const ids = MACRO_BY_ROLE[role] ?? [];
  return {
    ok: true,
    role,
    macros: ids.map((id) => ({
      id,
      label: MACRO_LABELS[id] ?? id,
    })),
  };
}

export function rolesPreset(): RolesPresetResponse {
  const roles = ROLE_IDS.filter((id) => {
    if (id === "guest") return false;
    if (id === "ops") return false; // 상황실은 링크 입장만 — 프리셋 목록에서 제외
    if (id === "team" && config.features.profile === "performance") return false;
    if (
      (id === "mid" || id === "team") &&
      !config.features.roleTree
    ) {
      return false;
    }
    return true;
  }).map((id) => ({ id, label: ROLE_LABELS[id] }));

  return {
    ok: true,
    roles,
    channels: CHANNEL_IDS.map((id) => ({ id, label: CHANNEL_LABELS[id] })),
    tier: config.features.tier,
    profile: config.features.profile,
    roleTree: config.features.roleTree,
    situationRoom: config.features.situationRoom,
    joinOptions: performanceJoinOptions(config.features),
  };
}

/** macro:send 검증용 — 알려진 id 집합 */
export const KNOWN_MACRO_IDS = new Set(Object.keys(MACRO_LABELS));

export function macroLabel(id: string): string | undefined {
  return MACRO_LABELS[id as MacroId];
}
