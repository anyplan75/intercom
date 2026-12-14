package com.anyplan.intercom.network

import android.content.Context
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.net.NetworkRequest
import kotlinx.coroutines.channels.awaitClose
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.callbackFlow
import kotlinx.coroutines.flow.distinctUntilChanged

/** Wi-Fi↔LTE 등 네트워크 변경 감지 → Socket/WebRTC 재연결 트리거 */
class NetworkMonitor(context: Context) {
    private val connectivity =
        context.applicationContext.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager

    fun pathSignatures(): Flow<String> = callbackFlow {
        fun signature(network: Network?): String {
            if (network == null) return "none"
            val caps = connectivity.getNetworkCapabilities(network) ?: return "unknown"
            val parts = mutableListOf<String>()
            if (caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)) parts += "wifi"
            if (caps.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR)) parts += "cellular"
            if (caps.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET)) parts += "ethernet"
            if (caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)) parts += "inet"
            return parts.joinToString("|").ifEmpty { "other" }
        }

        trySend(signature(connectivity.activeNetwork))

        val callback = object : ConnectivityManager.NetworkCallback() {
            override fun onAvailable(network: Network) {
                trySend(signature(network))
            }

            override fun onLost(network: Network) {
                trySend(signature(connectivity.activeNetwork))
            }

            override fun onCapabilitiesChanged(network: Network, caps: NetworkCapabilities) {
                trySend(signature(network))
            }
        }

        val request = NetworkRequest.Builder()
            .addCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
            .build()
        connectivity.registerNetworkCallback(request, callback)
        awaitClose { connectivity.unregisterNetworkCallback(callback) }
    }.distinctUntilChanged()
}
