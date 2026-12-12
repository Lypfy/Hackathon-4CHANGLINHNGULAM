package com.example.antiscam.util

import android.content.Context
import android.os.Handler
import android.os.Looper
import android.speech.tts.TextToSpeech
import android.widget.Toast
import java.util.Locale

class TtsHelper(context: Context) {
    private val appContext = context.applicationContext
    private val mainHandler = Handler(Looper.getMainLooper())
    private val viLocale = Locale.forLanguageTag("vi-VN")

    private var ready = false
    private var vietnameseAvailable = false
    private var warnedMissingVi = false
    private var pendingText: String? = null
    private var tts: TextToSpeech? = null

    init {
        initEngine(preferGoogle = true)
    }

    private fun initEngine(preferGoogle: Boolean) {
        tts?.shutdown()
        ready = false
        vietnameseAvailable = false

        val listener = TextToSpeech.OnInitListener { status ->
            if (status == TextToSpeech.SUCCESS) {
                val ok = configureVietnameseVoice()
                if (!ok && preferGoogle) {
                    // Fallback về engine mặc định của hệ thống nếu Google TTS không có giọng Việt
                    mainHandler.post { initEngine(preferGoogle = false) }
                    return@OnInitListener
                }
                ready = true
                vietnameseAvailable = ok
                pendingText?.let {
                    pendingText = null
                    speak(it)
                }
            } else if (preferGoogle) {
                // Máy không có Google TTS -> dùng engine mặc định của hệ thống
                mainHandler.post { initEngine(preferGoogle = false) }
            }
        }

        tts = if (preferGoogle) {
            TextToSpeech(appContext, listener, "com.google.android.tts")
        } else {
            TextToSpeech(appContext, listener)
        }
    }

    private fun configureVietnameseVoice(): Boolean {
        val engine = tts ?: return false
        engine.setSpeechRate(0.92f)
        engine.setPitch(1.0f)

        val langResult = engine.setLanguage(viLocale)
        val voices = runCatching { engine.voices.orEmpty() }.getOrDefault(emptyList())
        val viVoice = voices
            .filter { it.locale?.language.equals("vi", ignoreCase = true) }
            .sortedBy { it.isNetworkConnectionRequired }
            .firstOrNull()

        if (viVoice != null) {
            engine.voice = viVoice
            return true
        }

        return langResult != TextToSpeech.LANG_MISSING_DATA &&
            langResult != TextToSpeech.LANG_NOT_SUPPORTED
    }

    fun speak(text: String) {
        val clean = text.trim()
        if (clean.isEmpty()) return
        if (!ready) {
            pendingText = clean
            return
        }
        if (!vietnameseAvailable && !warnedMissingVi) {
            warnedMissingVi = true
            mainHandler.post {
                Toast.makeText(
                    appContext,
                    "Máy chưa có giọng đọc Tiếng Việt. Hãy bật Google TTS → Tiếng Việt trong Cài đặt.",
                    Toast.LENGTH_LONG,
                ).show()
            }
        }
        tts?.speak(clean, TextToSpeech.QUEUE_FLUSH, null, "antiscam-tts")
    }

    fun stop() {
        pendingText = null
        if (ready) tts?.stop()
    }

    fun shutdown() {
        pendingText = null
        runCatching {
            tts?.stop()
            tts?.shutdown()
        }
        tts = null
        ready = false
    }
}
