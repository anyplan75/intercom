import type { ChannelId, RoomParticipant } from "@intercom/types";

/** ALL-CALL 중이거나 채널이 맞으면 상대 음성을 듣는다 */
export function shouldHearPeer(
  self: Pick<RoomParticipant, "channel" | "peerId">,
  remote: Pick<RoomParticipant, "channel" | "peerId" | "muted">,
  allCallActive: boolean,
): boolean {
  if (self.peerId === remote.peerId) return false;
  if (remote.muted) return false;
  if (allCallActive) return true;
  if (self.channel === "ALL" || remote.channel === "ALL") return true;
  return self.channel === remote.channel;
}

export function channelLabel(channel: ChannelId): string {
  return channel;
}
