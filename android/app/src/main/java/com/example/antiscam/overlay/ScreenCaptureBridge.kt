package com.example.antiscam.overlay

import android.content.Intent
import com.example.antiscam.model.AnalysisResult
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

object ScreenCaptureBridge {
    private val _bubbleRunning = MutableStateFlow(false)
    val bubbleRunning: StateFlow<Boolean> = _bubbleRunning.asStateFlow()

    private val _latestBubbleResult = MutableStateFlow<AnalysisResult?>(null)
    val latestBubbleResult: StateFlow<AnalysisResult?> = _latestBubbleResult.asStateFlow()

    private val _historyVersion = MutableStateFlow(0)
    val historyVersion: StateFlow<Int> = _historyVersion.asStateFlow()

    @Volatile
    var permissionResultCode: Int = 0

    @Volatile
    var permissionData: Intent? = null

    fun setBubbleRunning(running: Boolean) {
        _bubbleRunning.value = running
    }

    fun publishBubbleResult(result: AnalysisResult) {
        _latestBubbleResult.value = result
    }

    fun consumeBubbleResult() {
        _latestBubbleResult.value = null
    }

    fun notifyHistoryChanged() {
        _historyVersion.value += 1
    }
}
