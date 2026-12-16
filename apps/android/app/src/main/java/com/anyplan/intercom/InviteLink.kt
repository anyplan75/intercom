package com.anyplan.intercom

import android.net.Uri

/** QR·문자 초대 — 주소는 화면이 아니라 페이로드에만 넣음. */
object InviteLink {
    fun shareUrl(signalingUrl: String, inviteSecret: String): String {
        val base = signalingUrl.trim().trimEnd('/')
        return "$base/?k=${Uri.encode(inviteSecret.trim())}"
    }

    fun parse(raw: String): Pair<String?, String?> {
        val text = raw.trim()
        if (text.isEmpty()) return null to null
        return runCatching {
            val uri = Uri.parse(text)
            val secret = (uri.getQueryParameter("k") ?: uri.getQueryParameter("invite"))
                ?.trim()
                ?.takeIf { it.length >= 4 }
            val signaling = if (uri.scheme == "http" || uri.scheme == "https") {
                val host = uri.host ?: return@runCatching secret to null
                val port = if (uri.port > 0) ":${uri.port}" else ""
                "${uri.scheme}://$host$port"
            } else {
                null
            }
            if (secret != null) secret to signaling else null to signaling
        }.getOrElse {
            if (text.length >= 4 && text.matches(Regex("^[A-Za-z0-9]+$"))) text to null
            else null to null
        }
    }
}
