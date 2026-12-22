package com.anyplan.intercom.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.anyplan.intercom.model.IntercomRole
import com.anyplan.intercom.model.RoomParticipant
import com.anyplan.intercom.session.IntercomController
import com.anyplan.intercom.theme.InkLine
import com.anyplan.intercom.theme.InkMuted
import com.anyplan.intercom.theme.InkPanel
import com.anyplan.intercom.theme.InkText

@Composable
fun TeamRosterBar(controller: IntercomController, me: RoomParticipant) {
    if (me.role != IntercomRole.LEAD && me.role != IntercomRole.MID && me.role != IntercomRole.TEAM) return
    val members by controller.rosterMembers.collectAsState()
    val note by controller.rosterNote.collectAsState()
    var name by remember { mutableStateOf("") }
    var phone by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var memberRole by remember { mutableStateOf(if (me.role == IntercomRole.LEAD) IntercomRole.MID else IntercomRole.CREW) }
    var deptSlot by remember { mutableIntStateOf(me.branchPath.substringBefore(".").toIntOrNull() ?: 1) }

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
        Text("팀 구성", color = InkText, fontSize = 14.sp)
        Text(
            if (me.role == IntercomRole.LEAD) "총괄은 감독과 팀원 전원을 미리 넣을 수 있습니다."
            else "감독은 자기 분야 팀원만 넣을 수 있습니다.",
            color = InkMuted,
            fontSize = 11.sp
        )
        OutlinedTextField(value = name, onValueChange = { name = it }, label = { Text("이름") }, modifier = Modifier.fillMaxWidth(), singleLine = true)
        OutlinedTextField(value = phone, onValueChange = { phone = it }, label = { Text("전화번호") }, modifier = Modifier.fillMaxWidth(), singleLine = true)
        OutlinedTextField(value = password, onValueChange = { password = it }, label = { Text("처음 비밀번호") }, modifier = Modifier.fillMaxWidth(), singleLine = true)
        if (me.role == IntercomRole.LEAD) {
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Button(onClick = { memberRole = IntercomRole.MID }) { Text("감독") }
                Button(onClick = { memberRole = IntercomRole.CREW }) { Text("팀원") }
            }
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                listOf(1 to "음향", 2 to "영상", 3 to "조명", 4 to "무대").forEach { (slot, label) ->
                    Button(onClick = { deptSlot = slot }) { Text(if (deptSlot == slot) "$label*" else label) }
                }
            }
        }
        Button(
            onClick = {
                val slot = if (me.role == IntercomRole.LEAD) deptSlot else me.branchPath.substringBefore(".").toIntOrNull() ?: 0
                controller.saveRosterMember(name, phone, password, if (me.role == IntercomRole.LEAD) memberRole else IntercomRole.CREW, slot)
                name = ""
                phone = ""
                password = ""
            },
            modifier = Modifier.fillMaxWidth()
        ) { Text("구성에 넣기") }
        members.forEach { member ->
            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                Text("${member.name} · ${member.role.label} · ${member.phone}", color = InkText, fontSize = 12.sp)
                Button(onClick = { controller.removeRosterMember(member.id) }) { Text("빼기") }
            }
        }
        note?.let { Text(it, color = InkMuted, fontSize = 11.sp) }
    }
}
