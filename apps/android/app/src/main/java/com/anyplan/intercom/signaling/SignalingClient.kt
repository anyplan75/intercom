package com.anyplan.intercom.signaling

import com.anyplan.intercom.model.CaptionLine
import com.anyplan.intercom.model.ChannelId
import com.anyplan.intercom.model.ClientEvents
import com.anyplan.intercom.model.IntercomRole
import com.anyplan.intercom.model.MacroId
import com.anyplan.intercom.model.RoomParticipant
import com.anyplan.intercom.model.RoomState
import com.anyplan.intercom.model.ServerEvents
import com.anyplan.intercom.model.TallyState
import com.anyplan.intercom.model.VoiceAccess
import io.socket.client.IO
import io.socket.client.Socket
import kotlinx.coroutines.TimeoutCancellationException
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withTimeout
import org.json.JSONArray
import org.json.JSONObject
import java.net.URI
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException

class SignalingClient {
    @Volatile
    var isConnected: Boolean = false
        private set

    var onRoomState: ((RoomState) -> Unit)? = null
    var onPeerJoined: ((RoomParticipant, RoomState) -> Unit)? = null
    var onPeerLeft: ((String, RoomState) -> Unit)? = null
    var onPeerUpdated: ((RoomParticipant) -> Unit)? = null
    var onHostChanged: ((String?, RoomState) -> Unit)? = null
    var onAllCallStarted: ((RoomState) -> Unit)? = null
    var onAllCallStopped: ((RoomState) -> Unit)? = null
    var onCaption: ((CaptionLine) -> Unit)? = null
    var onMacro: ((String, String, String) -> Unit)? = null
    var onCallPing: ((String, String) -> Unit)? = null
    var onOffer: ((String, String) -> Unit)? = null
    var onAnswer: ((String, String) -> Unit)? = null
    var onIce: ((String, JSONObject?) -> Unit)? = null
    var onReconnect: (() -> Unit)? = null
    var onError: ((String) -> Unit)? = null

    private var socket: Socket? = null

    fun connect(serverUrl: String) {
        disconnect()
        val opts = IO.Options().apply {
            forceNew = true
            reconnection = true
            reconnectionAttempts = Int.MAX_VALUE
            reconnectionDelay = 800
            reconnectionDelayMax = 5000
            transports = arrayOf("websocket", "polling")
            timeout = 12000
        }
        val s = IO.socket(URI.create(serverUrl.trimEnd('/')), opts)
        socket = s
        bind(s)
        s.connect()
    }

    fun disconnect() {
        socket?.off()
        socket?.disconnect()
        socket = null
        isConnected = false
    }

    private fun bind(s: Socket) {
        s.on(Socket.EVENT_CONNECT) {
            isConnected = true
        }
        s.on(Socket.EVENT_DISCONNECT) {
            isConnected = false
        }
        s.on("reconnect") {
            onReconnect?.invoke()
        }
        s.on(Socket.EVENT_CONNECT_ERROR) { args ->
            onError?.invoke(args.firstOrNull()?.toString() ?: "connect error")
        }

        s.on(ServerEvents.ROOM_STATE) { args ->
            parseRoom(args.firstOrNull())?.let { onRoomState?.invoke(it) }
        }
        s.on(ServerEvents.PEER_JOINED) { args ->
            val obj = args.firstOrNull() as? JSONObject ?: return@on
            val peer = parsePeer(obj.optJSONObject("peer")) ?: return@on
            val room = parseRoom(obj.optJSONObject("room")) ?: return@on
            onPeerJoined?.invoke(peer, room)
        }
        s.on(ServerEvents.PEER_LEFT) { args ->
            val obj = args.firstOrNull() as? JSONObject ?: return@on
            val peerId = obj.optString("peerId")
            val room = parseRoom(obj.optJSONObject("room")) ?: return@on
            onPeerLeft?.invoke(peerId, room)
        }
        s.on(ServerEvents.PEER_UPDATED) { args ->
            val obj = args.firstOrNull() as? JSONObject ?: return@on
            parsePeer(obj.optJSONObject("peer"))?.let { onPeerUpdated?.invoke(it) }
        }
        s.on(ServerEvents.HOST_CHANGED) { args ->
            val obj = args.firstOrNull() as? JSONObject ?: return@on
            val host = if (obj.isNull("hostPeerId")) null else obj.optString("hostPeerId")
            val room = parseRoom(obj.optJSONObject("room")) ?: return@on
            onHostChanged?.invoke(host, room)
        }
        s.on(ServerEvents.ALL_CALL_STARTED) { args ->
            parseRoom((args.firstOrNull() as? JSONObject)?.optJSONObject("room"))?.let {
                onAllCallStarted?.invoke(it)
            }
        }
        s.on(ServerEvents.ALL_CALL_STOPPED) { args ->
            parseRoom((args.firstOrNull() as? JSONObject)?.optJSONObject("room"))?.let {
                onAllCallStopped?.invoke(it)
            }
        }
        s.on(ServerEvents.CAPTION_TEXT) { args ->
            val obj = args.firstOrNull() as? JSONObject ?: return@on
            val fromPeerId = obj.optString("fromPeerId")
            val nickname = obj.optString("nickname")
            val text = obj.optString("text")
            val interim = obj.optBoolean("interim", false)
            val at = obj.optString("at", System.currentTimeMillis().toString())
            onCaption?.invoke(
                CaptionLine(
                    id = "$at-$fromPeerId-${if (interim) "i" else "f"}",
                    fromPeerId = fromPeerId,
                    nickname = nickname,
                    text = text,
                    interim = interim,
                    at = at
                )
            )
        }
        s.on(ServerEvents.MACRO) { args ->
            val obj = args.firstOrNull() as? JSONObject ?: return@on
            onMacro?.invoke(
                obj.optString("fromPeerId"),
                obj.optString("nickname"),
                obj.optString("label")
            )
        }
        s.on(ServerEvents.CALL_PING) { args ->
            val obj = args.firstOrNull() as? JSONObject ?: return@on
            onCallPing?.invoke(obj.optString("fromPeerId"), obj.optString("nickname"))
        }
        s.on(ServerEvents.SIGNAL_OFFER) { args ->
            val obj = args.firstOrNull() as? JSONObject ?: return@on
            onOffer?.invoke(obj.optString("fromPeerId"), obj.optString("sdp"))
        }
        s.on(ServerEvents.SIGNAL_ANSWER) { args ->
            val obj = args.firstOrNull() as? JSONObject ?: return@on
            onAnswer?.invoke(obj.optString("fromPeerId"), obj.optString("sdp"))
        }
        s.on(ServerEvents.SIGNAL_ICE) { args ->
            val obj = args.firstOrNull() as? JSONObject ?: return@on
            val ice = when (val raw = obj.opt("candidate")) {
                is JSONObject -> raw
                JSONObject.NULL, null -> null
                else -> null
            }
            onIce?.invoke(obj.optString("fromPeerId"), ice)
        }
        s.on(ServerEvents.ERROR) { args ->
            val obj = args.firstOrNull() as? JSONObject
            onError?.invoke(obj?.optString("message") ?: "error")
        }
    }

    suspend fun join(
        roomId: String,
        nickname: String,
        role: IntercomRole,
        channel: ChannelId,
        peerId: String,
        joinToken: String,
        loginToken: String = ""
    ): Pair<RoomParticipant, RoomState> = try {
        withTimeout(12_000) {
            suspendCancellableCoroutine { cont ->
                val s = socket ?: run {
                    cont.resumeWithException(IllegalStateException("서버에 연결되어 있지 않습니다"))
                    return@suspendCancellableCoroutine
                }
                val payload = JSONObject()
                    .put("roomId", roomId)
                    .put("nickname", nickname)
                    .put("role", role.wire)
                    .put("channel", channel.wire)
                    .put("peerId", peerId)
                    .put("joinToken", joinToken)
                if (loginToken.isNotBlank()) payload.put("loginToken", loginToken)
                s.emit(ClientEvents.ROOM_JOIN, arrayOf(payload), { ack ->
                    val obj = ack.firstOrNull() as? JSONObject
                    if (obj == null || !obj.optBoolean("ok", false)) {
                        cont.resumeWithException(
                            IllegalStateException(obj?.optString("message") ?: "입장 실패")
                        )
                        return@emit
                    }
                    val self = parsePeer(obj.optJSONObject("self"))
                    val room = parseRoom(obj.optJSONObject("room"))
                    if (self == null || room == null) {
                        cont.resumeWithException(IllegalStateException("서버 응답이 올바르지 않습니다"))
                    } else {
                        cont.resume(self to room)
                    }
                })
            }
        }
    } catch (e: TimeoutCancellationException) {
        throw IllegalStateException("입장 응답 시간 초과", e)
    }

    fun leave() {
        socket?.emit(ClientEvents.ROOM_LEAVE)
    }

    fun setChannel(channel: ChannelId) {
        socket?.emit(ClientEvents.CHANNEL_SET, JSONObject().put("channel", channel.wire))
    }

    fun setMuted(muted: Boolean) {
        socket?.emit(ClientEvents.MUTE_SET, JSONObject().put("muted", muted))
    }

    fun setTally(targetPeerId: String, tally: TallyState) {
        socket?.emit(
            ClientEvents.TALLY_SET,
            JSONObject().put("targetPeerId", targetPeerId).put("tally", tally.wire)
        )
    }

    fun startAllCall() { socket?.emit(ClientEvents.ALL_CALL_START) }
    fun stopAllCall() { socket?.emit(ClientEvents.ALL_CALL_STOP) }

    fun setTransmitTarget(target: String) {
        socket?.emit(ClientEvents.TRANSMIT_TARGET_SET, JSONObject().put("target", target))
    }

    fun setTransmitScope(scope: String, peerIds: List<String>? = null, teamSlots: List<Int>? = null) {
        val payload = JSONObject().put("scope", scope)
        if (peerIds != null) payload.put("peerIds", JSONArray(peerIds))
        if (teamSlots != null) payload.put("teamSlots", JSONArray(teamSlots))
        socket?.emit(ClientEvents.TRANSMIT_TARGET_SET, payload)
    }

    fun setCrossAllow(targetPeerId: String, allow: Boolean) {
        socket?.emit(
            ClientEvents.CROSS_ALLOW_SET,
            JSONObject().put("targetPeerId", targetPeerId).put("allow", allow)
        )
    }

    fun sendCaption(text: String, interim: Boolean) {
        socket?.emit(
            ClientEvents.CAPTION_TEXT,
            JSONObject().put("text", text).put("interim", interim)
        )
    }

    fun sendMacro(macroId: MacroId) {
        socket?.emit(ClientEvents.MACRO_SEND, JSONObject().put("macroId", macroId.wire))
    }

    fun callPing(toPeerId: String) {
        socket?.emit(ClientEvents.CALL_PING, JSONObject().put("toPeerId", toPeerId))
    }

    fun sendOffer(toPeerId: String, sdp: String) {
        socket?.emit(
            ClientEvents.SIGNAL_OFFER,
            JSONObject().put("toPeerId", toPeerId).put("sdp", sdp)
        )
    }

    fun sendAnswer(toPeerId: String, sdp: String) {
        socket?.emit(
            ClientEvents.SIGNAL_ANSWER,
            JSONObject().put("toPeerId", toPeerId).put("sdp", sdp)
        )
    }

    fun sendIce(toPeerId: String, candidate: JSONObject?) {
        val payload = JSONObject().put("toPeerId", toPeerId)
        if (candidate == null) payload.put("candidate", JSONObject.NULL)
        else payload.put("candidate", candidate)
        socket?.emit(ClientEvents.SIGNAL_ICE, payload)
    }

    private fun parseRoom(raw: Any?): RoomState? {
        val obj = raw as? JSONObject ?: return null
        val participants = mutableListOf<RoomParticipant>()
        val arr = obj.optJSONArray("participants") ?: JSONArray()
        for (i in 0 until arr.length()) {
            parsePeer(arr.optJSONObject(i))?.let { participants.add(it) }
        }
        val host = if (obj.isNull("hostPeerId")) null else obj.optString("hostPeerId")
        return RoomState(
            roomId = obj.optString("roomId"),
            hostPeerId = host?.ifBlank { null },
            allCallActive = obj.optBoolean("allCallActive", false),
            participants = participants
        )
    }

    private fun parsePeer(obj: JSONObject?): RoomParticipant? {
        if (obj == null) return null
        val role = IntercomRole.fromWire(obj.optString("role"))
        val access = if (role.isCrew) {
            VoiceAccess.VOICE
        } else {
            VoiceAccess.fromWire(obj.optString("voiceAccess", "caption"))
        }
        val parentRaw = obj.optString("parentPeerId", "")
        return RoomParticipant(
            peerId = obj.optString("peerId"),
            socketId = obj.optString("socketId"),
            nickname = obj.optString("nickname"),
            phone = obj.optString("phone", ""),
            role = role,
            channel = ChannelId.fromWire(obj.optString("channel")),
            muted = obj.optBoolean("muted", false),
            tally = TallyState.fromWire(obj.optString("tally")),
            joinedAt = obj.optString("joinedAt"),
            isHost = obj.optBoolean("isHost", false),
            transmitTarget = obj.optString("transmitTarget", "all").ifBlank { "all" },
            transmitScope = obj.optString("transmitScope", if (role == IntercomRole.LEAD) "directors" else "members")
                .ifBlank { if (role == IntercomRole.LEAD) "directors" else "members" },
            transmitPeerIds = jsonStringList(obj.optJSONArray("transmitPeerIds")),
            transmitTeamSlots = jsonIntList(obj.optJSONArray("transmitTeamSlots")),
            crossAllowPeerIds = jsonStringList(obj.optJSONArray("crossAllowPeerIds")),
            transmitCustomized = obj.optBoolean("transmitCustomized", false),
            voiceAccess = access,
            branchPath = obj.optString("branchPath", ""),
            parentPeerId = parentRaw.ifBlank { null }
        )
    }

    private fun jsonStringList(arr: JSONArray?): List<String> {
        if (arr == null) return emptyList()
        return (0 until arr.length()).mapNotNull { arr.optString(it).ifBlank { null } }
    }

    private fun jsonIntList(arr: JSONArray?): List<Int> {
        if (arr == null) return emptyList()
        return (0 until arr.length()).map { arr.optInt(it) }.filter { it in 1..4 }
    }
}
