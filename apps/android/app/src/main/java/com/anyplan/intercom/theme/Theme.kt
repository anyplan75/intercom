package com.anyplan.intercom.theme

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color

val InkBg = Color(0xFF0D0F12)
val InkPanel = Color(0xFF161A20)
val InkLine = Color(0xFF2A313C)
val InkMuted = Color(0xFF8B95A5)
val InkText = Color(0xFFE8EDF5)
val InkAccent = Color(0xFF3D8BFF)
val InkDanger = Color(0xFFE23B3B)
val InkPreview = Color(0xFF22C55E)
val InkProgram = Color(0xFFEF4444)

private val scheme = darkColorScheme(
    primary = InkAccent,
    onPrimary = Color.White,
    background = InkBg,
    onBackground = InkText,
    surface = InkPanel,
    onSurface = InkText,
    error = InkDanger
)

@Composable
fun IntercomTheme(content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = scheme,
        content = content
    )
}
