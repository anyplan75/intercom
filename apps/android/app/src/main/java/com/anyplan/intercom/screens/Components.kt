package com.anyplan.intercom.screens

import android.graphics.Bitmap
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Slider
import androidx.compose.material3.SliderDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.Modifier
import com.anyplan.intercom.model.CaptionSize
import com.anyplan.intercom.model.ChannelId
import com.anyplan.intercom.model.ConnectionBadge
import com.anyplan.intercom.model.IntercomRole
import com.anyplan.intercom.model.MacroId
import com.anyplan.intercom.model.TallyState
import com.anyplan.intercom.theme.InkAccent
import com.anyplan.intercom.theme.InkBg
import com.anyplan.intercom.theme.InkDanger
import com.anyplan.intercom.theme.InkLine
import com.anyplan.intercom.theme.InkMuted
import com.anyplan.intercom.theme.InkPanel
import com.anyplan.intercom.theme.InkPreview
import com.anyplan.intercom.theme.InkProgram
import com.anyplan.intercom.theme.InkText
import com.google.zxing.BarcodeFormat
import com.google.zxing.qrcode.QRCodeWriter

@Composable
fun ConnectionBadgeChip(badge: ConnectionBadge) {
    val color = when (badge) {
        ConnectionBadge.LOCAL -> InkPreview
        ConnectionBadge.RELAY -> Color(0xFFF59E0B)
        ConnectionBadge.RECONNECTING -> InkDanger
    }
    Row(
        modifier = Modifier
            .clip(RoundedCornerShape(50))
            .background(color.copy(alpha = 0.15f))
            .border(1.dp, color.copy(alpha = 0.35f), RoundedCornerShape(50))
            .padding(horizontal = 10.dp, vertical = 6.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Box(
            modifier = Modifier
                .size(7.dp)
                .clip(CircleShape)
                .background(color)
        )
        Spacer(modifier = Modifier.width(6.dp))
        Text(badge.label, color = color, fontSize = 11.sp, fontWeight = FontWeight.SemiBold)
    }
}

@Composable
fun RoleBadgeChip(role: IntercomRole) {
    val color = Color(role.colorHex)
    Text(
        role.label,
        color = color,
        fontSize = 11.sp,
        fontWeight = FontWeight.Bold,
        modifier = Modifier
            .clip(RoundedCornerShape(50))
            .background(color.copy(alpha = 0.2f))
            .padding(horizontal = 6.dp, vertical = 3.dp)
    )
}

@Composable
fun LevelMeter(level: Float) {
    Box(
        modifier = Modifier
            .fillMaxWidth()
            .height(8.dp)
            .clip(RoundedCornerShape(50))
            .background(InkLine.copy(alpha = 0.7f))
    ) {
        Box(
            modifier = Modifier
                .fillMaxWidth(level.coerceIn(0f, 1f))
                .height(8.dp)
                .background(
                    Brush.horizontalGradient(listOf(InkPreview, Color.Yellow, InkDanger))
                )
        )
    }
}

@Composable
fun ChannelTabs(active: ChannelId, onChange: (ChannelId) -> Unit) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(12.dp))
            .background(InkBg)
            .border(1.dp, InkLine, RoundedCornerShape(12.dp))
            .padding(4.dp)
    ) {
        ChannelId.entries.forEach { channel ->
            val selected = channel == active
            Box(
                modifier = Modifier
                    .weight(1f)
                    .clip(RoundedCornerShape(10.dp))
                    .background(if (selected) InkAccent else Color.Transparent)
                    .pointerInput(channel) {
                        detectTapGestures { onChange(channel) }
                    }
                    .padding(vertical = 10.dp),
                contentAlignment = Alignment.Center
            ) {
                Text(
                    channel.label,
                    color = if (selected) Color.White else InkMuted,
                    fontWeight = FontWeight.Bold
                )
            }
        }
    }
}

@Composable
fun AllCallBanner(
    active: Boolean,
    canControl: Boolean,
    onStart: () -> Unit,
    onStop: () -> Unit
) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(14.dp))
            .background(if (active) InkDanger.copy(alpha = 0.92f) else InkPanel)
            .border(1.dp, if (active) InkDanger else InkLine, RoundedCornerShape(14.dp))
            .padding(12.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Column(modifier = Modifier.weight(1f)) {
            Text(
                if (active) "ALL-CALL 진행 중" else "ALL-CALL",
                color = if (active) Color.White else InkMuted,
                fontWeight = FontWeight.Bold
            )
            Text(
                "감독이 전 채널에 긴급 호출합니다",
                color = if (active) Color.White.copy(alpha = 0.85f) else InkMuted,
                fontSize = 11.sp
            )
        }
        if (canControl) {
            Button(
                onClick = { if (active) onStop() else onStart() },
                colors = ButtonDefaults.buttonColors(
                    containerColor = if (active) Color.White else InkDanger,
                    contentColor = if (active) InkDanger else Color.White
                ),
                shape = RoundedCornerShape(10.dp)
            ) {
                Text(if (active) "종료" else "시작")
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun MacroBar(role: IntercomRole, onSend: (MacroId) -> Unit, compact: Boolean = true) {
    val macros = MacroId.forRole(role)
    if (compact) {
        FlowRow(
            horizontalArrangement = Arrangement.spacedBy(6.dp),
            verticalArrangement = Arrangement.spacedBy(6.dp)
        ) {
            macros.forEach { macro ->
                Text(
                    macro.label,
                    color = InkText,
                    fontWeight = FontWeight.SemiBold,
                    fontSize = 12.sp,
                    modifier = Modifier
                        .clip(RoundedCornerShape(10.dp))
                        .background(InkPanel)
                        .border(1.dp, InkLine, RoundedCornerShape(10.dp))
                        .padding(horizontal = 10.dp, vertical = 8.dp)
                        .pointerInput(macro) {
                            detectTapGestures { onSend(macro) }
                        }
                )
            }
        }
    } else {
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Text("상용구", color = InkText, fontWeight = FontWeight.SemiBold)
            macros.chunked(2).forEach { row ->
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    row.forEach { macro ->
                        Text(
                            macro.label,
                            color = InkText,
                            fontWeight = FontWeight.Medium,
                            modifier = Modifier
                                .weight(1f)
                                .clip(RoundedCornerShape(12.dp))
                                .background(InkPanel)
                                .border(1.dp, InkLine, RoundedCornerShape(12.dp))
                                .padding(vertical = 12.dp)
                                .pointerInput(macro) {
                                    detectTapGestures { onSend(macro) }
                                },
                            textAlign = androidx.compose.ui.text.style.TextAlign.Center
                        )
                    }
                    if (row.size == 1) Spacer(modifier = Modifier.weight(1f))
                }
            }
        }
    }
}

@Composable
fun PttButton(held: Boolean, onHoldChange: (Boolean) -> Unit) {
    Box(
        modifier = Modifier
            .fillMaxWidth()
            .height(56.dp)
            .clip(RoundedCornerShape(12.dp))
            .background(if (held) InkPreview else InkBg)
            .border(1.dp, if (held) Color.Transparent else InkLine, RoundedCornerShape(12.dp))
            .pointerInput(Unit) {
                detectTapGestures(
                    onPress = {
                        onHoldChange(true)
                        try {
                            awaitRelease()
                        } finally {
                            onHoldChange(false)
                        }
                    }
                )
            },
        contentAlignment = Alignment.Center
    ) {
        Text(
            if (held) "PTT ON" else "PTT 홀드",
            color = if (held) Color.Black else InkText,
            fontWeight = FontWeight.Bold
        )
    }
}

@Composable
fun CaptionSizeRow(active: CaptionSize, onChange: (CaptionSize) -> Unit) {
    Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
        CaptionSize.entries.forEach { size ->
            Text(
                size.label,
                color = if (active == size) Color.White else InkMuted,
                fontSize = 11.sp,
                fontWeight = FontWeight.SemiBold,
                modifier = Modifier
                    .clip(RoundedCornerShape(8.dp))
                    .background(if (active == size) InkAccent else InkBg)
                    .padding(horizontal = 8.dp, vertical = 5.dp)
                    .pointerInput(size) { detectTapGestures { onChange(size) } }
            )
        }
    }
}

@Composable
fun VolumeSlider(value: Float, onChange: (Float) -> Unit) {
    Row(verticalAlignment = Alignment.CenterVertically) {
        Text("볼륨", color = InkMuted, fontSize = 12.sp)
        Slider(
            value = value,
            onValueChange = onChange,
            valueRange = 0f..1f,
            modifier = Modifier.weight(1f).padding(horizontal = 8.dp),
            colors = SliderDefaults.colors(
                thumbColor = InkAccent,
                activeTrackColor = InkAccent,
                inactiveTrackColor = InkLine
            )
        )
        Text("${(value * 100).toInt()}", color = InkText, fontSize = 12.sp, modifier = Modifier.width(36.dp))
    }
}

@Composable
fun QrImage(content: String, modifier: Modifier = Modifier) {
    val bitmap = remember(content) { makeQrBitmap(content) }
    if (bitmap != null) {
        Image(
            bitmap = bitmap.asImageBitmap(),
            contentDescription = "QR 초대",
            modifier = modifier
                .background(Color.White, RoundedCornerShape(16.dp))
                .padding(12.dp)
        )
    }
}

fun tallyBorderColor(tally: TallyState): Color = when (tally) {
    TallyState.NONE -> InkLine
    TallyState.PREVIEW -> InkPreview
    TallyState.PROGRAM -> InkProgram
}

private fun makeQrBitmap(content: String, size: Int = 512): Bitmap? {
    return runCatching {
        val matrix = QRCodeWriter().encode(content, BarcodeFormat.QR_CODE, size, size)
        val bmp = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888)
        for (x in 0 until size) {
            for (y in 0 until size) {
                bmp.setPixel(x, y, if (matrix[x, y]) android.graphics.Color.BLACK else android.graphics.Color.WHITE)
            }
        }
        bmp
    }.getOrNull()
}

@Composable
fun SecondaryTextButton(label: String, onClick: () -> Unit) {
    TextButton(onClick = onClick) {
        Text(label, color = InkText, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
    }
}
