package com.anyplan.intercom.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.Modifier
import com.anyplan.intercom.model.IntercomRole
import com.anyplan.intercom.model.TallyState
import com.anyplan.intercom.session.IntercomController
import com.anyplan.intercom.theme.InkAccent
import com.anyplan.intercom.theme.InkBg
import com.anyplan.intercom.theme.InkDanger
import com.anyplan.intercom.theme.InkLine
import com.anyplan.intercom.theme.InkMuted
import com.anyplan.intercom.theme.InkPanel
import com.anyplan.intercom.theme.InkPreview
import com.anyplan.intercom.theme.InkProgram
import com.anyplan.intercom.theme.InkText

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun RoomScreen(controller: IntercomController) {
    val self by controller.self.collectAsState()
    val room by controller.room.collectAsState()
    val captions by controller.captions.collectAsState()
    val interim by controller.interimCaption.collectAsState()
    val captionSize by controller.captionSize.collectAsState()
    val pttHeld by controller.pttHeld.collectAsState()
    val handsFree by controller.handsFree.collectAsState()
    val muted by controller.muted.collectAsState()
    val micLevel by controller.micLevel.collectAsState()
    val overallBadge by controller.overallBadge.collectAsState()
    val peerBadges by controller.peerBadges.collectAsState()
    val volumes by controller.volumes.collectAsState()
    val remoteMuted by controller.remoteMuted.collectAsState()
    val callFlash by controller.callFlashPeerId.collectAsState()
    val routeLabel by controller.routeLabel.collectAsState()
    val speechFallback by controller.speechFallback.collectAsState()
    val textDraft by controller.textDraft.collectAsState()
    val listenMuted by controller.listenMuted.collectAsState()

    var showParticipants by remember { mutableStateOf(false) }
    var showQr by remember { mutableStateOf(false) }
    var showTally by remember { mutableStateOf(false) }

    val me = self
    val state = room
    if (me == null || state == null) return

    val bg = when (me.tally) {
        TallyState.PREVIEW -> InkPreview.copy(alpha = 0.08f)
        TallyState.PROGRAM -> InkProgram.copy(alpha = 0.10f)
        else -> InkBg
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(bg)
            .verticalScroll(rememberScrollState())
            .padding(12.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(16.dp))
                .background(InkPanel.copy(alpha = 0.95f))
                .border(1.dp, InkLine, RoundedCornerShape(16.dp))
                .padding(12.dp)
        ) {
            Column(modifier = Modifier.weight(1f)) {
                Text("ROOM ${state.roomId}", color = InkMuted, fontSize = 11.sp)
                Text("${me.nickname} · ${me.role.label}", color = InkText, fontWeight = FontWeight.SemiBold, fontSize = 18.sp)
                Spacer(modifier = Modifier.height(6.dp))
                ConnectionBadgeChip(overallBadge)
                Text(routeLabel, color = InkMuted, fontSize = 11.sp)
            }
            Column(horizontalAlignment = Alignment.End) {
                SecondaryTextButton("참가자 ${state.participants.size}") { showParticipants = true }
                SecondaryTextButton("QR 초대") { showQr = true }
                SecondaryTextButton("나가기") { controller.leave() }
            }
        }

        AllCallBanner(
            active = state.allCallActive,
            canControl = me.role.canControlAllCall,
            onStart = { controller.startAllCall() },
            onStop = { controller.stopAllCall() }
        )

        ChannelTabs(active = me.channel, onChange = { controller.setChannel(it) })

        Column(
            modifier = Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(16.dp))
                .background(InkPanel.copy(alpha = 0.9f))
                .border(1.dp, InkLine, RoundedCornerShape(16.dp))
                .padding(12.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            Row {
                Text("송신", color = InkText, fontWeight = FontWeight.SemiBold)
                Spacer(modifier = Modifier.weight(1f))
                Text(
                    when {
                        muted -> "전체 뮤트"
                        handsFree -> "핸즈프리"
                        pttHeld -> "PTT ON"
                        else -> "대기"
                    },
                    color = InkMuted,
                    fontSize = 12.sp
                )
            }
            LevelMeter(if (muted) 0f else micLevel)
            PttButton(held = pttHeld, onHoldChange = { controller.setPttHeld(it) })
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                ToggleChip("핸즈프리", handsFree, false) { controller.setHandsFree(!handsFree) }
                ToggleChip("전체뮤트", muted, true) { controller.setMuted(!muted) }
            }
            ToggleChip(
                if (listenMuted) "소리 끔(자막만) ON" else "소리 끔(자막만)",
                listenMuted,
                false
            ) { controller.setListenMuted(!listenMuted) }
            Text(
                "원격 재생만 끕니다. 자막·상용구·내 송신은 그대로입니다.",
                color = InkMuted,
                fontSize = 11.sp
            )
        }

        MacroBar(role = me.role) { controller.sendMacro(it) }

        Column(
            modifier = Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(16.dp))
                .background(InkPanel.copy(alpha = 0.9f))
                .border(1.dp, InkLine, RoundedCornerShape(16.dp))
                .padding(12.dp)
        ) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text("자막", color = InkText, fontWeight = FontWeight.SemiBold)
                Spacer(modifier = Modifier.weight(1f))
                CaptionSizeRow(active = captionSize, onChange = { controller.setCaptionSize(it) })
            }
            Spacer(modifier = Modifier.height(8.dp))
            // 최신 자막이 위
            if (interim.isNotBlank()) {
                Text("나: $interim", color = Color.Cyan.copy(alpha = 0.9f), fontSize = captionSize.sp.sp)
            }
            captions.filter { it.interim }.forEach { line ->
                Text("${line.nickname}: ${line.text}", color = InkMuted, fontSize = captionSize.sp.sp)
            }
            captions.filter { !it.interim }.takeLast(30).asReversed().forEach { line ->
                Text("${line.nickname}: ${line.text}", color = InkText, fontSize = captionSize.sp.sp)
            }
            if (speechFallback) {
                Spacer(modifier = Modifier.height(8.dp))
                Row(verticalAlignment = Alignment.CenterVertically) {
                    OutlinedTextField(
                        value = textDraft,
                        onValueChange = { controller.setTextDraft(it) },
                        modifier = Modifier.weight(1f),
                        placeholder = { Text("텍스트 자막", color = InkMuted) },
                        colors = OutlinedTextFieldDefaults.colors(
                            focusedTextColor = InkText,
                            unfocusedTextColor = InkText,
                            focusedBorderColor = InkAccent,
                            unfocusedBorderColor = InkLine
                        )
                    )
                    SecondaryTextButton("전송") { controller.sendTextCaption() }
                }
            } else {
                Text("PTT·핸즈프리 송신 중에만 음성 자막(ko-KR)", color = InkMuted, fontSize = 11.sp)
            }
        }

        if (me.role.canControlTally) {
            SecondaryTextButton("탈리 패널") { showTally = true }
        }

        Column(
            modifier = Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(16.dp))
                .background(InkPanel.copy(alpha = 0.7f))
                .padding(12.dp)
        ) {
            Text("현장 참가자", color = InkText, fontWeight = FontWeight.SemiBold)
            Spacer(modifier = Modifier.height(8.dp))
            FlowRow(
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                state.participants.forEach { peer ->
                    val border = when {
                        callFlash == peer.peerId -> InkDanger
                        else -> tallyBorderColor(peer.tally)
                    }
                    Column(
                        modifier = Modifier
                            .fillMaxWidth(0.47f)
                            .clip(RoundedCornerShape(12.dp))
                            .background(InkBg)
                            .border(
                                width = if (peer.tally == TallyState.NONE && callFlash != peer.peerId) 1.dp else 3.dp,
                                color = border,
                                shape = RoundedCornerShape(12.dp)
                            )
                            .padding(10.dp)
                    ) {
                        Text(
                            if (peer.peerId == me.peerId) "${peer.nickname} (나)" else peer.nickname,
                            color = InkText,
                            fontWeight = FontWeight.Medium,
                            maxLines = 1
                        )
                        Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            RoleBadgeChip(peer.role)
                            Text(peer.channel.wire, color = InkMuted, fontSize = 11.sp)
                        }
                    }
                }
            }
        }
    }

    if (showParticipants) {
        AlertDialog(
            onDismissRequest = { showParticipants = false },
            confirmButton = { SecondaryTextButton("닫기") { showParticipants = false } },
            title = { Text("참가자", color = InkText) },
            containerColor = InkPanel,
            text = {
                Column(modifier = Modifier.verticalScroll(rememberScrollState())) {
                    state.participants.forEach { peer ->
                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(vertical = 8.dp)
                                .clip(RoundedCornerShape(12.dp))
                                .background(InkBg)
                                .border(
                                    2.dp,
                                    if (callFlash == peer.peerId) InkDanger else tallyBorderColor(peer.tally),
                                    RoundedCornerShape(12.dp)
                                )
                                .padding(12.dp)
                        ) {
                            Text(
                                if (peer.peerId == me.peerId) "${peer.nickname} (나)" else peer.nickname,
                                color = InkText,
                                fontWeight = FontWeight.Bold
                            )
                            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                RoleBadgeChip(peer.role)
                                Text(peer.channel.wire, color = InkMuted, fontSize = 12.sp)
                                peerBadges[peer.peerId]?.let { ConnectionBadgeChip(it) }
                            }
                            if (peer.peerId != me.peerId) {
                                VolumeSlider(
                                    value = volumes[peer.peerId] ?: 1f,
                                    onChange = { controller.setVolume(peer.peerId, it) }
                                )
                                Row(verticalAlignment = Alignment.CenterVertically) {
                                    Text("뮤트", color = InkMuted)
                                    Spacer(modifier = Modifier.weight(1f))
                                    Switch(
                                        checked = remoteMuted[peer.peerId] == true,
                                        onCheckedChange = { controller.setPeerMuted(peer.peerId, it) },
                                        colors = SwitchDefaults.colors(checkedTrackColor = InkDanger)
                                    )
                                }
                                Button(
                                    onClick = { controller.callPeer(peer.peerId) },
                                    colors = ButtonDefaults.buttonColors(containerColor = InkDanger),
                                    modifier = Modifier.fillMaxWidth()
                                ) { Text("CALL") }
                            }
                        }
                    }
                }
            }
        )
    }

    if (showQr) {
        AlertDialog(
            onDismissRequest = { showQr = false },
            confirmButton = { SecondaryTextButton("닫기") { showQr = false } },
            title = { Text("QR 초대", color = InkText) },
            containerColor = InkPanel,
            text = {
                Column(horizontalAlignment = Alignment.CenterHorizontally) {
                    val url = "intercom://join?room=${state.roomId}"
                    QrImage(url, modifier = Modifier.height(220.dp).fillMaxWidth())
                    Text(url, color = InkMuted, fontSize = 12.sp)
                }
            }
        )
    }

    if (showTally) {
        AlertDialog(
            onDismissRequest = { showTally = false },
            confirmButton = { SecondaryTextButton("닫기") { showTally = false } },
            title = { Text("탈리 패널", color = InkText) },
            containerColor = InkPanel,
            text = {
                Column {
                    val cameras = state.participants.filter { it.role.isTallyTarget }
                    if (cameras.isEmpty()) {
                        Text("영상 역할 참가자가 없습니다.", color = InkMuted)
                    } else {
                        cameras.forEach { peer ->
                            Text(peer.nickname, color = InkText, fontWeight = FontWeight.Bold)
                            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                listOf(TallyState.NONE, TallyState.PREVIEW, TallyState.PROGRAM).forEach { tally ->
                                    val label = when (tally) {
                                        TallyState.NONE -> "OFF"
                                        TallyState.PREVIEW -> "PVW"
                                        TallyState.PROGRAM -> "PGM"
                                    }
                                    val active = peer.tally == tally
                                    val color = when (tally) {
                                        TallyState.NONE -> InkLine
                                        TallyState.PREVIEW -> InkPreview
                                        TallyState.PROGRAM -> InkProgram
                                    }
                                    Button(
                                        onClick = { controller.setTally(peer.peerId, tally) },
                                        colors = ButtonDefaults.buttonColors(
                                            containerColor = if (active) color else InkBg
                                        ),
                                        modifier = Modifier.weight(1f)
                                    ) { Text(label, fontSize = 12.sp) }
                                }
                            }
                            Spacer(modifier = Modifier.height(8.dp))
                        }
                    }
                }
            }
        )
    }
}

@Composable
private fun ToggleChip(label: String, active: Boolean, danger: Boolean, onClick: () -> Unit) {
    Button(
        onClick = onClick,
        modifier = Modifier,
        colors = ButtonDefaults.buttonColors(
            containerColor = when {
                active && danger -> InkDanger
                active -> InkAccent
                else -> InkBg
            },
            contentColor = if (active) Color.White else InkText
        ),
        shape = RoundedCornerShape(12.dp)
    ) {
        Text(label, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
    }
}
