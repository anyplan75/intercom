package com.anyplan.intercom

import android.Manifest
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import android.view.WindowManager
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.activity.viewModels
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.Surface
import androidx.compose.runtime.collectAsState
import androidx.compose.ui.Modifier
import androidx.compose.runtime.getValue
import androidx.core.content.ContextCompat
import androidx.core.view.WindowCompat
import com.anyplan.intercom.session.IntercomController
import com.anyplan.intercom.screens.IntercomRoot
import com.anyplan.intercom.theme.InkBg
import com.anyplan.intercom.theme.IntercomTheme

class MainActivity : ComponentActivity() {
    private val controller: IntercomController by viewModels()

    private val permissionLauncher =
        registerForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) { /* no-op */ }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        WindowCompat.setDecorFitsSystemWindows(window, false)
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)

        handleJoinIntent(intent?.data)
        requestNeededPermissions()

        setContent {
            IntercomTheme {
                Surface(modifier = Modifier.fillMaxSize(), color = InkBg) {
                    val joined by controller.joined.collectAsState()
                    IntercomRoot(controller = controller, joined = joined)
                }
            }
        }
    }

    override fun onNewIntent(intent: android.content.Intent) {
        super.onNewIntent(intent)
        handleJoinIntent(intent.data)
    }

    private fun handleJoinIntent(uri: android.net.Uri?) {
        if (uri == null) return
        val secret = uri.getQueryParameter("k") ?: uri.getQueryParameter("invite")
        if (!secret.isNullOrBlank()) {
            controller.setPendingInvite(secret)
        }
        val room = uri.getQueryParameter("room")
        if (!room.isNullOrBlank()) {
            controller.setPendingRoom(room)
        }
    }

    private fun requestNeededPermissions() {
        val needed = mutableListOf(Manifest.permission.RECORD_AUDIO, Manifest.permission.CAMERA)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            needed += Manifest.permission.BLUETOOTH_CONNECT
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            needed += Manifest.permission.POST_NOTIFICATIONS
        }
        val missing = needed.filter {
            ContextCompat.checkSelfPermission(this, it) != PackageManager.PERMISSION_GRANTED
        }
        if (missing.isNotEmpty()) {
            permissionLauncher.launch(missing.toTypedArray())
        }
    }
}
