"use client";

/**
 * Copyright (c) 2026 Anyplan. All Rights Reserved.
 */
import { useEffect, useMemo, useState } from "react";
import type { MacroId } from "@intercom/types";

const STORE_KEY = "intercom.webMacros.v1";

const COLORS: { id: string; label: string; className: string }[] = [
  { id: "auto", label: "기본", className: "border-ink-line bg-ink-panel text-ink-text" },
  { id: "yellow", label: "노랑", className: "border-yellow-300 bg-yellow-400 text-black" },
  { id: "green", label: "초록", className: "border-emerald-400 bg-emerald-500 text-white" },
  { id: "red", label: "빨강", className: "border-red-400 bg-red-500 text-white" },
  { id: "blue", label: "파랑", className: "border-blue-400 bg-blue-500 text-white" },
  { id: "orange", label: "주황", className: "border-orange-400 bg-orange-500 text-white" },
  { id: "purple", label: "보라", className: "border-purple-400 bg-purple-500 text-white" },
];

type SavedLayout = {
  order: string[];
  colors: Record<string, string>;
};

function readLayout(): SavedLayout {
  if (typeof window === "undefined") return { order: [], colors: {} };
  try {
    const raw = window.localStorage.getItem(STORE_KEY);
    if (!raw) return { order: [], colors: {} };
    const parsed = JSON.parse(raw) as SavedLayout;
    return {
      order: Array.isArray(parsed.order) ? parsed.order : [],
      colors: parsed.colors && typeof parsed.colors === "object" ? parsed.colors : {},
    };
  } catch {
    return { order: [], colors: {} };
  }
}

function writeLayout(layout: SavedLayout) {
  window.localStorage.setItem(STORE_KEY, JSON.stringify(layout));
}

/** 개수가 적으면 칸을 넓히고, 많으면 화면 너비 안에서 누르기 좋은 크기로 나눈다. */
function gridFor(count: number) {
  if (count <= 2) return { columns: 1, minHeight: 64, font: "text-lg" };
  if (count <= 4) return { columns: 2, minHeight: 56, font: "text-base" };
  if (count <= 6) return { columns: 2, minHeight: 52, font: "text-sm" };
  return { columns: 3, minHeight: 48, font: "text-sm" };
}

export function MacroBar({
  macros,
  onSend,
}: {
  macros: { id: MacroId; label: string }[];
  onSend: (macroId: MacroId) => void;
  compact?: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const [order, setOrder] = useState<string[]>([]);
  const [colors, setColors] = useState<Record<string, string>>({});
  const [colorTarget, setColorTarget] = useState<string | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);

  useEffect(() => {
    const saved = readLayout();
    setOrder(saved.order);
    setColors(saved.colors);
  }, []);

  const arranged = useMemo(() => {
    const byId = new Map(macros.map((item) => [item.id, item]));
    const seen = new Set<string>();
    const next: { id: MacroId; label: string }[] = [];
    for (const id of order) {
      const item = byId.get(id as MacroId);
      if (item && !seen.has(item.id)) {
        next.push(item);
        seen.add(item.id);
      }
    }
    for (const item of macros) {
      if (!seen.has(item.id)) next.push(item);
    }
    return next;
  }, [macros, order]);

  if (!arranged.length) return null;

  const grid = gridFor(arranged.length);

  function persist(nextOrder: string[], nextColors: Record<string, string>) {
    setOrder(nextOrder);
    setColors(nextColors);
    writeLayout({ order: nextOrder, colors: nextColors });
  }

  function moveTo(targetId: string) {
    if (!dragId || dragId === targetId) return;
    const ids = arranged.map((item) => item.id);
    const from = ids.indexOf(dragId as MacroId);
    const to = ids.indexOf(targetId as MacroId);
    if (from < 0 || to < 0) return;
    ids.splice(from, 1);
    ids.splice(to, 0, dragId as MacroId);
    persist(ids, colors);
  }

  return (
    <section className="shrink-0">
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <h2 className="text-sm font-medium">상용구</h2>
        <button
          type="button"
          className="rounded-lg border border-ink-line px-2 py-1 text-xs font-semibold"
          onClick={() => {
            setEditing((value) => !value);
            setColorTarget(null);
          }}
        >
          {editing ? "편집 끝" : "상용구 편집"}
        </button>
      </div>
      {editing ? (
        <p className="mb-1.5 text-[11px] text-ink-muted">끌어서 순서를 바꾸고, 버튼을 누르면 색을 고릅니다.</p>
      ) : null}
      <div
        className="grid gap-2"
        style={{ gridTemplateColumns: `repeat(${grid.columns}, minmax(0, 1fr))` }}
      >
        {arranged.map((item) => {
          const paint = COLORS.find((color) => color.id === (colors[item.id] ?? "auto")) ?? COLORS[0];
          return (
            <button
              key={item.id}
              type="button"
              draggable={editing}
              onDragStart={() => setDragId(item.id)}
              onDragOver={(event) => {
                if (editing) event.preventDefault();
              }}
              onDrop={(event) => {
                event.preventDefault();
                moveTo(item.id);
                setDragId(null);
              }}
              onClick={() => {
                if (editing) setColorTarget(item.id);
                else onSend(item.id);
              }}
              className={`rounded-xl border px-3 font-semibold ${paint.className} ${grid.font}`}
              style={{ minHeight: grid.minHeight }}
            >
              {item.label}
            </button>
          );
        })}
      </div>
      {editing && colorTarget ? (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {COLORS.map((color) => (
            <button
              key={color.id}
              type="button"
              className={`rounded-lg border px-2 py-1 text-xs font-semibold ${color.className}`}
              onClick={() => {
                const next = { ...colors };
                if (color.id === "auto") delete next[colorTarget];
                else next[colorTarget] = color.id;
                persist(arranged.map((item) => item.id), next);
                setColorTarget(null);
              }}
            >
              {color.label}
            </button>
          ))}
        </div>
      ) : null}
    </section>
  );
}
