import {
  canReceiveVoice,
  matchesBranchVoice,
  matchesTransmitTarget,
  type ChannelId,
  type RoomParticipant,
} from "@intercom/types";

/** ALL-CALL · 채널 · 가지 · 총괄 송신 대상 · 게스트 음성권한 */
export function shouldHearPeer(
  self: Pick<
    RoomParticipant,
    "channel" | "peerId" | "role" | "voiceAccess" | "branchPath"
  >,
  remote: Pick<
    RoomParticipant,
    | "channel"
    | "peerId"
    | "muted"
    | "role"
    | "transmitTarget"
    | "voiceAccess"
    | "branchPath"
  >,
  allCallActive: boolean,
  roleTreeEnabled = false,
): boolean {
  if (self.peerId === remote.peerId) return false;
  if (remote.muted) return false;
  if (!canReceiveVoice(remote, self)) return false;
  if (allCallActive) return true;

  // 총괄이 말한 경우: 내 역할이 송신 대상에 포함돼야 함
  if (!matchesTransmitTarget(remote, self.role, false)) return false;
  if (!matchesBranchVoice(remote, self, roleTreeEnabled)) return false;

  if (self.channel === "ALL" || remote.channel === "ALL") return true;
  return self.channel === remote.channel;
}

export function channelLabel(channel: ChannelId): string {
  return channel;
}
