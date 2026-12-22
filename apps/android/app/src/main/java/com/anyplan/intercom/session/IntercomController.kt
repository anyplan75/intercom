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
import com.anyplan.intercom.model.IceConfigResponse
import com.anyplan.intercom.model.IceServerConfig
import com.anyplan.intercom.model.IntercomRole
import com.anyplan.intercom.model.EntryMode
import com.anyplan.intercom.model.JoinFormValues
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

    private val _roleTreeEnabled = MutableStateFlow(false)
    val roleTreeEnabled: StateFlow<Boolean> = _roleTreeEnabled.asStateFlow()

    private val _rosterMembers = MutableStateFlow<List<com.anyplan.intercom.model.RosterMember>>(emptyList())
    val rosterMembers: StateFlow<List<com.anyplan.intercom.model.RosterMember>> = _rosterMembers.asStateFlow()

    private val _rosterNote = MutableStateFlow<String?>(null)
    val rosterNote: StateFlow<String?> = _rosterNote.asStateFlow()

    val routeLabel = audio.routeLabel
    val micLevel = webrtc.micLevel
    val overallBadge = webrtc.overallBadge
    val peerBadges = webrtc.peerBadges
    val speechFallback = speech.requiresTextFallback

    private var joinValues: JoinFormValues? = null
    private var joinToken: String? = null
    private var loginToken: String = ""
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

                val login = mintLogin(values.serverUrl, values.nickname, values.phone, values.password)
                loginToken = login.first
                val named = values.copy(nickname = login.second, loginToken = login.first)
                val minted = mintJoinToken(
                    named.serverUrl,
                    named.roomId,
                    named.inviteSecret,
                    named.entryMode,
                    named.nickname,
                    named.phone,
                    named.password
                )
                val roomId = minted.roomId
                val stored = named.copy(roomId = roomId, inviteSecret = minted.inviteSecret)
                joinValues = stored
                _inviteSecret.value = minted.inviteSecret
                _isHostSession.value = values.entryMode == EntryMode.HOST
                if (values.entryMode == EntryMode.HOST && minted.inviteSecret.length >= 4) {
                    prefs.edit().putString(KEY_HOST_INVITE, minted.inviteSecret).apply()
                }
                val token = minted.token
                joinToken = token
                val ice = fetchIceConfig(named.serverUrl, peerId, token, roomId)
                webrtc.applyIceConfig(ice)
                webrtc.prepareLocalAudio()
                webrtc.setSelf(peerId)
                val tree = fetchRoleTree(named.serverUrl)
                _roleTreeEnabled.value = tree
                webrtc.setRoleTreeEnabled(tree)

                signaling.connect(named.serverUrl)
                waitConnected()

                val (self, room) = signaling.join(
                    roomId = roomId,
                    nickname = stored.nickname.trim(),
                    role = values.role,
                    channel = values.channel,
                    peerId = peerId,
                    joinToken = token,
                    loginToken = loginToken
                )
                _self.value = self
                applyRoom(room)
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
        _roleTreeEnabled.value = false
        webrtc.setRoleTreeEnabled(false)
        _inviteSecret.value = ""
        loginToken = ""
        _rosterMembers.value = emptyList()
        _rosterNote.value = null
        _self.value = null
        _room.value = null
        _captions.value = emptyList()
        _interimCaption.value = ""
        _pttHeld.value = false
        _handsFree.value = false
        _muted.value = false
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

    fun setTransmitTarget(target: String) {
        signaling.setTransmitTarget(target)
        _self.value = _self.value?.copy(transmitTarget = target, transmitCustomized = true)
    }

    fun setTransmitScope(scope: String, peerIds: List<String>? = null, teamSlots: List<Int>? = null) {
        signaling.setTransmitScope(scope, peerIds, teamSlots)
        val me = _self.value ?: return
        val next = me.copy(
            transmitScope = scope,
            transmitPeerIds = peerIds ?: me.transmitPeerIds,
            transmitTeamSlots = teamSlots ?: me.transmitTeamSlots,
            transmitCustomized = true
        )
        _self.value = next
        val room = _room.value ?: return
        val participants = room.participants.map { if (it.peerId == next.peerId) next else it }
        _room.value = room.copy(participants = participants)
        webrtc.setParticipants(participants)
    }

    fun setCrossAllow(peerId: String, allow: Boolean) {
        signaling.setCrossAllow(peerId, allow)
        val me = _self.value ?: return
        val ids = me.crossAllowPeerIds.toMutableSet()
        if (allow) ids.add(peerId) else ids.remove(peerId)
        val next = me.copy(crossAllowPeerIds = ids.toList())
        _self.value = next
        val room = _room.value ?: return
        val participants = room.participants.map { if (it.peerId == next.peerId) next else it }
        _room.value = room.copy(participants = participants)
        webrtc.setParticipants(participants)
    }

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
            if (loginToken.isBlank() && values.password.isNotBlank()) {
                val login = mintLogin(values.serverUrl, values.nickname, values.phone, values.password)
                loginToken = login.first
            }
            val minted = mintJoinToken(
                values.serverUrl,
                values.roomId,
                values.inviteSecret,
                values.entryMode,
                values.nickname,
                values.phone,
                values.password
            )
            val roomId = minted.roomId
            joinValues = values.copy(roomId = roomId, inviteSecret = minted.inviteSecret)
            val token = minted.token
            joinToken = token
            val tree = fetchRoleTree(values.serverUrl)
            _roleTreeEnabled.value = tree
            webrtc.setRoleTreeEnabled(tree)
            if (!signaling.isConnected) {
                signaling.connect(values.serverUrl)
                waitConnected()
            }
            val channel = _self.value?.channel ?: values.channel
            val (self, room) = signaling.join(
                roomId = roomId,
                nickname = values.nickname,
                role = values.role,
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
        state.participants.firstOrNull { it.peerId == peerId }?.let { _self.value = it }
        webrtc.setRoomMeta(state.hostPeerId, state.allCallActive)
        webrtc.setRoleTreeEnabled(_roleTreeEnabled.value)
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

    private data class MintedJoin(val token: String, val roomId: String, val inviteSecret: String)

    private suspend fun mintLogin(
        serverUrl: String,
        name: String,
        phone: String,
        password: String
    ): Pair<String, String> = withContext(Dispatchers.IO) {
        val base = serverUrl.trimEnd('/')
        val digits = phone.filter { it.isDigit() }
        val payload = JSONObject()
            .put("name", name.trim())
            .put("phone", digits)
            .put("password", password.trim())
        val body = payload.toString().toRequestBody("application/json; charset=utf-8".toMediaType())
        val req = Request.Builder().url("$base/api/login").post(body).build()
        http.newCall(req).execute().use { resp ->
            val text = resp.body?.string().orEmpty()
            val obj = runCatching { JSONObject(text) }.getOrNull()
            if (!resp.isSuccessful || obj == null || !obj.optBoolean("ok", false)) {
                error(obj?.optString("message") ?: "이름·전화번호·비밀번호를 확인하세요")
            }
            val token = obj.optString("token").ifBlank { error("로그인 토큰이 비어 있습니다") }
            token to obj.optString("name").ifBlank { name.trim() }
        }
    }

    fun refreshRoster() {
        viewModelScope.launch { loadRoster() }
    }

    fun saveRosterMember(name: String, phone: String, password: String, role: IntercomRole, deptSlot: Int) {
        viewModelScope.launch {
            val values = joinValues ?: return@launch
            val token = joinToken ?: return@launch
            withContext(Dispatchers.IO) {
                val payload = JSONObject()
                    .put("name", name.trim())
                    .put("phone", phone.filter { it.isDigit() })
                    .put("role", role.wire)
                    .put("deptSlot", deptSlot)
                if (password.trim().isNotEmpty()) payload.put("password", password.trim())
                rosterRequest(values.serverUrl, token, "POST", "/api/roster", payload)
            }
        }
    }

    fun removeRosterMember(id: String) {
        viewModelScope.launch {
            val values = joinValues ?: return@launch
            val token = joinToken ?: return@launch
            withContext(Dispatchers.IO) {
                rosterRequest(
                    values.serverUrl,
                    token,
                    "POST",
                    "/api/roster/remove",
                    JSONObject().put("id", id)
                )
            }
        }
    }

    private suspend fun loadRoster() {
        val values = joinValues ?: return
        val token = joinToken ?: return
        withContext(Dispatchers.IO) {
            rosterRequest(values.serverUrl, token, "GET", "/api/roster", null)
        }
    }

    private fun rosterRequest(
        serverUrl: String,
        joinTok: String,
        method: String,
        path: String,
        payload: JSONObject?
    ) {
        if (loginToken.isBlank()) return
        val builder = Request.Builder()
            .url("${serverUrl.trimEnd('/')}$path")
            .header("x-login-token", loginToken)
            .header("x-join-token", joinTok)
        if (method == "GET") builder.get()
        else builder.post((payload ?: JSONObject()).toString().toRequestBody("application/json; charset=utf-8".toMediaType()))
        http.newCall(builder.build()).execute().use { resp ->
            val text = resp.body?.string().orEmpty()
            val obj = runCatching { JSONObject(text) }.getOrNull()
            if (!resp.isSuccessful || obj == null) {
                _rosterNote.value = obj?.optString("message") ?: "팀 구성을 처리하지 못했습니다"
                return
            }
            val arr = obj.optJSONArray("members")
            val list = mutableListOf<com.anyplan.intercom.model.RosterMember>()
            if (arr != null) {
                for (i in 0 until arr.length()) {
                    val m = arr.optJSONObject(i) ?: continue
                    list.add(
                        com.anyplan.intercom.model.RosterMember(
                            id = m.optString("id"),
                            name = m.optString("name"),
                            phone = m.optString("phone"),
                            role = IntercomRole.fromWire(m.optString("role")),
                            branchPath = m.optString("branchPath"),
                            deptSlot = m.optInt("deptSlot")
                        )
                    )
                }
            }
            _rosterMembers.value = list
            _rosterNote.value = null
        }
    }

    private suspend fun mintJoinToken(
        serverUrl: String,
        roomId: String,
        inviteSecret: String,
        entryMode: EntryMode,
        name: String = "",
        phone: String = "",
        password: String = ""
    ): MintedJoin = withContext(Dispatchers.IO) {
        val base = serverUrl.trimEnd('/')
        val secret = inviteSecret.trim()
        val url = if (entryMode == EntryMode.HOST) "$base/api/host" else "$base/api/join-token"
        val payload = JSONObject()
        if (secret.isNotEmpty()) payload.put("inviteSecret", secret)
        if (entryMode != EntryMode.HOST) {
            payload.put("name", name.trim())
            payload.put("phone", phone.filter { it.isDigit() })
            payload.put("password", password.trim())
        }
        val picked = roomId.trim().uppercase()
        if (entryMode != EntryMode.HOST && picked.isNotEmpty()) payload.put("roomId", picked)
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
                    obj.optString("message").ifBlank { "비밀번호와 전화번호가 여러 방에 해당합니다. 목록에서 고르세요" },
                    rooms
                )
            }
            if (!resp.isSuccessful || obj == null || !obj.optBoolean("ok", false)) {
                error(obj?.optString("message") ?: "이름·전화번호·비밀번호를 확인하세요")
            }
            val token = obj.optString("token").ifBlank { error("입장 티켓이 비어 있습니다") }
            val resolvedRoom = obj.optString("roomId").ifBlank { roomId }.trim().uppercase()
            if (resolvedRoom.isBlank()) error("방을 찾지 못했습니다")
            val resolvedSecret = obj.optString("inviteSecret").ifBlank { secret }
            MintedJoin(token, resolvedRoom, resolvedSecret)
        }
    }

    private suspend fun fetchRoleTree(serverUrl: String): Boolean =
        withContext(Dispatchers.IO) {
            try {
                val url = "${serverUrl.trimEnd('/')}/api/features"
                val req = Request.Builder().url(url).get().build()
                http.newCall(req).execute().use { resp ->
                    if (!resp.isSuccessful) return@use false
                    val body = resp.body?.string().orEmpty()
                    JSONObject(body).optBoolean("roleTree", false)
                }
            } catch (_: Exception) {
                false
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
