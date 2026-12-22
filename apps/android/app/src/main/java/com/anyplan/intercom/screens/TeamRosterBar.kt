package com.anyplan.intercom.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.anyplan.intercom.model.IntercomRole
import com.anyplan.intercom.model.RoomParticipant
import com.anyplan.intercom.model.RosterMember
import com.anyplan.intercom.session.IntercomController
import com.anyplan.intercom.theme.InkAccent
import com.anyplan.intercom.theme.InkBg
import com.anyplan.intercom.theme.InkDanger
import com.anyplan.intercom.theme.InkLine
import com.anyplan.intercom.theme.InkMuted
import com.anyplan.intercom.theme.InkPanel
import com.anyplan.intercom.theme.InkPreview
import com.anyplan.intercom.theme.InkText
import kotlinx.coroutines.launch

private val DEPTS = listOf(1 to "음향", 2 to "영상", 3 to "조명", 4 to "무대")

private fun deptName(slot: Int): String = DEPTS.firstOrNull { it.first == slot }?.second ?: "기타"

private fun formatPhone(raw: String): String {
    val digits = raw.filter { it.isDigit() }
    return when (digits.length) {
        11 -> "${digits.substring(0, 3)}-${digits.substring(3, 7)}-${digits.substring(7)}"
        10 -> "${digits.substring(0, 3)}-${digits.substring(3, 6)}-${digits.substring(6)}"
        else -> raw
    }
}

private fun roleLabel(member: RosterMember): String {
    return if (member.role == IntercomRole.MID) "${deptName(member.deptSlot)}감독"
    else "${deptName(member.deptSlot)} 팀원"
}

@Composable
fun TeamRosterBar(controller: IntercomController, me: RoomParticipant) {
    if (me.role != IntercomRole.LEAD && me.role != IntercomRole.MID && me.role != IntercomRole.TEAM) return
    val members by controller.rosterMembers.collectAsState()
    val note by controller.rosterNote.collectAsState()
    val scope = rememberCoroutineScope()
    val ownSlot = me.branchPath.substringBefore(".").toIntOrNull() ?: 1
    var name by remember { mutableStateOf("") }
    var phone by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var memberRole by remember { mutableStateOf(if (me.role == IntercomRole.LEAD) IntercomRole.MID else IntercomRole.CREW) }
    var deptSlot by remember { mutableIntStateOf(if (me.role == IntercomRole.LEAD) 1 else ownSlot) }
    var okNote by remember { mutableStateOf<String?>(null) }
    var localNote by remember { mutableStateOf<String?>(null) }
    var pendingRemove by remember { mutableStateOf<RosterMember?>(null) }
    var busy by remember { mutableStateOf(false) }

    LaunchedEffect(me.peerId) { controller.refreshRoster() }

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(14.dp))
            .background(InkPanel.copy(alpha = 0.9f))
            .border(1.dp, InkLine, RoundedCornerShape(14.dp))
            .padding(12.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp)
    ) {
        Text("팀 구성", color = InkText, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
        Text(
            if (me.role == IntercomRole.LEAD) "로그인할 사람의 이름, 전화번호, 역할을 넣습니다. 총괄은 감독과 팀원 전원을 구성합니다."
            else "${deptName(ownSlot)} 분야 팀원만 넣을 수 있습니다. 이름과 전화번호를 넣으면 그 사람이 로그인할 수 있습니다.",
            color = InkMuted,
            fontSize = 11.sp
        )
        OutlinedTextField(value = name, onValueChange = { name = it }, label = { Text("이름") }, modifier = Modifier.fillMaxWidth(), singleLine = true)
        OutlinedTextField(
            value = phone,
            onValueChange = { phone = it },
            label = { Text("전화번호") },
            modifier = Modifier.fillMaxWidth(),
            singleLine = true,
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Phone)
        )
        if (me.role == IntercomRole.LEAD) {
            Text("역할", color = InkMuted, fontSize = 11.sp)
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                ChoiceChip("감독", memberRole == IntercomRole.MID, Modifier.weight(1f)) { memberRole = IntercomRole.MID }
                ChoiceChip("팀원", memberRole == IntercomRole.CREW, Modifier.weight(1f)) { memberRole = IntercomRole.CREW }
            }
            Text("분야", color = InkMuted, fontSize = 11.sp)
            Row(horizontalArrangement = Arrangement.spacedBy(6.dp), modifier = Modifier.fillMaxWidth()) {
                DEPTS.forEach { (slot, label) ->
                    ChoiceChip(label, deptSlot == slot, Modifier.weight(1f)) { deptSlot = slot }
                }
            }
        } else {
            Text("역할: ${deptName(ownSlot)} 팀원", color = InkText, fontSize = 13.sp)
        }
        OutlinedTextField(
            value = password,
            onValueChange = { password = it },
            label = { Text("처음 비밀번호") },
            modifier = Modifier.fillMaxWidth(),
            singleLine = true,
            visualTransformation = PasswordVisualTransformation()
        )
        Text("이미 넣은 전화번호를 다시 저장하면 이름·역할만 바꿉니다. 비밀번호를 비워도 됩니다.", color = InkMuted, fontSize = 11.sp)
        Button(
            onClick = {
                val trimmed = name.trim()
                val digits = phone.filter { it.isDigit() }
                when {
                    trimmed.isEmpty() -> localNote = "이름을 입력하세요"
                    digits.length !in 10..11 -> localNote = "전화번호는 숫자 10~11자리여야 합니다"
                    members.none { it.phone.filter { ch -> ch.isDigit() } == digits } && password.trim().length < 4 ->
                        localNote = "새 사람은 처음 비밀번호가 4자 이상 필요합니다"
                    else -> {
                        localNote = null
                        okNote = null
                        busy = true
                        scope.launch {
                            val slot = if (me.role == IntercomRole.LEAD) deptSlot else ownSlot
                            val saved = controller.saveRosterMember(
                                trimmed,
                                digits,
                                password,
                                if (me.role == IntercomRole.LEAD) memberRole else IntercomRole.CREW,
                                slot
                            )
                            busy = false
                            if (saved) {
                                okNote = "$trimmed 님을 팀 구성에 넣었습니다"
                                name = ""
                                phone = ""
                                password = ""
                            }
                        }
                    }
                }
            },
            enabled = !busy,
            modifier = Modifier.fillMaxWidth()
        ) { Text(if (busy) "저장 중…" else "구성에 넣기") }

        Text("현재 명단 ${members.size}명", color = InkMuted, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
        if (members.isEmpty()) {
            Text("아직 넣은 사람이 없습니다. 위에서 이름·전화번호·역할을 넣고 구성에 넣기를 누르세요.", color = InkMuted, fontSize = 12.sp)
        } else {
            val slots = if (me.role == IntercomRole.LEAD) listOf(1, 2, 3, 4) else listOf(ownSlot)
            slots.forEach { slot ->
                val rows = members.filter { it.deptSlot == slot }.sortedWith(
                    compareBy<RosterMember> { if (it.role == IntercomRole.MID) 0 else 1 }.thenBy { it.name }
                )
                Text("${deptName(slot)} 팀", color = InkMuted, fontSize = 11.sp, fontWeight = FontWeight.SemiBold)
                if (rows.isEmpty()) {
                    Text("아직 없습니다", color = InkMuted, fontSize = 11.sp)
                } else {
                    rows.forEach { member ->
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(10.dp))
                                .background(InkBg)
                                .padding(8.dp),
                            horizontalArrangement = Arrangement.SpaceBetween
                        ) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text(member.name, color = InkText, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                                Text("${roleLabel(member)} · ${formatPhone(member.phone)}", color = InkMuted, fontSize = 11.sp)
                            }
                            TextButton(onClick = { pendingRemove = member }) { Text("빼기", color = InkDanger) }
                        }
                    }
                }
            }
        }
        okNote?.let { Text(it, color = InkPreview, fontSize = 11.sp) }
        (localNote ?: note)?.let { Text(it, color = InkDanger, fontSize = 11.sp) }
    }

    pendingRemove?.let { member ->
        AlertDialog(
            onDismissRequest = { pendingRemove = null },
            title = { Text("팀 구성에서 빼기") },
            text = { Text("${member.name} 님을 팀 구성에서 뺄까요?") },
            confirmButton = {
                TextButton(onClick = {
                    controller.removeRosterMember(member.id)
                    okNote = "${member.name} 님을 팀 구성에서 뺐습니다"
                    pendingRemove = null
                }) { Text("빼기") }
            },
            dismissButton = {
                TextButton(onClick = { pendingRemove = null }) { Text("취소") }
            }
        )
    }
}

@Composable
private fun ChoiceChip(label: String, selected: Boolean, modifier: Modifier = Modifier, onClick: () -> Unit) {
    Button(
        onClick = onClick,
        modifier = modifier,
        colors = ButtonDefaults.buttonColors(
            containerColor = if (selected) InkAccent else InkBg,
            contentColor = if (selected) Color.White else InkText
        )
    ) { Text(label, fontSize = 12.sp) }
}
