import Foundation

/// `@intercom/types` senderCanDeliver 와 같은 규칙
enum MessageRouting {
    static func midSlot(_ path: String) -> Int? {
        let n = Int(path.split(separator: ".").first ?? "")
        guard let n, n > 0 else { return nil }
        return n
    }

    static func sameTeam(_ a: String, _ b: String) -> Bool {
        guard let sa = midSlot(a), let sb = midSlot(b) else { return false }
        return sa == sb
    }

    static func mutuallyAllowed(_ a: RoomParticipant, _ b: RoomParticipant) -> Bool {
        a.crossAllowPeerIds.contains(b.peerId) && b.crossAllowPeerIds.contains(a.peerId)
    }

    static func isDeptLead(_ role: IntercomRole) -> Bool {
        role == .mid || role == .team
    }

    static func isTeamMember(_ role: IntercomRole) -> Bool {
        role == .crew || role == .team
    }

    /// 역할 트리 송신 도달. 소규모는 채널 게이트만 남기고 여기서는 통과.
    static func senderCanDeliver(
        sender: RoomParticipant,
        receiver: RoomParticipant,
        roleTree: Bool,
        allCall: Bool
    ) -> Bool {
        if sender.peerId == receiver.peerId { return false }
        if allCall { return true }
        if sender.role == .ops || receiver.role == .ops { return false }
        if !roleTree {
            if sender.role != .lead { return true }
            let target = sender.transmitTarget
            if target == "all" || target.isEmpty { return true }
            return receiver.role.rawValue == target
        }
        if receiver.role == .lead && sender.role.isCrew { return true }

        if sender.role == .lead {
            if sender.transmitScope == "teams" {
                guard let slot = midSlot(receiver.branchPath) else { return false }
                return sender.transmitTeamSlots.contains(slot)
                    && (receiver.role == .mid || receiver.role == .team || receiver.role == .crew)
            }
            return receiver.role == .mid && sender.transmitPeerIds.contains(receiver.peerId)
        }

        if isDeptLead(sender.role) {
            if isTeamMember(receiver.role) && sameTeam(sender.branchPath, receiver.branchPath) {
                return sender.transmitPeerIds.contains(receiver.peerId)
            }
            if isTeamMember(receiver.role) && !sameTeam(sender.branchPath, receiver.branchPath) {
                return mutuallyAllowed(sender, receiver)
            }
            return false
        }

        if sender.role == .crew {
            if sameTeam(sender.branchPath, receiver.branchPath)
                && (isDeptLead(receiver.role) || receiver.role == .crew) {
                return true
            }
            if isDeptLead(receiver.role) && !sameTeam(sender.branchPath, receiver.branchPath) {
                return mutuallyAllowed(sender, receiver)
            }
            return false
        }

        return false
    }
}
