package com.anyplan.intercom.model

/** `@intercom/types` / `server/src/types.ts` / iOS 와 동일한 계약 */

enum class IntercomRole(val wire: String, val label: String, val colorHex: Long) {
    DIRECTOR("director", "감독", 0xFFE23B3B),
    SWITCHER("switcher", "스위처", 0xFF3D8BFF),
    CAMERA("camera", "카메라", 0xFF22C55E),
    AUDIO("audio", "음향", 0xFFF59E0B);

    companion object {
        fun fromWire(value: String): IntercomRole =
            entries.firstOrNull { it.wire == value } ?: CAMERA
    }
}

enum class ChannelId(val wire: String) {
    ALL("ALL"), CAM("CAM"), STAGE("STAGE");

    companion object {
        fun fromWire(value: String): ChannelId =
            entries.firstOrNull { it.wire == value } ?: ALL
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
    TAKE("take", "테이크");

    companion object {
        /** types `MACRO_COMMON` 과 동일 */
        val COMMON: List<MacroId> = listOf(STANDBY, READY, HOLD, QUIET, CLEAR)

        fun fromWire(value: String): MacroId =
            entries.firstOrNull { it.wire == value } ?: STANDBY

        /** types `macrosForRole` / `MACRO_BY_ROLE` 과 동일 */
        fun forRole(role: IntercomRole): List<MacroId> = when (role) {
            IntercomRole.DIRECTOR -> COMMON + listOf(
                ON_AIR, REHEARSAL, ALL_CALL, GO, CUE_WAIT,
                ROLLING, CUT, TAKE, RESET, CAMERA, AUDIO,
            )
            IntercomRole.SWITCHER -> COMMON + listOf(
                ON_AIR, ROLLING, CUT, TAKE, GO, CUE_WAIT, RESET, CAMERA,
            )
            IntercomRole.CAMERA -> COMMON + listOf(
                ROLLING, CUT, ANGLE_FIX, COMING, TAKE, CAMERA,
            )
            IntercomRole.AUDIO -> COMMON + listOf(
                LEVEL_CHECK, MIC_CHECK, AUDIO, ON_AIR,
            )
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
    val isHost: Boolean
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
