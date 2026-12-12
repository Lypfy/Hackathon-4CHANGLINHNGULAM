package com.example.antiscam.fcm

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Intent
import androidx.core.app.NotificationCompat
import com.example.antiscam.MainActivity
import com.example.antiscam.data.AntiScamApiClient
import com.example.antiscam.data.LocalStore
import com.example.antiscam.model.AlertHistoryItem
import com.example.antiscam.model.AppRole
import com.example.antiscam.model.RiskLevel
import com.example.antiscam.overlay.ScreenCaptureBridge
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch

class AntiScamMessagingService : FirebaseMessagingService() {
    companion object {
        private const val CHANNEL_ID = "antiscam_guardian_alerts"
    }

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private val apiClient = AntiScamApiClient()

    override fun onNewToken(token: String) {
        super.onNewToken(token)
        val store = LocalStore(this)
        val settings = store.loadSettings()
        if (!settings.onboarded) return
        scope.launch {
            runCatching {
                apiClient.registerPushToken(
                    baseUrl = settings.serverUrl,
                    apiKey = settings.apiKey,
                    token = token,
                    role = if (settings.role == AppRole.GUARDIAN) "guardian" else "elder",
                    familyCode = settings.familyCode,
                    label = settings.guardianName,
                )
            }
        }
    }

    override fun onMessageReceived(message: RemoteMessage) {
        super.onMessageReceived(message)
        val data = message.data
        val requestId = data["requestId"]?.trim().orEmpty()
        if (requestId.isEmpty()) return

        val store = LocalStore(this)
        val settings = store.loadSettings()

        // Chỉ gửi ACK khi backend yêu cầu chờ xác nhận 30s để hủy fallback SMS.
        if (data["requiresAck"] != "false") {
            apiClient.ackAlertSync(settings.serverUrl, settings.apiKey, requestId)
        }

        val level = RiskLevel.fromString(data["level"])
        val headline = data["headline"]?.takeIf { it.isNotBlank() } ?: "Người thân cần bạn kiểm tra giúp"
        val scenarioName = data["scenarioName"]?.takeIf { it.isNotBlank() }

        store.prependHistory(
            AlertHistoryItem(
                requestId = requestId,
                createdAtMs = System.currentTimeMillis(),
                level = level,
                headline = headline,
                scenarioName = scenarioName,
                primaryReason = scenarioName ?: "Cha/Mẹ vừa gặp nội dung cần xác minh.",
                adviceSummary = "Hãy gọi lại ngay cho Cha/Mẹ để xác minh.",
            ),
        )
        ScreenCaptureBridge.notifyHistoryChanged()

        showAlertNotification(requestId, level, headline, scenarioName)
    }

    private fun showAlertNotification(
        requestId: String,
        level: RiskLevel,
        headline: String,
        scenarioName: String?,
    ) {
        val mgr = getSystemService(NotificationManager::class.java)
        val channel = NotificationChannel(
            CHANNEL_ID,
            "Cảnh báo gia đình AntiScam",
            NotificationManager.IMPORTANCE_HIGH,
        )
        mgr.createNotificationChannel(channel)

        val openIntent = Intent(this, MainActivity::class.java).apply {
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
        }
        val pendingIntent = PendingIntent.getActivity(
            this,
            requestId.hashCode(),
            openIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )

        val title = when (level) {
            RiskLevel.RED -> "CẢNH BÁO ĐỎ: Cha/Mẹ cần hỗ trợ ngay"
            RiskLevel.YELLOW -> "Cảnh báo đáng ngờ từ máy Cha/Mẹ"
            RiskLevel.GREEN -> "Thông báo kiểm tra từ máy Cha/Mẹ"
        }
        val body = listOfNotNull(headline, scenarioName?.let { "Kịch bản: $it" }).joinToString(" · ")

        val notification = NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(android.R.drawable.ic_dialog_alert)
            .setContentTitle(title)
            .setContentText(body)
            .setStyle(NotificationCompat.BigTextStyle().bigText("$body\nHãy gọi lại cho Cha/Mẹ để xác minh."))
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setContentIntent(pendingIntent)
            .setAutoCancel(true)
            .build()

        mgr.notify(requestId.hashCode(), notification)
    }

    override fun onDestroy() {
        scope.cancel()
        super.onDestroy()
    }
}
