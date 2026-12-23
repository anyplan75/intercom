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
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.anyplan.intercom.BuildConfig
import com.anyplan.intercom.InviteLink
import com.anyplan.intercom.model.ChannelId
import com.anyplan.intercom.model.EntryMode
import com.anyplan.intercom.model.IntercomRole
import com.anyplan.intercom.model.JoinFormValues
import com.anyplan.intercom.model.digitsPhone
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
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun JoinScreen(controller: IntercomController) {
    val joining by controller.joining.collectAsState()
    val error by controller.error.collectAsState()
    val overlapRooms by controller.overlapRooms.collectAsState()
    val pendingInvite by controller.pendingInvite.collectAsState()

    var serverUrl by remember { mutableStateOf(defaultSignalingUrl()) }
    var nickname by remember { mutableStateOf("") }
    var phone by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    // 태블릿만 총괄을 고를 수 있다. 폰은 항상 게스트. 이전 선택은 기억하지 않는다.
    val canChooseLead = LocalConfiguration.current.smallestScreenWidthDp >= 600
    var hostScreen by remember { mutableStateOf(false) }
    var choseStart by remember { mutableStateOf(!canChooseLead) }
    var inviteSecret by remember { mutableStateOf("") }
    val loginReady = nickname.trim().isNotEmpty() &&
        digitsPhone(phone).length in 10..11 &&
        password.trim().length >= 4
    var role by remember { mutableStateOf(IntercomRole.CREW) }
    var channel by remember { mutableStateOf(ChannelId.ALL) }
    var scanNote by remember { mutableStateOf<String?>(null) }

    val scanLauncher = rememberLauncherForActivityResult(ScanContract()) { result ->
        val raw = result.contents ?: return@rememberLauncherForActivityResult
        val parsed = InviteLink.parse(raw)
        parsed.second?.let { serverUrl = it }
        if (!parsed.first.isNullOrBlank()) {
            inviteSecret = parsed.first.orEmpty()
            password = parsed.first.orEmpty()
            hostScreen = false
            choseStart = true
            scanNote = "QR에서 비밀번호를 읽었습니다."
        } else {
            scanNote = "QR에서 초대 정보를 찾지 못했습니다."
        }
    }

    fun startHost() {
        if (joining || serverUrl.isBlank() || !loginReady) return
        controller.join(
            JoinFormValues(
                serverUrl = serverUrl.trim().trimEnd('/'),
                roomId = "",
                nickname = nickname.trim().ifBlank { "총괄" },
                entryMode = EntryMode.HOST,
                inviteSecret = password.trim().ifBlank { controller.loadHostInvite() },
                phone = phone,
                password = password,
                role = IntercomRole.LEAD,
                channel = ChannelId.ALL
            )
        )
    }

    LaunchedEffect(pendingInvite) {
        pendingInvite?.let {
            inviteSecret = it
            password = it
            hostScreen = false
            choseStart = true
            controller.setPendingInvite(null)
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
            when {
                !choseStart -> "이름·전화번호·비밀번호로 로그인한 뒤 총괄인지 게스트인지 고릅니다."
                hostScreen -> "총괄로 시작합니다. 이름·전화번호·비밀번호로 로그인합니다."
                else -> "게스트로 입장합니다. 이름·전화번호·비밀번호를 입력합니다."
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
            if (canChooseLead) {
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Button(
                        onClick = {
                            hostScreen = true
                            choseStart = true
                        },
                        modifier = Modifier.weight(1f),
                        colors = ButtonDefaults.buttonColors(
                            containerColor = if (choseStart && hostScreen) InkAccent else InkBg
                        )
                    ) { Text("총괄", fontSize = 13.sp) }
                    Button(
                        onClick = {
                            hostScreen = false
                            choseStart = true
                        },
                        modifier = Modifier.weight(1f),
                        colors = ButtonDefaults.buttonColors(
                            containerColor = if (choseStart && !hostScreen) InkAccent else InkBg
                        )
                    ) { Text("게스트", fontSize = 13.sp) }
                }
            } else {
                Text("안드로이드 폰은 게스트로만 입장합니다.", color = InkMuted, fontSize = 12.sp)
            }
            if (choseStart && hostScreen) {
                Text(
                    "역할: 총괄감독 (공연 트리). 시작하면 참가자용 QR과 문자 링크가 나옵니다.",
                    color = InkMuted,
                    fontSize = 12.sp
                )
            } else if (choseStart) {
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
                label = { Text("이름") },
                modifier = Modifier.fillMaxWidth(),
                colors = fieldColors,
                singleLine = true
            )
            OutlinedTextField(
                value = phone,
                onValueChange = { phone = it },
                label = { Text("전화번호") },
                modifier = Modifier.fillMaxWidth(),
                colors = fieldColors,
                singleLine = true,
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Phone)
            )
            OutlinedTextField(
                value = password,
                onValueChange = { password = it },
                label = { Text("비밀번호") },
                modifier = Modifier.fillMaxWidth(),
                colors = fieldColors,
                singleLine = true,
                visualTransformation = PasswordVisualTransformation(),
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password)
            )

            if (choseStart && !hostScreen) {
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

            if (serverUrl.isBlank()) {
                Text(
                    "연결 설정이 없습니다. 앱을 다시 설치해 주세요.",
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

            if (overlapRooms.isNotEmpty()) {
                Text(
                    "같은 비밀번호의 방이 여러 개입니다. 들어갈 방을 고르세요.",
                    color = InkMuted,
                    fontSize = 12.sp
                )
                overlapRooms.forEach { roomId ->
                    Button(
                        onClick = {
                            controller.join(
                                JoinFormValues(
                                    serverUrl = serverUrl.trim().trimEnd('/'),
                                    roomId = roomId,
                                    nickname = nickname.trim(),
                                    entryMode = EntryMode.JOIN,
                                    inviteSecret = inviteSecret.trim().ifBlank { password.trim() },
                                    phone = phone,
                                    password = password,
                                    role = if (role == IntercomRole.LEAD) IntercomRole.CREW else role,
                                    channel = channel
                                )
                            )
                        },
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Text(roomId)
                    }
                }
            }

            val canSubmit = choseStart && !joining &&
                serverUrl.isNotBlank() &&
                loginReady &&
                ((hostScreen && canChooseLead) || !hostScreen)

            Button(
                onClick = {
                    if (hostScreen && canChooseLead) {
                        startHost()
                    } else if (!hostScreen) {
                        controller.join(
                            JoinFormValues(
                                serverUrl = serverUrl.trim().trimEnd('/'),
                                roomId = "",
                                nickname = nickname.trim(),
                                entryMode = EntryMode.JOIN,
                                inviteSecret = inviteSecret.trim().ifBlank { password.trim() },
                                phone = phone,
                                password = password,
                                role = if (role == IntercomRole.LEAD) IntercomRole.CREW else role,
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
                        !choseStart -> "총괄 또는 게스트를 고르세요"
                        hostScreen -> "총괄로 시작 (마이크 허용)"
                        else -> "게스트로 입장 (마이크 허용)"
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
