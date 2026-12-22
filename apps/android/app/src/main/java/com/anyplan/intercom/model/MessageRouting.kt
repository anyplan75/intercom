package com.anyplan.intercom.model

/** `@intercom/types` senderCanDeliver 와 같은 규칙 */
object MessageRouting {
    fun midSlot(path: String): Int? {
        val n = path.split(".").firstOrNull()?.toIntOrNull() ?: return null
        return if (n > 0) n else null
    }

    fun sameTeam(a: String, b: String): Boolean {
        val sa = midSlot(a) ?: return false
        val sb = midSlot(b) ?: return false
        return sa == sb
    }

    fun mutuallyAllowed(a: RoomParticipant, b: RoomParticipant): Boolean =
        a.crossAllowPeerIds.contains(b.peerId) && b.crossAllowPeerIds.contains(a.peerId)

    private fun isDeptLead(role: IntercomRole) =
        role == IntercomRole.MID || role == IntercomRole.TEAM

    private fun isTeamMember(role: IntercomRole) =
        role == IntercomRole.CREW || role == IntercomRole.TEAM

    fun senderCanDeliver(
        sender: RoomParticipant,
        receiver: RoomParticipant,
        roleTree: Boolean,
        allCall: Boolean
    ): Boolean {
        if (sender.peerId == receiver.peerId) return false
        if (allCall) return true
        if (sender.role == IntercomRole.OPS || receiver.role == IntercomRole.OPS) return false
        if (!roleTree) {
            if (sender.role != IntercomRole.LEAD) return true
            val target = sender.transmitTarget
            if (target.isBlank() || target == "all") return true
            return receiver.role.wire == target
        }
        if (receiver.role == IntercomRole.LEAD && sender.role.isCrew) return true

        if (sender.role == IntercomRole.LEAD) {
            if (sender.transmitScope == "teams") {
                val slot = midSlot(receiver.branchPath) ?: return false
                return sender.transmitTeamSlots.contains(slot) &&
                    (receiver.role == IntercomRole.MID ||
                        receiver.role == IntercomRole.TEAM ||
                        receiver.role == IntercomRole.CREW)
            }
            return receiver.role == IntercomRole.MID &&
                sender.transmitPeerIds.contains(receiver.peerId)
        }

        if (isDeptLead(sender.role)) {
            if (isTeamMember(receiver.role) && sameTeam(sender.branchPath, receiver.branchPath)) {
                return sender.transmitPeerIds.contains(receiver.peerId)
            }
            if (isTeamMember(receiver.role) && !sameTeam(sender.branchPath, receiver.branchPath)) {
                return mutuallyAllowed(sender, receiver)
            }
            return false
        }

        if (sender.role == IntercomRole.CREW) {
            if (sameTeam(sender.branchPath, receiver.branchPath) &&
                (isDeptLead(receiver.role) || receiver.role == IntercomRole.CREW)
            ) {
                return true
            }
            if (isDeptLead(receiver.role) && !sameTeam(sender.branchPath, receiver.branchPath)) {
                return mutuallyAllowed(sender, receiver)
            }
            return false
        }
        return false
    }
}
