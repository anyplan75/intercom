import {
  matchesTransmitTarget,
  type ChannelId,
  type RoomParticipant,
} from "@intercom/types";

/** ALL-CALL · 채널 · 총괄 송신 대상에 맞으면 상대 음성을 듣는다 */
export function shouldHearPeer(
  self: Pick<RoomParticipant, "channel" | "peerId" | "role">,
  remote: Pick<RoomParticipant, "channel" | "peerId" | "muted" | "role" | "transmitTarget">,
  allCallActive: boolean,
): boolean {
  if (self.peerId === remote.peerId) return false;
  if (remote.muted) return false;
  if (allCallActive) return true;

  // 총괄이 말한 경우: 내 역할이 송신 대상에 포함돼야 함
  if (!matchesTransmitTarget(remote, self.role, false)) return false;

  if (self.channel === "ALL" || remote.channel === "ALL") return true;
  return self.channel === remote.channel;
}

export function channelLabel(channel: ChannelId): string {
  return channel;
}
