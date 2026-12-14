"use client";

import { CHANNEL_LABELS, type ChannelId } from "@intercom/types";

const CHANNELS = Object.keys(CHANNEL_LABELS) as ChannelId[];

export function ChannelTabs({
  active,
  onChange,
}: {
  active: ChannelId;
  onChange: (channel: ChannelId) => void;
}) {
  return (
    <div className="flex gap-1 rounded-xl border border-ink-line bg-ink-bg p-1">
      {CHANNELS.map((channel) => (
        <button
          key={channel}
          type="button"
          onClick={() => onChange(channel)}
          className={`flex-1 rounded-lg px-3 py-2 text-sm font-semibold transition ${
            active === channel
              ? "bg-ink-accent text-white shadow-glow"
              : "text-ink-muted hover:text-ink-text"
          }`}
        >
          {CHANNEL_LABELS[channel]}
        </button>
      ))}
    </div>
  );
}
