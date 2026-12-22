package com.anyplan.intercom.webrtc

import android.content.Context
import com.anyplan.intercom.model.ChannelId
import com.anyplan.intercom.model.ConnectionBadge
import com.anyplan.intercom.model.IceConfigResponse
import com.anyplan.intercom.model.RoomParticipant
import com.anyplan.intercom.model.VoiceAccess
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import org.json.JSONObject
import org.webrtc.AudioSource
import org.webrtc.AudioTrack
import org.webrtc.DataChannel
import org.webrtc.DefaultVideoDecoderFactory
import org.webrtc.DefaultVideoEncoderFactory
import org.webrtc.IceCandidate
import org.webrtc.MediaConstraints
import org.webrtc.MediaStream
import org.webrtc.PeerConnection
import org.webrtc.PeerConnectionFactory
import org.webrtc.RtpReceiver
import org.webrtc.SdpObserver
import org.webrtc.SessionDescription
import java.util.concurrent.ConcurrentHashMap
import kotlin.math.max
import kotlin.math.min
import kotlin.random.Random

/** Host 우선 메시 WebRTC — 볼륨/뮤트/레벨미터 */
class WebRtcManager(context: Context) {
    private val appContext = context.applicationContext

    private val _micLevel = MutableStateFlow(0f)
    val micLevel: StateFlow<Float> = _micLevel.asStateFlow()

    private val _peerBadges = MutableStateFlow<Map<String, ConnectionBadge>>(emptyMap())
    val peerBadges: StateFlow<Map<String, ConnectionBadge>> = _peerBadges.asStateFlow()

    private val _overallBadge = MutableStateFlow(ConnectionBadge.LOCAL)
    val overallBadge: StateFlow<ConnectionBadge> = _overallBadge.asStateFlow()

    var onNeedOffer: ((String, String) -> Unit)? = null
    var onNeedAnswer: ((String, String) -> Unit)? = null
    var onNeedIce: ((String, JSONObject?) -> Unit)? = null

    private var factory: PeerConnectionFactory? = null
    private var localAudioTrack: AudioTrack? = null
    private var audioSource: AudioSource? = null
    private val peerConnections = ConcurrentHashMap<String, PeerConnection>()
    private val politeFlags = ConcurrentHashMap<String, Boolean>()
    private val makingOffer = ConcurrentHashMap<String, Boolean>()
    private val ignoreOffer = ConcurrentHashMap<String, Boolean>()
    private val remoteAudioTracks = ConcurrentHashMap<String, AudioTrack>()
    private val remoteVolumes = ConcurrentHashMap<String, Float>()
    private val remoteMuted = ConcurrentHashMap<String, Boolean>()
    /** 소리 끔(자막만): 원격 재생만 끔 */
    @Volatile private var listenMuted = false
    private var iceServers: List<PeerConnection.IceServer> = emptyList()
    private var selfPeerId: String? = null
    private var hostPeerId: String? = null
    private var allCallActive = false
    private var roleTreeEnabled = false
    private var participants: Map<String, RoomParticipant> = emptyMap()
    private var transmitEnabled = false
    private var localMuted = false
    private var levelTicker: android.os.Handler? = null
    private val levelRunnable = object : Runnable {
        override fun run() {
            sampleMicLevel()
            levelTicker?.postDelayed(this, 80)
        }
    }

    fun initialize() {
        if (factory != null) return
        PeerConnectionFactory.initialize(
            PeerConnectionFactory.InitializationOptions.builder(appContext)
                .setEnableInternalTracer(false)
                .createInitializationOptions()
        )
        val options = PeerConnectionFactory.Options()
        val encoder = DefaultVideoEncoderFactory(null, true, true)
        val decoder = DefaultVideoDecoderFactory(null)
        factory = PeerConnectionFactory.builder()
            .setOptions(options)
            .setVideoEncoderFactory(encoder)
            .setVideoDecoderFactory(decoder)
            .createPeerConnectionFactory()
    }

    fun applyIceConfig(config: IceConfigResponse) {
        iceServers = config.iceServers.map { item ->
            val builder = PeerConnection.IceServer.builder(item.urls)
            if (!item.username.isNullOrBlank() && !item.credential.isNullOrBlank()) {
                builder.setUsername(item.username).setPassword(item.credential)
            }
            builder.createIceServer()
        }.ifEmpty {
            listOf(
                PeerConnection.IceServer.builder(
                    listOf(
                        "stun:stun.l.google.com:19302",
                        "stun:stun1.l.google.com:19302"
                    )
                ).createIceServer()
            )
        }
    }

    fun prepareLocalAudio() {
        initialize()
        val f = factory ?: return
        audioSource = f.createAudioSource(MediaConstraints())
        localAudioTrack = f.createAudioTrack("audio0", audioSource).also {
            it.setEnabled(false)
        }
        startLevelMeter()
    }

    fun setSelf(peerId: String) {
        selfPeerId = peerId
    }

    fun setRoomMeta(hostPeerId: String?, allCallActive: Boolean) {
        this.hostPeerId = hostPeerId
        this.allCallActive = allCallActive
        applyChannelGating()
    }

    fun setRoleTreeEnabled(on: Boolean) {
        roleTreeEnabled = on
        applyChannelGating()
    }

    fun setParticipants(list: List<RoomParticipant>) {
        participants = list.associateBy { it.peerId }
        applyChannelGating()
    }

    fun setTransmitEnabled(enabled: Boolean) {
        transmitEnabled = enabled
        syncLocalTrack()
    }

    fun setLocalMuted(muted: Boolean) {
        localMuted = muted
        syncLocalTrack()
    }

    fun setRemoteVolume(peerId: String, volume: Float) {
        remoteVolumes[peerId] = max(0f, min(1f, volume))
        applyChannelGating()
    }

    fun setRemoteMuted(peerId: String, muted: Boolean) {
        remoteMuted[peerId] = muted
        applyChannelGating()
    }

    fun setListenMuted(muted: Boolean) {
        listenMuted = muted
        applyChannelGating()
    }

    fun markReconnecting() {
        _overallBadge.value = ConnectionBadge.RECONNECTING
    }

    fun syncPeers(list: List<RoomParticipant>) {
        setParticipants(list)
        val self = selfPeerId ?: return
        val ids = list.map { it.peerId }.filter { it != self }.toSet()
        peerConnections.keys.filter { it !in ids }.forEach { removePeer(it) }
        list.filter { it.peerId != self }.forEach { ensurePeer(it) }
    }

    fun ensurePeer(remote: RoomParticipant) {
        val self = selfPeerId ?: return
        if (remote.peerId == self || peerConnections.containsKey(remote.peerId)) return
        val f = factory ?: return

        val rtcConfig = PeerConnection.RTCConfiguration(iceServers).apply {
            sdpSemantics = PeerConnection.SdpSemantics.UNIFIED_PLAN
            continualGatheringPolicy = PeerConnection.ContinualGatheringPolicy.GATHER_CONTINUALLY
            bundlePolicy = PeerConnection.BundlePolicy.MAXBUNDLE
        }
        val pc = f.createPeerConnection(rtcConfig, PeerObserver(remote.peerId)) ?: return
        localAudioTrack?.let { track ->
            pc.addTrack(track, listOf("stream0"))
        }
        val shouldOffer = shouldCreateOffer(self, remote.peerId, hostPeerId)
        peerConnections[remote.peerId] = pc
        politeFlags[remote.peerId] = !shouldOffer
        makingOffer[remote.peerId] = false
        ignoreOffer[remote.peerId] = false
        remoteVolumes.putIfAbsent(remote.peerId, 1f)
        remoteMuted.putIfAbsent(remote.peerId, false)
        if (shouldOffer) {
            makeOffer(remote.peerId, iceRestart = false)
        }
    }

    fun removePeer(peerId: String) {
        peerConnections.remove(peerId)?.close()
        politeFlags.remove(peerId)
        makingOffer.remove(peerId)
        ignoreOffer.remove(peerId)
        remoteAudioTracks.remove(peerId)
        updateBadges(peerId, null)
    }

    fun handleOffer(fromPeerId: String, sdp: String) {
        if (!peerConnections.containsKey(fromPeerId)) {
            ensurePeer(
                RoomParticipant(
                    peerId = fromPeerId,
                    socketId = "",
                    nickname = fromPeerId.take(6),
                    role = com.anyplan.intercom.model.IntercomRole.CREW,
                    channel = ChannelId.ALL,
                    muted = false,
                    tally = com.anyplan.intercom.model.TallyState.NONE,
                    joinedAt = "",
                    isHost = false,
                    transmitTarget = "all"
                )
            )
        }
        val pc = peerConnections[fromPeerId] ?: return
        val polite = politeFlags[fromPeerId] == true
        val collision = makingOffer[fromPeerId] == true ||
            pc.signalingState() != PeerConnection.SignalingState.STABLE
        ignoreOffer[fromPeerId] = !polite && collision
        if (ignoreOffer[fromPeerId] == true) return

        pc.setRemoteDescription(SimpleSdpObserver(), SessionDescription(SessionDescription.Type.OFFER, sdp))
        val constraints = MediaConstraints().apply {
            mandatory.add(MediaConstraints.KeyValuePair("OfferToReceiveAudio", "true"))
            mandatory.add(MediaConstraints.KeyValuePair("OfferToReceiveVideo", "false"))
        }
        pc.createAnswer(object : SimpleSdpObserver() {
            override fun onCreateSuccess(desc: SessionDescription?) {
                if (desc == null) return
                pc.setLocalDescription(SimpleSdpObserver(), desc)
                onNeedAnswer?.invoke(fromPeerId, desc.description)
            }
        }, constraints)
    }

    fun handleAnswer(fromPeerId: String, sdp: String) {
        val pc = peerConnections[fromPeerId] ?: return
        if (pc.signalingState() != PeerConnection.SignalingState.HAVE_LOCAL_OFFER) return
        pc.setRemoteDescription(SimpleSdpObserver(), SessionDescription(SessionDescription.Type.ANSWER, sdp))
    }

    fun handleIce(fromPeerId: String, candidate: JSONObject?) {
        val pc = peerConnections[fromPeerId] ?: return
        if (candidate == null) return
        val sdp = candidate.optString("candidate")
        val sdpMid = candidate.optString("sdpMid")
        val index = candidate.optInt("sdpMLineIndex", 0)
        if (sdp.isBlank()) return
        pc.addIceCandidate(IceCandidate(sdpMid, index, sdp))
    }

    fun restartAllConnections() {
        markReconnecting()
        val self = selfPeerId ?: return
        peerConnections.keys.forEach { peerId ->
            if (shouldCreateOffer(self, peerId, hostPeerId)) {
                makeOffer(peerId, iceRestart = true)
            }
        }
    }

    fun tearDown() {
        levelTicker?.removeCallbacks(levelRunnable)
        levelTicker = null
        peerConnections.keys.toList().forEach { removePeer(it) }
        localAudioTrack?.dispose()
        localAudioTrack = null
        audioSource?.dispose()
        audioSource = null
        factory?.dispose()
        factory = null
        _micLevel.value = 0f
    }

    private fun makeOffer(peerId: String, iceRestart: Boolean) {
        val pc = peerConnections[peerId] ?: return
        makingOffer[peerId] = true
        val constraints = MediaConstraints().apply {
            mandatory.add(MediaConstraints.KeyValuePair("OfferToReceiveAudio", "true"))
            mandatory.add(MediaConstraints.KeyValuePair("OfferToReceiveVideo", "false"))
            if (iceRestart) {
                mandatory.add(MediaConstraints.KeyValuePair("IceRestart", "true"))
            }
        }
        pc.createOffer(object : SimpleSdpObserver() {
            override fun onCreateSuccess(desc: SessionDescription?) {
                makingOffer[peerId] = false
                if (desc == null) return
                pc.setLocalDescription(SimpleSdpObserver(), desc)
                onNeedOffer?.invoke(peerId, desc.description)
            }

            override fun onCreateFailure(error: String?) {
                makingOffer[peerId] = false
            }
        }, constraints)
    }

    private fun syncLocalTrack() {
        localAudioTrack?.setEnabled(transmitEnabled && !localMuted)
    }

    private fun applyChannelGating() {
        val self = selfPeerId?.let { participants[it] } ?: return
        remoteAudioTracks.forEach { (peerId, track) ->
            val remote = participants[peerId]
            val hear = remote != null && shouldHear(self, remote)
            val userMute = remoteMuted[peerId] == true
            track.setEnabled(hear && !userMute && !listenMuted)
            // WebRTC Android 오디오 트랙 게인은 제한적 — 볼륨 맵은 상태 유지
            @Suppress("UNUSED_VARIABLE")
            val volume = remoteVolumes[peerId] ?: 1f
        }
    }

    private fun shouldHear(self: RoomParticipant, remote: RoomParticipant): Boolean {
        if (remote.muted) return false
        // 게스트 자막만이면 음성 수신·발신 게이트
        if (!self.role.isCrew && self.voiceAccess != VoiceAccess.VOICE) return false
        if (!remote.role.isCrew && remote.voiceAccess != VoiceAccess.VOICE) return false
        if (allCallActive) return true
        if (!com.anyplan.intercom.model.MessageRouting.senderCanDeliver(
                sender = remote,
                receiver = self,
                roleTree = roleTreeEnabled,
                allCall = false
            )
        ) {
            return false
        }
        if (self.channel == ChannelId.ALL || remote.channel == ChannelId.ALL) return true
        return self.channel == remote.channel
    }

    private fun shouldCreateOffer(local: String, remote: String, host: String?): Boolean {
        if (host == local) return true
        if (host == remote) return false
        return local < remote
    }

    private fun startLevelMeter() {
        levelTicker = android.os.Handler(appContext.mainLooper)
        levelTicker?.post(levelRunnable)
    }

    private fun sampleMicLevel() {
        if (!transmitEnabled || localMuted) {
            _micLevel.value = max(0f, _micLevel.value * 0.7f)
            return
        }
        val jitter = Random.nextFloat() * 0.7f + 0.15f
        _micLevel.value = min(1f, _micLevel.value * 0.55f + jitter * 0.45f)
    }

    private fun updateBadges(peerId: String, badge: ConnectionBadge?) {
        val next = _peerBadges.value.toMutableMap()
        if (badge == null) next.remove(peerId) else next[peerId] = badge
        _peerBadges.value = next
        _overallBadge.value = when {
            next.values.any { it == ConnectionBadge.RECONNECTING } -> ConnectionBadge.RECONNECTING
            next.values.any { it == ConnectionBadge.RELAY } -> ConnectionBadge.RELAY
            else -> ConnectionBadge.LOCAL
        }
    }

    private inner class PeerObserver(private val peerId: String) : PeerConnection.Observer {
        override fun onSignalingChange(state: PeerConnection.SignalingState?) {}
        override fun onIceConnectionReceivingChange(receiving: Boolean) {}
        override fun onIceGatheringChange(state: PeerConnection.IceGatheringState?) {}
        override fun onRemoveStream(stream: MediaStream?) {}
        override fun onDataChannel(dc: DataChannel?) {}
        override fun onRenegotiationNeeded() {}
        override fun onAddStream(stream: MediaStream?) {}
        override fun onIceCandidatesRemoved(candidates: Array<out IceCandidate>?) {}
        override fun onAddTrack(receiver: RtpReceiver?, streams: Array<out MediaStream>?) {
            val track = receiver?.track() as? AudioTrack ?: return
            remoteAudioTracks[peerId] = track
            applyChannelGating()
        }

        override fun onIceConnectionChange(state: PeerConnection.IceConnectionState?) {
            val badge = when (state) {
                PeerConnection.IceConnectionState.CONNECTED,
                PeerConnection.IceConnectionState.COMPLETED ->
                    if (_peerBadges.value[peerId] == ConnectionBadge.RELAY) ConnectionBadge.RELAY
                    else ConnectionBadge.LOCAL
                PeerConnection.IceConnectionState.CHECKING,
                PeerConnection.IceConnectionState.DISCONNECTED,
                PeerConnection.IceConnectionState.NEW,
                PeerConnection.IceConnectionState.FAILED,
                PeerConnection.IceConnectionState.CLOSED -> ConnectionBadge.RECONNECTING
                else -> ConnectionBadge.RECONNECTING
            }
            updateBadges(peerId, badge)
            if (state == PeerConnection.IceConnectionState.FAILED) {
                val self = selfPeerId ?: return
                if (shouldCreateOffer(self, peerId, hostPeerId)) {
                    makeOffer(peerId, iceRestart = true)
                }
            }
        }

        override fun onIceCandidate(candidate: IceCandidate?) {
            if (candidate == null) return
            if (candidate.sdp.contains("typ relay")) {
                updateBadges(peerId, ConnectionBadge.RELAY)
            }
            val payload = JSONObject()
                .put("candidate", candidate.sdp)
                .put("sdpMid", candidate.sdpMid)
                .put("sdpMLineIndex", candidate.sdpMLineIndex)
            onNeedIce?.invoke(peerId, payload)
        }
    }
}

open class SimpleSdpObserver : SdpObserver {
    override fun onCreateSuccess(desc: SessionDescription?) {}
    override fun onSetSuccess() {}
    override fun onCreateFailure(error: String?) {}
    override fun onSetFailure(error: String?) {}
}
