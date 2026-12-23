package com.anyplan.intercom.model

/** `@intercom/types` / `server/src/types.ts` / iOS 와 동일한 계약 */

enum class IntercomRole(val wire: String, val label: String, val colorHex: Long) {
    LEAD("lead", "총괄감독", 0xFFE23B3B),
    MID("mid", "부서감독", 0xFFF59E0B),
    TEAM("team", "팀장", 0xFF22C55E),
    CREW("crew", "팀원", 0xFF3D8BFF),
    OPS("ops", "상황실", 0xFFA78BFA),
    GUEST("guest", "게스트(폐기)", 0xFF94A3B8);

    val defaultChannel: ChannelId
        get() = ChannelId.ALL

    /** 트리 음성 역할 (상황실·게스트 제외) */
    val isCrew: Boolean get() = this == LEAD || this == MID || this == TEAM || this == CREW
    val isOps: Boolean get() = this == OPS
    val canControlAllCall: Boolean get() = this == LEAD
    val canControlTally: Boolean get() = this == LEAD
    val isTallyTarget: Boolean get() = this == CREW
    val canSetVoiceAccess: Boolean get() = this == LEAD

    companion object {
        /** 일반 입장 피커 — 게스트·상황실(링크 전용) 제외 */
        val joinPickerEntries: List<IntercomRole> = listOf(MID, CREW)

        fun fromWire(value: String): IntercomRole = when (value) {
            "lead", "director", "switcher", "commander" -> LEAD
            "mid", "supervisor", "audio", "video", "lighting", "floor", "stage" -> MID
            "team" -> TEAM
            "crew", "camera", "member" -> CREW
            "ops", "situation" -> OPS
            "guest", "observer" -> GUEST
            else -> CREW
        }
    }
}

enum class VoiceAccess(val wire: String) {
    VOICE("voice"),
    CAPTION("caption");

    companion object {
        fun fromWire(value: String?): VoiceAccess =
            if (value == "voice") VOICE else CAPTION
    }
}

enum class ChannelId(val wire: String, val label: String) {
    ALL("ALL", "전체"),
    VIDEO("VIDEO", "영상"),
    AUDIO("AUDIO", "음향"),
    LIGHT("LIGHT", "조명"),
    FLOOR("FLOOR", "무대");

    companion object {
        fun fromWire(value: String): ChannelId = when (value) {
            "ALL" -> ALL
            "VIDEO", "CAM" -> VIDEO
            "AUDIO" -> AUDIO
            "LIGHT" -> LIGHT
            "FLOOR", "STAGE" -> FLOOR
            else -> ALL
        }
    }
}

enum class TallyState(val wire: String) {
    NONE("none"), PREVIEW("preview"), PROGRAM("program");

    companion object {
        fun fromWire(value: String): TallyState =
            entries.firstOrNull { it.wire == value } ?: NONE
    }
}

enum class ConnectionBadge(val label: String) {
    LOCAL("로컬 직통"),
    RELAY("외부 중계"),
    RECONNECTING("재연결 중")
}

enum class CaptionSize(val label: String, val sp: Float) {
    SM("작게", 12f), MD("보통", 15f), LG("크게", 18f)
}

enum class MacroId(val wire: String, val label: String) {
    STANDBY("standby", "대기"),
    READY("ready", "준비"),
    ON_AIR("on_air", "온에어"),
    REHEARSAL("rehearsal", "리허설"),
    ROLLING("rolling", "롤링"),
    CUT("cut", "컷"),
    HOLD("hold", "홀드"),
    GO("go", "고"),
    CUE_WAIT("cue_wait", "큐 대기"),
    ALL_CALL("all_call", "올콜"),
    CAMERA("camera", "카메라"),
    AUDIO("audio", "오디오"),
    LEVEL_CHECK("level_check", "레벨 확인"),
    MIC_CHECK("mic_check", "마이크 체크"),
    ANGLE_FIX("angle_fix", "앵글 수정"),
    QUIET("quiet", "조용히"),
    RESET("reset", "리셋"),
    CLEAR("clear", "클리어"),
    COMING("coming", "갑니다"),
    TAKE("take", "테이크"),
    LIGHTS_UP("lights_up", "조명 업"),
    LIGHTS_DOWN("lights_down", "조명 다운"),
    BLACKOUT("blackout", "암전"),
    ANNOUNCE("announce", "안내"),
    SEATS("seats", "착석");

    companion object {
        /** @deprecated 역할별 forRole만 사용 */
        val COMMON: List<MacroId> = emptyList()

        fun fromWire(value: String): MacroId =
            entries.firstOrNull { it.wire == value } ?: STANDBY

        /** 오프라인 최소 폴백 — 서버 GET /api/presets/macros 가 권위 */
        fun forRole(role: IntercomRole): List<MacroId> = when (role) {
            IntercomRole.OPS, IntercomRole.GUEST -> emptyList()
            else -> listOf(STANDBY, GO, HOLD, CUT)
        }
    }
}

object ClientEvents {
    const val ROOM_JOIN = "room:join"
    const val ROOM_LEAVE = "room:leave"
    const val CHANNEL_SET = "channel:set"
    const val MUTE_SET = "mute:set"
    const val TALLY_SET = "tally:set"
    const val ALL_CALL_START = "all-call:start"
    const val ALL_CALL_STOP = "all-call:stop"
    const val CAPTION_TEXT = "caption:text"
    const val MACRO_SEND = "macro:send"
    const val TRANSMIT_TARGET_SET = "transmit-target:set"
    const val VOICE_ACCESS_SET = "voice-access:set"
    const val VOICE_CLIP_ENQUEUE = "voice-clip:enqueue"
    const val VOICE_CLIP_CANCEL = "voice-clip:cancel"
    const val VOICE_CLIP_ENDED = "voice-clip:ended"
    const val CALL_PING = "call:ping"
    const val SIGNAL_OFFER = "signal:offer"
    const val SIGNAL_ANSWER = "signal:answer"
    const val SIGNAL_ICE = "signal:ice"
}

object ServerEvents {
    const val ROOM_STATE = "room:state"
    const val PEER_JOINED = "peer:joined"
    const val PEER_LEFT = "peer:left"
    const val PEER_UPDATED = "peer:updated"
    const val HOST_CHANGED = "host:changed"
    const val ALL_CALL_STARTED = "all-call:started"
    const val ALL_CALL_STOPPED = "all-call:stopped"
    const val CAPTION_TEXT = "caption:text"
    const val MACRO = "macro:event"
    const val CALL_PING = "call:ping"
    const val SIGNAL_OFFER = "signal:offer"
    const val SIGNAL_ANSWER = "signal:answer"
    const val SIGNAL_ICE = "signal:ice"
    const val VOICE_QUEUE_STATE = "voice-queue:state"
    const val VOICE_CLIP_GRANT = "voice-clip:grant"
    const val VOICE_CLIP_PLAYING = "voice-clip:playing"
    const val VOICE_CLIP_STOP = "voice-clip:stop"
    const val CONNECTIONS_STATE = "connections:state"
    const val ERROR = "error"
}

data class ConnectionFlags(
    val cameraControl: Boolean = true,
    val ndiBridge: Boolean = true,
    val smartLight: Boolean = true,
    val smartq: Boolean = true
) {
    companion object {
        val allOn = ConnectionFlags()
        val options = listOf(
            "cameraControl" to "카메라컨트롤",
            "ndiBridge" to "NDI Bridge",
            "smartLight" to "Smart Light",
            "smartq" to "SmartQ"
        )
    }

    fun valueOf(flag: String): Boolean = when (flag) {
        "cameraControl" -> cameraControl
        "ndiBridge" -> ndiBridge
        "smartLight" -> smartLight
        "smartq" -> smartq
        else -> true
    }

    fun withFlag(flag: String, on: Boolean): ConnectionFlags = when (flag) {
        "cameraControl" -> copy(cameraControl = on)
        "ndiBridge" -> copy(ndiBridge = on)
        "smartLight" -> copy(smartLight = on)
        "smartq" -> copy(smartq = on)
        else -> this
    }
}

data class IceServerConfig(
    val urls: List<String>,
    val username: String? = null,
    val credential: String? = null
)

data class IceConfigResponse(
    val iceServers: List<IceServerConfig>,
    val expiresAt: Long? = null
)

data class RoomParticipant(
    val peerId: String,
    val socketId: String,
    val nickname: String,
    val role: IntercomRole,
    val channel: ChannelId,
    val muted: Boolean,
    val tally: TallyState,
    val joinedAt: String,
    val isHost: Boolean,
    /** 총괄 송신 대상: all | lead | mid | team | crew | ops | guest */
    val transmitTarget: String = "all",
    /** 게스트·상황실 음성 권한. 트리 음성 역할은 항상 voice */
    val voiceAccess: VoiceAccess = VoiceAccess.VOICE,
    /** 가지 경로 (enterprise) */
    val branchPath: String = "",
    val parentPeerId: String? = null
)

data class RoomState(
    val roomId: String,
    val hostPeerId: String?,
    val allCallActive: Boolean,
    val participants: List<RoomParticipant>,
    val connections: ConnectionFlags? = null
)

data class CaptionLine(
    val id: String,
    val fromPeerId: String,
    val nickname: String,
    val text: String,
    val interim: Boolean,
    val at: String
)

enum class EntryMode { HOST, JOIN }

data class JoinFormValues(
    val serverUrl: String,
    val roomId: String,
    val nickname: String,
    /** HOST: 초대자가 방 비밀번호 설정 / JOIN: 입장 */
    val entryMode: EntryMode = EntryMode.JOIN,
    /** 초대자·입장자가 입력한 방 초대 비밀번호 */
    val inviteSecret: String = "",
    /** 로그인 전화번호 */
    val phone: String = "",
    /** 로그인 비밀번호. 방 초대 비밀번호와 같음 */
    val password: String = "",
    /** POST /api/login 토큰 */
    val loginToken: String = "",
    val role: IntercomRole,
    val channel: ChannelId
)

fun digitsPhone(raw: String): String = raw.filter { it.isDigit() }
