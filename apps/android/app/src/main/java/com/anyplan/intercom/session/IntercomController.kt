package com.anyplan.intercom.session

import android.app.Application
import android.content.Context
import android.content.SharedPreferences
import android.media.AudioManager
import android.media.ToneGenerator
import android.os.Build
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import androidx.security.crypto.EncryptedSharedPreferences
import androidx.security.crypto.MasterKey
import com.anyplan.intercom.audio.AudioRouteManager
import com.anyplan.intercom.audio.IntercomForegroundService
import com.anyplan.intercom.model.CaptionLine
import com.anyplan.intercom.model.CaptionSize
import com.anyplan.intercom.model.ChannelId
import com.anyplan.intercom.model.ConnectionFlags
import com.anyplan.intercom.model.IceConfigResponse
import com.anyplan.intercom.model.IceServerConfig
import com.anyplan.intercom.model.IntercomRole
import com.anyplan.intercom.model.EntryMode
import com.anyplan.intercom.model.JoinFormValues
import com.anyplan.intercom.model.digitsPhone
import com.anyplan.intercom.model.MacroId
import com.anyplan.intercom.model.RoomParticipant
import com.anyplan.intercom.model.RoomState
import com.anyplan.intercom.model.TallyState
import com.anyplan.intercom.network.NetworkMonitor
import com.anyplan.intercom.signaling.SignalingClient
import com.anyplan.intercom.speech.SpeechRecognizerManager
import com.anyplan.intercom.webrtc.WebRtcManager
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONArray
import org.json.JSONObject
import java.util.UUID
import java.util.concurrent.TimeUnit

class IntercomController(app: Application) : AndroidViewModel(app) {
    private val prefs: SharedPreferences = createSecurePrefs(app)
    private val http = OkHttpClient.Builder()
        .connectTimeout(12, TimeUnit.SECONDS)
        .readTimeout(12, TimeUnit.SECONDS)
        .build()

    val audio = AudioRouteManager(app)
    val webrtc = WebRtcManager(app)
    val speech = SpeechRecognizerManager(app)
    private val signaling = SignalingClient()
    private val networkMonitor = NetworkMonitor(app)

    private val _joined = MutableStateFlow(false)
    val joined: StateFlow<Boolean> = _joined.asStateFlow()

    private val _joining = MutableStateFlow(false)
    val joining: StateFlow<Boolean> = _joining.asStateFlow()

    private val _error = MutableStateFlow<String?>(null)
    val error: StateFlow<String?> = _error.asStateFlow()

    private val _overlapRooms = MutableStateFlow<List<String>>(emptyList())
    val overlapRooms: StateFlow<List<String>> = _overlapRooms.asStateFlow()

    private val _self = MutableStateFlow<RoomParticipant?>(null)
    val self: StateFlow<RoomParticipant?> = _self.asStateFlow()

    private val _room = MutableStateFlow<RoomState?>(null)
    val room: StateFlow<RoomState?> = _room.asStateFlow()

    private val _captions = MutableStateFlow<List<CaptionLine>>(emptyList())
    val captions: StateFlow<List<CaptionLine>> = _captions.asStateFlow()

    private val _interimCaption = MutableStateFlow("")
    val interimCaption: StateFlow<String> = _interimCaption.asStateFlow()

    private val _captionSize = MutableStateFlow(CaptionSize.MD)
    val captionSize: StateFlow<CaptionSize> = _captionSize.asStateFlow()

    private val _pttHeld = MutableStateFlow(false)
    val pttHeld: StateFlow<Boolean> = _pttHeld.asStateFlow()

    private val _handsFree = MutableStateFlow(false)
    val handsFree: StateFlow<Boolean> = _handsFree.asStateFlow()

    private val _muted = MutableStateFlow(false)
    val muted: StateFlow<Boolean> = _muted.asStateFlow()

    /** 소리 끔(자막만): 원격 재생만 끔 — 자막·상용구·송신 유지 */
    private val _listenMuted = MutableStateFlow(false)
    val listenMuted: StateFlow<Boolean> = _listenMuted.asStateFlow()

    private val _volumes = MutableStateFlow<Map<String, Float>>(emptyMap())
    val volumes: StateFlow<Map<String, Float>> = _volumes.asStateFlow()

    private val _remoteMuted = MutableStateFlow<Map<String, Boolean>>(emptyMap())
    val remoteMuted: StateFlow<Map<String, Boolean>> = _remoteMuted.asStateFlow()

    private val _callFlashPeerId = MutableStateFlow<String?>(null)
    val callFlashPeerId: StateFlow<String?> = _callFlashPeerId.asStateFlow()

    private val _textDraft = MutableStateFlow("")
    val textDraft: StateFlow<String> = _textDraft.asStateFlow()

    private val _pendingRoom = MutableStateFlow<String?>(null)
    val pendingRoom: StateFlow<String?> = _pendingRoom.asStateFlow()

    private val _pendingInvite = MutableStateFlow<String?>(null)
    val pendingInvite: StateFlow<String?> = _pendingInvite.asStateFlow()

    private val _inviteSecret = MutableStateFlow("")
    val inviteSecret: StateFlow<String> = _inviteSecret.asStateFlow()

    private val _isHostSession = MutableStateFlow(false)
    val isHostSession: StateFlow<Boolean> = _isHostSession.asStateFlow()

    private val _connections = MutableStateFlow(ConnectionFlags.allOn)
    val connections: StateFlow<ConnectionFlags> = _connections.asStateFlow()

    private val _connectionsBusy = MutableStateFlow(false)
    val connectionsBusy: StateFlow<Boolean> = _connectionsBusy.asStateFlow()

    val routeLabel = audio.routeLabel
    val micLevel = webrtc.micLevel
    val overallBadge = webrtc.overallBadge
    val peerBadges = webrtc.peerBadges
    val speechFallback = speech.requiresTextFallback

    private var joinValues: JoinFormValues? = null
    private var joinToken: String? = null
    private var networkJob: Job? = null
    private var flashJob: Job? = null

    val peerId: String
        get() {
            val existing = prefs.getString(KEY_PEER, null)
            if (existing != null) return existing
            // 구버전 평문 SharedPreferences 마이그레이션
            val legacy = getApplication<Application>()
                .getSharedPreferences("intercom", Context.MODE_PRIVATE)
                .getString(KEY_PEER, null)
            if (legacy != null) {
                prefs.edit().putString(KEY_PEER, legacy).apply()
                return legacy
            }
            val id = UUID.randomUUID().toString()
            prefs.edit().putString(KEY_PEER, id).apply()
            return id
        }

    init {
        wireCallbacks()
    }

    fun setPendingRoom(room: String?) {
        _pendingRoom.value = room?.trim()?.uppercase()
    }

    fun setPendingInvite(secret: String?) {
        _pendingInvite.value = secret?.trim()?.takeIf { it.length >= 4 }
    }

    private fun hostInvitePrefs(): String =
        prefs.getString(KEY_HOST_INVITE, "")?.trim().orEmpty()

    fun loadHostInvite(): String = hostInvitePrefs()

    fun setCaptionSize(size: CaptionSize) {
        _captionSize.value = size
    }

    fun setTextDraft(value: String) {
        _textDraft.value = value
    }

    fun join(values: JoinFormValues) {
        viewModelScope.launch {
            _joining.value = true
            _error.value = null
            _overlapRooms.value = emptyList()
            joinValues = values
            try {
                audio.configureForIntercom()
                IntercomForegroundService.start(getApplication())
                speech.prepare()

                var working = preparedLogin(values)
                var loginToken = ""
                if (working.entryMode != EntryMode.HOST) {
                    val login = loginAccount(working.serverUrl, working.nickname, working.phone, working.password)
                    working = working.copy(nickname = login.first, loginToken = login.second)
                    loginToken = login.second
                }
                val minted = mintJoinToken(working)
                val roomId = minted.roomId
                working = working.copy(roomId = roomId, inviteSecret = minted.inviteSecret)
                if (working.entryMode == EntryMode.HOST) {
                    val login = loginAccount(working.serverUrl, working.nickname, working.phone, working.password)
                    working = working.copy(nickname = login.first, loginToken = login.second)
                    loginToken = login.second
                } else if (minted.loginToken.isNotBlank()) {
                    loginToken = minted.loginToken
                    working = working.copy(loginToken = loginToken)
                }
                val stored = working
                joinValues = stored
                _inviteSecret.value = minted.inviteSecret
                _isHostSession.value = working.entryMode == EntryMode.HOST
                if (working.entryMode == EntryMode.HOST && minted.inviteSecret.length >= 4) {
                    prefs.edit().putString(KEY_HOST_INVITE, minted.inviteSecret).apply()
                }
                val token = minted.token
                joinToken = token
                val ice = fetchIceConfig(working.serverUrl, peerId, token, roomId)
                webrtc.applyIceConfig(ice)
                webrtc.prepareLocalAudio()
                webrtc.setSelf(peerId)

                signaling.connect(working.serverUrl)
                waitConnected()

                val (self, room) = signaling.join(
                    roomId = roomId,
                    nickname = stored.nickname.trim(),
                    role = working.role,
                    channel = working.channel,
                    peerId = peerId,
                    joinToken = token,
                    loginToken = loginToken
                )
                _self.value = self
                applyRoom(room)
                if (self.role == IntercomRole.LEAD) refreshConnections()
                syncTransmit() // 송신 중일 때만 STT 시작
                _joined.value = true
                startNetworkWatch()
            } catch (e: InviteOverlapException) {
                _overlapRooms.value = e.rooms
                _error.value = e.message
                leave()
            } catch (e: Exception) {
                _error.value = e.message ?: "입장 실패"
                leave()
            } finally {
                _joining.value = false
            }
        }
    }

    fun leave() {
        networkJob?.cancel()
        speech.stop()
        signaling.leave()
        signaling.disconnect()
        webrtc.tearDown()
        audio.tearDown()
        IntercomForegroundService.stop(getApplication())
        _joined.value = false
        _isHostSession.value = false
        _inviteSecret.value = ""
        _self.value = null
        _room.value = null
        _captions.value = emptyList()
        _interimCaption.value = ""
        _pttHeld.value = false
        _handsFree.value = false
        _muted.value = false
        _connections.value = ConnectionFlags.allOn
        _connectionsBusy.value = false
    }

    fun setConnection(flag: String, on: Boolean) {
        if (_self.value?.role != IntercomRole.LEAD) return
        val values = joinValues ?: return
        val token = joinToken ?: return
        val roomId = _room.value?.roomId ?: return
        viewModelScope.launch {
            _connectionsBusy.value = true
            try {
                _connections.value = postConnections(values.serverUrl, token, roomId, _connections.value.withFlag(flag, on))
            } catch (e: Exception) {
                _error.value = e.message ?: "연결 설정을 바꾸지 못했습니다"
            } finally {
                _connectionsBusy.value = false
            }
        }
    }

    fun setChannel(channel: ChannelId) {
        signaling.setChannel(channel)
        _self.value = _self.value?.copy(channel = channel)
        _self.value?.let { webrtc.setSelf(it.peerId) }
    }

    fun setTally(targetPeerId: String, tally: TallyState) {
        signaling.setTally(targetPeerId, tally)
    }

    fun startAllCall() = signaling.startAllCall()
    fun stopAllCall() = signaling.stopAllCall()

    fun setHandsFree(on: Boolean) {
        _handsFree.value = on
        syncTransmit()
    }

    fun setMuted(on: Boolean) {
        _muted.value = on
        signaling.setMuted(on)
        syncTransmit()
    }

    fun setListenMuted(on: Boolean) {
        _listenMuted.value = on
        webrtc.setListenMuted(on)
    }

    fun setPttHeld(held: Boolean) {
        _pttHeld.value = held
        syncTransmit()
    }

    fun setVolume(peerId: String, volume: Float) {
        _volumes.value = _volumes.value + (peerId to volume.coerceIn(0f, 1f))
        webrtc.setRemoteVolume(peerId, volume)
    }

    fun setPeerMuted(peerId: String, muted: Boolean) {
        _remoteMuted.value = _remoteMuted.value + (peerId to muted)
        webrtc.setRemoteMuted(peerId, muted)
    }

    fun callPeer(peerId: String) {
        signaling.callPing(peerId)
        beep()
    }

    fun sendMacro(macroId: MacroId) {
        signaling.sendMacro(macroId)
        beep()
        pushFinal(
            CaptionLine(
                id = "${System.currentTimeMillis()}-macro-local",
                fromPeerId = _self.value?.peerId ?: "local",
                nickname = _self.value?.nickname ?: "나",
                text = "[${macroId.label}]",
                interim = false,
                at = System.currentTimeMillis().toString()
            )
        )
    }

    fun sendTextCaption() {
        val text = _textDraft.value.trim()
        if (text.isEmpty()) return
        signaling.sendCaption(text, interim = false)
        pushFinal(
            CaptionLine(
                id = "${System.currentTimeMillis()}-text",
                fromPeerId = _self.value?.peerId ?: "local",
                nickname = _self.value?.nickname ?: "나",
                text = text,
                interim = false,
                at = System.currentTimeMillis().toString()
            )
        )
        _textDraft.value = ""
    }

    private fun wireCallbacks() {
        webrtc.onNeedOffer = { peerId, sdp -> signaling.sendOffer(peerId, sdp) }
        webrtc.onNeedAnswer = { peerId, sdp -> signaling.sendAnswer(peerId, sdp) }
        webrtc.onNeedIce = { peerId, candidate -> signaling.sendIce(peerId, candidate) }

        speech.onInterim = { text ->
            // 송신 중만 — 스피커→마이크 루프백이 타인 말을 내 자막으로 올리지 않게
            if (isTransmitting()) {
                _interimCaption.value = text
                signaling.sendCaption(text, interim = true)
            }
        }
        speech.onFinal = { text ->
            if (!isTransmitting()) {
                _interimCaption.value = ""
            } else {
                _interimCaption.value = ""
                signaling.sendCaption(text, interim = false)
                pushFinal(
                    CaptionLine(
                        id = "${System.currentTimeMillis()}-local",
                        fromPeerId = _self.value?.peerId ?: "local",
                        nickname = _self.value?.nickname ?: "나",
                        text = text,
                        interim = false,
                        at = System.currentTimeMillis().toString()
                    )
                )
            }
        }

        signaling.onRoomState = { applyRoom(it) }
        signaling.onConnections = { _connections.value = it }
        signaling.onPeerJoined = { _, room -> applyRoom(room) }
        signaling.onPeerLeft = { peerId, room ->
            webrtc.removePeer(peerId)
            applyRoom(room)
        }
        signaling.onPeerUpdated = { peer ->
            val room = _room.value
            if (room != null) {
                val participants = room.participants.map { if (it.peerId == peer.peerId) peer else it }
                val next = room.copy(participants = participants)
                _room.value = next
                if (peer.peerId == _self.value?.peerId) _self.value = peer
                webrtc.setParticipants(participants)
            }
        }
        signaling.onHostChanged = { _, room -> applyRoom(room) }
        signaling.onAllCallStarted = {
            applyRoom(it)
            beep()
        }
        signaling.onAllCallStopped = { applyRoom(it) }
        signaling.onCaption = { line ->
            // 내 자막은 로컬에서 이미 표시 — 서버 에코 중복 방지
            if (line.fromPeerId == _self.value?.peerId) {
                if (!line.interim) _interimCaption.value = ""
            } else if (line.interim) {
                val without = _captions.value.filterNot { it.interim && it.fromPeerId == line.fromPeerId }
                _captions.value = without + line
            } else {
                pushFinal(line)
            }
        }
        signaling.onMacro = { from, nick, label ->
            if (from != _self.value?.peerId) {
                beep()
                pushFinal(
                    CaptionLine(
                        id = "${System.currentTimeMillis()}-macro",
                        fromPeerId = from,
                        nickname = nick,
                        text = "[$label]",
                        interim = false,
                        at = System.currentTimeMillis().toString()
                    )
                )
            }
        }
        signaling.onCallPing = { from, _ -> flashCall(from) }
        signaling.onOffer = { from, sdp -> webrtc.handleOffer(from, sdp) }
        signaling.onAnswer = { from, sdp -> webrtc.handleAnswer(from, sdp) }
        signaling.onIce = { from, candidate -> webrtc.handleIce(from, candidate) }
        signaling.onReconnect = {
            viewModelScope.launch { rejoin() }
        }
        signaling.onError = { msg -> _error.value = msg }
    }

    private fun startNetworkWatch() {
        networkJob?.cancel()
        networkJob = viewModelScope.launch {
            var first = true
            networkMonitor.pathSignatures().collect {
                if (first) {
                    first = false
                    return@collect
                }
                if (_joined.value) {
                    webrtc.markReconnecting()
                    webrtc.restartAllConnections()
                    rejoin()
                }
            }
        }
    }

    private suspend fun rejoin() {
        val values = joinValues ?: return
        try {
            var working = preparedLogin(values)
            var loginToken = working.loginToken
            if (working.entryMode != EntryMode.HOST) {
                val login = loginAccount(working.serverUrl, working.nickname, working.phone, working.password)
                working = working.copy(nickname = login.first, loginToken = login.second)
                loginToken = login.second
            }
            val minted = mintJoinToken(working)
            val roomId = minted.roomId
            working = working.copy(roomId = roomId, inviteSecret = minted.inviteSecret)
            if (working.entryMode == EntryMode.HOST) {
                val login = loginAccount(working.serverUrl, working.nickname, working.phone, working.password)
                working = working.copy(nickname = login.first, loginToken = login.second)
                loginToken = login.second
            } else if (minted.loginToken.isNotBlank()) {
                loginToken = minted.loginToken
                working = working.copy(loginToken = loginToken)
            }
            joinValues = working
            val token = minted.token
            joinToken = token
            if (!signaling.isConnected) {
                signaling.connect(working.serverUrl)
                waitConnected()
            }
            val channel = _self.value?.channel ?: working.channel
            val (self, room) = signaling.join(
                roomId = roomId,
                nickname = working.nickname,
                role = working.role,
                channel = channel,
                peerId = peerId,
                joinToken = token,
                loginToken = loginToken
            )
            _self.value = self
            applyRoom(room)
            webrtc.restartAllConnections()
        } catch (e: Exception) {
            _error.value = e.message
        }
    }

    private fun applyRoom(state: RoomState) {
        _room.value = state
        state.connections?.let { _connections.value = it }
        state.participants.firstOrNull { it.peerId == peerId }?.let { _self.value = it }
        webrtc.setRoomMeta(state.hostPeerId, state.allCallActive)
        webrtc.syncPeers(state.participants)
    }

    private fun isTransmitting(): Boolean =
        !_muted.value && (_handsFree.value || _pttHeld.value)

    private fun syncTransmit() {
        val live = isTransmitting()
        webrtc.setTransmitEnabled(live)
        webrtc.setLocalMuted(_muted.value)
        // 송신 중만 STT — 루프백으로 타인 말이 내 자막이 되지 않게
        if (speech.requiresTextFallback.value) return
        if (live) {
            speech.start()
        } else {
            speech.stop()
            _interimCaption.value = ""
        }
    }

    private fun pushFinal(line: CaptionLine) {
        val withoutInterim = _captions.value.filterNot { it.interim && it.fromPeerId == line.fromPeerId }
        var finals = withoutInterim.filter { !it.interim } + line.copy(interim = false)
        if (finals.size > 30) finals = finals.takeLast(30)
        val interims = withoutInterim.filter { it.interim }
        _captions.value = finals + interims
    }

    private fun flashCall(peerId: String) {
        _callFlashPeerId.value = peerId
        beep()
        vibrate()
        flashJob?.cancel()
        flashJob = viewModelScope.launch {
            delay(3000)
            if (_callFlashPeerId.value == peerId) _callFlashPeerId.value = null
        }
    }

    private fun vibrate() {
        val vibrator = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            val mgr = getApplication<Application>().getSystemService(VibratorManager::class.java)
            mgr.defaultVibrator
        } else {
            @Suppress("DEPRECATION")
            getApplication<Application>().getSystemService(Context.VIBRATOR_SERVICE) as Vibrator
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            vibrator.vibrate(VibrationEffect.createWaveform(longArrayOf(0, 120, 60, 120), -1))
        } else {
            @Suppress("DEPRECATION")
            vibrator.vibrate(longArrayOf(0, 120, 60, 120), -1)
        }
    }

    private fun beep() {
        runCatching {
            ToneGenerator(AudioManager.STREAM_VOICE_CALL, 60)
                .startTone(ToneGenerator.TONE_PROP_BEEP, 120)
        }
    }

    private suspend fun waitConnected() {
        repeat(80) {
            if (signaling.isConnected) return
            delay(150)
        }
        error("서버 연결 시간 초과")
    }

    private data class MintedJoin(
        val token: String,
        val roomId: String,
        val inviteSecret: String,
        val loginToken: String = ""
    )

    private fun preparedLogin(values: JoinFormValues): JoinFormValues {
        val name = values.nickname.trim()
        val phone = digitsPhone(values.phone)
        val password = values.password.trim()
        if (name.isEmpty() || phone.length !in 10..11 || password.length < 4) {
            error("이름·전화번호·비밀번호를 입력하세요")
        }
        val secret = values.inviteSecret.trim().ifBlank { password }
        return values.copy(nickname = name, phone = phone, password = password, inviteSecret = secret)
    }

    private suspend fun loginAccount(
        serverUrl: String,
        name: String,
        phone: String,
        password: String
    ): Pair<String, String> = withContext(Dispatchers.IO) {
        val url = "${serverUrl.trimEnd('/')}/api/login"
        val payload = JSONObject()
            .put("name", name)
            .put("phone", phone)
            .put("password", password)
        val body = payload.toString().toRequestBody("application/json; charset=utf-8".toMediaType())
        val req = Request.Builder().url(url).post(body).build()
        http.newCall(req).execute().use { resp ->
            val text = resp.body?.string().orEmpty()
            val obj = runCatching { JSONObject(text) }.getOrNull()
            if (!resp.isSuccessful || obj == null || !obj.optBoolean("ok", false)) {
                error(obj?.optString("message") ?: "이름·전화번호·비밀번호를 확인하세요")
            }
            val token = obj.optString("token").ifBlank { error("로그인 토큰이 비어 있습니다") }
            val resolvedName = obj.optString("name").ifBlank { name }
            resolvedName to token
        }
    }

    private suspend fun mintJoinToken(values: JoinFormValues): MintedJoin = withContext(Dispatchers.IO) {
        val base = values.serverUrl.trimEnd('/')
        val secret = values.inviteSecret.trim()
        val password = values.password.trim()
        if (values.entryMode != EntryMode.HOST && password.length < 4 && secret.length < 4) {
            error("비밀번호는 4자 이상이어야 합니다")
        }
        val url = if (values.entryMode == EntryMode.HOST) "$base/api/host" else "$base/api/join-token"
        val payload = JSONObject()
        payload.put("source", "smartcomm")
        if (values.entryMode == EntryMode.HOST) {
            val hostSecret = password.ifBlank { secret }
            if (hostSecret.isNotEmpty()) payload.put("inviteSecret", hostSecret)
            val picked = values.roomId.trim().uppercase()
            if (picked.isNotEmpty()) payload.put("roomId", picked)
        } else {
            payload.put("name", values.nickname)
            payload.put("phone", values.phone)
            payload.put("password", password)
            if (secret.isNotEmpty()) payload.put("inviteSecret", secret)
            val picked = values.roomId.trim().uppercase()
            if (picked.isNotEmpty()) payload.put("roomId", picked)
        }
        val body = payload.toString().toRequestBody("application/json; charset=utf-8".toMediaType())
        val req = Request.Builder().url(url).post(body).build()
        http.newCall(req).execute().use { resp ->
            val text = resp.body?.string().orEmpty()
            val obj = runCatching { JSONObject(text) }.getOrNull()
            if (resp.code == 409 && obj?.optString("code") == "invite_overlap") {
                val rooms = mutableListOf<String>()
                val arr = obj.optJSONArray("rooms")
                if (arr != null) {
                    for (i in 0 until arr.length()) {
                        val id = arr.optJSONObject(i)?.optString("roomId").orEmpty().trim().uppercase()
                        if (id.isNotEmpty()) rooms.add(id)
                    }
                }
                throw InviteOverlapException(
                    obj.optString("message").ifBlank { "같은 비밀번호의 방이 여러 개입니다. 목록에서 고르세요" },
                    rooms
                )
            }
            if (!resp.isSuccessful || obj == null || !obj.optBoolean("ok", false)) {
                error(obj?.optString("message") ?: "이름·전화번호·비밀번호를 확인하세요")
            }
            val token = obj.optString("token").ifBlank { error("입장 티켓이 비어 있습니다") }
            val resolvedRoom = obj.optString("roomId").ifBlank { values.roomId }.trim().uppercase()
            if (resolvedRoom.isBlank()) error("방을 찾지 못했습니다")
            val resolvedSecret = obj.optString("inviteSecret").ifBlank { secret.ifBlank { password } }
            MintedJoin(token, resolvedRoom, resolvedSecret, obj.optString("loginToken"))
        }
    }

    private suspend fun fetchIceConfig(
        serverUrl: String,
        userId: String,
        joinToken: String,
        roomId: String
    ): IceConfigResponse =
        withContext(Dispatchers.IO) {
            val base = serverUrl.trimEnd('/')
            val q = java.net.URLEncoder.encode(userId, "UTF-8")
            val t = java.net.URLEncoder.encode(joinToken, "UTF-8")
            val r = java.net.URLEncoder.encode(roomId, "UTF-8")
            val url = "$base/api/ice-config?userId=$q&joinToken=$t&roomId=$r"
            val req = Request.Builder().url(url).get().build()
            http.newCall(req).execute().use { resp ->
                if (!resp.isSuccessful) error("ICE 설정을 가져오지 못했습니다")
                val body = resp.body?.string().orEmpty()
                parseIce(JSONObject(body))
            }
        }

    private suspend fun refreshConnections() {
        val values = joinValues ?: return
        val token = joinToken ?: return
        val roomId = (_room.value?.roomId ?: values.roomId).trim().uppercase()
        if (roomId.isBlank()) return
        runCatching {
            _connections.value = fetchConnections(values.serverUrl, token, roomId)
        }
    }

    private suspend fun fetchConnections(
        serverUrl: String,
        joinToken: String,
        roomId: String
    ): ConnectionFlags = withContext(Dispatchers.IO) {
        val base = serverUrl.trimEnd('/')
        val t = java.net.URLEncoder.encode(joinToken, "UTF-8")
        val r = java.net.URLEncoder.encode(roomId, "UTF-8")
        val req = Request.Builder()
            .url("$base/api/connections?joinToken=$t&roomId=$r")
            .header("Authorization", "Bearer $joinToken")
            .get()
            .build()
        http.newCall(req).execute().use { resp ->
            val text = resp.body?.string().orEmpty()
            val obj = runCatching { JSONObject(text) }.getOrNull()
            if (!resp.isSuccessful || obj == null) error("연결 설정을 가져오지 못했습니다")
            parseConnections(obj.optJSONObject("connections"))
        }
    }

    private suspend fun postConnections(
        serverUrl: String,
        joinToken: String,
        roomId: String,
        flags: ConnectionFlags
    ): ConnectionFlags = withContext(Dispatchers.IO) {
        val base = serverUrl.trimEnd('/')
        val payload = JSONObject()
            .put("joinToken", joinToken)
            .put("roomId", roomId)
            .put(
                "connections",
                JSONObject()
                    .put("cameraControl", flags.cameraControl)
                    .put("ndiBridge", flags.ndiBridge)
                    .put("smartLight", flags.smartLight)
                    .put("smartq", flags.smartq)
            )
        val body = payload.toString().toRequestBody("application/json; charset=utf-8".toMediaType())
        val req = Request.Builder()
            .url("$base/api/connections")
            .header("Authorization", "Bearer $joinToken")
            .post(body)
            .build()
        http.newCall(req).execute().use { resp ->
            val text = resp.body?.string().orEmpty()
            val obj = runCatching { JSONObject(text) }.getOrNull()
            if (!resp.isSuccessful || obj == null) {
                error(obj?.optString("message")?.ifBlank { null } ?: "연결 설정은 총괄만 바꿀 수 있습니다")
            }
            parseConnections(obj.optJSONObject("connections"))
        }
    }

    private fun parseConnections(obj: JSONObject?): ConnectionFlags {
        if (obj == null) return ConnectionFlags.allOn
        return ConnectionFlags(
            cameraControl = obj.optBoolean("cameraControl", true),
            ndiBridge = obj.optBoolean("ndiBridge", true),
            smartLight = obj.optBoolean("smartLight", true),
            smartq = obj.optBoolean("smartq", true)
        )
    }

    private fun parseIce(obj: JSONObject): IceConfigResponse {
        val servers = mutableListOf<IceServerConfig>()
        val arr = obj.optJSONArray("iceServers") ?: JSONArray()
        for (i in 0 until arr.length()) {
            val item = arr.optJSONObject(i) ?: continue
            val urls = when (val raw = item.opt("urls")) {
                is JSONArray -> (0 until raw.length()).map { raw.optString(it) }
                is String -> listOf(raw)
                else -> emptyList()
            }
            servers += IceServerConfig(
                urls = urls,
                username = if (item.isNull("username")) null else item.optString("username"),
                credential = if (item.isNull("credential")) null else item.optString("credential")
            )
        }
        val expires = if (obj.isNull("expiresAt")) null else obj.optLong("expiresAt")
        return IceConfigResponse(servers, expires)
    }

    override fun onCleared() {
        leave()
        super.onCleared()
    }

    companion object {
        private const val KEY_PEER = "peerId"
        private const val KEY_HOST_INVITE = "hostInvite"

        private fun createSecurePrefs(app: Application): SharedPreferences {
            return runCatching {
                val masterKey = MasterKey.Builder(app)
                    .setKeyScheme(MasterKey.KeyScheme.AES256_GCM)
                    .build()
                EncryptedSharedPreferences.create(
                    app,
                    "intercom_secure",
                    masterKey,
                    EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV,
                    EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM
                )
            }.getOrElse {
                // 기기 제약 시 평문 폴백 (로그 없이 동작 유지)
                app.getSharedPreferences("intercom", Context.MODE_PRIVATE)
            }
        }
    }
}

private class InviteOverlapException(
    override val message: String,
    val rooms: List<String>
) : Exception(message)
