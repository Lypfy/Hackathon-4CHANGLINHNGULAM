package com.example.antiscam.service

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import android.provider.Telephony
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import com.example.antiscam.MainActivity
import com.example.antiscam.data.AntiScamApiClient
import com.example.antiscam.data.LocalStore
import com.example.antiscam.model.AlertHistoryItem
import com.example.antiscam.model.AppRole
import com.example.antiscam.model.RiskLevel
import com.example.antiscam.overlay.ScreenCaptureBridge
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch

/**
 * Tự động theo dõi thông báo Zalo và SMS đến để lọc dấu hiệu lừa đảo trước khi gửi lên Backend.
 */
class AntiScamNotificationListenerService : NotificationListenerService() {
    companion object {
        private const val CHANNEL_ID = "antiscam_notif_watch_alerts"
        private const val DEDUP_WINDOW_MS = 90_000L

        private val WATCHED_PACKAGES = setOf(
            "com.zing.zalo",
            "com.google.android.apps.messaging",
            "com.samsung.android.messaging",
            "com.android.mms",
        )

        private val URL_REGEX = Regex("""https?://\S+|www\.\S+""", RegexOption.IGNORE_CASE)
        private val LONG_DIGIT_REGEX = Regex("""\b\d{8,16}\b""")
        private val SUSPICIOUS_TERMS = listOf(
            "otp",
            "mã xác nhận",
            "ma xac nhan",
            "mật khẩu",
            "mat khau",
            "chuyển khoản",
            "chuyen khoan",
            "chuyển tiền",
            "chuyen tien",
            "công an",
            "cong an",
            "tòa án",
            "toa an",
            "viện kiểm sát",
            "vien kiem sat",
            "vneid",
            "tài khoản",
            "tai khoan",
            "khóa tài khoản",
            "khoa tai khoan",
            "trúng thưởng",
            "trung thuong",
            "nhận quà",
            "nhan qua",
            "cộng tác viên",
            "cong tac vien",
            "vay nhanh",
            "giải ngân",
            "giai ngan",
            "phạt nguội",
            "phat nguoi",
            "bảo hiểm xã hội",
            "đăng nhập",
            "dang nhap",
        )

        fun isPermissionGranted(context: Context): Boolean =
            NotificationManagerCompat.getEnabledListenerPackages(context).contains(context.packageName)
    }

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private val apiClient = AntiScamApiClient()
    private val recentHashes = LinkedHashMap<String, Long>()

    override fun onNotificationPosted(sbn: StatusBarNotification?) {
        val notification = sbn?.notification ?: return
        val pkg = sbn.packageName ?: return
        if (pkg == packageName) return
        if ((notification.flags and Notification.FLAG_GROUP_SUMMARY) != 0) return
        if ((notification.flags and Notification.FLAG_ONGOING_EVENT) != 0) return

        val defaultSms = Telephony.Sms.getDefaultSmsPackage(this)
        if (pkg !in WATCHED_PACKAGES && pkg != defaultSms) return

        val store = LocalStore(this)
        val settings = store.loadSettings()
        if (!settings.onboarded || !settings.notificationWatchEnabled) return

        val extras = notification.extras ?: return
        val title = extras.getCharSequence(Notification.EXTRA_TITLE)?.toString()?.trim().orEmpty()
        val bigText = extras.getCharSequence(Notification.EXTRA_BIG_TEXT)?.toString()?.trim().orEmpty()
        val rawText = extras.getCharSequence(Notification.EXTRA_TEXT)?.toString()?.trim().orEmpty()
        val body = bigText.ifBlank { rawText }
        if (body.length < 6) return

        val combined = listOf(title, body).filter { it.isNotBlank() }.joinToString(": ").take(2000)
        if (!shouldAnalyzeLocally(combined)) return

        val dedupKey = "$pkg|$combined"
        val now = System.currentTimeMillis()
        synchronized(recentHashes) {
            val prev = recentHashes[dedupKey]
            if (prev != null && now - prev < DEDUP_WINDOW_MS) return
            recentHashes[dedupKey] = now
            if (recentHashes.size > 40) {
                val oldest = recentHashes.keys.firstOrNull()
                if (oldest != null) recentHashes.remove(oldest)
            }
        }

        scope.launch {
            runCatching {
                val result = apiClient.analyze(
                    baseUrl = settings.serverUrl,
                    apiKey = settings.apiKey,
                    rawText = combined,
                    source = "mobile",
                )
                if (result.level != RiskLevel.RED) return@runCatching

                val primaryReason = result.reasons.firstOrNull()?.message ?: result.headline
                store.prependHistory(
                    AlertHistoryItem(
                        requestId = result.requestId,
                        createdAtMs = System.currentTimeMillis(),
                        level = result.level,
                        headline = result.headline,
                        scenarioName = result.scenario?.name,
                        primaryReason = primaryReason,
                        adviceSummary = result.advice.firstOrNull().orEmpty(),
                    ),
                )
                ScreenCaptureBridge.notifyHistoryChanged()

                if (settings.role == AppRole.ELDER && settings.autoPushOnRed) {
                    apiClient.sendPushOnly(
                        baseUrl = settings.serverUrl,
                        apiKey = settings.apiKey,
                        requestId = result.requestId,
                        familyCode = settings.familyCode,
                    )
                }

                vibrateWarning()
                showRedAlertNotification(result.requestId, result.headline, result.scenario?.name ?: primaryReason)
            }
        }
    }

    private fun shouldAnalyzeLocally(text: String): Boolean {
        val lower = text.lowercase()
        if (URL_REGEX.containsMatchIn(lower)) return true
        val hitTerm = SUSPICIOUS_TERMS.any { lower.contains(it) }
        if (hitTerm) return true
        return LONG_DIGIT_REGEX.containsMatchIn(lower) && (lower.contains("stk") || lower.contains("bank") || lower.contains("ngân hàng"))
    }

    private fun vibrateWarning() {
        runCatching {
            val pattern = longArrayOf(0, 260, 120, 260)
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                val mgr = getSystemService(VibratorManager::class.java)
                mgr?.defaultVibrator?.vibrate(VibrationEffect.createWaveform(pattern, -1))
            } else {
                @Suppress("DEPRECATION")
                val vibrator = getSystemService(VIBRATOR_SERVICE) as? Vibrator
                vibrator?.vibrate(VibrationEffect.createWaveform(pattern, -1))
            }
        }
    }

    private fun showRedAlertNotification(requestId: String, headline: String, detail: String) {
        val mgr = getSystemService(NotificationManager::class.java)
        val channel = NotificationChannel(
            CHANNEL_ID,
            "Cảnh báo tin nhắn đến AntiScam",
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

        val notification = NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(android.R.drawable.ic_dialog_alert)
            .setContentTitle("CẢNH BÁO ĐỎ từ tin nhắn vừa nhận")
            .setContentText(headline)
            .setStyle(NotificationCompat.BigTextStyle().bigText("$headline\n$detail"))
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
