package com.anyplan.intercom.audio

import android.content.Context
import android.media.AudioDeviceInfo
import android.media.AudioManager
import android.os.Build
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

/** AudioManager MODE_IN_COMMUNICATION + BT/유선/스피커 라우팅 */
class AudioRouteManager(context: Context) {
    private val audioManager =
        context.applicationContext.getSystemService(Context.AUDIO_SERVICE) as AudioManager

    private val _routeLabel = MutableStateFlow("스피커")
    val routeLabel: StateFlow<String> = _routeLabel.asStateFlow()

    fun configureForIntercom() {
        audioManager.mode = AudioManager.MODE_IN_COMMUNICATION
        audioManager.isSpeakerphoneOn = true
        @Suppress("DEPRECATION")
        audioManager.isBluetoothScoOn = false
        refreshRouteLabel()
        preferCommunicationDevice()
    }

    fun tearDown() {
        audioManager.mode = AudioManager.MODE_NORMAL
        audioManager.isSpeakerphoneOn = false
        @Suppress("DEPRECATION")
        if (audioManager.isBluetoothScoOn) {
            audioManager.stopBluetoothSco()
            audioManager.isBluetoothScoOn = false
        }
    }

    private fun preferCommunicationDevice() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) {
            // API 26~30: 유선 헤드셋이 있으면 SCO/스피커 토글은 시스템이 처리
            refreshRouteLabel()
            return
        }
        val devices = audioManager.availableCommunicationDevices
        val bt = devices.firstOrNull {
            it.type == AudioDeviceInfo.TYPE_BLUETOOTH_SCO ||
                it.type == AudioDeviceInfo.TYPE_BLE_HEADSET ||
                it.type == AudioDeviceInfo.TYPE_BLUETOOTH_A2DP
        }
        val wired = devices.firstOrNull {
            it.type == AudioDeviceInfo.TYPE_WIRED_HEADSET ||
                it.type == AudioDeviceInfo.TYPE_WIRED_HEADPHONES ||
                it.type == AudioDeviceInfo.TYPE_USB_HEADSET
        }
        val speaker = devices.firstOrNull { it.type == AudioDeviceInfo.TYPE_BUILTIN_SPEAKER }
        val chosen = bt ?: wired ?: speaker
        if (chosen != null) {
            audioManager.setCommunicationDevice(chosen)
        }
        refreshRouteLabel()
    }

    fun refreshRouteLabel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            val device = audioManager.communicationDevice
            _routeLabel.value = when (device?.type) {
                AudioDeviceInfo.TYPE_BLUETOOTH_SCO,
                AudioDeviceInfo.TYPE_BLUETOOTH_A2DP,
                AudioDeviceInfo.TYPE_BLE_HEADSET -> "블루투스"
                AudioDeviceInfo.TYPE_WIRED_HEADSET,
                AudioDeviceInfo.TYPE_WIRED_HEADPHONES,
                AudioDeviceInfo.TYPE_USB_HEADSET -> "유선 이어폰"
                AudioDeviceInfo.TYPE_BUILTIN_EARPIECE -> "수화기"
                else -> "스피커"
            }
            return
        }
        @Suppress("DEPRECATION")
        _routeLabel.value = when {
            audioManager.isBluetoothScoOn || audioManager.isBluetoothA2dpOn -> "블루투스"
            audioManager.isWiredHeadsetOn -> "유선 이어폰"
            audioManager.isSpeakerphoneOn -> "스피커"
            else -> "수화기"
        }
    }
}
