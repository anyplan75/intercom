package com.anyplan.intercom.speech

import android.content.Context
import android.content.Intent
import android.os.Bundle
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

/** SpeechRecognizer ko-KR — partial/final. 미지원·오프라인 시 텍스트 폴백 */
class SpeechRecognizerManager(context: Context) {
    private val appContext = context.applicationContext

    private val _requiresTextFallback = MutableStateFlow(false)
    val requiresTextFallback: StateFlow<Boolean> = _requiresTextFallback.asStateFlow()

    private val _interimText = MutableStateFlow("")
    val interimText: StateFlow<String> = _interimText.asStateFlow()

    private val _isRunning = MutableStateFlow(false)
    val isRunning: StateFlow<Boolean> = _isRunning.asStateFlow()

    var onInterim: ((String) -> Unit)? = null
    var onFinal: ((String) -> Unit)? = null

    private var recognizer: SpeechRecognizer? = null
    private var wantsRunning = false

    fun prepare() {
        if (!SpeechRecognizer.isRecognitionAvailable(appContext)) {
            _requiresTextFallback.value = true
            return
        }
        _requiresTextFallback.value = false
    }

    fun start() {
        wantsRunning = true
        if (_requiresTextFallback.value) return
        stopInternal()
        val speech = SpeechRecognizer.createSpeechRecognizer(appContext)
        recognizer = speech
        speech.setRecognitionListener(object : RecognitionListener {
            override fun onReadyForSpeech(params: Bundle?) {}
            override fun onBeginningOfSpeech() {}
            override fun onRmsChanged(rmsdB: Float) {}
            override fun onBufferReceived(buffer: ByteArray?) {}
            override fun onEndOfSpeech() {}
            override fun onEvent(eventType: Int, params: Bundle?) {}

            override fun onError(error: Int) {
                if (!wantsRunning) return
                when (error) {
                    SpeechRecognizer.ERROR_CLIENT,
                    SpeechRecognizer.ERROR_NO_MATCH,
                    SpeechRecognizer.ERROR_SPEECH_TIMEOUT -> restartSoon()
                    SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS,
                    SpeechRecognizer.ERROR_NETWORK,
                    SpeechRecognizer.ERROR_NETWORK_TIMEOUT,
                    SpeechRecognizer.ERROR_SERVER -> {
                        _requiresTextFallback.value = true
                        _isRunning.value = false
                    }
                    else -> restartSoon()
                }
            }

            override fun onPartialResults(partialResults: Bundle?) {
                val text = partialResults
                    ?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
                    ?.firstOrNull()
                    ?.trim()
                    .orEmpty()
                if (text.isNotEmpty()) {
                    _interimText.value = text
                    onInterim?.invoke(text)
                }
            }

            override fun onResults(results: Bundle?) {
                val text = results
                    ?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
                    ?.firstOrNull()
                    ?.trim()
                    .orEmpty()
                _interimText.value = ""
                if (text.isNotEmpty()) {
                    onFinal?.invoke(text)
                }
                if (wantsRunning) restartSoon()
            }
        })

        val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
            putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
            putExtra(RecognizerIntent.EXTRA_LANGUAGE, "ko-KR")
            putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
            putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1)
            putExtra(RecognizerIntent.EXTRA_CALLING_PACKAGE, appContext.packageName)
        }
        speech.startListening(intent)
        _isRunning.value = true
    }

    fun stop() {
        wantsRunning = false
        stopInternal()
        _isRunning.value = false
        _interimText.value = ""
    }

    private fun restartSoon() {
        stopInternal()
        android.os.Handler(appContext.mainLooper).postDelayed({
            if (wantsRunning) start()
        }, 350)
    }

    private fun stopInternal() {
        runCatching {
            recognizer?.stopListening()
            recognizer?.cancel()
            recognizer?.destroy()
        }
        recognizer = null
    }
}
