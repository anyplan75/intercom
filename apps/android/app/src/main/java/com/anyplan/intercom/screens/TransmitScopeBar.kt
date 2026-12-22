package com.anyplan.intercom.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.anyplan.intercom.model.IntercomRole
import com.anyplan.intercom.model.MessageRouting
import com.anyplan.intercom.model.RoomParticipant
import com.anyplan.intercom.session.IntercomController
import com.anyplan.intercom.theme.InkAccent
import com.anyplan.intercom.theme.InkBg
import com.anyplan.intercom.theme.InkLine
import com.anyplan.intercom.theme.InkMuted
import com.anyplan.intercom.theme.InkPanel
import com.anyplan.intercom.theme.InkText

private val TEAM_SLOTS = listOf(1 to "음향팀", 2 to "영상팀", 3 to "조명팀", 4 to "무대팀")

@Composable
fun TransmitScopeBar(
    controller: IntercomController,
    me: RoomParticipant,
    participants: List<RoomParticipant>
) {
    val roleTree by controller.roleTreeEnabled.collectAsState()
    val show = me.role.canSetTransmitTarget || (roleTree && me.role.canSetCrossAllow)
    if (!show) return

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(14.dp))
            .background(InkPanel.copy(alpha = 0.9f))
            .border(1.dp, InkLine, RoundedCornerShape(14.dp))
            .padding(10.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp)
    ) {
        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
            Text("송신 대상", color = InkText, fontWeight = FontWeight.SemiBold, fontSize = 14.sp)
            Text("자막·타이핑·상용구·음성", color = InkMuted, fontSize = 11.sp)
        }
        if (!roleTree && me.role == IntercomRole.LEAD) {
            ChipRow {
                listOf(
                    "all" to "전체",
                    "lead" to "총괄감독만",
                    "mid" to "부서감독",
                    "crew" to "팀원",
                    "ops" to "상황실"
                ).forEach { (id, label) ->
                    ScopeChip(label, me.transmitTarget == id) { controller.setTransmitTarget(id) }
                }
            }
            return
        }
        if (!roleTree) return

        if (me.role == IntercomRole.LEAD) {
            ChipRow {
                ScopeChip("감독", me.transmitScope != "teams") {
                    val ids = me.transmitPeerIds.ifEmpty {
                        participants.filter { it.role == IntercomRole.MID }.map { it.peerId }
                    }
                    controller.setTransmitScope("directors", peerIds = ids)
                }
                ScopeChip("팀", me.transmitScope == "teams") {
                    val slots = me.transmitTeamSlots.ifEmpty { listOf(1, 2, 3, 4) }
                    controller.setTransmitScope("teams", teamSlots = slots)
                }
            }
            if (me.transmitScope == "teams") {
                ChipRow {
                    TEAM_SLOTS.forEach { (slot, label) ->
                        ScopeChip(label, me.transmitTeamSlots.contains(slot)) {
                            val next = me.transmitTeamSlots.toMutableSet()
                            if (!next.add(slot)) next.remove(slot)
                            controller.setTransmitScope("teams", teamSlots = next.sorted())
                        }
                    }
                }
            } else {
                val directors = participants.filter { it.role == IntercomRole.MID }
                if (directors.isEmpty()) {
                    Text("입장한 감독이 없습니다", color = InkMuted, fontSize = 11.sp)
                } else {
                    ChipRow {
                        directors.forEach { peer ->
                            ScopeChip(peer.nickname, me.transmitPeerIds.contains(peer.peerId)) {
                                val next = me.transmitPeerIds.toMutableSet()
                                if (!next.add(peer.peerId)) next.remove(peer.peerId)
                                controller.setTransmitScope("directors", peerIds = next.toList())
                            }
                        }
                    }
                }
            }
        }

        if (me.role == IntercomRole.MID || me.role == IntercomRole.TEAM) {
            Text("내 팀원", color = InkMuted, fontSize = 11.sp)
            val mine = participants.filter {
                it.peerId != me.peerId &&
                    (it.role == IntercomRole.CREW || it.role == IntercomRole.TEAM) &&
                    MessageRouting.sameTeam(me.branchPath, it.branchPath)
            }
            if (mine.isEmpty()) {
                Text("입장한 팀원이 없습니다", color = InkMuted, fontSize = 11.sp)
            } else {
                ChipRow {
                    mine.forEach { peer ->
                        ScopeChip(peer.nickname, me.transmitPeerIds.contains(peer.peerId)) {
                            val next = me.transmitPeerIds.toMutableSet()
                            if (!next.add(peer.peerId)) next.remove(peer.peerId)
                            controller.setTransmitScope("members", peerIds = next.toList())
                        }
                    }
                }
            }
        }

        if (me.role.canSetCrossAllow) {
            Text("타 팀 소통 — 서로 허용해야 갑니다", color = InkMuted, fontSize = 11.sp)
            val others = participants.filter { peer ->
                if (peer.peerId == me.peerId) return@filter false
                if (MessageRouting.sameTeam(me.branchPath, peer.branchPath)) return@filter false
                if (me.role == IntercomRole.CREW) {
                    peer.role == IntercomRole.MID || peer.role == IntercomRole.TEAM
                } else {
                    peer.role == IntercomRole.CREW || peer.role == IntercomRole.TEAM
                }
            }
            if (others.isEmpty()) {
                Text("다른 팀 상대가 없습니다", color = InkMuted, fontSize = 11.sp)
            } else {
                ChipRow {
                    others.forEach { peer ->
                        val mineAllow = me.crossAllowPeerIds.contains(peer.peerId)
                        val theirs = peer.crossAllowPeerIds.contains(me.peerId)
                        val label = when {
                            mineAllow && theirs -> "${peer.nickname} 서로 허용"
                            mineAllow -> "${peer.nickname} 상대 대기"
                            else -> peer.nickname
                        }
                        ScopeChip(label, mineAllow && theirs) {
                            controller.setCrossAllow(peer.peerId, !mineAllow)
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun ChipRow(content: @Composable () -> Unit) {
    Row(
        modifier = Modifier.horizontalScroll(rememberScrollState()),
        horizontalArrangement = Arrangement.spacedBy(6.dp)
    ) {
        content()
    }
}

@Composable
private fun ScopeChip(label: String, on: Boolean, onClick: () -> Unit) {
    Text(
        text = label,
        color = if (on) androidx.compose.ui.graphics.Color.White else InkText,
        fontSize = 12.sp,
        fontWeight = FontWeight.SemiBold,
        modifier = Modifier
            .clip(RoundedCornerShape(10.dp))
            .background(if (on) InkAccent else InkBg)
            .border(1.dp, if (on) InkAccent else InkLine, RoundedCornerShape(10.dp))
            .padding(horizontal = 10.dp, vertical = 7.dp)
            .clickable(onClick = onClick)
    )
}

