import {
  canReceiveVoice,
  matchesBranchVoice,
  matchesTransmitTarget,
  senderCanDeliver,
  type ChannelId,
  type RoomParticipant,
} from "@intercom/types";

/** ALL-CALL · 채널 · 역할 송신 범위 · 게스트 음성권한 */
export function shouldHearPeer(
  self: Pick<
    RoomParticipant,
    | "channel"
    | "peerId"
    | "role"
    | "voiceAccess"
    | "branchPath"
    | "crossAllowPeerIds"
  >,
  remote: Pick<
    RoomParticipant,
    | "channel"
    | "peerId"
    | "muted"
    | "role"
    | "transmitTarget"
    | "transmitScope"
    | "transmitPeerIds"
    | "transmitTeamSlots"
    | "voiceAccess"
    | "branchPath"
    | "crossAllowPeerIds"
  >,
  allCallActive: boolean,
  roleTreeEnabled = false,
): boolean {
  if (self.peerId === remote.peerId) return false;
  if (remote.muted) return false;
  if (!canReceiveVoice(remote, self)) return false;
  if (allCallActive) return true;

  if (roleTreeEnabled) {
    if (!senderCanDeliver(remote, self, true, false)) return false;
  } else {
    if (!matchesTransmitTarget(remote, self.role, false)) return false;
    if (!matchesBranchVoice(remote, self, roleTreeEnabled)) return false;
  }

  if (self.channel === "ALL" || remote.channel === "ALL") return true;
  return self.channel === remote.channel;
}

export function channelLabel(channel: ChannelId): string {
  return channel;
}
