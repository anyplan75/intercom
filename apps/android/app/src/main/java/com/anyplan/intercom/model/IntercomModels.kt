package com.anyplan.intercom.model

/** `@intercom/types` / `server/src/types.ts` / iOS 와 동일한 계약 */

enum class IntercomRole(val wire: String, val label: String, val colorHex: Long) {
    LEAD("lead", "총괄", 0xFFE23B3B),
    AUDIO("audio", "음향", 0xFFF59E0B),
    VIDEO("video", "영상", 0xFF22C55E),
    LIGHTING("lighting", "조명", 0xFFA78BFA),
    FLOOR("floor", "진행", 0xFF3D8BFF),
    GUEST("guest", "게스트", 0xFF94A3B8);

    val defaultChannel: ChannelId
        get() = when (this) {
            LEAD -> ChannelId.ALL
            AUDIO -> ChannelId.AUDIO
            VIDEO -> ChannelId.VIDEO
            LIGHTING -> ChannelId.LIGHT
            FLOOR -> ChannelId.FLOOR
            GUEST -> ChannelId.ALL
        }

    val isCrew: Boolean get() = this != GUEST
    val canControlAllCall: Boolean get() = this == LEAD
    val canControlTally: Boolean get() = this == LEAD
    val isTallyTarget: Boolean get() = this == VIDEO
    val canSetVoiceAccess: Boolean get() = this == LEAD

    companion object {
        fun fromWire(value: String): IntercomRole = when (value) {
            "lead", "director", "switcher" -> LEAD
            "audio" -> AUDIO
            "video", "camera" -> VIDEO
            "lighting" -> LIGHTING
            "floor" -> FLOOR
            "guest", "observer" -> GUEST
            else -> VIDEO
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
    FLOOR("FLOOR", "진행");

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

        /** types `macrosForRole` / `MACRO_BY_ROLE` 과 동일 — 역할별 핵심만 */
        fun forRole(role: IntercomRole): List<MacroId> = when (role) {
            IntercomRole.LEAD -> listOf(STANDBY, ON_AIR, GO, HOLD, CUT, ALL_CALL)
            IntercomRole.AUDIO -> listOf(MIC_CHECK, LEVEL_CHECK, HOLD, QUIET)
            IntercomRole.VIDEO -> listOf(ROLLING, CUT, ANGLE_FIX, COMING)
            IntercomRole.LIGHTING -> listOf(LIGHTS_UP, LIGHTS_DOWN, BLACKOUT, GO)
            IntercomRole.FLOOR -> listOf(ANNOUNCE, SEATS, CUE_WAIT, GO)
            IntercomRole.GUEST -> emptyList()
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
    const val ERROR = "error"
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
    /** 총괄 송신 대상: all | lead | audio | video | lighting | floor */
    val transmitTarget: String = "all",
    /** 게스트 음성 권한. 감독은 항상 voice */
    val voiceAccess: VoiceAccess = VoiceAccess.VOICE
)

data class RoomState(
    val roomId: String,
    val hostPeerId: String?,
    val allCallActive: Boolean,
    val participants: List<RoomParticipant>
)

data class CaptionLine(
    val id: String,
    val fromPeerId: String,
    val nickname: String,
    val text: String,
    val interim: Boolean,
    val at: String
)

data class JoinFormValues(
    val serverUrl: String,
    val roomId: String,
    val nickname: String,
    val role: IntercomRole,
    val channel: ChannelId
)
