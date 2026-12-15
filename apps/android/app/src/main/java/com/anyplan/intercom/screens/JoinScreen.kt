package com.anyplan.intercom.screens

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

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun JoinScreen(controller: IntercomController) {
    val joining by controller.joining.collectAsState()
    val error by controller.error.collectAsState()
    val pendingRoom by controller.pendingRoom.collectAsState()

    var serverUrl by remember { mutableStateOf(defaultSignalingUrl()) }
    var showAdvanced by remember { mutableStateOf(false) }
    var roomId by remember { mutableStateOf("") }
    var nickname by remember { mutableStateOf("") }
    var entryMode by remember { mutableStateOf(EntryMode.JOIN) }
    var inviteSecret by remember { mutableStateOf("") }
    var role by remember { mutableStateOf(IntercomRole.CREW) }
    var channel by remember { mutableStateOf(ChannelId.VIDEO) }

    LaunchedEffect(pendingRoom) {
        pendingRoom?.let {
            roomId = it
            controller.setPendingRoom(null)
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
            "방 번호와 초대 비밀번호로 입장합니다. 서버 주소는 빌드 설정·자동을 씁니다.",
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
            OutlinedTextField(
                value = roomId,
                onValueChange = { roomId = it.uppercase() },
                label = { Text("방 번호") },
                modifier = Modifier.fillMaxWidth(),
                colors = fieldColors,
                singleLine = true
            )
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Button(
                    onClick = { entryMode = EntryMode.HOST },
                    modifier = Modifier.weight(1f),
                    colors = ButtonDefaults.buttonColors(
                        containerColor = if (entryMode == EntryMode.HOST) InkAccent else InkBg
                    )
                ) { Text("방 만들기", fontSize = 13.sp) }
                Button(
                    onClick = { entryMode = EntryMode.JOIN },
                    modifier = Modifier.weight(1f),
                    colors = ButtonDefaults.buttonColors(
                        containerColor = if (entryMode == EntryMode.JOIN) InkAccent else InkBg
                    )
                ) { Text("입장", fontSize = 13.sp) }
            }
            OutlinedTextField(
                value = inviteSecret,
                onValueChange = { inviteSecret = it },
                label = {
                    Text(
                        if (entryMode == EntryMode.HOST) "초대 비밀번호(정하기)"
                        else "초대 비밀번호(받은 값)"
                    )
                },
                modifier = Modifier.fillMaxWidth(),
                colors = fieldColors,
                singleLine = true
            )
            OutlinedTextField(
                value = nickname,
                onValueChange = { nickname = it },
                label = { Text("닉네임") },
                modifier = Modifier.fillMaxWidth(),
                colors = fieldColors,
                singleLine = true
            )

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
                roomId.isNotBlank() &&
                nickname.isNotBlank() &&
                inviteSecret.trim().length >= 4

            Button(
                onClick = {
                    controller.join(
                        JoinFormValues(
                            serverUrl = serverUrl.trim().trimEnd('/'),
                            roomId = roomId.trim().uppercase(),
                            nickname = nickname.trim(),
                            entryMode = entryMode,
                            inviteSecret = inviteSecret.trim(),
                            role = role,
                            channel = channel
                        )
                    )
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
                        joining && entryMode == EntryMode.HOST -> "방 여는 중…"
                        joining -> "입장 중…"
                        entryMode == EntryMode.HOST -> "방 만들기 (마이크 허용)"
                        else -> "입장 (마이크 허용)"
                    }
                )
            }
        }
    }
}

/** BuildConfig(배포) → debug 로컬 폴백. Funnel/LAN IP 소스 하드코딩 금지. */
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
