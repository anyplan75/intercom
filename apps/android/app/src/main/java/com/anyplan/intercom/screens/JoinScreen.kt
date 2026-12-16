package com.anyplan.intercom.screens

import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ExposedDropdownMenuBox
import androidx.compose.material3.ExposedDropdownMenuDefaults
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.anyplan.intercom.BuildConfig
import com.anyplan.intercom.InviteLink
import com.anyplan.intercom.model.ChannelId
import com.anyplan.intercom.model.EntryMode
import com.anyplan.intercom.model.IntercomRole
import com.anyplan.intercom.model.JoinFormValues
import com.anyplan.intercom.session.IntercomController
import com.anyplan.intercom.theme.InkAccent
import com.anyplan.intercom.theme.InkBg
import com.anyplan.intercom.theme.InkDanger
import com.anyplan.intercom.theme.InkLine
import com.anyplan.intercom.theme.InkMuted
import com.anyplan.intercom.theme.InkPanel
import com.anyplan.intercom.theme.InkText
import com.journeyapps.barcodescanner.ScanContract
import com.journeyapps.barcodescanner.ScanOptions
import kotlinx.coroutines.delay

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun JoinScreen(controller: IntercomController) {
    val joining by controller.joining.collectAsState()
    val error by controller.error.collectAsState()
    val pendingInvite by controller.pendingInvite.collectAsState()

    var serverUrl by remember { mutableStateOf(defaultSignalingUrl()) }
    var showAdvanced by remember { mutableStateOf(false) }
    var nickname by remember { mutableStateOf("") }
    var hostScreen by remember { mutableStateOf(true) }
    var inviteSecret by remember { mutableStateOf("") }
    var role by remember { mutableStateOf(IntercomRole.CREW) }
    var channel by remember { mutableStateOf(ChannelId.ALL) }
    var scanNote by remember { mutableStateOf<String?>(null) }
    var didAutoHost by remember { mutableStateOf(false) }

    val scanLauncher = rememberLauncherForActivityResult(ScanContract()) { result ->
        val raw = result.contents ?: return@rememberLauncherForActivityResult
        val parsed = InviteLink.parse(raw)
        parsed.second?.let { serverUrl = it }
        if (!parsed.first.isNullOrBlank()) {
            inviteSecret = parsed.first.orEmpty()
            hostScreen = false
            scanNote = "QR에서 초대 비밀번호를 읽었습니다."
        } else {
            scanNote = "QR에서 초대 정보를 찾지 못했습니다."
        }
    }

    fun startHost() {
        if (joining || serverUrl.isBlank()) return
        controller.join(
            JoinFormValues(
                serverUrl = serverUrl.trim().trimEnd('/'),
                roomId = "",
                nickname = nickname.trim().ifBlank { "총괄" },
                entryMode = EntryMode.HOST,
                inviteSecret = controller.loadHostInvite(),
                role = IntercomRole.LEAD,
                channel = ChannelId.ALL
            )
        )
    }

    LaunchedEffect(pendingInvite) {
        pendingInvite?.let {
            inviteSecret = it
            hostScreen = false
            controller.setPendingInvite(null)
        }
    }

    LaunchedEffect(Unit) {
        delay(700)
        if (!didAutoHost && hostScreen && pendingInvite.isNullOrBlank() && inviteSecret.isBlank()) {
            didAutoHost = true
            startHost()
        }
    }

    val fieldColors = OutlinedTextFieldDefaults.colors(
        focusedTextColor = InkText,
        unfocusedTextColor = InkText,
        focusedBorderColor = InkAccent,
        unfocusedBorderColor = InkLine,
        focusedLabelColor = InkMuted,
        unfocusedLabelColor = InkMuted,
        cursorColor = InkAccent
    )

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(InkBg)
            .verticalScroll(rememberScrollState())
            .padding(20.dp),
        verticalArrangement = Arrangement.Center
    ) {
        Text("SMART INTERCOM", color = InkMuted, fontSize = 12.sp)
        Spacer(modifier = Modifier.height(6.dp))
        Text("스마트인터컴", color = InkText, fontSize = 30.sp)
        Spacer(modifier = Modifier.height(8.dp))
        Text(
            if (hostScreen) {
                "앱을 연 호스트는 총괄로 바로 시작합니다. 참가자는 비밀번호·QR·문자 링크로 들어옵니다."
            } else {
                "초대 비밀번호만 입력하거나 QR을 찍으면 됩니다. 서버 주소는 빌드 설정·자동을 씁니다."
            },
            color = InkMuted,
            fontSize = 14.sp
        )
        Spacer(modifier = Modifier.height(20.dp))

        Column(
            modifier = Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(18.dp))
                .background(InkPanel)
                .border(1.dp, InkLine, RoundedCornerShape(18.dp))
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Button(
                    onClick = { hostScreen = true },
                    modifier = Modifier.weight(1f),
                    colors = ButtonDefaults.buttonColors(
                        containerColor = if (hostScreen) InkAccent else InkBg
                    )
                ) { Text("총괄로 시작", fontSize = 13.sp) }
                Button(
                    onClick = { hostScreen = false },
                    modifier = Modifier.weight(1f),
                    colors = ButtonDefaults.buttonColors(
                        containerColor = if (!hostScreen) InkAccent else InkBg
                    )
                ) { Text("비밀번호로 입장", fontSize = 13.sp) }
            }
            if (hostScreen) {
                Text(
                    "역할: 총괄감독 (공연 트리). 시작하면 참가자용 QR과 문자 링크가 나옵니다.",
                    color = InkMuted,
                    fontSize = 12.sp
                )
            } else {
                OutlinedTextField(
                    value = inviteSecret,
                    onValueChange = { inviteSecret = it },
                    label = { Text("초대 비밀번호") },
                    modifier = Modifier.fillMaxWidth(),
                    colors = fieldColors,
                    singleLine = true
                )
                Text(
                    "QR 찍기",
                    color = InkMuted,
                    fontSize = 13.sp,
                    modifier = Modifier
                        .clickable {
                            scanLauncher.launch(
                                ScanOptions()
                                    .setDesiredBarcodeFormats(ScanOptions.QR_CODE)
                                    .setPrompt("초대 QR을 비추세요")
                                    .setBeepEnabled(false)
                            )
                        }
                        .padding(vertical = 4.dp)
                )
                scanNote?.let { Text(it, color = InkMuted, fontSize = 12.sp) }
            }
            OutlinedTextField(
                value = nickname,
                onValueChange = { nickname = it },
                label = { Text("닉네임") },
                modifier = Modifier.fillMaxWidth(),
                colors = fieldColors,
                singleLine = true
            )

            if (!hostScreen) {
                Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    RoleDropdown(
                        value = role,
                        onChange = {
                            role = it
                            channel = it.defaultChannel
                        },
                        modifier = Modifier.weight(1f),
                        colors = fieldColors
                    )
                    ChannelDropdown(
                        value = channel,
                        onChange = { channel = it },
                        modifier = Modifier.weight(1f),
                        colors = fieldColors
                    )
                }
            }

            Text(
                if (showAdvanced) "고급 설정 숨기기" else "고급 설정 (서버 URL)",
                color = InkMuted,
                fontSize = 12.sp,
                modifier = Modifier
                    .clickable { showAdvanced = !showAdvanced }
                    .padding(vertical = 4.dp)
            )
            if (showAdvanced) {
                OutlinedTextField(
                    value = serverUrl,
                    onValueChange = { serverUrl = it },
                    label = { Text("시그널링 URL (보통 비움)") },
                    modifier = Modifier.fillMaxWidth(),
                    colors = fieldColors,
                    singleLine = true
                )
            }
            if (serverUrl.isBlank()) {
                Text(
                    "서버 주소가 없습니다. 고급 설정에서 URL을 넣거나 local.properties 에 intercom.signaling.url 을 넣으세요.",
                    color = InkDanger.copy(alpha = 0.9f),
                    fontSize = 12.sp
                )
            }

            if (!error.isNullOrBlank()) {
                Text(
                    error.orEmpty(),
                    color = InkDanger,
                    fontSize = 13.sp,
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(12.dp))
                        .background(InkDanger.copy(alpha = 0.12f))
                        .padding(10.dp)
                )
            }

            val canSubmit = !joining &&
                serverUrl.isNotBlank() &&
                (hostScreen || (inviteSecret.trim().length >= 4 && nickname.isNotBlank()))

            Button(
                onClick = {
                    if (hostScreen) {
                        startHost()
                    } else {
                        controller.join(
                            JoinFormValues(
                                serverUrl = serverUrl.trim().trimEnd('/'),
                                roomId = "",
                                nickname = nickname.trim(),
                                entryMode = EntryMode.JOIN,
                                inviteSecret = inviteSecret.trim(),
                                role = role,
                                channel = channel
                            )
                        )
                    }
                },
                enabled = canSubmit,
                modifier = Modifier.fillMaxWidth().height(50.dp),
                colors = ButtonDefaults.buttonColors(
                    containerColor = InkAccent,
                    disabledContainerColor = InkLine
                ),
                shape = RoundedCornerShape(14.dp)
            ) {
                Text(
                    when {
                        joining && hostScreen -> "총괄 세션 시작 중…"
                        joining -> "입장 중…"
                        hostScreen -> "총괄로 시작 (마이크 허용)"
                        else -> "입장 (마이크 허용)"
                    }
                )
            }
        }
    }
}

private fun defaultSignalingUrl(): String {
    val fromBuild = BuildConfig.SIGNALING_URL.trim().trimEnd('/')
    if (fromBuild.isNotEmpty()) return fromBuild
    return if (BuildConfig.DEBUG) "http://127.0.0.1:3100" else ""
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun RoleDropdown(
    value: IntercomRole,
    onChange: (IntercomRole) -> Unit,
    modifier: Modifier,
    colors: androidx.compose.material3.TextFieldColors
) {
    var expanded by remember { mutableStateOf(false) }
    ExposedDropdownMenuBox(expanded = expanded, onExpandedChange = { expanded = it }, modifier = modifier) {
        OutlinedTextField(
            value = value.label,
            onValueChange = {},
            readOnly = true,
            label = { Text("역할 그룹") },
            trailingIcon = { ExposedDropdownMenuDefaults.TrailingIcon(expanded) },
            modifier = Modifier.menuAnchor().fillMaxWidth(),
            colors = colors
        )
        ExposedDropdownMenu(expanded = expanded, onDismissRequest = { expanded = false }) {
            IntercomRole.joinPickerEntries.forEach { item ->
                DropdownMenuItem(
                    text = { Text(item.label) },
                    onClick = {
                        onChange(item)
                        expanded = false
                    }
                )
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun ChannelDropdown(
    value: ChannelId,
    onChange: (ChannelId) -> Unit,
    modifier: Modifier,
    colors: androidx.compose.material3.TextFieldColors
) {
    var expanded by remember { mutableStateOf(false) }
    ExposedDropdownMenuBox(expanded = expanded, onExpandedChange = { expanded = it }, modifier = modifier) {
        OutlinedTextField(
            value = value.label,
            onValueChange = {},
            readOnly = true,
            label = { Text("채널") },
            trailingIcon = { ExposedDropdownMenuDefaults.TrailingIcon(expanded) },
            modifier = Modifier.menuAnchor().fillMaxWidth(),
            colors = colors
        )
        ExposedDropdownMenu(expanded = expanded, onDismissRequest = { expanded = false }) {
            ChannelId.entries.forEach { item ->
                DropdownMenuItem(
                    text = { Text(item.label) },
                    onClick = {
                        onChange(item)
                        expanded = false
                    }
                )
            }
        }
    }
}
