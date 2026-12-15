package com.anyplan.intercom.screens

import androidx.compose.runtime.Composable
import com.anyplan.intercom.session.IntercomController

@Composable
fun IntercomRoot(controller: IntercomController, joined: Boolean) {
    if (joined) {
        RoomScreen(controller)
    } else {
        JoinScreen(controller)
    }
}
