import SwiftUI

struct TransmitScopeBar: View {
    @EnvironmentObject private var controller: IntercomController

    private let teamSlots: [(Int, String)] = [
        (1, "음향팀"), (2, "영상팀"), (3, "조명팀"), (4, "무대팀")
    ]

    var body: some View {
        if let me = controller.selfPeer, let room = controller.room {
            let show = me.role.canSetTransmitTarget || (controller.roleTreeEnabled && me.role.canSetCrossAllow)
            if show {
                VStack(alignment: .leading, spacing: 8) {
                    HStack {
                        Text("송신 대상")
                            .font(.subheadline.weight(.semibold))
                        Spacer()
                        Text("자막·타이핑·상용구·음성")
                            .font(.caption2)
                            .foregroundStyle(IntercomTheme.muted)
                    }
                    if !controller.roleTreeEnabled, me.role == .lead {
                        legacyLead(me)
                    } else if controller.roleTreeEnabled {
                        treeBody(me: me, participants: room.participants)
                    }
                }
                .padding(10)
                .background(IntercomTheme.panel.opacity(0.9))
                .clipShape(RoundedRectangle(cornerRadius: 14))
                .overlay(RoundedRectangle(cornerRadius: 14).stroke(IntercomTheme.line, lineWidth: 1))
            }
        }
    }

    private func legacyLead(_ me: RoomParticipant) -> some View {
        let options: [(String, String)] = [
            ("all", "전체"), ("lead", "총괄감독만"), ("mid", "부서감독"), ("crew", "팀원"), ("ops", "상황실")
        ]
        return FlexibleChipRow {
            ForEach(options, id: \.0) { item in
                chip(item.1, on: me.transmitTarget == item.0) {
                    controller.setTransmitTarget(item.0)
                }
            }
        }
    }

    @ViewBuilder
    private func treeBody(me: RoomParticipant, participants: [RoomParticipant]) -> some View {
        if me.role == .lead {
            FlexibleChipRow {
                chip("감독", on: me.transmitScope != "teams") {
                    let ids = me.transmitPeerIds.isEmpty
                        ? participants.filter { $0.role == .mid }.map(\.peerId)
                        : me.transmitPeerIds
                    controller.setTransmitScope(scope: "directors", peerIds: ids)
                }
                chip("팀", on: me.transmitScope == "teams") {
                    let slots = me.transmitTeamSlots.isEmpty ? [1, 2, 3, 4] : me.transmitTeamSlots
                    controller.setTransmitScope(scope: "teams", teamSlots: slots)
                }
            }
            if me.transmitScope == "teams" {
                FlexibleChipRow {
                    ForEach(teamSlots, id: \.0) { slot in
                        chip(slot.1, on: me.transmitTeamSlots.contains(slot.0)) {
                            var next = Set(me.transmitTeamSlots)
                            if next.contains(slot.0) { next.remove(slot.0) } else { next.insert(slot.0) }
                            controller.setTransmitScope(scope: "teams", teamSlots: Array(next).sorted())
                        }
                    }
                }
            } else {
                let directors = participants.filter { $0.role == .mid }
                if directors.isEmpty {
                    Text("입장한 감독이 없습니다")
                        .font(.caption2)
                        .foregroundStyle(IntercomTheme.muted)
                } else {
                    FlexibleChipRow {
                        ForEach(directors) { peer in
                            chip(peer.nickname, on: me.transmitPeerIds.contains(peer.peerId)) {
                                var next = Set(me.transmitPeerIds)
                                if next.contains(peer.peerId) { next.remove(peer.peerId) } else { next.insert(peer.peerId) }
                                controller.setTransmitScope(scope: "directors", peerIds: Array(next))
                            }
                        }
                    }
                }
            }
        }

        if me.role == .mid || me.role == .team {
            Text("내 팀원")
                .font(.caption2)
                .foregroundStyle(IntercomTheme.muted)
            let mine = ownMembers(me: me, participants: participants)
            if mine.isEmpty {
                Text("입장한 팀원이 없습니다")
                    .font(.caption2)
                    .foregroundStyle(IntercomTheme.muted)
            } else {
                FlexibleChipRow {
                    ForEach(mine) { peer in
                        chip(peer.nickname, on: me.transmitPeerIds.contains(peer.peerId)) {
                            var next = Set(me.transmitPeerIds)
                            if next.contains(peer.peerId) { next.remove(peer.peerId) } else { next.insert(peer.peerId) }
                            controller.setTransmitScope(scope: "members", peerIds: Array(next))
                        }
                    }
                }
            }
        }

        if me.role.canSetCrossAllow {
            Text("타 팀 소통 — 서로 허용해야 갑니다")
                .font(.caption2)
                .foregroundStyle(IntercomTheme.muted)
            let others = crossCandidates(me: me, participants: participants)
            if others.isEmpty {
                Text("다른 팀 상대가 없습니다")
                    .font(.caption2)
                    .foregroundStyle(IntercomTheme.muted)
            } else {
                FlexibleChipRow {
                    ForEach(others) { peer in
                        let mineAllow = me.crossAllowPeerIds.contains(peer.peerId)
                        let theirs = peer.crossAllowPeerIds.contains(me.peerId)
                        let label = theirs && mineAllow ? "\(peer.nickname) 서로 허용" : mineAllow ? "\(peer.nickname) 상대 대기" : peer.nickname
                        chip(label, on: mineAllow && theirs) {
                            controller.setCrossAllow(peerId: peer.peerId, allow: !mineAllow)
                        }
                    }
                }
            }
        }
    }

    private func ownMembers(me: RoomParticipant, participants: [RoomParticipant]) -> [RoomParticipant] {
        participants.filter {
            $0.peerId != me.peerId
                && ($0.role == .crew || $0.role == .team)
                && MessageRouting.sameTeam(me.branchPath, $0.branchPath)
        }
    }

    private func crossCandidates(me: RoomParticipant, participants: [RoomParticipant]) -> [RoomParticipant] {
        participants.filter { peer in
            if peer.peerId == me.peerId { return false }
            if MessageRouting.sameTeam(me.branchPath, peer.branchPath) { return false }
            if me.role == .crew { return peer.role == .mid || peer.role == .team }
            return peer.role == .crew || peer.role == .team
        }
    }

    private func chip(_ title: String, on: Bool, action: @escaping () -> Void) -> some View {
        Button(title, action: action)
            .font(.caption.weight(.semibold))
            .padding(.horizontal, 10)
            .padding(.vertical, 7)
            .background(on ? IntercomTheme.accent : IntercomTheme.bg)
            .foregroundStyle(on ? Color.white : IntercomTheme.text)
            .clipShape(RoundedRectangle(cornerRadius: 10))
    }
}

/// 칩을 줄바꿈해 배치
private struct FlexibleChipRow<Content: View>: View {
    @ViewBuilder var content: Content
    var body: some View {
        // iOS 16: LazyVGrid 대신 가로 스크롤로 한 손 조작
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 6) { content }
        }
    }
}
