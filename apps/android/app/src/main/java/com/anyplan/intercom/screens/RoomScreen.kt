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
import androidx.compose.foundation.layout.width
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
import android.content.Intent
import android.net.Uri
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.Alignment
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.Modifier
import com.anyplan.intercom.BuildConfig
import com.anyplan.intercom.InviteLink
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
    val connections by controller.connections.collectAsState()
    val connectionsBusy by controller.connectionsBusy.collectAsState()

    var showParticipants by remember { mutableStateOf(false) }
    var showQr by remember { mutableStateOf(false) }
    var showTally by remember { mutableStateOf(false) }
    var showMore by remember { mutableStateOf(false) }
    var showStageMonitor by remember { mutableStateOf(false) }

    val inviteSecret by controller.inviteSecret.collectAsState()
    val isHostSession by controller.isHostSession.collectAsState()

    LaunchedEffect(isHostSession, inviteSecret) {
        if (isHostSession && inviteSecret.isNotBlank()) showQr = true
    }

    val me = self
    val state = room
    if (me == null || state == null) return


    val bg = when (me.tally) {
        TallyState.PREVIEW -> InkPreview.copy(alpha = 0.08f)
        TallyState.PROGRAM -> InkProgram.copy(alpha = 0.08f)
        else -> InkBg
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(bg)
            .padding(12.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp)
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(14.dp))
                .background(InkPanel.copy(alpha = 0.95f))
                .border(1.dp, InkLine, RoundedCornerShape(14.dp))
                .padding(10.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Column(modifier = Modifier.weight(1f)) {
                Text("${me.nickname} · ${me.role.label}", color = InkText, fontWeight = FontWeight.SemiBold, fontSize = 15.sp, maxLines = 1)
                Text(if (isHostSession) "총괄 세션" else "연결됨", color = InkMuted, fontSize = 11.sp)
            }
            ConnectionBadgeChip(overallBadge)
            Spacer(modifier = Modifier.width(6.dp))
            SecondaryTextButton("모니터") { showStageMonitor = true }
            SecondaryTextButton(if (showMore) "닫기" else "기타") { showMore = !showMore }
            SecondaryTextButton("나가기") { controller.leave() }
        }

        if (state.allCallActive) {
            AllCallBanner(
                active = true,
                canControl = me.role.canControlAllCall,
                onStart = { controller.startAllCall() },
                onStop = { controller.stopAllCall() }
            )
        }

        ChannelTabs(active = me.channel, onChange = { controller.setChannel(it) })

        Column(
            modifier = Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(14.dp))
                .background(InkPanel.copy(alpha = 0.9f))
                .border(1.dp, InkLine, RoundedCornerShape(14.dp))
                .padding(10.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp)
        ) {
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
            LevelMeter(if (muted) 0f else micLevel)
            PttButton(held = pttHeld, onHoldChange = { controller.setPttHeld(it) })
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                ToggleChip("핸즈프리", handsFree, false) { controller.setHandsFree(!handsFree) }
                ToggleChip("뮤트", muted, true) { controller.setMuted(!muted) }
            }
        }

        if (showMore) {
            Column(
                modifier = Modifier
                    .weight(1f)
                    .verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(14.dp))
                        .background(InkPanel.copy(alpha = 0.9f))
                        .border(1.dp, InkLine, RoundedCornerShape(14.dp))
                        .padding(12.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    Text("설정", color = InkText, fontWeight = FontWeight.SemiBold)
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
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text("자막 크기", color = InkMuted, fontSize = 12.sp)
                        Spacer(modifier = Modifier.width(8.dp))
                        CaptionSizeRow(active = captionSize, onChange = { controller.setCaptionSize(it) })
                    }
                }
                if (me.role == IntercomRole.LEAD) {
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(14.dp))
                            .background(InkPanel.copy(alpha = 0.9f))
                            .border(1.dp, InkLine, RoundedCornerShape(14.dp))
                            .padding(12.dp),
                        verticalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        Text("연결 온오프", color = InkText, fontWeight = FontWeight.SemiBold)
                        Text(
                            "끄면 해당 연결이 스마트컴에 붙지 않습니다. 총괄만 바꿉니다.",
                            color = InkMuted,
                            fontSize = 11.sp
                        )
                        ConnectionFlags.options.forEach { (flag, label) ->
                            val on = connections.valueOf(flag)
                            ToggleChip(
                                "$label ${if (on) "켜짐" else "꺼짐"}",
                                on,
                                false
                            ) {
                                if (!connectionsBusy) controller.setConnection(flag, !on)
                            }
                        }
                    }
                }
                if (me.role.canControlAllCall) {
                    AllCallBanner(
                        active = state.allCallActive,
                        canControl = true,
                        onStart = { controller.startAllCall() },
                        onStop = { controller.stopAllCall() }
                    )
                }
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    SecondaryTextButton("참가자 ${state.participants.size}") { showParticipants = true }
                    SecondaryTextButton("QR 초대") { showQr = true }
                    if (me.role.canControlTally) {
                        SecondaryTextButton("탈리") { showTally = true }
                    }
                }
                Text(routeLabel, color = InkMuted, fontSize = 11.sp)
            }
        } else {
            Column(
                modifier = Modifier
                    .weight(1f)
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(14.dp))
                    .background(InkPanel.copy(alpha = 0.9f))
                    .border(1.dp, InkLine, RoundedCornerShape(14.dp))
                    .padding(12.dp)
            ) {
                Text("자막", color = InkText, fontWeight = FontWeight.SemiBold)
                Spacer(modifier = Modifier.height(8.dp))
                val captionScroll = rememberScrollState()
                LaunchedEffect(captions.size, interim) {
                    captionScroll.animateScrollTo(captionScroll.maxValue)
                }
                Column(modifier = Modifier.weight(1f).verticalScroll(captionScroll)) {
                    // 위=오래된 것, 아래=최신
                    captions.filter { !it.interim }.takeLast(30).forEach { line ->
                        Text("${line.nickname}: ${line.text}", color = InkText, fontSize = captionSize.sp.sp)
                    }
                    captions.filter { it.interim }.forEach { line ->
                        Text("${line.nickname}: ${line.text}", color = InkMuted, fontSize = captionSize.sp.sp)
                    }
                    if (interim.isNotBlank()) {
                        Text("나: $interim", color = Color.Cyan.copy(alpha = 0.9f), fontSize = captionSize.sp.sp)
                    }
                }
                Spacer(modifier = Modifier.height(8.dp))
                Row(verticalAlignment = Alignment.CenterVertically) {
                    OutlinedTextField(
                        value = textDraft,
                        onValueChange = { controller.setTextDraft(it) },
                        modifier = Modifier.weight(1f),
                        placeholder = {
                            Text(
                                if (speechFallback) "텍스트 자막" else "메시지 입력",
                                color = InkMuted
                            )
                        },
                        colors = OutlinedTextFieldDefaults.colors(
                            focusedTextColor = InkText,
                            unfocusedTextColor = InkText,
                            focusedBorderColor = InkAccent,
                            unfocusedBorderColor = InkLine
                        )
                    )
                    SecondaryTextButton("전송") { controller.sendTextCaption() }
                }
            }
            MacroBar(role = me.role, onSend = { controller.sendMacro(it) }, compact = true)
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
        val context = LocalContext.current
        val signaling = BuildConfig.SIGNALING_URL.trim().trimEnd('/').ifBlank {
            if (BuildConfig.DEBUG) "http://127.0.0.1:3100" else ""
        }
        val url = InviteLink.shareUrl(signaling, inviteSecret)
        AlertDialog(
            onDismissRequest = { showQr = false },
            confirmButton = { SecondaryTextButton("닫기") { showQr = false } },
            title = { Text("QR 초대", color = InkText) },
            containerColor = InkPanel,
            text = {
                Column(horizontalAlignment = Alignment.CenterHorizontally) {
                    Text(
                        "스캔하면 바로 입장 준비가 됩니다. QR을 못 쓰면 비밀번호만 알려 주세요.",
                        color = InkMuted,
                        fontSize = 13.sp
                    )
                    if (inviteSecret.isNotBlank()) {
                        Text(inviteSecret, color = InkText, fontSize = 22.sp, fontWeight = FontWeight.Bold)
                    }
                    QrImage(url, modifier = Modifier.height(220.dp).fillMaxWidth())
                    Spacer(modifier = Modifier.height(8.dp))
                    SecondaryTextButton("문자로 보내기") {
                        val body = "스마트인터컴 입장 링크\n$url"
                        val sms = Intent(Intent.ACTION_SENDTO, Uri.parse("smsto:")).apply {
                            putExtra("sms_body", body)
                        }
                        val share = Intent(Intent.ACTION_SEND).apply {
                            type = "text/plain"
                            putExtra(Intent.EXTRA_TEXT, body)
                        }
                        runCatching { context.startActivity(sms) }
                            .onFailure { context.startActivity(Intent.createChooser(share, "문자로 보내기")) }
                    }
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

    if (showStageMonitor) {
        StageMonitorDialog(
            roomId = state.roomId,
            captions = captions,
            interim = interim,
            selfRole = me.role,
            selfNickname = me.nickname,
            onClose = { showStageMonitor = false }
        )
    }
}

@Composable
private fun StageMonitorDialog(
    roomId: String,
    captions: List<com.anyplan.intercom.model.CaptionLine>,
    interim: String,
    selfRole: IntercomRole,
    selfNickname: String,
    onClose: () -> Unit
) {
    val lastFinal = captions.lastOrNull { !it.interim }
    val remoteInterim = captions.lastOrNull { it.interim }
    val latestText = when {
        interim.isNotBlank() -> interim
        remoteInterim != null -> remoteInterim.text
        else -> lastFinal?.text.orEmpty()
    }
    val latestNick = when {
        interim.isNotBlank() -> selfNickname
        remoteInterim != null -> remoteInterim.nickname
        else -> lastFinal?.nickname.orEmpty()
    }
    val recent = captions.filter { !it.interim }.takeLast(4)
    AlertDialog(
        onDismissRequest = onClose,
        confirmButton = {
            Button(onClick = onClose) { Text("모니터 종료") }
        },
        title = { Text("Stage Monitor") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                if (latestText.isBlank()) {
                    Text("자막 대기 중", color = InkMuted, fontSize = 20.sp)
                } else {
                    Text(
                        "[${selfRole.label}] $latestNick",
                        color = Color(selfRole.colorHex),
                        fontWeight = FontWeight.Bold,
                        fontSize = 16.sp
                    )
                    Text(
                        latestText,
                        color = Color(selfRole.colorHex),
                        fontWeight = FontWeight.SemiBold,
                        fontSize = 28.sp
                    )
                }
                recent.forEach { line ->
                    Text(
                        "${line.nickname}: ${line.text}",
                        color = InkMuted,
                        fontSize = 14.sp,
                        maxLines = 2
                    )
                }
            }
        },
        containerColor = InkBg
    )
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
