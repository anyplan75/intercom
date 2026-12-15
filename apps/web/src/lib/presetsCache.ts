/**
 * Copyright (c) 2026 Anyplan. All Rights Reserved.
 * 프리셋·기능 플래그 TTL 캐시 (오프라인 폴백).
 */
import {
  FEATURE_FLAGS_GENERAL,
  OFFLINE_FALLBACK_MACROS,
  type FeaturesResponse,
  type IntercomFeatureFlags,
  type IntercomRole,
  type MacroId,
  type MacrosPresetResponse,
} from "@intercom/types";
import { featuresUrl, presetsMacrosUrl } from "./signalingUrl";

const TTL_MS = 24 * 60 * 60 * 1000; // 24h
const MACROS_KEY = "intercom.presets.macros.v1";
const FEATURES_KEY = "intercom.presets.features.v1";

type CacheEnvelope<T> = { at: number; data: T };

function readCache<T>(key: string): T | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const env = JSON.parse(raw) as CacheEnvelope<T>;
    if (!env?.at || Date.now() - env.at > TTL_MS) return null;
    return env.data;
  } catch {
    return null;
  }
}

function writeCache<T>(key: string, data: T): void {
  if (typeof window === "undefined") return;
  try {
    const env: CacheEnvelope<T> = { at: Date.now(), data };
    localStorage.setItem(key, JSON.stringify(env));
  } catch {
    /* quota */
  }
}

export type MacroItem = { id: MacroId; label: string };

export async function fetchMacrosPreset(
  serverUrl: string,
  role: IntercomRole,
): Promise<MacroItem[]> {
  const cacheKey = `${MACROS_KEY}:${role}`;
  try {
    const res = await fetch(presetsMacrosUrl(serverUrl, role), {
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) throw new Error("macros");
    const body = (await res.json()) as MacrosPresetResponse;
    const macros = body.macros?.length ? body.macros : [...OFFLINE_FALLBACK_MACROS];
    writeCache(cacheKey, macros);
    return macros;
  } catch {
    const cached = readCache<MacroItem[]>(cacheKey);
    if (cached?.length) return cached;
    return [...OFFLINE_FALLBACK_MACROS];
  }
}

export async function fetchFeaturesCached(
  serverUrl: string,
): Promise<IntercomFeatureFlags> {
  try {
    const res = await fetch(featuresUrl(serverUrl), {
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) throw new Error("features");
    const body = (await res.json()) as FeaturesResponse;
    const flags: IntercomFeatureFlags = {
      tier: body.tier,
      profile: body.profile || "performance",
      roleTree: body.roleTree,
      situationRoom: body.situationRoom,
      capacity: {
        ...body.capacity,
        crewPerMid: body.capacity?.crewPerMid ?? 0,
      },
    };
    writeCache(FEATURES_KEY, flags);
    return flags;
  } catch {
    return readCache<IntercomFeatureFlags>(FEATURES_KEY) ?? FEATURE_FLAGS_GENERAL;
  }
}

export function macroLabelFromList(
  macros: MacroItem[],
  id: MacroId,
): string {
  return macros.find((m) => m.id === id)?.label ?? id;
}
